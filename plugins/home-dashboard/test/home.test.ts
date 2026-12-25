import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context, Question, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, raiseAsServer, setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

async function open(t: TestContext, guest = false) {
	const fixture = await mkdtemp(join(tmpdir(), "satochiche-home-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	await cp(join(import.meta.dirname, ".."), fixture, {
		recursive: true,
		filter: (path) => !path.endsWith("/node_modules") && !path.includes("/.impeccable"),
	});
	const page = await openPage(
		{
			plugins: [fixture],
			shipped: [TEST_MODEL_PROVIDER],
			as: guest ? (server, ctx) => person(server, { name: "Visitor" }, ctx) : owner,
			viewport: DESKTOP,
		},
		context,
	);
	t.after(() => page.close(context));
	return page;
}

it(
	"only adapts the returning home, with real provider and session links and a persistent way back",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const page = await open(t);
		const { browser: b, server, as: by } = page;
		const workspace = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		await page.open("/?app=pi.home.app");
		await b.wait(`document.querySelector('[data-home-app]')`);
		assert.equal(await b.evaluate(`!!document.querySelector('[data-session-home]')`), false);
		const provider = await testModelProvider(
			server,
			{ workspace, by, name: "Personal", script: [callAnswer("bash", { command: "sleep 5" }), "Done."] },
			context,
		);
		await testModelProvider(server, { workspace, by, name: "Work" }, context);
		await b.call("Emulation.setUserAgentOverride", {
			userAgent: await b.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "fr-FR,fr",
		});
		await page.open("/?app=pi.home.app");
		await b.wait(`document.querySelector('[data-home-source]')?.innerText.includes('2 modèles')`);
		const sessions: WorkspaceId[] = [];
		for (const name of [
			"Homepage",
			"Review the theme and spacing for the recent sessions list on tablets",
			"Review pull requests",
			"Update release notes",
			"Check contrast in dark mode",
		]) {
			const session = await server.host.root(
				async (ctx) =>
					(
						await makeWorkspace(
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
						)
					).workspace,
				context,
			);
			sessions.push(session);
		}
		await b.call("Emulation.setUserAgentOverride", {
			userAgent: await b.evaluate<string>("navigator.userAgent"),
			acceptLanguage: "en-US,en",
		});
		await page.open("/");
		const board = `document.querySelector('[data-session-home]')`;
		const classic = `document.querySelector('[data-home-back]')?.getClientRects().length`;
		const rows = `document.querySelectorAll('[data-home-session]').length`;
		await b.wait(`document.querySelector('[data-home-empty] h2') && ${rows} === 3`);
		assert.equal(await b.evaluate(classic), 0);
		assert.equal((await b.text("[data-session-home] h1")).includes(by.name), true);
		await b.wait(`document.querySelector('[data-home-source]')?.innerText.includes('2 models')`);
		await b.click('[data-home-list="earlier"] button');
		assert.equal(await b.evaluate(rows), sessions.length);
		await b.click(`[data-home-session="${sessions[4]}"]`);
		await b.wait(`document.querySelector('[data-message]') && !${board}`);
		await b.type("[data-message]", "Check this");
		await b.click("[data-composer-send]");
		await b.wait(`document.querySelector('[data-session-mark="working"]')`);
		await b.click("[data-coding-pi-mark]");
		await b.wait(
			`document.querySelector('[data-home-list="working"]') && document.querySelector('[data-home-empty] h2')`,
		);
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-home-session="${sessions[4]}"]').length`), 1);
		assert.equal(
			await b.evaluate(
				`Array.from(document.querySelectorAll('[data-home-list="earlier"] [data-home-session] span[title="No project"]')).every(el => el.scrollWidth <= el.clientWidth)`,
			),
			true,
		);
		if (process.env.PI_ROAM_SHOTS) {
			await b.size({ width: 1440, height: 900, phone: false });
			await b.screenshot(join(process.env.PI_ROAM_SHOTS, "desktop.png"));
			await b.size({ width: 1483, height: 790, phone: false });
			await b.screenshot(join(process.env.PI_ROAM_SHOTS, "reference-size.png"));
		}
		await b.size(PHONE);
		await b.wait(`document.querySelector('[data-session-home] aside').getBoundingClientRect().top > 500`);
		assert.equal(await b.evaluate(`document.querySelector('main').scrollWidth <= innerWidth`), true);
		if (process.env.PI_ROAM_SHOTS) {
			await b.screenshot(join(process.env.PI_ROAM_SHOTS, "mobile.png"));
			await b.evaluate(`document.querySelector('main').scrollTo(0,document.querySelector('main').scrollHeight)`);
			await b.screenshot(join(process.env.PI_ROAM_SHOTS, "mobile-settings.png"));
			await b.evaluate(`document.querySelector('main').scrollTo(0,0)`);
		}
		await b.size({ width: 320, height: 720, phone: true });
		assert.equal(await b.evaluate(`document.querySelector('main').scrollWidth <= innerWidth`), true);
		await b.colorScheme("dark");
		await b.size(DESKTOP);
		await b.wait(
			`document.querySelector('[data-home-list="pending"] [data-home-session="${sessions[4]}"]') && !document.querySelector('[data-home-list="working"]')`,
		);
		await server.host.root(
			async (ctx) =>
				setRowFacts(await ctx.get(Things, {}), SessionWorkspace, { row: sessions[2], attention: "failed" }, ctx),
			context,
		);
		await b.wait(`document.querySelector('[data-home-priority] [data-session-mark="failed"]')`);
		if (process.env.PI_ROAM_SHOTS) await b.screenshot(join(process.env.PI_ROAM_SHOTS, "dark.png"));
		await server.host.root(
			async (ctx) =>
				raiseAsServer(
					await ctx.get(Things, {}),
					Question,
					{
						workspace,
						input: { question: "Review this test request?" },
						why: "Dashboard test",
						by: { kind: "plugin", plugin: ids.plugin("satochiche.home") },
						to: [by.person],
					},
					ctx,
				),
			context,
		);
		await b.wait(`document.querySelector('[data-home-inbox]')?.innerText.includes('One pending request')`);
		await b.click("[data-home-inbox]");
		await b.wait(`location.href.includes('~inbox') && !${board}`);
		await b.back();
		await b.click("[data-home-switch]");
		await b.wait(`!${board} && ${classic}`);
		await b.reload();
		await b.wait(`document.querySelector('[data-home-restore]') && ${classic}`);
		await b.click("[data-home-restore]");
		await b.wait(`!!${board} && !${classic}`);
		await b.click("[data-home-source]");
		await b.wait(`location.href.includes('~settings') && !${board}`);
		await b.back();
		await b.click("[data-home-settings]");
		await b.wait(`location.href.includes('~settings') && !${board}`);
		await b.back();
		await b.click("[data-home-add]");
		await b.wait(`document.querySelector('[role="dialog"]')`);
		await b.escape();
		await b.wait(`!document.querySelector('[role="dialog"]')`);
		await b.click("[data-home-tour]");
		await b.wait(`location.href.includes('pi.onboarding') && !${board}`);
		await b.back();
		await b.click("[data-home-choice]");
		await b.wait(`document.querySelector('[data-sessions-defaults]') && !${board}`);
		await b.back();
		await b.click("[data-home-start]");
		await b.wait(`location.href.includes('~new') && !${board}`);
		await b.leave();
		assert.deepEqual(b.errors, []);
	},
);

it("leaves the native guest screen intact", { skip: BROWSER_SKIP }, async (t) => {
	const page = await open(t, true);
	const b = page.browser;
	await page.open("/?app=pi.home.app");
	await b.wait(`document.querySelector('[data-home-guest]')`);
	assert.equal(await b.evaluate(`!!document.querySelector('[data-session-home], [data-home-restore]')`), false);
	await b.leave();
	assert.deepEqual(b.errors, []);
});
