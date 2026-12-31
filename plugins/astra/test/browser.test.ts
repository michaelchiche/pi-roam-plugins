import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	person,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { defaults } from "../own.ts";
import { Profiles } from "../profiles.ts";
import { pluginFixture } from "./fixture.ts";

it("selects and resets a conversation profile on desktop and phone", { skip: BROWSER_SKIP }, async (t) => {
	const fixture = await pluginFixture(t);
	// Use the test catalog and simulate save conflicts in the isolated copy. No sign-in or OpenAI call.
	for (const [file, from, to] of [
		["own.ts", "gpt-6.3-astra", "faux-thinking"],
		["context.ts", "OpenAI Codex", "Faux"],
		[
			"worker.ts",
			"if (saved.revision !== next.revision)",
			'if (next.options.detail === "high" || saved.revision !== next.revision)',
		],
	] as const) {
		const path = join(fixture, file);
		await writeFile(path, (await readFile(path, "utf8")).replace(from, to));
	}
	const page = await openPage(
		{
			plugins: [fixture, ...(process.env.ASTRA_FAVORITES ? [process.env.ASTRA_FAVORITES] : [])],
			shipped: [TEST_MODEL_PROVIDER],
			as: async (server, c) => person(server, { name: "Editor", in: [(await thingsStore(server.host, c)).pi] }, c),
			viewport: DESKTOP,
		},
		ctx,
	);
	t.after(() => page.close(ctx));
	const { server, browser: b } = page;
	const by = await owner(server, ctx);
	const store = await thingsStore(server.host, ctx);
	const workspace = store.pi;
	const provider = await testModelProvider(server, { workspace, by, script: ["Astra first reply"] }, ctx);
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
							input: { shared: true, model: { provider, model: ids.model(model), thinking: "medium" } },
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
	const bar = () => b.evaluate<string>(`document.querySelector('[data-astra]').innerText`);
	const closed = `!document.querySelector('[data-astra-options]')`;
	const selected = async (key: "speed" | "mode", value: string) => {
		assert.equal(
			await b.evaluate(`document.querySelector('[data-astra-field="${key}"]:checked')?.value`),
			value,
			key,
		);
	};
	// Notes and format fields change the height. Let the popover re-anchor before clicking.
	const reanchor = () =>
		b.evaluate(
			`new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))`,
		);
	const click = async (selector: string) => {
		await reanchor();
		await b.click(selector);
	};
	const radio = async (key: "speed" | "mode", value: string) => {
		await click(`[data-astra-field="${key}"][value="${value}"]`);
		await selected(key, value);
	};
	const checkFormat = async (expanded: boolean) => {
		assert.equal(
			await b.evaluate(`document.querySelector('[data-astra-format]').getAttribute('aria-expanded')`),
			String(expanded),
		);
		for (const key of ["detail", "summary"])
			assert.equal(await b.evaluate(`${field(key)}?.checkVisibility() ?? false`), expanded, key);
	};
	const formatValues = async (detail: string, summary: string) => {
		assert.equal(await b.evaluate(`${field("detail")}.value`), detail);
		assert.equal(await b.evaluate(`${field("summary")}.value`), summary);
	};
	const openMenu = async () => {
		await b.click("[data-astra]");
		await b.settled("[data-astra-popup]");
		await checkFormat(false);
	};
	const toggleFormat = async (expanded: boolean) => {
		await click("[data-astra-format]");
		await reanchor();
		await b.settled("[data-astra-popup]");
		await checkFormat(expanded);
	};
	const arrow = async (key: "ArrowLeft" | "ArrowRight" | "ArrowDown" | "ArrowUp") => {
		const codes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
		for (const type of ["keyDown", "keyUp"])
			await b.call("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: codes[key] });
	};
	const pick = async (key: "detail" | "summary", value: string) => {
		await click(`[data-astra-field="${key}"]`);
		// A synthetic change event bypasses the composer's preventDefault on mousedown.
		assert.equal(await b.evaluate(`${field(key)}.matches(":open")`), true, `open ${key}`);
		await b.escape();
		assert.equal(await b.evaluate(`document.activeElement===${field(key)}`), true, `focus ${key}`);
		const steps = await b.evaluate<number>(
			`Array.from(${field(key)}.options).findIndex(o=>o.value===${JSON.stringify(value)})-${field(key)}.selectedIndex`,
		);
		assert.notEqual(steps, 0);
		for (let i = 0; i < Math.abs(steps); i++) await arrow(steps > 0 ? "ArrowDown" : "ArrowUp");
		assert.equal(await b.evaluate(`${field(key)}.value`), value);
	};
	// Pi keeps High even while Ultra is in charge. Measure the rendered text, not just
	// button boxes: an SVG as the first flex child used to raise the label by 7px.
	const checkFooter = async (ultra: boolean) => {
		await reanchor();
		const state = await b.evaluate(`(() => {
			const footer = document.querySelector('[data-composer-footer]');
			const trigger = footer.querySelector('[data-astra]');
			const label = trigger.querySelector('span');
			const name = footer.querySelector('[data-providers-name]');
			const level = footer.querySelector('[data-providers-thinking], [data-providers-picker="read"] + [data-providers-picker="read"]');
			function line(el) {
				const range = document.createRange();
				range.selectNodeContents(el);
				return range.getBoundingClientRect();
			}
			const a = line(label), b = line(name);
			return {
				saved: level.textContent, picker: level.checkVisibility(), model: name.checkVisibility(),
				high: footer.innerText.includes('high'), max: label.innerText.includes('Max'),
				announcesMax: trigger.getAttribute('aria-label').includes('Max'),
				offset: Math.abs(Math.round(a.top - b.top)), sameHeight: a.height === b.height,
			};
		})()`);
		assert.deepEqual(state, {
			saved: "high",
			picker: !ultra,
			model: true,
			high: !ultra,
			max: ultra,
			announcesMax: ultra,
			offset: 0,
			sameHeight: true,
		});
	};
	const phoneShot = async (name: string) => {
		await reanchor();
		await b.settled("[data-astra-popup]");
		await b.screenshot(join(SHOTS, name));
		assert.equal(
			await b.evaluate(`(() => {
				const menu = document.querySelector('[data-astra-options]');
				const bounds = menu.getBoundingClientRect();
				return bounds.left >= 0 && bounds.right <= innerWidth && menu.scrollWidth <= menu.clientWidth;
			})()`),
			true,
			name,
		);
	};

	await b.settled("[data-astra]");
	await openMenu();
	assert.match(await b.text("[data-astra-effort]"), /Effort: Medium/);
	assert.match(await b.text("[data-astra-format]"), /Default response and summary/);
	await b.escape();
	await b.wait(closed);
	await french();
	await click("[data-providers-thinking]");
	await b.settled("[data-providers-levels]");
	await b.click('[data-providers-level="high"]');
	await b.wait(`document.querySelector('[data-providers-thinking]').innerText==='high'`);
	await b.settled("[data-astra]");
	await checkFooter(false);
	const initial = await bar();
	assert.match(initial, /Astra/);
	await openMenu();
	assert.match(await b.text("[data-astra-format]"), /Réponse et résumé par défaut/);
	await selected("speed", "standard");
	await selected("mode", "normal");
	await radio("speed", "fast");
	assert.match(await b.text("[data-astra-options]"), /Priorité si disponible/);
	await arrow("ArrowLeft");
	await selected("speed", "standard");
	await arrow("ArrowRight");
	await selected("speed", "fast");
	await radio("mode", "ultra");
	assert.match(await b.text("[data-astra-effort]"), /Max remplace High\./);
	await toggleFormat(true);
	await pick("detail", "medium");
	await pick("summary", "detailed");
	await toggleFormat(false);
	const recap = await b.text("[data-astra-format]");
	assert.match(recap, /Réponse équilibrée/);
	assert.match(recap, /Résumé détaillé/);
	assert.equal(await bar(), initial);
	await checkFooter(false);
	await b.screenshot(join(SHOTS, "astra-desktop.png"));
	await click("[data-astra-apply]");
	await b.wait(`${closed} && document.querySelector('[data-astra]').innerText.includes('Fast')`);
	assert.equal(await bar(), "Fast · Ultra (Max)");
	await checkFooter(true);
	await b.screenshot(join(SHOTS, "astra-desktop-applied.png"));

	// Switching the same model to another provider restores the picker, not the override.
	const other = await testModelProvider(server, { workspace, by, name: "Other" }, ctx);
	for (const id of [other, provider]) {
		await click("[data-providers-model-trigger]");
		await b.settled("[data-providers-models]");
		await click(`[data-providers-group="${id}"] [data-providers-model="faux-thinking"]`);
		await b.wait(
			`document.querySelector('[data-astra]')?.innerText === ${JSON.stringify(id === provider ? "Fast · Ultra (Max)" : initial)}`,
		);
		await checkFooter(id === provider);
	}

	// A refused save in an existing chat must not replace the last successful Apply.
	await openMenu();
	await toggleFormat(true);
	await pick("detail", "high");
	await click("[data-astra-apply]");
	await b.wait(`document.querySelector('[data-astra-options] [role="alert"]') !== null`);
	await b.escape();
	await b.wait(closed);

	// The centered composer has a workspace but no session or conversation yet.
	const home = `/w/${workspace}?app=pi.coding.app`;
	const chooseStart = async (model: string, id = provider) => {
		await b.settled("[data-coding-start-composer] [data-providers-model-trigger]");
		await click("[data-providers-model-trigger]");
		await b.settled("[data-providers-models]");
		await click(`[data-providers-group="${id}"] [data-providers-model="${model}"]`);
		await b.wait(`document.querySelector('[data-providers-name]')?.innerText.includes('${model}')`);
	};
	const openStart = async () => {
		await page.open(home);
		await chooseStart("faux-thinking");
		await b.settled("[data-coding-start-composer] [data-astra]");
	};
	const checkInherited = async () => {
		assert.equal(await bar(), "Fast · Ultra (Max)");
		await openMenu();
		await selected("speed", "fast");
		await selected("mode", "ultra");
		await formatValues("medium", "detailed");
	};
	await openStart();
	await french();
	await checkInherited();
	// A draft reset isn't an Apply. Switching providers must isolate and restore the saved choice.
	await click("[data-astra-reset]");
	await selected("speed", "standard");
	await b.escape();
	await b.wait(closed);
	await chooseStart("faux-thinking", other);
	await b.wait(`document.querySelector('[data-astra]')?.innerText === ${JSON.stringify(initial)}`);
	await openMenu();
	await formatValues("default", "default");
	await b.escape();
	await b.wait(closed);
	await chooseStart("faux-thinking");
	await b.wait(`document.querySelector('[data-astra]')?.innerText === 'Fast · Ultra (Max)'`);
	await b.settled("[data-astra]");
	await b.wait(`!document.querySelector('[data-providers-models]')`);
	// Send without opening Astra again: the new conversation must get all four values.
	await b.screenshot(join(SHOTS, "astra-start.png"));
	await b.type("[data-message]", "First Astra turn");
	await b.enter();
	await b.wait(
		`!document.querySelector('[data-coding-start-composer]') && document.querySelector('[data-astra]')?.innerText.includes('Ultra')`,
	);
	await b.wait(`document.body.innerText.includes('Astra first reply')`);
	const inherited = await b.evaluate<string>(`location.pathname + location.search`);
	assert.equal(await b.evaluate(`document.querySelectorAll('[data-astra]').length`), 1);
	await checkInherited();
	await b.escape();
	await b.wait(closed);

	await page.open(await session("Other", "faux-1"));
	await b.wait(`document.querySelector('[data-composer-footer]')?.innerText.includes('faux-1')`);
	assert.equal(await b.evaluate(`!!document.querySelector('[data-astra]')`), false);
	await b.size(PHONE);
	await page.open(path);
	await b.wait(`document.querySelector('[data-astra]')?.innerText.includes('Ultra')`);
	await french();
	await checkFooter(true);
	const saved = await bar();
	await openMenu();
	await selected("speed", "fast");
	await selected("mode", "ultra");
	assert.equal(await b.text("[data-astra-format]"), recap);
	await radio("speed", "standard");
	await radio("speed", "fast");
	await radio("mode", "persistent");
	const notes = await b.text("[data-astra-effort]");
	assert.match(notes, /deux reprises/);
	assert.doesNotMatch(notes, /24/);
	await checkFormat(false);
	await checkFooter(true);
	await phoneShot("astra-phone.png");
	await toggleFormat(true);
	await formatValues("medium", "detailed");
	await pick("detail", "low");
	await pick("summary", "auto");
	await phoneShot("astra-phone-expanded.png");

	// Closing without Apply must discard both the mode and the format draft.
	assert.equal(await bar(), saved);
	await b.escape();
	await b.wait(closed);
	await openMenu();
	await selected("mode", "ultra");
	assert.equal(await b.text("[data-astra-format]"), recap);
	await click("[data-astra-reset]");
	await selected("speed", "standard");
	await selected("mode", "normal");
	assert.equal(await bar(), saved);
	await click("[data-astra-apply]");
	await b.wait(`${closed} && document.querySelector('[data-astra]').innerText === ${JSON.stringify(initial)}`);
	await checkFooter(false);
	await openMenu();
	await toggleFormat(true);
	await formatValues("default", "default");

	// Use real touch events for the smaller phone, not just a narrow desktop viewport.
	await b.escape();
	await b.wait(closed);
	await b.colorScheme("dark");
	await b.size({ ...PHONE, width: 320, height: 680 });
	await openMenu();
	const tap = async (selector: string) => {
		await reanchor();
		const { x, y, width, height } = await b.box(selector);
		await b.call("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
		});
		await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		await reanchor();
	};
	await tap('[data-astra-field="mode"][value="ultra"]');
	await selected("mode", "ultra");
	await tap('[data-astra-field="speed"][value="fast"]');
	await selected("speed", "fast");
	await phoneShot("astra-narrow-dark.png");
	await tap("[data-astra-format]");
	await checkFormat(true);
	await phoneShot("astra-narrow-expanded.png");
	// checkVisibility doesn't detect clipping by the action row on small screens.
	for (const key of ["detail", "summary"]) {
		assert.equal(
			await b.evaluate(`(() => {
        const select = ${field(key)};
        const r = select.getBoundingClientRect();
        return document.elementFromPoint(r.left+r.width/2,r.bottom-3)===select;
      })()`),
			true,
			`reachable ${key} on short screens`,
		);
	}
	await tap("[data-astra-apply]");
	await b.wait(`${closed} && document.querySelector('[data-astra]').innerText.includes('Ultra')`);
	await checkFooter(true);
	await b.screenshot(join(SHOTS, "astra-narrow-applied.png"));
	for (const mode of ["persistent", "normal"]) {
		await openMenu();
		await radio("mode", mode);
		await click("[data-astra-apply]");
		await b.wait(
			`${closed} && document.querySelector('[data-astra]').innerText === ${JSON.stringify(mode === "normal" ? "Fast" : "Fast · Persistent · Pi")}`,
		);
		await checkFooter(false);
	}

	// The last Apply in the existing conversation replaced Ultra with Fast alone.
	await b.size(PHONE);
	await openStart();
	assert.equal(await bar(), "Fast");
	await openMenu();
	await phoneShot("astra-start-phone.png");
	await radio("mode", "persistent");
	await toggleFormat(true);
	await pick("detail", "low");
	await pick("summary", "auto");
	await click("[data-astra-apply]");
	await b.wait(closed);
	assert.equal(await bar(), "Fast · Persistent · Pi");
	await chooseStart("faux-1");
	assert.equal(await b.evaluate(`!!document.querySelector('[data-astra]')`), false);
	await chooseStart("faux-thinking");
	await b.settled("[data-astra]");
	assert.equal(await bar(), "Fast · Persistent · Pi");

	// Apply persists before any message; Reset + Apply clears the same personal choice.
	await openStart();
	assert.equal(await bar(), "Fast · Persistent · Pi");
	await openMenu();
	await formatValues("low", "auto");
	await click("[data-astra-reset]");
	await click("[data-astra-apply]");
	await b.wait(closed);
	// New preferences do not rewrite older conversations. Reading one does not change the default.
	await page.open(inherited);
	await b.settled("[data-astra]");
	await checkInherited();
	await b.escape();
	await b.wait(closed);
	await openStart();
	assert.equal(await bar(), initial);
	await openMenu();
	await selected("speed", "standard");
	await selected("mode", "normal");
	await toggleFormat(true);
	await formatValues("default", "default");
	// A second signed-in page changes the default while this one has a draft open.
	const peer = await server.client(page.as, ctx);
	await peer.root(async (root) => {
		const pref = await root.get(MyPreferences, { key: Profiles.name });
		await pref.set(
			{ version: Profiles.version, value: [{ provider, options: { ...defaults, mode: "ultra" } }] },
			root,
		);
	}, ctx);
	await b.wait(
		`document.querySelector('[data-astra-apply]')?.disabled && document.querySelector('[data-astra-options] [role="alert"]')`,
	);
	assert.equal(await bar(), "Ultra (Max)");
	await b.escape();
	await b.wait(closed);
	await openMenu();
	await selected("mode", "ultra");
	await toggleFormat(true);
	// Fail before handover. The worker must not see the message and the editor must recover it.
	await pick("detail", "high");
	await click("[data-astra-apply]");
	await b.wait(closed);
	await b.type("[data-message]", "Not sent on conflict");
	await click("[data-composer-send]");
	await b.wait(
		`!document.querySelector('[data-coding-start-composer]') && document.body.innerText.includes('Message not sent')`,
	);
	assert.equal(await b.evaluate(`document.body.innerText.includes('Astra first reply')`), false);
	await page.open(home);
	await b.wait(`document.querySelector('[data-message]')?.innerText.includes('Not sent on conflict')`);
	await page.open(path);
	await b.settled("[data-astra]");
	// Participants can read the saved override, but cannot edit it. Pi renders
	// the model and effort as plain text rather than picker buttons here.
	await openMenu();
	await radio("mode", "ultra");
	await click("[data-astra-apply]");
	await b.wait(`${closed} && document.querySelector('[data-astra]').innerText.includes('Max')`);
	await store.setRole(
		{
			workspace,
			party: { kind: "person", person: page.as.person },
			role: "participant",
			source: { kind: "manual" },
			by: { kind: "person", person: by.person },
		},
		ctx,
	);
	await b.wait(`document.querySelectorAll('[data-composer-footer] [data-providers-picker="read"]').length === 2`);
	await b.settled("[data-astra]");
	await checkFooter(true);
	await openMenu();
	assert.equal(await b.evaluate(`!!document.querySelector('[data-astra-apply]')`), false);
	assert.equal(
		await b.evaluate(`Array.from(document.querySelectorAll('[data-astra-field]')).every(f=>f.disabled)`),
		true,
	);
});
