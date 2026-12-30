import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context, Request, type Static, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { type ChoiceInput, ChoiceRequest } from "../contract.ts";

// Two original raster previews, drawn in Chromium. No files or network requests.
function cover(night: boolean) {
	const canvas = document.createElement("canvas");
	canvas.width = 600;
	canvas.height = 400;
	const g = canvas.getContext("2d");
	if (!g) throw new Error("Canvas unavailable");
	g.fillStyle = night ? "#25456d" : "#ffce87";
	g.fillRect(0, 0, 600, 400);
	g.fillStyle = night ? "#e5f7fb" : "#ff684f";
	g.beginPath();
	g.arc(458, 149, 71, 0, 2 * Math.PI);
	g.fill();
	g.fillStyle = night ? "#6998ad" : "#c76148";
	g.fill(new Path2D("M0 217 L135 125 L270 213 L370 143 L600 248 V400 H0 Z"));
	g.fillStyle = night ? "#3e677f" : "#883c46";
	g.fill(new Path2D("M0 201 L249 278 L493 183 L600 221 V400 H0 Z"));
	g.fillStyle = night ? "#132e45" : "#36263f";
	g.fill(new Path2D("M0 255 Q228 333 600 257 V400 H0 Z"));
	g.fillStyle = "white";
	g.font = "bold 50px sans-serif";
	g.fillText("High Trails", 32, 364);
	return canvas.toDataURL();
}

async function openCard(t: TestContext, build: (day: string, night: string) => Static<typeof ChoiceInput>) {
	const folder = await mkdtemp(join(tmpdir(), "ask-browser-"));
	t.after(() => rm(folder, { recursive: true, force: true }));
	await cp(join(import.meta.dirname, ".."), folder, {
		recursive: true,
		filter: (path) => !path.endsWith("/node_modules") && !path.endsWith("/.git"),
	});
	const page = await openPage({ plugins: [folder], as: owner, viewport: DESKTOP }, context);
	t.after(() => page.close(context));
	const { browser: b, server, as: principal } = page;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	await page.open(`/w/${pi}?app=pi.coding.app`);
	const day = await b.evaluate<string>(`(${cover})(false)`);
	const night = await b.evaluate<string>(`(${cover})(true)`);
	const input = build(day, night);
	const by = { kind: "person", person: principal.person } as const;
	const { request } = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const { workspace } = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: pi, name: "Hiking guide", by, input: { shared: false, location: null } },
			ctx,
		);
		return things.raise(
			{
				workspace,
				by: { kind: "agent", session: sessionOf(workspace) },
				type: ChoiceRequest.name,
				input,
				why: input.context ?? "",
				to: [by.person],
			},
			ctx,
		);
	}, context);
	await b.click("[data-coding-inbox-entry]");
	await b.click("[data-coding-inbox-row]");
	const shot = async (name: string) => {
		await b.evaluate("document.fonts.ready.then(()=>true)");
		await b.wait(
			`!document.getAnimations().some(a=>a.playState==='running' && a.effect.getTiming().iterations!==Infinity)`,
		);
		await b.wait(`Array.from(document.querySelectorAll('img')).every(i=>i.complete && i.naturalWidth)`);
		await b.screenshot(join(SHOTS, `${name}.png`));
	};
	const read = () =>
		server.host.root(
			async (ctx) => {
				const card = await ctx.get(Request, { request });
				assert.ok(card.read);
				return card.read({}, ctx);
			},
			context,
			{ principal },
		);
	return { b, shot, read };
}

// Browser.click targets the centre of the label, not the small native input.
const pick = (label: string) => `form fieldset label:has(input[data-ask-option][value="${label}"])`;
const submit = 'form button[type="submit"]';

