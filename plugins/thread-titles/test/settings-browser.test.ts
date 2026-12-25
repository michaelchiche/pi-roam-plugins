import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	openPage,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

it("shows the English session title controls and saves the mode", { skip: BROWSER_SKIP }, async (t) => {
	const fixture = await mkdtemp(join(tmpdir(), "satochiche-titles-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	await cp(join(import.meta.dirname, ".."), fixture, {
		recursive: true,
		filter: (path) => !path.endsWith("/node_modules"),
	});
	const page = await openPage(
		{
			plugins: [fixture],
			shipped: [TEST_MODEL_PROVIDER],
			as: async (server, ctx) => {
				const workspace = await server.host.root(async (call) => (await call.get(Things, {})).pi({}, call), ctx);
				return person(server, { name: "Alex", in: [workspace], role: "admin" }, ctx);
			},
			viewport: { width: 1280, height: 900, phone: false },
		},
		context,
	);
	t.after(() => page.close(context));
	const { browser: b, server, as: by } = page;
	const workspace = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	await testModelProvider(server, { workspace, by, name: "Example" }, context);
	await b.call("Page.addScriptToEvaluateOnNewDocument", {
		source: `Object.defineProperty(navigator, 'languages', {get: () => ['en-US', 'en']})`,
	});
	await page.open("/?app=pi.coding.app&modal=pi.chrome.me/thread-titles");
	const settings = `[data-testid="global-title-settings"]`;
	await b.wait(`document.querySelector('${settings} #global-title-maxlength')`);
	await b.wait(
		`document.querySelector('${settings} #global-title-model option:nth-child(3), ${settings} [role="alert"]')`,
	);
	assert.equal(await b.text(`${settings} [role="alert"]`), "");
	assert.match(await b.text(settings), /Rename automatically/);
	assert.match(await b.text(settings), /Reasoning effort/);
	assert.match(await b.text(settings), /models available/);
	if (process.env.PI_ROAM_SHOTS) {
		await b.evaluate(
			`document.fonts.ready.then(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished.catch(() => {}))))`,
		);
		await b.screenshot(join(process.env.PI_ROAM_SHOTS, "settings.png"));
	}
	await b.click(`${settings} button[aria-pressed="false"]`);
	await b.wait(`document.querySelector('${settings} output')?.textContent === 'Settings saved.'`);
	assert.equal(await b.text(`${settings} button[aria-pressed="true"]`), "Off");
});
