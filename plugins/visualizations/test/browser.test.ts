import assert from "node:assert/strict";
import { copyFile, cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, Workspace } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
import { visualizationsPlugin } from "../plugin.ts";

const shortBar =
	'{"type":"bar","x":"Stage","y":"Duration (s)","data":[{"Stage":"Build","Duration (s)":4},{"Stage":"Test","Duration (s)":12},{"Stage":"Deploy","Duration (s)":7}]}';
const answer = [
	"The **release pipeline** has three stages.",
	"```d2\ndirection: right\nBuild -> Test -> Deploy\n```",
	"The test stage takes the longest in this example (fictional data).",
	`\`\`\`flint\n${shortBar}\n\`\`\``,
	"The pipeline version is set in TypeScript:",
	"```ts\nconst version = 1;\n```",
].join("\n\n");

const recovery = [
	"Two invalid blocks followed by a valid diagram.",
	"```d2\nInvalid: {\n```",
	'```flint\n{"data":{"url":"https://example.invalid/data.json"}}\n```',
	"```d2\ndirection: down\nJira -> Code\nJira -> Interface\nCode -> Review\nInterface -> Review\nReview -> Deploy\n```",
].join("\n\n");

const packages = {
	visualizations: [],
	d2: ["satochiche-visualizations", "@kurkle/color"],
	flint: [
		"satochiche-visualizations",
		"chart.js",
		"@kurkle/color",
		"flint-chart/package.json",
		"flint-chart/dist/chartjs",
	],
	annotations: ["satochiche-visualizations"],
};
async function setup(
	t: TestContext,
	enabled: (keyof typeof packages)[] = ["visualizations", "d2", "flint", "annotations"],
	gallery = false,
) {
	const plugins: string[] = [];
	for (const plugin of enabled) {
		const root = join(import.meta.dirname, "..", "..", plugin);
		const fixture = await mkdtemp(join(tmpdir(), `satochiche-${plugin}-`));
		t.after(() => rm(fixture, { recursive: true, force: true }));
		for (const name of await readdir(root))
			if (/\.(ts|tsx|css|json)$/.test(name)) await copyFile(join(root, name), join(fixture, name));
		if (gallery && plugin === "annotations")
			await copyFile(join(import.meta.dirname, "gallery-worker.ts"), join(fixture, "worker.ts"));
		if (plugin === "d2") await cp(join(root, "vendor"), join(fixture, "vendor"), { recursive: true });
		// Only the plugin's own runtime dependencies, not a parent node_modules or another renderer.
		for (const pkg of packages[plugin])
			await cp(join(root, "node_modules", pkg), join(fixture, "node_modules", pkg), {
				recursive: true,
				dereference: true,
			});
		plugins.push(fixture);
	}
	return openPage(
		{ plugins: [...plugins, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "dark" },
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
				name: "Release pipeline",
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

it(
	"draws real D2 and Flint blocks in a Roam answer, keeps native code and survives reload",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const page = await setup(t, ["visualizations", "d2", "flint"]);
		const { browser, server } = page;
		try {
			const { pi, session } = await scriptedSession(page, [answer, recovery]);
			await page.open(`/w/${pi}/${session}?view=pi.transcript.session`);
			const ask = (requestId: string) =>
				server.host.root(async (ctx) => {
					const control = await ctx.get(SessionControl, { session });
					await control.send(
						{
							conversation: ROOT_MAIN,
							author: { kind: "plugin", plugin: visualizationsPlugin.name, name: "Test" },
							requestId,
							text: "Show the release pipeline and the time spent at each stage.",
							whenBusy: "followUp",
						},
						ctx,
					);
				}, context);
			await ask("first");
			const ready = `document.querySelector('[data-status="image"] img')?.naturalWidth>0 && document.querySelector('[data-status="chart"] canvas')?.width>100`;
			await browser.wait(`document.querySelector('[data-transcript-answer-foot]')`);
			assert.ok(
				await browser.evaluate(`!!document.querySelector('[data-satochiche-visual]')`),
				"No visual portal in the answer",
			);
			await browser.wait(`(${ready}) || document.querySelector('[data-satochiche-visual][data-status="error"]')`);
			assert.ok(await browser.evaluate(ready), await browser.text('article[data-transcript-answer="final"]'));
			await browser.evaluate(
				`document.querySelector("[data-transcript-answer=final]").scrollIntoView({block:"start"})`,
			);
			assert.equal(await browser.evaluate(`!!document.querySelector('[data-annotate]')`), false);
			assert.equal(await browser.text('[data-satochiche-visual="flint"] summary'), "Show data · 3");
			assert.equal(await browser.evaluate(`document.querySelector('[data-status="image"] img').alt`), "D2 diagram");
			await browser.screenshot(join(SHOTS, "satochiche-viz-dark.png"));
			assert.ok(
				await browser.evaluate(
					`(()=>{const c=document.querySelector('[data-satochiche-visual] canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(value=>value!==0)})()`,
				),
			);
			assert.equal(
				await browser.evaluate(
					`Array.from(document.querySelectorAll('pre code')).filter(e=>e.getBoundingClientRect().width>0).map(e=>e.textContent).join('')`,
				),
				"const version = 1;",
			);
			// The transcript can re-anchor a few frames after the source expands or folds.
			// settled() checks occlusion and opacity, not a moving hit target between mouse-down and mouse-up.
			const clickStable = async (selector: string) => {
				await browser.evaluate(`(async () => {
					const target = document.querySelector(${JSON.stringify(selector)});
					target.scrollIntoView({block: "center", behavior: "instant"});
					let y = target.getBoundingClientRect().y;
					for (let stable = 0; stable < 4;) {
						await new Promise(requestAnimationFrame);
						const next = target.getBoundingClientRect().y;
						stable = next === y ? stable + 1 : 0;
						y = next;
					}
				})()`);
				await browser.settled(selector);
				await browser.click(selector);
			};
			await clickStable('[data-satochiche-visual="d2"] button[aria-expanded]');
			await browser.wait(`document.querySelector('pre code').getBoundingClientRect().width>0`);
			// Expanding the native snippet moves the transcript. Use the focused button rather
			// than racing the scroll anchoring with a second pointer click.
			assert.equal(await browser.evaluate(`document.activeElement?.getAttribute("aria-expanded")`), "true");
			await browser.enter();
			await browser.wait(`document.querySelector('[data-satochiche-visual="d2"][data-preview]')`);
			await clickStable('[data-satochiche-visual="d2"] button[aria-haspopup]');
			await browser.wait(`document.querySelector('[data-satochiche-visual="d2"] dialog[open]')`);
			await browser.screenshot(join(SHOTS, "satochiche-viz-zoom.png"));
			await browser.escape();
			await browser.wait(`!document.querySelector('[data-satochiche-visual] dialog[open]')`);
			await clickStable('[data-satochiche-visual="flint"] summary');
			await browser.wait(`document.querySelector('[data-satochiche-visual] details[open] tbody tr')`);
			assert.equal(
				await browser.evaluate(
					`document.querySelectorAll('[data-satochiche-visual] details[open] tbody tr').length`,
				),
				3,
			);
			await browser.size(PHONE);
			await browser.colorScheme("light");
			await browser.reload();
			await browser.wait(ready);
			await browser.evaluate(
				`document.querySelector("[data-transcript-answer=final]").scrollIntoView({block:"start"})`,
			);
			await browser.evaluate(`new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))`);
			await browser.evaluate(
				`document.querySelector('[data-satochiche-visual="d2"]').scrollIntoView({block:"center"})`,
			);
			await browser.screenshot(join(SHOTS, "satochiche-viz-mobile.png"));
			assert.equal(await browser.evaluate(`document.querySelectorAll('[data-satochiche-visual]').length`), 2);
			assert.ok(
				await browser.evaluate(
					`Array.from(document.querySelectorAll('[data-satochiche-visual]')).every(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().width<=innerWidth)`,
				),
			);
			// Even after a malformed document the next block still renders, on a fresh worker.
			await ask("second");
			await browser.wait(
				`document.querySelectorAll('[data-satochiche-visual]').length===5 && !document.querySelector('[data-satochiche-visual][data-status="pending"]')`,
			);
			assert.deepEqual(
				await browser.evaluate(
					`Array.from(document.querySelectorAll('[data-satochiche-visual]'),v=>v.dataset.status)`,
				),
				["image", "chart", "error", "error", "image"],
			);
			assert.ok(
				await browser.evaluate(
					`Array.from(document.querySelectorAll('[data-satochiche-visual][data-status="error"]')).every(el=>el.parentElement.querySelector('code').getBoundingClientRect().width>0)`,
				),
			);
			assert.equal(
				await browser.evaluate(
					`performance.getEntriesByType('resource').filter(e=>e.name.startsWith("https://example.invalid/")).length`,
				),
				0,
			);
			await browser.evaluate(
				`document.querySelectorAll('[data-satochiche-visual]')[4].scrollIntoView({block:"center"})`,
			);
			await browser.screenshot(join(SHOTS, "satochiche-viz-recovery.png"));
			const broken = '[data-satochiche-visual="flint"][data-status="error"]';
			await browser.evaluate(`document.querySelector('${broken} button').click()`);
			await browser.wait(
				`document.querySelector('${broken} output')?.textContent.includes('Text is missing or too long')`,
			);
			assert.deepEqual(browser.errors, []);
		} catch (e) {
			console.log(browser.console.slice(-12));
			console.log((await browser.text("body")).slice(-980));
			await browser.screenshot(join(SHOTS, "satochiche-viz-failure.png"));
			throw e;
		} finally {
			await page.close(context);
		}
	},
);

it(
	"offers annotated drafts in the correct thread, never auto-sends, and includes the marked PNG",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const page = await setup(t);
		const { browser: b, server } = page;
		try {
			const source =
				'direction: right\nstart: "Review\\nthe diff" {style.fill: "#dbeafe"}\nstart -> Verify -> Merge';
			const text = answer.replace("direction: right\nBuild -> Test -> Deploy", source);
			const { pi, session } = await scriptedSession(page, [text, "Got it."]);
			const here = `/w/${pi}/${session}?app=pi.coding.app`;
			await page.open(here);
			await b.type("[data-message]", "Show me the review process.");
			await b.click("[data-composer-send]");
			const d2 = '[data-satochiche-visual="d2"]';
			const board = "[data-review] button:has(canvas)";
			const draft = `document.querySelector('[data-message]')?.innerText`;
			const mentions = `document.querySelectorAll('[data-message] [data-mention-type="pi.files.file"]').length`;
			const twoFrames = () =>
				b.evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
			const snap = async (name: string) => {
				await twoFrames();
				await b.screenshot(join(SHOTS, `annotation-${name}.png`));
			};
			const waitImage = async () => {
				await b.wait(
					`document.querySelector('${d2} img')?.naturalWidth>0 && document.querySelector('${d2} [data-annotate]') && document.querySelector('[data-composer-attach]')`,
				);
				await twoFrames();
			};
			await waitImage();
			// This goes through the actual browser worker (the separate D2 compile + render path).
			const svg = await b.evaluate<string>(
				`decodeURIComponent(document.querySelector('${d2} img').src.split(',')[1])`,
			);
			assert.match(svg, /<text [^>]*fill="#1E1E2E"[^>]*>[^<]*<tspan[^>]*>Review/);
			assert.match(svg, /fill="#dbeafe"/);
			assert.equal(await b.text(`${d2} button[aria-expanded]`), "Show code");
			await b.type("[data-message]", "My notes.");
			assert.equal(await b.evaluate(draft), "My notes.");
			await b.call("Input.dispatchKeyEvent", {
				type: "keyDown",
				key: "a",
				code: "KeyA",
				modifiers: 2,
				windowsVirtualKeyCode: 65,
			});
			await b.call("Input.dispatchKeyEvent", {
				type: "keyUp",
				key: "a",
				code: "KeyA",
				modifiers: 2,
				windowsVirtualKeyCode: 65,
			});
			await b.click(`${d2} button[aria-haspopup]`);
			await b.click(`${d2} dialog[open] [data-annotate]`);
			await b.wait(`document.querySelector('${board}')?.clientWidth>180`);
			assert.equal(await b.evaluate(`document.querySelector('[data-prepare]').disabled`), true);
			await b.click(board);
			await b.type('[data-note="1"]', "Increase the font size.");
			const box = await b.box(board);
			await b.drag('[data-pin="1"]', box.x + box.width * 0.23, box.y + box.height * 0.32);
			await b.click(board);
			await b.type('[data-note="2"]', "Change the color.");
			await b.click('[aria-label="Show pin 2"]');
			for (const type of ["keyDown", "keyUp"])
				await b.call("Input.dispatchKeyEvent", {
					type,
					key: "ArrowRight",
					code: "ArrowRight",
					windowsVirtualKeyCode: 39,
				});
			await snap("desktop");
			assert.equal(await b.evaluate(draft), "My notes.");
			await b.click("[data-review] fieldset button:first-child");
			await b.click("[data-prepare]");
			await b.wait(`${mentions}===1`);
			const value = await b.evaluate<string>(draft);
			assert.match(value, /^My notes\.\nD2 diagram/);
			assert.match(value, /1\. \((1|2)\d%, \d+%\) Increase the font size\./);
			assert.match(value, /2\. \(51%, 50%\) Change the color\./);
			assert.match(value, /d2-annotated\.png/);
			await snap("here");
			// The dialog survives rotation, cancellation and another click on a different kind of visual.
			await b.size(PHONE);
			await b.colorScheme("light");
			await b.reload();
			await waitImage();
			await b.click('[data-satochiche-visual="flint"] [data-annotate]');
			await b.wait(`document.querySelector('${board}')?.clientWidth>180`);
			await b.click(board);
			await b.type('[data-note="1"]', "Check the chart labels.");
			await snap("mobile");
			for (const [width, height] of [
				[320, 480],
				[665, 375],
			] as const) {
				await b.size({ ...PHONE, width, height });
				await snap(`small-${width}`);
				assert.ok(
					await b.evaluate(
						`document.querySelector('[data-prepare]').getBoundingClientRect().bottom<=innerHeight+1`,
					),
				);
			}
			await b.size(PHONE);
			await twoFrames();
			// A failed append leaves the comments in the dialog and never redirects them elsewhere.
			await b.evaluate(
				`(()=>{const el=document.querySelector('[data-composer-attach]');el.setAttribute('data-test-hidden-attach','');el.removeAttribute('data-composer-attach');})()`,
			);
			await b.click("[data-review] fieldset button:first-child");
			await b.click("[data-prepare]");
			await b.wait(`document.querySelector('[data-review] [role=alert]')`);
			assert.equal(await b.evaluate(draft), value);
			await snap("no-attach");
			await b.evaluate(
				`document.querySelector('[data-test-hidden-attach]').setAttribute('data-composer-attach','')`,
			);
			await b.escape();
			await b.click("[data-continue]");
			assert.equal(await b.evaluate(`document.querySelector('[data-note="1"]').value`), "Check the chart labels.");
			await b.click('[aria-label="Delete pin 1"]');
			await b.escape();
			await b.wait(`!document.querySelector('[data-review]')`);
			assert.equal(await b.evaluate(draft), value);
			// The separate thread gets only this image, its exact source and its own notes.
			await b.click(`${d2} [data-annotate]`);
			await b.wait(`document.querySelector('${board}')?.clientWidth>180`);
			await b.click(board);
			await b.type('[data-note="1"]', "Improve the contrast.");
			await b.click("[data-prepare]");
			await b.wait(
				`!location.pathname.endsWith('${session}') && !document.querySelector('[data-review]') && ${mentions}===2`,
			);
			const next = await b.evaluate<string>("location.pathname");
			assert.ok(next.startsWith(`/w/${pi}/`));
			const info = await server.host.root(
				async (ctx) => (await ctx.get(Workspace, { workspace: ids.workspace(next.split("/").at(-1)!) })).info.value,
				context,
			);
			assert.ok(info.present && info.private && info.parent === pi);
			await b.reload();
			await b.wait(`${mentions}===2`);
			const copied = await b.evaluate<string>(draft);
			assert.match(copied, /Improve the contrast\./);
			assert.match(copied, /d2-annotated\.png/);
			assert.match(copied, /diagram\.d2/);
			assert.doesNotMatch(copied, /My notes|Increase|Check the chart labels|Change the color/);
			assert.equal(
				await b.evaluate(`document.querySelectorAll('[data-transcript-user], [data-transcript-answer]').length`),
				0,
			);
			await snap("new");
			// Only this explicit test click sends anything; the provider is the isolated Pi fixture's faux-1.
			await b.click("[data-composer-send]");
			await b.wait(
				`document.querySelector('[data-transcript-answer="final"]') && !document.querySelector('[data-satochiche-visual][data-status=pending]')`,
			);
			await twoFrames();
			await b.click("[data-mention-look]");
			await b.wait(`document.querySelector('[data-files-viewer] [data-image-viewer-picture]')?.naturalWidth>0`);
			await b.click("[data-annotate-picture]");
			await b.wait(`document.querySelector('${board}')?.clientWidth>100`);
			assert.ok(
				await b.evaluate(
					`(()=>{const c=document.querySelector('[data-review] canvas'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return d.some((v,i)=>i%4===0&&v===69&&d[i+1]===49&&d[i+2]===175);})()`,
				),
				"the exported image contains the numbered purple pin",
			);
			await snap("picture");
			await b.escape();
			await b.wait(`!document.querySelector('[data-review]')`);
			await page.open(here);
			await waitImage();
			assert.equal(await b.evaluate(draft), value);
			assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`), 1);
			assert.deepEqual(b.errors, []);
		} catch (e) {
			console.log(b.console.slice(-6));
			await b.screenshot(join(SHOTS, "annotation-failure.png"));
			throw e;
		} finally {
			await page.close(context);
		}
	},
);

it(
	"annotates the current slide, not the first image from the gallery, on desktop and phone",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const page = await setup(t, ["annotations"], true);
		const { browser: b } = page;
		try {
			const { pi, session } = await scriptedSession(page, [callAnswer("gallery", {}), "Two sample images."]);
			const home = `/w/${pi}/${session}?app=pi.coding.app`;
			await page.open(home);
			await b.type("[data-message]", "Images");
			await b.click("[data-composer-send]");
			const run = "[data-transcript-activity],[data-transcript-step-row]";

			for (const mobile of [false, true]) {
				if (mobile) {
					await b.size(PHONE);
					await page.open(home);
				}
				await b.wait(
					`document.querySelector('[data-transcript-answer="final"]') && document.querySelector('[data-composer-attach]')`,
				);
				await b.click(run);
				const origin = mobile ? "[data-sheet-frame][data-open]" : '[data-coding-view="side:pi.transcript.steps"]';
				const cell = `${origin} [data-transcript-images] [data-image-grid-item]`;
				await b.click(`${origin} [data-transcript-step="gallery"] button`);
				await b.wait(`document.querySelectorAll('${origin} [data-transcript-image=loaded]').length===2`);
				await b.click(mobile ? `${cell}:nth-child(2)` : cell);
				if (!mobile) await b.click("[data-transcript-viewer] [data-direction=next]");
				await b.wait(`document.querySelector('[data-current] img[fetchpriority=high]')?.naturalWidth===215`);
				await b.click("[data-annotate-picture]");
				await b.wait(`document.querySelector('[data-review] canvas')?.clientWidth>0`);
				assert.equal(await b.evaluate(`document.querySelector('[data-review] canvas').width`), 215);
				if (!mobile) {
					await b.escape();
					await b.wait(`!document.querySelector('[data-review]')`);
				}
			}
			await b.type('[data-note="1"]', "A general comment.");
			await b.click("[data-review] fieldset button:first-child");
			await b.click("[data-prepare]");
			await b.wait(`document.querySelector('[data-message] [data-mention-type="pi.files.file"]')`);
			const value = await b.text("[data-message]");
			assert.match(value, /Image · Comment/);
			assert.match(value, /A general comment\./);
			assert.match(value, /image-annotated\.png/);
			assert.deepEqual(b.errors, []);
		} finally {
			await page.close(context);
		}
	},
);

for (const engine of ["d2", "flint"] as const) {
	it(`renders ${engine} alone and keeps other fences native`, { skip: BROWSER_SKIP }, async (t) => {
		const page = await setup(t, ["visualizations", engine]);
		const { browser: b } = page;
		try {
			const many = Array.from({ length: 150 }, (_, i) => ({ x: `Stage ${i}`, y: i }));
			const sample =
				engine === "flint"
					? answer.replace(shortBar, JSON.stringify({ type: "bar", x: "x", y: "y", data: many }))
					: answer;
			const { pi, session } = await scriptedSession(page, [sample]);
			await page.open(`/w/${pi}/${session}?app=pi.coding.app`);
			await b.type("[data-message]", "Show the preview.");
			await b.click("[data-composer-send]");
			await b.wait(`document.querySelector('[data-satochiche-visual="${engine}"][data-preview]')`);
			assert.equal(await b.evaluate(`document.querySelectorAll('[data-satochiche-visual]').length`), 1);
			const native = await b.evaluate<string[]>(
				`Array.from(document.querySelectorAll('pre code')).filter(el=>el.getClientRects().length).map(el=>el.textContent)`,
			);
			assert.equal(native.length, 2);
			assert.match(native[0], engine === "d2" ? /"type":"bar"/ : /Build -> Test/);
			assert.equal(native[1], "const version = 1;");
			if (engine === "flint") {
				assert.match(await b.text('[data-satochiche-visual="flint"] output'), /Partial chart.*of 150/);
				await b.screenshot(join(SHOTS, "flint-overflow.png"));
				await b.click('[data-satochiche-visual="flint"] summary');
				await b.wait(`document.querySelectorAll('[data-satochiche-visual="flint"] tbody tr').length === 150`);
			}
			assert.deepEqual(b.errors, []);
		} finally {
			await page.close(context);
		}
	});
}
