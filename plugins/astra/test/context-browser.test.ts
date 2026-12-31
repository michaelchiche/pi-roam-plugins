import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { ConversationChoice, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, ids, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { contextFixture } from "./context-fixture.ts";

it(
	"applies Astra's window to the native picker in one chat or before its first turn",
	{ skip: BROWSER_SKIP, timeout: 90000 },
	async (t) => {
		const { page, workspace, short, long } = await contextFixture(t);
		const { browser: b, server } = page;
		const start = async () => {
			await page.open(`/w/${workspace}?app=pi.coding.app`);
			await b.click("[data-coding-start-composer] [data-providers-model-trigger]");
			await b.settled("[data-providers-models]");
			await b.click(`[data-providers-group="${short}"] [data-providers-model="faux-thinking"]`);
			await b.settled("[data-astra]");
			await b.click("[data-providers-thinking]");
			await b.settled("[data-providers-levels]");
			await b.click('[data-providers-level="high"]');
			await b.wait(`document.querySelector('[data-providers-thinking]')?.innerText === 'high'`);
		};
		const send = async (prompt: string, reply: string) => {
			await b.type("[data-message]", prompt);
			await b.enter();
			await b.wait(`document.body.innerText.includes(${JSON.stringify(reply)})`);
		};
		const path = () => b.evaluate<string>("location.pathname + location.search");
		const native = async (provider: typeof short) => {
			const size = provider === short ? "272K" : "872K";
			await b.wait(
				`document.querySelector('[data-figure="context"] [data-figure-value]')?.textContent.endsWith('/${size}')`,
			);
			const session = ids.session(await b.evaluate<string>("location.pathname.split('/')[3]"));
			const target = { session, conversation: ROOT_MAIN };
			const model = await server.host.root(async (c) => (await c.get(ConversationChoice, target)).model.value, ctx);
			assert.deepEqual(model, { provider, model: "faux-thinking", thinking: "high" });
		};
		const selected = async (field: string, value: string) => {
			assert.equal(
				await b.evaluate(`document.querySelector('[data-astra-field="${field}"]:checked')?.value`),
				value,
				field,
			);
		};
		const menu = async (window: string) => {
			await b.click("[data-astra]");
			await b.settled("[data-astra-popup]");
			await selected("context", window);
		};
		const radio = async (field: string, value: string) => {
			await b.click(`[data-astra-field="${field}"][value="${value}"]`);
			await selected(field, value);
			// Changing the note can move the popup after the radio has been checked.
			await b.evaluate(
				`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))`,
			);
			await b.settled("[data-astra-popup]");
		};
		const closed = `!document.querySelector('[data-astra-popup]')`;
		const apply = async () => {
			await b.click("[data-astra-apply]");
			await b.wait(closed);
		};

		await start();
		await send("First question", "Short reply: 272000");
		const first = await path();
		await native(short);
		await menu("272000");
		await radio("context", "872000");
		await radio("speed", "fast");
		await native(short);
		await b.escape();
		await b.wait(closed);
		await menu("272000");
		await selected("speed", "standard");
		await radio("context", "872000");
		await radio("speed", "fast");
		await radio("mode", "ultra");
		await b.screenshot(join(SHOTS, "astra-context-desktop.png"));
		await apply();
		await native(long);
		await send("Continue", "Long reply: 872000");

		// A second chat starts on Short. Switch it before there is a session to edit.
		await start();
		await menu("272000");
		await radio("context", "872000");
		await radio("speed", "fast");
		assert.match(await b.text("[data-providers-model-trigger]"), /Short/);
		await apply();
		await b.settled("[data-coding-start-composer] [data-astra]");
		assert.match(await b.text("[data-providers-model-trigger]"), /Long/);
		await b.screenshot(join(SHOTS, "astra-context-start.png"));
		await send("New question", "Long reply: 872000");
		const second = await path();
		assert.notEqual(first, second);
		await native(long);

		// Reload both chats. Switching one back must leave the other alone.
		await b.size(PHONE);
		await page.open(first);
		await native(long);
		await menu("872000");
		await selected("speed", "fast");
		await selected("mode", "ultra");
		await b.screenshot(join(SHOTS, "astra-context-phone.png"));
		await radio("context", "272000");
		await apply();
		await native(short);
		await b.wait(`document.querySelector('[data-astra]')?.innerText.includes('Fast · Ultra (Max)')`);
		await page.open(second);
		await native(long);
		await menu("872000");
		await selected("speed", "fast");
		await selected("mode", "normal");
		await b.escape();
		await b.wait(closed);
		await b.size(DESKTOP);
		await send("Oversize", "Long reply: 872000");
		await b.wait(
			`/3[0-9][0-9]K/.test(document.querySelector('[data-figure="context"] [data-figure-value]')?.textContent)`,
		);
		await menu("872000");
		await radio("context", "272000");
		await b.click("[data-astra-apply]");
		await b.wait(`document.querySelector('[data-astra-options] [role="alert"]')?.innerText.includes('/compact')`);
		await native(long);
	},
);
