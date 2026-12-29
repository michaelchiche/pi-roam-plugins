import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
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

it("indexes the full session and jumps without touching the draft", { skip: BROWSER_SKIP }, async (t) => {
	const fixture = await mkdtemp(join(tmpdir(), "minimap-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	await cp(join(import.meta.dirname, ".."), fixture, {
		recursive: true,
		filter: (path) => !path.endsWith("/node_modules") && !path.endsWith("/.git"),
	});
	const page = await openPage(
		{
			plugins: [fixture],
			shipped: [TEST_MODEL_PROVIDER],
			as: owner,
			viewport: DESKTOP,
			colorScheme: "dark",
		},
		context,
	);
	const { browser: b, server, as: by } = page;
	try {
		const workspace = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(
			server,
			{
				workspace,
				by,
				script: [
					...Array(3).fill(
						"## Planning a day hike\n\nAllow time for a lunch break near the lake. Take the eastern path to avoid the steep descent.\n\n".repeat(
							6,
						),
					),
					"One more footpath.\n\nA turn near the lake.\n\nStay on the path.",
				],
			},
			context,
		);
		const makeSession = (name: string) => {
			return server.host.root(async (ctx) => {
				const created = await makeWorkspace(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{
						workspace,
						name,
						by: { kind: "person", person: by.person },
						input: {
							shared: false,
							nameFromFirstMessage: false,
							model: { provider, model: ids.model("faux-1"), thinking: "medium" },
						},
					},
					ctx,
				);
				return created.workspace;
			}, context);
		};
		const session = await makeSession("Hiking guide");
		const url = `/w/${workspace}/${session}?app=pi.coding.app`;
		await page.open(url);
		const prompts = [
			"Which path leads to the lake?",
			"Where should we stop for lunch?",
			"Can we return by a different path?",
		];
		const map = "[data-conversation-minimap]";
		const tick = "[data-minimap-entry]";
		const scroller = "[data-transcript-scroller]";
		const slot = `Object.keys(localStorage).find(key => key.includes(":satochiche.conversation-minimap.index:") && key.includes("${session}"))`;
		const cached = `JSON.parse(localStorage.getItem(${slot}))?.value`;
		for (const [i, prompt] of prompts.entries()) {
			await b.type("[data-message]", prompt);
			await b.click("[data-composer-send]");
			await b.wait(`document.querySelectorAll('[data-transcript-answer-foot]').length === ${i + 1}`);
			if (!i) assert.equal(await b.text(map), "");
		}
		await b.type("[data-message]", "Keep this draft");
		await b.wait(`document.querySelectorAll('${tick}').length === 3 && (${cached})?.marks.length === 3`);
		assert.deepEqual(await b.evaluate(`(${cached}).marks.map(mark => mark.text)`), prompts);
		const prefix = await b.evaluate<string>(`localStorage.getItem(${slot})`);
		assert.doesNotMatch(prefix, /draft|eastern path|tool|model/i);
		assert.deepEqual(
			await b.evaluate(`Array.from(document.querySelectorAll('${tick}'), el=>el.dataset.preview)`),
			prompts,
		);
		assert.equal(await b.evaluate(`document.querySelector('${tick}[aria-current]')?.dataset.preview`), prompts[2]);
		// Capture the same reader position with the overlay hidden and then previewing a message.
		await b.evaluate(`document.querySelector('${map}').style.visibility = 'hidden'`);
		await b.screenshot(join(SHOTS, "minimap-hidden.png"));
		await b.evaluate(`document.querySelector('${map}').style.removeProperty('visibility')`);
		const first = await b.box(tick);
		assert.equal(first.x, (await b.box(scroller)).x);
		assert.ok(first.width >= 32);
		assert.equal(first.height, 10);
		assert.deepEqual(
			await b.evaluate(
				`Array.from(document.querySelectorAll('${tick}'), el => getComputedStyle(el, '::after').height)`,
			),
			["1px", "1px", "2px"],
		);
		await b.call("Input.dispatchMouseEvent", {
			type: "mouseMoved",
			x: first.x + first.width / 2,
			y: first.y + first.height / 2,
		});
		await b.wait(`document.querySelector('${map}').textContent.includes('Which path')`);
		assert.match(await b.text(map), /1 \/ 3/);
		await b.screenshot(join(SHOTS, "minimap.png"));
		await b.click(tick);
		assert.ok(await b.evaluate(`document.querySelector('${scroller}').scrollTop < 90`));
		await b.wait(`document.querySelector('${tick}[aria-current]')?.dataset.preview.startsWith('Which path')`);
		await b.evaluate(`document.querySelector('${tick}').focus()`);
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "ArrowDown",
			code: "ArrowDown",
			windowsVirtualKeyCode: 40,
		});
		assert.equal(await b.evaluate(`document.activeElement.dataset.preview`), prompts[1]);
		await b.enter();
		await b.wait(`document.querySelector('${tick}[aria-current]')?.dataset.preview.startsWith('Where should')`);
		assert.equal(await b.text("[data-message]"), "Keep this draft");
		await b.evaluate(
			`Object.defineProperty(navigator,'languages',{configurable:true,value:['fr']});window.dispatchEvent(new Event('languagechange'))`,
		);
		await b.wait(`document.querySelector('${map}')?.ariaLabel === 'Tes messages'`);
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "ArrowDown",
			code: "ArrowDown",
			windowsVirtualKeyCode: 40,
		});
		await b.click("[data-message]");
		await b.evaluate(`document.execCommand('selectAll'); document.execCommand('delete')`);
		for (let i = 0; i < 52; i++) {
			await b.type("[data-message]", `Check ${i}`);
			await b.click("[data-composer-send]");
			await b.wait(
				`document.querySelectorAll('${tick}').length === ${4 + i} && !document.querySelector('[data-composer-stop]')`,
			);
		}
		await b.evaluate(`document.querySelector('[data-transcript-to-end] button').click()`);
		await b.wait(`document.querySelector('${scroller}').hasAttribute('data-follows-end')`);
		const complete = `document.querySelectorAll('${tick}').length === 55 && (${cached})?.marks.length === 55`;
		await b.wait(complete);
		// Cold start: no old rows on the page and no existing index. No click or scroll required.
		await b.evaluate(`localStorage.removeItem(${slot})`);
		await b.reload();
		await b.wait(complete);
		assert.equal(await b.evaluate(`document.querySelector('[data-minimap-earlier]')`), null);
		assert.equal(await b.evaluate(`document.querySelector('${tick}').tagName`), "A");
		assert.deepEqual(await b.evaluate(`(${cached}).marks.map(mark => mark.text)`), [
			...prompts,
			...Array.from({ length: 52 }, (_, i) => {
				return `Check ${i}`;
			}),
		]);

		// A second session uses the same conversation number but never inherits the first rail.
		const other = await makeSession("Packing list");
		await page.open(`/w/${workspace}/${other}?app=pi.coding.app`);
		await b.type("[data-message]", "Which boots?");
		await b.click("[data-composer-send]");
		await b.wait(`document.querySelector('[data-transcript-answer-foot]')`);
		assert.equal(await b.evaluate(`document.querySelectorAll('${tick}').length`), 0);
		assert.equal(await b.evaluate(`(${cached}).marks.length`), 55);

		// Watch the first render: an interrupted scan reuses its saved prefix while catching up,
		// whereas a warm visit has all 55 marks immediately, without a new history request.
		await b.call("Page.addScriptToEvaluateOnNewDocument", {
			source: `const probe = new MutationObserver(() => {
				const rail = document.querySelector('${map} [role="toolbar"]');
				if (rail) {
					const marks = rail.querySelectorAll('${tick}');
					window.firstRail = [marks[0]?.dataset.preview, rail.ariaBusy, marks.length];
					probe.disconnect();
				}
			}); probe.observe(document, { childList: true, subtree: true });`,
		});
		await b.evaluate(`localStorage.setItem(${slot}, ${JSON.stringify(prefix)})`);
		await page.open(url);
		await b.wait(complete);
		assert.deepEqual(await b.evaluate("window.firstRail.slice(0, 2)"), [prompts[0], "true"]);
		await b.reload();
		await b.wait(complete);
		assert.deepEqual(await b.evaluate("window.firstRail"), [prompts[0], "false", 55]);
		assert.equal(await b.evaluate(`document.querySelector('${tick}').tagName`), "A");
		// The marks exist before the transcript has finished restoring its scroll position.
		// Enter the rail before scrolling it, as a reader would, so auto-follow yields to the pointer.
		const latest = `${tick}[aria-current][data-preview="Check 51"]`;
		await b.settled(latest);
		const last = await b.box(latest);
		await b.call("Input.dispatchMouseEvent", {
			type: "mouseMoved",
			x: last.x + last.width / 2,
			y: last.y + last.height / 2,
		});
		await b.evaluate(`document.querySelector('${tick}').scrollIntoView({block:'nearest'})`);
		await b.settled(tick);
		await b.click(tick);
		await b.wait(`document.querySelector('[data-row-key][data-reveal-entry]')?.textContent.includes('Which path')`);
		await b.wait(`document.querySelector('${tick}[aria-current]')?.dataset.preview.startsWith('Which path')`);
		await b.settled(`${tick}[aria-current]`);
		await b.screenshot(join(SHOTS, "minimap-history.png"));
		await b.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 200, y: 90 });
		await b.size(PHONE);
		await b.wait(`document.querySelector('${tick}')?.getBoundingClientRect().width > 0`);
		await b.wait(`document.querySelector('${tick}[aria-current]')?.getBoundingClientRect().width > 0`);
		const target = `${tick}[data-preview="Check 45"]`;
		await b.wait(`document.querySelector('${target}')`);
		await b.evaluate(`document.querySelector('${target}').scrollIntoView({block:'nearest'})`);
		const box = await b.box(target);
		assert.equal(box.x, (await b.box(scroller)).x);
		assert.ok(box.width >= 24 && box.height >= 30);
		assert.ok(box.x + box.width <= (await b.box("[data-transcript-markdown]")).x);
		await b.call("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
		});
		await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		await b.wait(`document.querySelector('${target}[aria-current]')`);
		await b.screenshot(join(SHOTS, "minimap-phone.png"));
	} finally {
		await page.close(context);
	}
});
