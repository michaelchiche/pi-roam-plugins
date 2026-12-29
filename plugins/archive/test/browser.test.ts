import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx, Question, Request, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { COMPLETION_TOOL } from "../plugin.ts";
import { pluginFixture } from "./fixture.ts";

it(
	"waits for sign-off or completion, checks Inbox, remembers keep and only archives the clicked session",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const fixture = await pluginFixture(t);
		const page = await openPage(
			{ plugins: [fixture], shipped: [TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP },
			ctx,
		);
		t.after(() => page.close(ctx));
		const { server, browser: b, as: by } = page;
		const workspace = await server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const provider = await testModelProvider(
			server,
			{
				workspace,
				by,
				script: [
					"Déploiement terminé. Tu n’as rien à faire de ton côté.",
					"Good to hear!",
					"The shortcut is fixed.",
					"Happy to help!",
				],
			},
			ctx,
		);
		async function session(name: string, modelProvider = provider) {
			const id = await server.host.root(
				async (c) =>
					(
						await makeWorkspace(
							await c.get(Things, {}),
							SessionWorkspace,
							{
								workspace,
								by: { kind: "person", person: by.person },
								name,
								input: { model: { provider: modelProvider, model: ids.model("faux-1"), thinking: "medium" } },
							},
							c,
						)
					).workspace,
				ctx,
			);
			return { id, path: `/w/${workspace}/${id}?app=pi.coding.app` };
		}
		const keyboard = await session("Keyboard");
		const shown = `!!document.querySelector('[data-archive-offer]')`;
		async function send(input: string, answer: string) {
			// The model picker can still move the editor after navigation. Do not rely on autofocus.
			await b.wait(`document.querySelector('[data-composer-footer]')?.textContent.includes('faux-1')`);
			await b.settled("[data-message][data-empty]");
			await b.type("[data-message]", input);
			await b.wait(`!(${shown})`);
			await b.click("[data-composer-send]");
			// The answer's foot appears after the last word has been revealed.
			await b.wait(`Array.from(document.querySelectorAll('[data-transcript-answer="final"]:has([data-transcript-answer-foot])'))
				.at(-1)?.innerText.includes(${JSON.stringify(answer)}) && !document.querySelector('[data-composer-stop]')`);
		}
		// Exercise a real direct tool round on a fresh conversation, not just a synthetic view.
		const reporter = await testModelProvider(
			server,
			{
				workspace,
				by,
				script: [
					callAnswer(COMPLETION_TOOL, {}),
					"C’est déjà fait ! La mise à jour est active. Tu peux tester dès maintenant.",
					"Voici les détails.",
					callAnswer(COMPLETION_TOOL, {}),
					"Notes saved.",
					callAnswer(COMPLETION_TOOL, {}),
					"Notes updated.",
				],
			},
			ctx,
		);
		const task = await session("Release", reporter);
		await page.open(task.path);
		await send("Parfait, livre la correction et vérifie le déploiement.", "mise à jour est active");
		await b.wait(shown);
		await b.settled("[data-archive-confirm]");
		assert.ok(await b.evaluate(`document.body.innerText.includes('Task completion report')`));
		await b.screenshot(join(SHOTS, "archive-completion.png"));
		const { request } = await server.host.root(
			async (c) =>
				(await c.get(Things, {})).raise(
					{
						workspace: task.id,
						by: { kind: "agent", session: sessionOf(task.id) },
						type: Question.name,
						input: { question: "Which version?" },
						why: "Check the release",
						to: [by.person],
					},
					c,
				),
			ctx,
		);
		await b.wait(`!(${shown})`);
		const client = await server.client(by, ctx);
		await client.root(async (c) => {
			const card = await c.get(Request, { request });
			assert.ok(card.answer);
			assert.equal((await card.answer({ answer: { text: "Stable" } }, c))?.kind, "resolved");
		}, ctx);
		await b.wait(shown);
		await send("Des détails ?", "Voici les détails.");
		assert.equal(await b.evaluate(shown), false);
		await send("Save the release notes.", "Notes saved.");
		await b.wait(shown);
		await b.settled("[data-archive-keep]");
		await b.click("[data-archive-keep]");
		await b.wait(`!(${shown})`);
		await page.open(task.path);
		await b.wait(`document.body.innerText.includes('Notes saved.')`);
		assert.equal(await b.evaluate(shown), false);
		await send("Update the release notes.", "Notes updated.");
		assert.equal(await b.evaluate(shown), false);

		// Historical sign-off path, without a completion tool call.
		await page.open(keyboard.path);
		await send("Fix the menu", "rien à faire de ton côté");
		assert.equal(await b.evaluate(shown), false);
		await send("C'est bon, merci !", "Good to hear!");
		await b.wait(shown);
		await b.screenshot(join(SHOTS, "archive.png"));
		await send("Please fix the shortcut too", "shortcut is fixed");
		assert.equal(await b.evaluate(shown), false);
		await send("It works now, thanks!", "Happy to help!");
		await b.wait(shown);
		await b.click("[data-archive-keep]");
		await b.wait(`!(${shown})`);
		await page.open(keyboard.path);
		await b.wait(`document.body.innerText.includes('Happy to help!')`);
		assert.equal(await b.evaluate(shown), false);

		// A second report, in French on a phone. Only the button archives the session.
		const navigation = await session("Navigation", reporter);
		await page.open(`${keyboard.path}&modal=pi.chrome.me/preferences`);
		await b.click('[data-preference-choice="pi.chrome.language"]');
		await b.settled('[data-pick-option="fr"]');
		await b.click('[data-pick-option="fr"]');
		await b.wait(
			`document.querySelector('[data-preference-choice="pi.chrome.language"]')?.innerText.includes('français')`,
		);
		await b.size(PHONE);
		await b.colorScheme("dark");
		await page.open(navigation.path);
		await send("C’est parfait, merge la PR et déploie.", "mise à jour est active");
		await b.wait(shown);
		await b.settled("[data-archive-confirm]");
		assert.ok(await b.evaluate(`document.body.innerText.includes('Signal de fin de tâche')`));
		assert.equal(await b.text("[data-archive-confirm]"), "Archiver");
		await b.screenshot(join(SHOTS, "archive-phone.png"));
		assert.ok(await b.evaluate(`document.body.scrollWidth <= innerWidth+1`));
		await b.click("[data-archive-confirm]");
		await b.wait(`!(${shown})`);
		await b.size(DESKTOP);
		await page.open(keyboard.path);
		// The Archive fold moves down as the active session rows arrive.
		await b.wait(`document.querySelectorAll('[data-coding-item-of="session"]').length === 2`);
		await b.click("[data-coding-archive-fold]");
		await b.wait(`document.querySelector('[data-coding-archived-row]')`);
		assert.deepEqual(
			await b.evaluate(
				`Array.from(document.querySelectorAll('[data-coding-archived-row]'), el => el.dataset.codingArchivedRow)`,
			),
			[navigation.id],
		);
		assert.deepEqual(b.errors, []);
		assert.deepEqual(server.errors, []);
	},
);
