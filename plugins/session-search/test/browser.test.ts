import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, QUERY_MAX } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionSearch } from "@earendil-works/pi-roam/v1/search";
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
import { PrefixSearch } from "../own.ts";

it("finds prompts even when the session title does not contain the search term", { skip: BROWSER_SKIP }, async (t) => {
	const fixture = await mkdtemp(join(tmpdir(), "finder-test-"));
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
			{ workspace, by, script: ["Here is Flint in action."] },
			context,
		);
		const project = await server.host.root(
			async (ctx) =>
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						Project,
						{
							workspace,
							name: "Visualizations",
							by: { kind: "person", person: by.person },
							input: { folder: fixture },
						},
						ctx,
					)
				).workspace,
			context,
		);
		await server.host.root(async (ctx) => {
			await makeWorkspace(
				await ctx.get(Things, {}),
				SessionWorkspace,
				{
					workspace,
					name: "Flint outside the project",
					by: { kind: "person", person: by.person },
					input: { shared: false },
				},
				ctx,
			);
		}, context);
		await server.host.root(async (ctx) => {
			await makeWorkspace(
				await ctx.get(Things, {}),
				SessionWorkspace,
				{
					workspace: project,
					name: "Flint sandbox",
					by: { kind: "person", person: by.person },
					input: { shared: false, location: null },
				},
				ctx,
			);
		}, context);
		const session = await server.host.root(
			async (ctx) =>
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						SessionWorkspace,
						{
							workspace: project,
							name: "Comparing chart libraries",
							by: { kind: "person", person: by.person },
							input: {
								shared: false,
								nameFromFirstMessage: false,
								model: { provider, model: ids.model("faux-1"), thinking: "medium" },
							},
						},
						ctx,
					)
				).workspace,
			context,
		);
		await b.call("Emulation.setUserAgentOverride", {
			userAgent: await b.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "en-US,en",
		});
		await page.open(`/w/${workspace}/${project}/${session}?app=pi.coding.app`);
		const prompt = "Can we use Microsoft Flint for the charts? 压缩图表，测试。";
		await b.type("[data-message]", prompt);
		await b.click("[data-composer-send]");
		await b.wait(`document.querySelector('[data-transcript-answer-foot]')`);

		const client = await server.client(by, context);
		await client.root(async (ctx) => {
			const exact = await ctx.get(SessionSearch, {});
			const prefix = await ctx.get(PrefixSearch, {});
			const lookup = (query: string, limit = 10) => prefix.search({ query, limit }, ctx);
			// Wait for pi.search to commit both messages, not just for the page to render them.
			await t.waitFor(async () => assert.equal((await exact.search({ query: "Flint", limit: 10 }, ctx)).length, 2), {
				timeout: 10000,
			});
			assert.deepEqual(await exact.search({ query: "Flin", limit: 10 }, ctx), []);
			assert.equal((await lookup("Flin")).length, 2);
			assert.equal((await lookup("Flin", 1)).length, 1);
			for (const limit of [0, 101]) await assert.rejects(async () => lookup("Flin", limit), { code: "invalid" });
			await assert.rejects(async () => lookup("x".repeat(QUERY_MAX + 1)), { code: "invalid" });
			assert.deepEqual(await lookup("Flint"), []);
			const found = await lookup("micro flin");
			assert.equal(found.length, 1);
			assert.equal(found[0]?.session, session);
			assert.equal(found[0]?.role, "user");
			assert.equal(found[0]?.snippet, prompt);
			assert.deepEqual(await exact.search({ query: "缩图", limit: 10 }, ctx), found);
			assert.deepEqual(await lookup("缩图"), []);
			assert.deepEqual(await lookup("压缩 flin"), found);
			assert.deepEqual(await lookup("图表测试 flin"), []);
		}, context);

		// A viewer of the project cannot read its private session. Reuse the same service across role changes.
		const visitor = await person(server, { name: "Visitor", in: [workspace], role: "viewer" }, context);
		const guest = await server.client(visitor, context);
		const store = await thingsStore(server.host, context);
		await guest.root(async (ctx) => {
			const prefix = await ctx.get(PrefixSearch, {});
			const lookup = () => prefix.search({ query: "micro flin", limit: 1 }, ctx);
			const target = { workspace: session, party: { kind: "person", person: visitor.person } } as const;
			const source = { kind: "manual" } as const;
			assert.deepEqual(await lookup(), []);
			await store.setRole({ ...target, role: "viewer", source, by: source }, context);
			assert.equal((await lookup())[0]?.snippet, prompt);
			await store.unsetRole(target, context);
			assert.deepEqual(await lookup(), []);
		}, context);
		for (const phone of [false, true]) {
			if (phone) {
				await b.size(PHONE);
				await b.click("[data-coding-rail-open]");
			}
			assert.equal(await b.evaluate(`!!document.querySelector('[data-session-search]')`), false);
			await b.click("[data-coding-rail-actions] [data-command-menu-button]");
			await b.type("input[role=combobox]", phone ? "FLIN" : "Flin");
			const native = '[data-command-menu] a[href*="~entry"]';
			await b.wait(`document.querySelector('${native}')`);
			assert.match(await b.text(native), /Microsoft Flint/);
			assert.match(await b.text(native), /压缩图表，测试/);
			await b.screenshot(join(SHOTS, phone ? "native-mobile.png" : "native-desktop.png"));
			if (!phone) {
				await b.click(native);
				await b.wait(
					`location.pathname.includes('${session}/-/~c/') && location.pathname.includes('/~entry/') && !document.querySelector('[data-command-menu]')`,
				);
				await b.click("[data-coding-rail-actions] [data-command-menu-button]");
				await b.type("input[role=combobox]", "Flint");
			}
			await b.click('[data-command-row^="Filter sessions by"]');
			await b.wait(`document.querySelector('[data-session-hit=user] mark')`);
			await b.wait(`document.querySelector('[data-session-title]')`);
			await b.wait(`document.querySelector('[data-project] option[value="${project}"]')`);
			const choose = async (selector: string, value: string) =>
				b.evaluate(
					`(()=>{const el=document.querySelector('${selector}'); el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('change',{bubbles:true}));})()`,
				);
			await choose("select[data-project]", "none");
			await b.wait(
				`!document.querySelector('[data-session-hit]') && document.querySelector('[data-session-title]')`,
			);
			await choose("select[data-project]", project);
			await b.wait(
				`document.querySelector('[data-session-hit=user]') && document.querySelector('[data-session-title]')?.textContent.includes('sandbox')`,
			);
			assert.equal(await b.text("button[data-folders]"), "Working directory…");
			await b.click("button[data-folders]");
			await b.wait(`document.querySelector('select[data-folders] option:nth-child(3)')`);
			const folder = await b.evaluate<string>(
				`Array.from(document.querySelector('select[data-folders]').options).find(o=>o.value && JSON.parse(o.value)[1]===${JSON.stringify(fixture)}).value`,
			);
			assert.equal(JSON.parse(folder)[1], fixture);
			await choose("select[data-folders]", folder);
			await b.wait(
				`document.querySelector('[data-session-hit=user]') && !document.querySelector('[data-session-title]')`,
			);
			assert.equal(
				await b.evaluate(
					`document.querySelector('[data-session-hit=user]').getBoundingClientRect().right<=innerWidth`,
				),
				true,
			);
			await b.screenshot(join(SHOTS, phone ? "find-mobile.png" : "find-desktop.png"));
			assert.equal(await b.text("[data-session-hit=user] mark"), "Flint");
			if (!phone) {
				const search = (value: string) =>
					b.evaluate(`(() => {
					const el = document.querySelector('input[role=combobox]');
					Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, ${JSON.stringify(value)});
					el.dispatchEvent(new Event('input',{bubbles:true}));
				})()`);
				await search("...");
				await b.wait(`document.body.textContent.includes('Enter at least one word.')`);
				await search("Flint");
				await b.wait(`document.querySelector('[data-session-hit=user]')`);
				assert.equal(await b.evaluate(`document.querySelector('select[data-project]').value`), project);
				assert.equal(await b.evaluate(`document.querySelector('select[data-folders]')?.value`), folder);
			}
			await b.click("button[data-toggle-passages][aria-expanded=false]");
			await b.wait(`document.querySelectorAll('[data-session-hit]').length===2`);
			await b.click("[data-filter=assistant]");
			await b.wait(`document.querySelector('[data-session-hit=assistant]')`);
			await b.click("[data-filter=user]");
			await b.wait(`document.querySelector('[data-session-hit=user]')`);
			assert.equal(await b.evaluate(`!!document.querySelector('[data-session-hit=assistant]')`), false);
			const href = await b.evaluate<string>(`document.querySelector('[data-session-hit=user]').href`);
			assert.match(href, /~entry\/\d+/);
			await b.click("[data-session-hit=user]");
			await b.wait(`!document.querySelector('[data-filter=user]')`);
			await b.wait(`location.pathname.endsWith(${JSON.stringify(new URL(href).pathname.split(session).at(-1))})`);
			if (phone) await b.wait(`!document.querySelector('[data-coding-drawer]')`);
			if (!phone) {
				for (const type of ["keyDown", "keyUp"])
					await b.call("Input.dispatchKeyEvent", {
						type,
						key: "F",
						code: "KeyF",
						modifiers: 10,
						windowsVirtualKeyCode: 70,
					});
				await b.wait(`document.querySelector('[data-filter=title]')`);
				await b.type("input[role=combobox]", "libraries");
				await b.wait(`document.querySelector('[data-session-title]')`);
				await b.escape();
				await b.wait(`!document.querySelector('[data-filter=title]')`);
			}
			assert.deepEqual(b.errors, []);
		}
		await b.call("Emulation.setUserAgentOverride", {
			userAgent: await b.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "fr-FR,fr",
		});
		await b.size(DESKTOP);
		await b.reload();
		await b.click("[data-coding-rail-actions] [data-command-menu-button]");
		await b.type("input[role=combobox]", "Flint");
		await b.click('[data-command-row^="Filtrer les sessions par"]');
		await b.wait(`document.querySelector('[data-session-hit=user]')`);
		assert.equal(await b.text("button[data-folders]"), "Dossier de travail…");
		assert.equal(await b.text("[data-filter=assistant]"), "Réponses");
	} finally {
		await page.close(context);
	}
});
