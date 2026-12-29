import assert from "node:assert/strict";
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

import { pluginFixture } from "./fixture.ts";

it(
	"archives via exact command using Enter or Send, not a mention or suggestion pick",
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
				script: ["Literal command received.", "Unexpected send"],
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

		const first = await session("Keyboard"),
			second = await session("Phone"),
			control = await session("Control");
		const field = "[data-message]";
		const ready = `!!document.querySelector('[data-archive-command="commandHint"]')`;
		const send = "[data-composer-send]";
		const waitEditor = () =>
			b.wait(`document.querySelector('[data-composer-footer]')?.textContent.includes('faux-1')`);
		await page.open(first.path);
		await waitEditor();
		await b.type(field, "How does /archive work?");
		await b.click(send);
		await b.wait(
			`document.body.innerText.includes('Literal command received.') && !document.querySelector('[data-composer-stop]')`,
		);
		await b.type(field, "/archive");
		await b.wait(ready);
		await b.screenshot(join(SHOTS, "archive-command.png"));
		await b.enter();
		await b.wait(`!document.querySelector('[data-archive-command]') && !location.pathname.includes('${first.id}')`);
		await b.size(PHONE);
		await page.open(second.path);
		await waitEditor();
		await b.type(field, "/arch");
		await b.wait(`document.querySelector('[data-suggestion="archive"]')`);
		await b.click('[data-suggestion="archive"]');
		await b.wait(ready);
		assert.ok(await b.evaluate(`location.pathname.includes('${second.id}')`));
		await b.screenshot(join(SHOTS, "archive-command-phone.png"));
		await b.click(send);
		await b.wait(`!document.querySelector('[data-archive-command]') && !location.pathname.includes('${second.id}')`);
		await b.size(DESKTOP);
		await page.open(control.path);
		await b.wait(`document.querySelectorAll('[data-coding-item-of="session"]').length === 1`);
		await b.click("[data-coding-archive-fold]");
		await b.wait(`document.querySelectorAll('[data-coding-archived-row]').length===2`);
		assert.deepEqual(
			await b.evaluate(
				`Array.from(document.querySelectorAll('[data-coding-archived-row]'), el=>el.dataset.codingArchivedRow).sort()`,
			),
			[first.id, second.id].sort(),
		);
		// Restore both. The command should not become a message, a second answer or a saved draft.
		for (const row of [first, second]) {
			const line = `[data-coding-restore-line="${row.id}"]`;
			if (!(await b.evaluate(`!!document.querySelector('${line}')`))) await b.click("[data-coding-archive-fold]");
			await b.click(line);
			await b.wait(`location.pathname.includes('${row.id}')`);
			await waitEditor();
			await b.wait(`document.querySelector('[data-message][data-empty]')`);
			if (row === first) await b.wait(`document.body.innerText.includes('Literal command received.')`);
			assert.equal(
				await b.evaluate(`document.querySelectorAll('[data-transcript-answer="final"]').length`),
				row === first ? 1 : 0,
			);
			assert.equal(await b.evaluate(`!!document.querySelector('[data-archive-command]')`), false);
		}
		assert.deepEqual(b.errors, []);
		assert.deepEqual(server.errors, []);
	},
);