it("inspects previews without voting in the native Inbox on desktop and phone", { skip: BROWSER_SKIP }, async (t) => {
	const { b, shot, read } = await openCard(t, (day, night) => ({
		question: "Which cover should we use for High Trails?",
		options: [
			{
				label: "Sunrise",
				image: { src: day, alt: "Golden sky above red peaks" },
				recommendation: "The warm colors stand out at thumbnail size.",
			},
			{
				label: "Moonlight",
				image: { src: night, alt: "Full moon above blue peaks" },
				description: "Cool blues and a quieter mood.",
			},
		],
		context: "The cover will also appear in the trail directory.",
	}));
	const image = 'button[aria-label^="Enlarge preview: Sunrise"]';
	await b.settled(image);
	assert.match(await b.text("fieldset"), /Recommended/);
	await shot("choices");
	await b.click(image);
	await b.settled('dialog button[aria-label="Next image"]');
	assert.match(await b.text("dialog"), /The warm colors stand out at thumbnail size\./);
	await b.click('dialog button[aria-label="Next image"]');
	const moon = 'dialog img[alt="Full moon above blue peaks"]';
	await b.settled(moon);
	assert.match(await b.text("dialog"), /2 \/ 2/);
	await shot("gallery");
	const fitted = await b.box(moon);
	await b.click('dialog button[aria-label="Zoom in"]');
	assert.ok((await b.box(moon)).width > fitted.width);
	await b.click('dialog button[title="Sunrise"]');
	await b.settled('dialog img[alt="Golden sky above red peaks"]');
	assert.equal(await b.text("dialog output"), "100%");
	await b.escape();
	await b.wait(`!document.querySelector('dialog[open]')`);
	assert.ok(await b.evaluate(`document.activeElement.matches('${image}')`));
	await b.click('fieldset button[aria-haspopup="dialog"]:not(:has(img))');
	await b.settled('dialog[aria-label="Compare images"]');
	await shot("comparison");
	await b.escape();
	await b.colorScheme("dark");
	await b.size(PHONE);
	await b.settled(`[data-sheet-frame="drawer"] ${image}`);
	await shot("choices-phone");
	assert.ok(await b.evaluate(`!document.querySelector('form input:checked, [data-ask-note], form textarea')`));
	await b.click(pick("Sunrise"));
	assert.ok(
		await b.evaluate(`document.querySelector('input[data-ask-option][type=radio]:checked')?.value === 'Sunrise'`),
	);
	await b.click('[data-ask-note][aria-label="Add a note to: Sunrise"]');
	await b.type("form textarea", "Keep the title in white.");
	await shot("note-phone");
	assert.equal(await b.evaluate(`document.querySelectorAll('[data-coding-inbox-row]').length`), 1);
	assert.equal((await read()).outcome, null);
});

