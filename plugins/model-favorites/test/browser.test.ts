import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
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

it("pins without choosing, persists, filters, unpins and switches provider", { skip: BROWSER_SKIP }, async (t) => {
	const fixture = await mkdtemp(join(tmpdir(), "favorites-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	await cp(join(import.meta.dirname, ".."), fixture, {
		recursive: true,
		filter: (path) => !path.endsWith("node_modules"),
	});
	const page = await openPage(
		{ plugins: [fixture, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "dark" },
		context,
	);
	const { server, browser, as: by } = page;
	try {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(server, { workspace: pi, by, name: "Personal" }, context);
		const work = await testModelProvider(server, { workspace: pi, by, name: "Work" }, context);
		const session = await server.host.root(async (ctx) => {
			const made = await makeWorkspace(
				await ctx.get(Things, {}),
				SessionWorkspace,
				{
					workspace: pi,
					name: "Favorites test",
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
		await browser.call("Emulation.setUserAgentOverride", {
			userAgent: await browser.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "en-US,en",
		});
		await page.open(`/w/${pi}/${session}?view=pi.transcript.session`);
		const trigger = "[data-providers-model-trigger]";
		const group = "[data-model-favorites]";
		const option = '[data-providers-model="faux-thinking"]';
		const star = `${option} + [data-model-star]`;
		const open = async () => {
			await browser.wait(`document.querySelector('${trigger}')`);
			await browser.click(trigger);
			await browser.wait(`document.querySelector('${star}')`);
			await browser.settled("[data-providers-models]");
		};
		await open();
		await browser.click(`[data-providers-group="${work}"] ${star}`);
		await browser.wait(`document.querySelector('${group} ${star}')`);
		assert.match(await browser.text(trigger), /faux-1/);
		assert.match(await browser.text(group), /Work/);
		assert.match(await browser.text(group), /Favorites/i);
		assert.equal(await browser.evaluate(`document.querySelectorAll('${option}').length`), 2);

		await browser.reload();
		await browser.wait(`document.querySelector('${trigger}')`);
		// Force the selected row below the fold without changing the provider fixture.
		await browser.evaluate(
			`(()=>{const s=document.createElement('style'); s.dataset.testFold=''; s.textContent='[data-providers-models] [role=listbox]{max-height:80px !important}'; document.head.append(s)})()`,
		);
		await open();
		assert.match(await browser.text(group), /Work/);

		assert.equal(
			await browser.evaluate(`document.querySelector('[data-providers-models] [role=listbox]').scrollTop`),
			0,
		);
		await browser.evaluate(`document.head.querySelector('style[data-test-fold]')?.remove()`);
		await browser.screenshot(join(SHOTS, "model-favorites-desktop.png"));
		await browser.type("[data-providers-search]", "thinking");
		await browser.wait(`document.querySelectorAll('[data-providers-model]').length===2`);
		assert.equal(await browser.evaluate(`!!document.querySelector('${group}')`), false);
		await browser.wait(`document.querySelector('[data-providers-search]').getAttribute('aria-activedescendant')`);
		for (const type of ["keyDown", "keyUp"])
			await browser.call("Input.dispatchKeyEvent", {
				type,
				key: "Enter",
				code: "Enter",
				windowsVirtualKeyCode: 13,
				modifiers: 1,
			});
		await browser.wait(`document.querySelectorAll('[data-model-star][aria-pressed=true]').length===2`);
		await browser.escape();
		await browser.wait(`!document.querySelector('${group}') && !document.querySelector('[data-providers-models]')`);
		await browser.size(PHONE);
		await browser.colorScheme("light");
		await open();
		await browser.screenshot(join(SHOTS, "model-favorites-phone.png"));
		assert.equal(await browser.evaluate(`document.querySelectorAll('${group} ${star}').length`), 2);
		const touch = await browser.box(`${group} ${star}`);
		const point = { x: touch.x + touch.width / 2, y: touch.y + touch.height / 2 };
		await browser.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
		await browser.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		await browser.wait(`document.querySelectorAll('${group} ${star}').length===1`);
		assert.match(await browser.text(group), /Personal/);
		await browser.click(`${group} ${option}`);
		await browser.wait(`document.querySelector('${trigger}').textContent.includes('thinking')`);
		assert.match(await browser.text(trigger), /Personal/);
		await browser.call("Emulation.setUserAgentOverride", {
			userAgent: await browser.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "fr-FR,fr",
		});
		await browser.reload();
		await open();
		assert.match(await browser.text(group), /Favoris/i);
	} finally {
		await page.close(context);
	}
});
