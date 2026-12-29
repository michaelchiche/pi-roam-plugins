import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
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

it("selects and resets a conversation profile on desktop and phone", { skip: BROWSER_SKIP }, async (t) => {
	const fixture = await pluginFixture(t);
	// Substitute only the test provider's catalog labels in the isolated copy. No sign-in or model call.
	for (const [file, from, to] of [
		["own.ts", "gpt-6.3-astra", "faux-thinking"],
		["web.tsx", "OpenAI Codex", "Faux"],
	] as const) {
		const path = join(fixture, file);
		await writeFile(path, (await readFile(path, "utf8")).replace(from, to));
	}
	const page = await openPage(
		{ plugins: [fixture], shipped: [TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP },
		ctx,
	);
	t.after(() => page.close(ctx));
	const { server, browser: b, as: by } = page;
	const workspace = await server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
	const provider = await testModelProvider(server, { workspace, by, script: ["ok"] }, ctx);
	async function session(name: string, model: string) {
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
							input: { model: { provider, model: ids.model(model), thinking: "medium" } },
						},
						c,
					)
				).workspace,
			ctx,
		);
		return `/w/${workspace}/${id}?app=pi.coding.app`;
	}
	const path = await session("Astra", "faux-thinking");
	await page.open(path);
	const french = async () => {
		await b.evaluate(
			`Object.defineProperty(navigator, 'languages', { configurable: true, value: ['fr-FR'] }); window.dispatchEvent(new Event('languagechange'))`,
		);
		await b.wait(`document.querySelector('[data-astra]')?.getAttribute('aria-label')?.includes('Réglages Astra')`);
	};
	const field = (key: string) => `document.querySelector('[data-astra-field="${key}"]')`;
	// Warnings change the height. Let the popover re-anchor before clicking its next field.
	const reanchor = async () => {
		await b.evaluate(
			`new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))`,
		);
	};
	const pick = async (key: string, value: string) => {
		await reanchor();
		await b.click(`[data-astra-field="${key}"]`);
		// A synthetic change event bypasses the composer's preventDefault on mousedown.
		assert.equal(await b.evaluate(`${field(key)}.matches(":open")`), true, `open ${key}`);
		await b.escape();
		assert.equal(await b.evaluate(`document.activeElement===${field(key)}`), true, `focus ${key}`);
		const steps = await b.evaluate<number>(
			`Array.from(${field(key)}.options).findIndex(o=>o.value===${JSON.stringify(value)})-${field(key)}.selectedIndex`,
		);
		assert.notEqual(steps, 0);
		const down = steps > 0;
		for (let i = 0; i < Math.abs(steps); i++)
			for (const type of ["keyDown", "keyUp"])
				await b.call("Input.dispatchKeyEvent", {
					type,
					key: down ? "ArrowDown" : "ArrowUp",
					code: down ? "ArrowDown" : "ArrowUp",
					windowsVirtualKeyCode: down ? 40 : 38,
				});
		assert.equal(await b.evaluate(`${field(key)}.value`), value);
	};
	await b.settled("[data-astra]");
	await french();
	await b.click("[data-astra]");
	await b.settled("[data-astra-popup]");
	assert.equal(await b.evaluate(`${field("speed")}.value`), "standard");
	await pick("speed", "fast");
	await pick("mode", "ultra");
	await pick("detail", "medium");
	await pick("summary", "detailed");
	await b.wait(`document.querySelector('[data-astra-options]').innerText.includes('Max')`);
	await b.settled("[data-astra-popup]");
	await b.screenshot(join(SHOTS, "astra-desktop.png"));
	await reanchor();
	await b.click("[data-astra-apply]");
	await b.wait(
		`document.querySelector('[data-astra]').innerText.includes('Fast') && !document.querySelector('[data-astra-options]')`,
	);
	await page.open(await session("Other", "faux-1"));
	await b.wait(`document.querySelector('[data-composer-footer]')?.innerText.includes('faux-1')`);
	assert.equal(await b.evaluate(`!!document.querySelector('[data-astra]')`), false);
	await b.size(PHONE);
	await page.open(path);
	await b.wait(`document.querySelector('[data-astra]')?.innerText.includes('Ultra')`);
	await french();
	await b.click("[data-astra]");
	await b.settled("[data-astra-popup]");
	assert.equal(await b.evaluate(`${field("detail")}.value`), "medium");
	assert.equal(await b.evaluate(`${field("summary")}.value`), "detailed");
	await pick("speed", "standard");
	await pick("speed", "fast");
	await pick("mode", "persistent");
	await pick("detail", "low");
	await pick("summary", "auto");
	await b.wait(`document.querySelector('[data-astra-options]').innerText.includes('24')`);
	await b.settled("[data-astra-popup]");
	await b.screenshot(join(SHOTS, "astra-phone.png"));
	assert.equal(
		await b.evaluate(
			`(()=>{const el=document.querySelector('[data-astra-options]');const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&el.scrollWidth<=el.clientWidth})()`,
		),
		true,
	);
	await b.click("[data-astra-reset]");
	await b.wait(`${field("speed")}.value==="standard"`);
	await b.settled("[data-astra-popup]");
	await reanchor();
	await b.click("[data-astra-apply]");
	await b.wait(
		`document.querySelector('[data-astra]').innerText.includes('Astra') && !document.querySelector('[data-astra-options]')`,
	);
});