it("stacks five illustrated answers and reflows each example inside its own row", { skip: BROWSER_SKIP }, async (t) => {
	const { b, shot } = await openCard(t, (day, night) => ({
		question: "Which changes should we make to the trail guide?",
		multi: true,
		options: [
			...["Map", "Index", "Guide", "Checklist", "Summary"].map((section, index) => ({
				label: `Add a landscape cover to the ${section} section`,
				image: { src: index % 2 ? night : day, alt: `Illustration for ${section}` },
				description:
					"Keep the section number and the full trail name visible even when the guide is printed at half size.",
				...(index === 0 ? { recommendation: "The map is the most frequently opened section." } : {}),
			})),
			{
				label: "Filter out closed trails first",
				comparison: {
					kind: "code",
					before: "if (trail.open) show(trail);",
					after: "if (!trail.open) {\n  return;\n}\nshow(trail);",
				},
			},
			{
				label: "Switch the cover to a night scene",
				comparison: {
					kind: "image",
					before: { src: day, alt: "Golden sky" },
					after: { src: night, alt: "Moonlit sky" },
				},
			},
			{ label: "Use a large print edition" },
		],
	}));
	await b.settled('fieldset input[data-ask-option][type="checkbox"]');
	for (const viewport of [{ ...DESKTOP, width: 1854, height: 1100 }, DESKTOP, PHONE]) {
		await b.size(viewport);
		const wide = viewport.width > DESKTOP.width;
		await b.colorScheme(wide ? "dark" : "light");
		if (viewport.phone) await b.settled('[data-sheet-frame="drawer"] input[data-ask-option]');
		await shot(`stacked-${viewport.width}`);
		const layout = await b.evaluate(`(() => {
			const list = document.querySelector('fieldset [data-ask-list]');
			const cards = Array.from(list.querySelectorAll('[data-ask-card]'));
			const rows = cards.map(el => el.getBoundingClientRect());
			const thumbnailsOnRight = cards.slice(0, 5).every((card, i) => {
				const words = card.querySelector('label > span').getBoundingClientRect();
				const image = card.querySelector('img').getBoundingClientRect();
				return image.width > 0 && image.left >= words.right && image.right <= rows[i].right
					&& image.bottom > words.top && image.top < words.bottom;
			});
			const [before, after] = Array.from(list.querySelectorAll('figure'), el => el.getBoundingClientRect());
			return {
				rows: rows.length,
				stacked: rows.every((row, i) => Math.abs(row.width - list.clientWidth) < 1 && (!i || row.top >= rows[i - 1].bottom)),
				fits: list.scrollWidth <= list.clientWidth,
				thumbnailsOnRight,
				pairBeside: before.right <= after.left,
			};
		})()`);
		assert.deepEqual(layout, { rows: 8, stacked: true, fits: true, thumbnailsOnRight: true, pairBeside: true });
		await b.evaluate(`document.querySelector('[data-ask-card]:has(code)').scrollIntoView({block:'start'})`);
		await shot(`examples-${viewport.width}`);
		await b.evaluate(`document.querySelector('form').scrollIntoView({block:'start'})`);
	}
	const change = '[data-ask-card][role="group"]:has(code)';
	const toggle = `${change} button[aria-pressed=false]`;
	assert.equal(await b.text(toggle), "Before / after");
	await b.click(toggle);
	assert.equal(await b.text(toggle), "Differences");
	assert.equal(await b.evaluate(`document.querySelectorAll('${change} code').length`), 2);
	assert.ok(await b.evaluate(`!document.querySelector('input[data-ask-option]:checked')`));
});

it("reviews a multi draft across phone rotations and confirms it in the Inbox", { skip: BROWSER_SKIP }, async (t) => {
	const { b, shot, read } = await openCard(t, () => ({
		question: "Which guide formats should we publish?",
		multi: true,
		options: [
			{ label: "PDF", recommendation: "It works offline on the trail." },
			{ label: "Web page" },
			{ label: "Plain text" },
		],
	}));
	const review = "form button[data-ask-review]";
	const draft = () =>
		b.evaluate(`({
		selected: Array.from(document.querySelectorAll('input[data-ask-option]:checked'), box => box.value),
		note: document.querySelector('form textarea').value,
	})`);
	const note = "Skip the appendix.";
	await b.size(PHONE);
	await b.settled(`[data-sheet-frame="drawer"] ${pick("PDF")}`);
	await b.type("form textarea", note);
	assert.ok(await b.evaluate(`document.querySelector('${submit}').disabled`));
	await b.click(pick("Web page"));
	await b.click(review);
	assert.equal(await b.text(review), "Hide summary");
	assert.deepEqual(
		await b.evaluate(`Array.from(document.querySelectorAll('form dl:not([hidden]) dd'), el => el.textContent)`),
		["Web page", note],
	);
	await b.click(review);
	assert.equal(await b.text(review), "Show summary");

	// Crossing the native drawer/pane breakpoint remounts the form.
	await b.size({ ...PHONE, width: PHONE.height, height: PHONE.width });
	await b.wait(`document.querySelector('[data-request-pane] form textarea')?.checkVisibility()`);
	assert.deepEqual(await draft(), { selected: ["Web page"], note });
	await b.click(pick("PDF"));
	await b.size(PHONE);
	await b.settled(`[data-sheet-frame="drawer"] ${pick("PDF")}`);
	assert.deepEqual(await draft(), { selected: ["PDF", "Web page"], note });
	await b.click(review);
	await b.evaluate(`document.querySelector('form dl').scrollIntoView({block:'nearest'})`);
	await b.settled("form dl");
	assert.deepEqual(await b.evaluate(`Array.from(document.querySelectorAll('form dl dd'), el => el.textContent)`), [
		"PDF · Web page",
		note,
	]);
	assert.equal(await b.text(submit), "Confirm · 2 choices");
	await shot("summary-phone");
	assert.equal((await read()).outcome, null);
	await b.click(submit);
	await b.wait(`!document.querySelector('[data-coding-inbox-detail]')`);
	const view = await read();
	assert.equal(view.outcome?.kind, "resolved");
	assert.deepEqual(view.yourAnswer, {
		kind: "selection",
		selected: ["PDF", "Web page"],
		note,
		text: `PDF\nWeb page\n${note}`,
	});
});

