import assert from "node:assert/strict";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { Reminders } from "../later.ts";

import { pluginFixture } from "./fixture.ts";

it(
	"saves, cancels and resumes a personal reminder; four native templates expand on send",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const fixture = await pluginFixture(t);
		const page = await openPage(
			{ plugins: [fixture], shipped: [TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP },
			ctx,
		);
		t.after(() => page.close(ctx));
		const { server, browser: b, as: by } = page;
		await cp(join(fixture, "prompts"), join(server.home, ".config/pi/prompts"), { recursive: true });
		const workspace = await server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const provider = await testModelProvider(
			server,
			{
				workspace,
				by,
				script: ["Mock response"],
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

		const first = await session("Release checklist"),
			second = await session("Notes");
		const client = await server.client(by, ctx);
		const saved = () =>
			client.root(async (c) => (await c.get(MyPreferences, { key: Reminders.name })).current.value.value, ctx);
		const field = "[data-message]",
			send = "[data-composer-send]";
		const ready = () =>
			b.wait(
				`document.querySelector('[data-composer-footer]')?.textContent.includes('faux-1') && document.querySelector('[data-message][data-empty]')`,
			);
		await page.open(first.path);
		await ready();
		await b.type(field, "/lat");
		await b.click('[data-suggestion="later"]');
		await b.call("Input.insertText", { text: "2h" });
		await b.wait(`document.querySelector('[data-later-command]')?.innerText.includes('Send to set')`);
		await b.enter();
		await b.wait(`document.querySelector('[data-later-command]')?.innerText.includes('Reminder set')`);
		const rows = (await saved()) as { session: string; at: number }[];
		assert.equal(rows.length, 1);
		assert.equal(rows[0].session, first.id);
		assert.ok(Math.abs(rows[0].at - Date.now() - 7200000) < 15000);
		await ready();
		await b.type(field, "/later cancel");
		await b.click(send);
		await b.wait(`document.querySelector('[data-later-command]')?.innerText.includes('cancelled')`);
		assert.deepEqual(await saved(), []);
		assert.equal(await b.evaluate(`!!document.querySelector('[data-transcript-answer]')`), false);
		await page.open(second.path);
		await ready();
		const deadline = Date.now() + 1500;
		await client.root(async (c) => {
			const pref = await c.get(MyPreferences, { key: Reminders.name });
			await pref.set({ version: 1, value: [{ session: first.id, at: deadline }] }, c);
		}, ctx);
		await b.wait(`document.querySelector('[data-later-due]')?.innerText.includes('Release checklist')`);
		assert.ok(Date.now() >= deadline);
		await b.screenshot(join(SHOTS, "commands-reminder.png"));
		await b.size(PHONE);
		await b.colorScheme("dark");
		await page.open(second.path);
		await b.wait(`document.querySelector('[data-later-due]')?.innerText.includes('Release checklist')`);
		await b.screenshot(join(SHOTS, "commands-reminder-phone.png"));
		await b.click("[data-later-open]");
		await b.wait(`location.pathname.includes('${first.id}') && !document.querySelector('[data-later-due]')`);
		assert.deepEqual(await saved(), []);
		await b.size(DESKTOP);
		await page.open(first.path);
		await ready();
		const templates = [
			["livraison", "audit de livraison"],
			["resume", "Résume cette discussion"],
			["review", "revue indépendante en lecture seule"],
			["remember", "Prépare une préférence durable"],
		];
		for (const [name, phrase] of templates) {
			await ready();
			await b.type(field, `/${name.slice(0, -1)}`);
			await b.wait(`document.querySelector('[data-suggestion="${name}"]')`);
			await b.settled(`[data-suggestion="${name}"]`);
			await b.click(`[data-suggestion="${name}"]`);
			// Confirm that completion actually inserted the template and its separator before typing arguments.
			await b.wait(
				`document.querySelector('[data-message]')?.textContent.trimEnd() === '/${name}' && !document.querySelector('[data-suggestion="${name}"]')`,
			);
			await b.call("Input.insertText", { text: `scope-${name}` });
			await b.click(send);
			await b.wait(
				`document.body.innerText.includes(${JSON.stringify(phrase)}) && document.body.innerText.includes('scope-${name}') && !document.querySelector('[data-composer-stop]')`,
			);
		}
		assert.deepEqual(b.errors, []);
		assert.deepEqual(server.errors, []);
	},
);
