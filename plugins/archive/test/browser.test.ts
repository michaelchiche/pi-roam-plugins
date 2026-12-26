import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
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

it(
	"waits for sign-off, withdraws on new work, remembers keep and only archives the clicked session",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const fixture = await mkdtemp(join(tmpdir(), "archive-plugin-"));
		t.after(() => rm(fixture, { recursive: true, force: true }));
		await cp(join(import.meta.dirname, ".."), fixture, {
			recursive: true,
			filter: (file) => !file.endsWith("/node_modules") && !file.endsWith("/test"),
		});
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
					"The fix is installed. Tests passed.",
					"Good to hear!",
					"The shortcut is fixed.",
					"Happy to help!",
				],
			},
			ctx,
		);
		async function session(name: string) {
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
								input: { model: { provider, model: ids.model("faux-1"), thinking: "medium" } },
							},
							c,
						)
					).workspace,
				ctx,
			);
			return `/w/${workspace}/${id}?app=pi.coding.app`;
		}
		const one = await session("Keyboard"),
			two = await session("Navigation");
		const shown = `!!document.querySelector('[data-archive-offer]')`;
		async function send(input: string, answer: string) {
			await b.type("[data-message]", input);
			await b.wait(`!(${shown})`);
			await b.click("[data-composer-send]");
			await b.wait(
				`document.body.innerText.includes(${JSON.stringify(answer)}) && !document.querySelector('[data-composer-stop]')`,
			);
		}
		for (const path of [one, two]) {
			if (path === two) {
				await page.open(`${one}&modal=pi.chrome.me/preferences`);
				await b.wait(`document.querySelector('[data-preference-choice="pi.chrome.language"]')`);
				await b.click('[data-preference-choice="pi.chrome.language"]');
				await b.wait(`document.querySelector('[data-pick-option="fr"]')`);
				await b.click('[data-pick-option="fr"]');
			}
			await page.open(path);
			await send("Fix the menu", "Tests passed.");
			assert.equal(await b.evaluate(shown), false);
			await send("C'est bon, merci !", "Good to hear!");
			await b.wait(shown);
			if (path === one) {
				await b.screenshot(join(SHOTS, "archive.png"));
				await send("Please fix the shortcut too", "shortcut is fixed");
				assert.equal(await b.evaluate(shown), false);
				await send("It works now, thanks!", "Happy to help!");
				await b.wait(shown);
				await b.click("[data-archive-keep]");
				await b.wait(`!(${shown})`);
				await page.open(path);
				await b.wait(`document.body.innerText.includes('Happy to help!')`);
				assert.equal(await b.evaluate(shown), false);
			} else {
				await b.size(PHONE);
				await b.colorScheme("dark");
				await b.settled("[data-archive-confirm]");
				assert.equal(await b.text("[data-archive-confirm]"), "Archiver");
				await b.screenshot(join(SHOTS, "archive-phone.png"));
				assert.ok(await b.evaluate(`document.body.scrollWidth <= innerWidth+1`));
				await b.click("[data-archive-confirm]");
				await b.wait(`!(${shown})`);
				await b.size(DESKTOP);
				await page.open(one);
				await b.wait(`document.querySelector('[data-coding-archive-fold]')`);
				await b.click("[data-coding-archive-fold]");
				await b.wait(`document.querySelector('[data-coding-archive]')?.innerText.includes('Navigation')`);
				assert.equal(
					await b.evaluate(`document.querySelector('[data-coding-archive]').innerText.includes('Keyboard')`),
					false,
				);
			}
		}
		assert.deepEqual(b.errors, []);
	},
);
