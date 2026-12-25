import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { ChoiceRequest } from "../contract.ts";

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

it("inspects previews without voting in the native Inbox on desktop and phone", { skip: BROWSER_SKIP }, async (t) => {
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
	const by = { kind: "person", person: principal.person } as const;
	await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const { workspace } = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: pi, name: "Hiking guide", by, input: { shared: false, location: null } },
			ctx,
		);
		await things.raise(
			{
				workspace,
				by: { kind: "agent", session: sessionOf(workspace) },
				type: ChoiceRequest.name,
				input: {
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
				},
				why: "The cover will also appear in the trail directory.",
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
	const image = 'button[aria-label^="Enlarge preview: Sunrise"]';
	await b.settled(image);
	assert.match(await b.text("fieldset"), /Recommended/);
	await shot("choices");
	await b.click(image);
	await b.click('button[aria-label="Next image"]');
	await b.settled('dialog img[alt="Full moon above blue peaks"]');
	await shot("gallery");
	await b.escape();
	await b.click('fieldset > button[aria-haspopup="dialog"]');
	await b.settled('dialog[aria-label="Compare images"]');
	await shot("comparison");
	await b.escape();
	await b.colorScheme("dark");
	await b.size(PHONE);
	await b.settled(image);
	await shot("choices-phone");
	await b.click('button[aria-label="Add a note to: Sunrise"]');
	await b.type('form input[type="text"]', "Keep the title in white.");
	await shot("note-phone");
	assert.equal(await b.evaluate(`document.querySelectorAll('[data-coding-inbox-row]').length`), 1);
});