it(
	"browses before/after proposals in one dialog without confusing a swipe with pan or split",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const { b, shot, read } = await openCard(t, (day, night) => ({
			question: "Which cover revision should we use?",
			options: ["Compact", "Guide"].map((label, index) => ({
				label,
				comparison: {
					kind: "image" as const,
					before: { src: index ? night : day, alt: `Original ${label}` },
					after: { src: index ? day : night, alt: `Revised ${label}` },
				},
			})),
		}));
		const opener = 'fieldset img[alt="Revised Guide"]';
		const mode = (n: number) => `dialog button[aria-pressed]:nth-child(${n})`;
		for (const viewport of [DESKTOP, PHONE]) {
			await b.size(viewport);
			if (viewport.phone) {
				await b.colorScheme("dark");
				await b.settled('[data-sheet-frame="drawer"] fieldset img');
			}
			await b.click(opener);
			await b.settled('dialog:has(img[alt="Revised Guide"])');
			assert.match(await b.text("dialog"), /2 \/ 2/);
			await b.evaluate("void (window.originalViewer = document.querySelector('dialog[open]'))");
			const arrow = 'dialog button[aria-label="Next image"]';
			const position = await b.box(arrow);
			await shot(`pairs-${viewport.width}`);
			await b.click(mode(2));
			const stage = 'dialog [data-overlay="true"]';
			await b.settled(stage);
			const { x, y, width, height } = await b.box(stage);
			const move = (start: number, end: number) =>
				b.swipe(x + width * start, y + height / 2, x + width * end, y + height / 2);
			if (viewport.phone) {
				await move(0.5, 0.3);
				assert.match(await b.text("dialog"), /2 \/ 2/);
				assert.ok(await b.evaluate("document.querySelector('dialog input[type=range]').valueAsNumber < 45"));
				await move(0.85, 0.5);
			} else await b.click('dialog button[aria-label="Next image"]');
			await b.settled('dialog:has(img[alt="Revised Compact"])');
			assert.match(await b.text("dialog"), /1 \/ 2/);
			assert.ok(await b.evaluate("document.querySelector('dialog input[type=range]').valueAsNumber === 50"));
			await shot(`overlay-${viewport.width}`);
			if (viewport.phone) {
				await b.click('dialog input[aria-label="Synchronized zoom"]');
				await b.settled('dialog [data-zoomed="true"]');
				await move(0.85, 0.5);
				assert.match(await b.text("dialog"), /1 \/ 2/);
			}
			await b.click(mode(3));
			await b.click('dialog button[title="Guide"]');
			await b.settled('dialog:has(img[alt="Revised Guide"])');
			assert.ok(
				await b.evaluate(
					"window.originalViewer === document.querySelector('dialog[open]') && !document.querySelector('dialog [data-overlay]')",
				),
			);
			assert.deepEqual(await b.box(arrow), position);
			await shot(`result-${viewport.width}`);
			await b.escape();
			await b.wait("!document.querySelector('dialog[open]')");
			assert.ok(
				await b.evaluate("document.activeElement.matches('fieldset button:has(img[alt=\"Revised Guide\"])')"),
			);
			assert.equal((await read()).outcome, null);
		}
	},
);
