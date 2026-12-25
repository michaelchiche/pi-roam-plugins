import assert from "node:assert/strict";
import { copyFile, cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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

import { codeDiffPlugin } from "../plugin.ts";

const answer = [
	"In `src/instrumentation.ts:34`:",
	"```diff\n@@ -34,4 +34,5 @@\n  log.error(error, {\n-   request,\n-   context,\n+   request: { method: request.method },\n+   next: context,\n+   key: 'request_error',\n  });\n```",
	"**Before:**",
	'```json\n{\n  "key": "example.rsc.request_error",\n  "method": "GET",\n  "context": {}\n}\n```',
	"**After:**",
	'```json\n{\n  "key": "example.rsc.request_error",\n  "method": "POST",\n  "next": {\n    "routeType": "render"\n  }\n}\n```',
	"```ts\nconst x = 1;\n```",
	"```json\n{}\n```",
	"```d2\nA -> B\n```",
].join("\n\n");
async function setup(t: TestContext) {
	const root = join(import.meta.dirname, "..", "..", "visualizations");
	const extra = await mkdtemp(join(tmpdir(), "diff-test-"));
	t.after(() => rm(extra, { recursive: true, force: true }));
	const cwd = join(import.meta.dirname, "..");
	for (const name of await readdir(cwd))
		if (/\.(ts|tsx|css|json)$/.test(name)) await copyFile(join(cwd, name), join(extra, name));
	await cp(join(cwd, "node_modules/@pierre/patches"), join(extra, "node_modules/@pierre/patches"), {
		recursive: true,
	});
	const fixture = await mkdtemp(join(tmpdir(), "satochiche-test-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	for (const name of await readdir(root))
		if (/\.(ts|tsx|css|json)$/.test(name)) await copyFile(join(root, name), join(fixture, name));

	const d2 = join(root, "..", "d2");
	const engine = await mkdtemp(join(tmpdir(), "diff-d2-"));
	t.after(() => rm(engine, { recursive: true, force: true }));
	for (const name of await readdir(d2))
		if (/\.(ts|tsx|css|json)$/.test(name)) await copyFile(join(d2, name), join(engine, name));
	for (const path of ["vendor", "node_modules/satochiche-visualizations", "node_modules/@kurkle/color"])
		await cp(join(d2, path), join(engine, path), { recursive: true, dereference: true });
	return openPage(
		{ plugins: [fixture, engine, extra, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "dark" },
		context,
	);
}

async function scriptedSession(page: Awaited<ReturnType<typeof setup>>, script: string[]) {
	const { server, as: by } = page;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(server, { workspace: pi, by, script }, context);
	const session = await server.host.root(async (ctx) => {
		const made = await makeWorkspace(
			await ctx.get(Things, {}),
			SessionWorkspace,
			{
				workspace: pi,
				name: "Request logging",
				by: { kind: "person", person: by.person },
				input: {
					shared: false,
					nameFromFirstMessage: false,
					model: { provider, model: ids.model("faux-1"), thinking: "medium" },
				},
			},
			ctx,
		);
		return made.workspace as SessionId;
	}, context);
	return { pi, session };
}

it("compares labeled blocks and a Git patch in a real conversation", { skip: BROWSER_SKIP }, async (t) => {
	const page = await setup(t);
	const { browser, server } = page;
	try {
		const { pi, session } = await scriptedSession(page, [answer]);
		await page.open(`/w/${pi}/${session}?view=pi.transcript.session`);
		const ask = (requestId: string) =>
			server.host.root(async (ctx) => {
				const control = await ctx.get(SessionControl, { session });
				await control.send(
					{
						conversation: ROOT_MAIN,
						author: { kind: "plugin", plugin: codeDiffPlugin.name, name: "Test" },
						requestId,
						text: "Compare these snippets.",
						whenBusy: "followUp",
					},
					ctx,
				);
			}, context);
		await ask("first");
		await browser.wait(`document.querySelector('[data-transcript-answer-foot]')`);

		const pair = "[data-satochiche-code=pair]";
		const diff = "[data-satochiche-code=diff]";
		await browser.wait(`document.querySelector('${pair}[data-view=split] [style*="color"]')`);
		await browser.wait(`document.querySelector('[data-satochiche-code=diff][data-view=split]')`);
		await browser.wait(`document.querySelectorAll('[data-satochiche-code=code]').length===2`);
		assert.ok(
			await browser.evaluate(
				`Array.from(document.querySelectorAll('[data-satochiche-paired]')).every(node=>!node.getClientRects().length)`,
			),
		);
		await browser.wait(`document.querySelector('[data-satochiche-visual="d2"] img')?.naturalWidth > 0`);
		await browser.evaluate(`document.querySelector('${diff}').scrollIntoView({block:'start'})`);
		assert.equal(await browser.text(`${diff} [data-diff-files]`), "src/instrumentation.ts");
		assert.equal(await browser.evaluate(`!!document.querySelector('${pair} [data-diff-files]')`), false);
		assert.equal(await browser.text(`${pair} button:nth-child(2)[aria-pressed]`), "Side by side");
		await browser.screenshot(join(SHOTS, "satochiche-diff-desktop.png"));
		assert.ok(await browser.evaluate(`!!document.querySelector('${pair}')`));
		assert.ok(await browser.evaluate(`!!document.querySelector('${diff}')`));
		assert.equal(await browser.evaluate(`document.querySelectorAll('[data-satochiche-code=code]').length`), 2);
		await browser.click(`${pair} button:nth-child(2)[aria-pressed]`);
		await browser.wait(`document.querySelector('${pair}[data-view=split]')`);
		await browser.click(`${pair} button:nth-child(3)[aria-pressed]`);
		await browser.wait(`document.querySelector('${pair}[data-view=source]')`);
		await browser.click(`${pair} button:nth-child(1)[aria-pressed]`);
		await browser.wait(`document.querySelector('${pair}[data-view=unified]')`);
		await browser.size(PHONE);
		await browser.wait(`document.querySelector('${diff}[data-view=unified]')`);
		await browser.evaluate(`document.querySelector('${diff}').scrollIntoView({block:'start'})`);
		await browser.evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
		await browser.screenshot(join(SHOTS, "satochiche-diff-mobile.png"));
		assert.equal(
			await browser.evaluate(
				`document.querySelector('${pair}').scrollWidth > document.querySelector('${pair}').clientWidth`,
			),
			false,
		);
	} finally {
		await page.close(context);
	}
});
