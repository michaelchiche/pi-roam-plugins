import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	Question,
	Request,
	RequestInbox,
	sessionOf,
	until,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	person,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testHarness,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

import { fixture, scripted } from "./fixture.ts";

// Only rename the disposable test account. The SDK otherwise uses the machine’s login name.
const demoOwner: typeof owner = async (server, ctx) => {
	const account = await owner(server, ctx);
	const store = await thingsStore(server.host, ctx);
	const name = "Alex";
	await store.renamePerson({ person: account.person, name }, ctx);
	return { ...account, name };
};

type Browser = Awaited<ReturnType<typeof openPage>>["browser"];
async function language(b: Browser, acceptLanguage: string, platform?: string) {
	await b.call("Emulation.setUserAgentOverride", {
		userAgent: await b.evaluate<string>("navigator.userAgent"),
		acceptLanguage,
		platform,
	});
}

// DevTools modifier mask: Alt 1, Control 2, Meta 4, Shift 8.
const CTRL_ALT = 3,
	CMD_OPTION = 5,
	SHIFT = 8;
async function press(
	b: Browser,
	key: string,
	modifiers = 0,
	repeat = false,
	code = key === "/" ? "Slash" : /^\d$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`,
) {
	for (const type of ["keyDown", "keyUp"])
		await b.call("Input.dispatchKeyEvent", {
			type,
			key,
			code,
			modifiers,
			autoRepeat: repeat && type === "keyDown",
			windowsVirtualKeyCode: key === "/" ? 191 : key.toUpperCase().charCodeAt(0),
			text: type === "keyDown" && !(modifiers & 7) ? key : "",
		});
}

// Standalone disposable Pi. These are the catalog's actual forms, with synthetic data only.
it("Personal inbox: three decisions, two reports, replies, history and mobile", { skip: BROWSER_SKIP }, async (t) => {
	const { temp, plugins } = await fixture(t, true);
	const page = await openPage({ plugins, as: demoOwner, viewport: { ...DESKTOP, width: 1440 } }, context);
	const { browser: b, server, as: principal } = page;
	const by = { kind: "person", person: principal.person } as const;
	try {
		await language(b, "en-US,en");
		const data = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const { workspace } = await makeWorkspace(
				things,
				Project,
				{ workspace: pi, name: "Streamline", input: { folder: temp }, by },
				ctx,
			);
			const makeSession = async (name: string) =>
				(
					await makeWorkspace(
						things,
						SessionWorkspace,
						{ workspace, name, input: { shared: false, location: null }, by },
						ctx,
					)
				).workspace;
			const reports = await makeSession("Reports");
			for (const alert of [false, true]) {
				await things.raise(
					{
						workspace: reports,
						by: { kind: "agent", session: sessionOf(reports) },
						type: "satochiche.reports.report",
						input: {
							heading: alert ? "Tests · Alert" : "Release notes",
							summary: alert ? "A GraphQL query failed in staging." : "Two new fields in the playback API.",
							runId: alert ? "alert" : "report",
						},
						why: "Daily test results",
						to: [by.person],
					},
					ctx,
				);
			}
			const ask = async (name: string, question: string) => {
				const session = await makeSession(name);
				return (
					await things.raise(
						{
							workspace: session,
							by: { kind: "agent", session: sessionOf(session) },
							type: Question.name,
							input: { question },
							why: "We’re preparing the next release.",
							to: [by.person],
						},
						ctx,
					)
				).request;
			};
			const last = await ask("Search", "Which results should appear first?");
			const next = await ask("Configuration", "Which build should we test?");
			const session = await makeSession("Playback");
			const first = (
				await things.raise(
					{
						workspace: session,
						by: { kind: "agent", session: sessionOf(session) },
						type: "satochiche.ask.choice",
						input: {
							question: "Where should we test the video player?",
							options: [
								{
									label: "Staging",
									recommendation: "This matches the player version in production.",
								},
								{ label: "Development", description: "The next version of the player is already live here." },
							],
						},
						why: "The fix for resuming playback passed local tests. We still need to check the full playback flow with a test account.",
						to: [by.person],
					},
					ctx,
				)
			).request;
			return { pi, first, next, last };
		}, context);
		const client = await server.client(principal, context);
		const count = () => client.root(async (ctx) => (await ctx.get(RequestInbox, {})).count({}, ctx), context);
		assert.equal(await count(), 5);
		// Read access to Global is not a right to the owner's decisions or reports.
		const guest = await person(server, { name: "Visitor", in: [data.pi], role: "viewer" }, context);
		const visitor = await server.client(guest, context);
		const privateFeed = () =>
			visitor.root(async (ctx) => {
				const feed = await ctx.get(RequestInbox, {});
				assert.equal(await feed.count({}, ctx), 0);
				assert.deepEqual((await feed.actionablePage({ limit: 10 }, ctx)).rows, []);
				assert.deepEqual((await feed.page({ closed: true, limit: 10 }, ctx)).rows, []);
			}, context);
		await privateFeed();
		await assert.rejects(
			visitor.root(async (ctx) => {
				const card = await ctx.get(Request, { request: data.first });
				await card.read?.({}, ctx);
			}, context),
			{ code: "forbidden" },
		);
		const shot = async (name: string) => {
			await b.evaluate("document.fonts.ready.then(()=>true)");
			await b.wait(
				`!document.getAnimations().some(a=>a.playState==='running' && a.effect.getTiming().iterations!==Infinity)`,
			);
			assert.equal(
				await b.evaluate(
					`Array.from(document.querySelectorAll('[data-satochiche-inbox], [data-satochiche-inbox] article, [data-inbox-row], [data-inbox-detail] form, [data-inbox-keys]')).every(el=>el.scrollWidth<=el.clientWidth+1)`,
				),
				true,
				`no horizontal overflow: ${name}`,
			);
			await b.screenshot(join(SHOTS, `${name}.png`));
		};
		const exists = (selector: string) => b.wait(`document.querySelector(${JSON.stringify(selector)})`);
		const detail = (id: string) => `[data-inbox-detail="${id}"]`;
		const open = "[data-satochiche-inbox-open]";
		await page.open(`/w/${data.pi}?app=pi.coding.app`);
		await exists('[data-satochiche-inbox-count="3"]');
		const search = "[data-coding-rail-actions] [data-command-menu-button]";
		assert.ok((await b.box(open)).y > (await b.box(search)).y);
		const rail = "[data-coding-rail-collapse]";
		const expanded = () => b.evaluate(`document.querySelector('${rail}').getAttribute('aria-expanded')`);
		assert.equal(await expanded(), "true");
		// Exercise the rail shortcut from the rail, not a contenteditable with its own bindings.
		await b.settled(open);
		await b.evaluate(`document.querySelector('${open}').focus()`);
		await b.wait(`document.activeElement?.matches('${open}')`);
		await press(b, "b", CTRL_ALT);
		await exists(`${rail}[aria-expanded=false]`);
		await press(b, "b", CTRL_ALT, true);
		assert.equal(await expanded(), "false");
		await press(b, "i", CTRL_ALT);
		await exists(`${detail(data.first)} form`);
		await shot("compact");
		await press(b, "b", CTRL_ALT);
		await exists(`${rail}[aria-expanded=true]`);
		await b.settled(open);
		assert.equal(
			await b.evaluate(`document.querySelectorAll('[data-inbox-group=decide] [data-inbox-row]').length`),
			3,
		);
		assert.equal(
			await b.evaluate(`document.querySelectorAll('[data-inbox-group=readGroup] [data-inbox-row]').length`),
			2,
		);
		assert.equal(
			await b.evaluate(
				`Array.from(document.querySelectorAll('[data-coding-rail] :is(button,a)')).filter(el=>el.offsetWidth && el.innerText.startsWith('Inbox')).length`,
			),
			1,
		);
		await exists("[data-coding-inbox-entry]");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-inbox-detail] a[href*="~entry"]')`), false);
		await exists('[data-satochiche-inbox][lang="en"] button[aria-label="Filter by source"]');
		await exists('[data-satochiche-inbox-open][aria-label="Inbox, 3 pending decisions"]');
		assert.match(await b.text("[data-inbox-group=readGroup]"), /Alert · /);
		await shot("desktop");
		await b.click('button[aria-label="Keyboard shortcuts"]');
		await b.settled("[data-inbox-keys]");
		await shot("keys");
		await press(b, "j");
		await exists(detail(data.first));
		await b.escape();
		await b.wait(`!document.querySelector('[data-inbox-keys]')`);
		await press(b, "j");
		await exists(`${detail(data.next)} textarea`);
		await press(b, "k");
		await exists(`${detail(data.first)} form`);
		await press(b, "1");
		await b.wait(`document.activeElement?.checked && document.activeElement?.value === "Staging"`);
		await b.click(`${detail(data.first)} button[aria-label^="Add a note to"]`);
		await b.wait(`document.activeElement?.type==='textarea'`);
		for (const key of "123jk/") await press(b, key);
		assert.equal(await b.evaluate("document.activeElement?.value"), "123jk/");
		await b.evaluate(`document.activeElement.select()`);
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "Backspace",
			code: "Backspace",
			windowsVirtualKeyCode: 8,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "Backspace",
			code: "Backspace",
			windowsVirtualKeyCode: 8,
		});
		await b.escape();
		await b.wait(`document.activeElement?.getAttribute('aria-label')?.startsWith('Add a note to')`);
		await press(b, "2", SHIFT);
		assert.match(await b.evaluate<string>(`document.activeElement?.value`), /Development/);
		assert.equal(await count(), 5);
		await b.escape();
		await b.wait(
			`document.activeElement?.dataset.inboxRow==='${data.first}' && !document.querySelector('[data-inbox-detail]')`,
		);
		await press(b, "j");
		await b.wait(`document.activeElement?.dataset.inboxRow==='${data.next}'`);
		await b.enter();
		await exists(`${detail(data.next)} textarea`);
		await b.click(`${detail(data.next)} textarea`);
		for (const key of "jk/123") await press(b, key);
		await press(b, "b", CTRL_ALT);
		await press(b, "i", CTRL_ALT);
		assert.equal(await b.evaluate("document.activeElement?.value"), "jk/123");
		assert.equal(await expanded(), "true");
		assert.equal(await count(), 5);
		await b.click('[data-inbox-detail] button[aria-label="Previous message"]');
		await exists(`${detail(data.first)} form`);
		await press(b, "/", SHIFT, false, "Period");
		await b.wait(`document.activeElement?.type==='search'`);
		await b.escape();
		await b.wait(`!document.querySelector('input[type=search]')`);
		await b.colorScheme("dark");
		await shot("dark");
		await b.colorScheme("light");
		// Open the same Inbox from the phone's drawer: land on the list, not the first form.
		await b.size(PHONE);
		await page.open(`/w/${data.pi}?app=pi.coding.app`);
		await b.click("[data-coding-rail-open]");
		await b.click(open);
		await exists('[data-satochiche-inbox][data-split="no"][data-selected="no"] [data-inbox-row]');
		await b.settled("[data-inbox-row]");
		await shot("mobile");
		await b.click('button[aria-label="Keyboard shortcuts"]');
		await b.settled("[data-inbox-keys]");
		await shot("mobile-keys");
		await b.escape();
		await b.wait(`!document.querySelector('[data-inbox-keys]')`);
		await b.click(`[data-inbox-row="${data.first}"]`);
		await exists(`${detail(data.first)} form`);
		await shot("mobile-decision");
		await b.back();
		await b.wait(`document.activeElement?.dataset.inboxRow === '${data.first}'`);
		await b.size({ ...DESKTOP, width: 1440 });
		await exists('[data-satochiche-inbox][data-split="yes"]');
		await press(b, "/");
		await b.wait(`document.activeElement?.type==='search'`);
		await b.type("[data-satochiche-inbox] input", "graphql");
		await b.wait(
			`document.querySelectorAll('[data-inbox-row]').length===1 && document.activeElement?.type === 'search'`,
		);
		assert.match(await b.text("[data-inbox-row]"), /GraphQL/);
		await shot("filter");
		await b.type("[data-satochiche-inbox] input", "notfound");
		await b.wait(`document.querySelector('[data-satochiche-inbox]').innerText.includes('No matches')`);
		await b.escape();
		await b.wait(`!document.querySelector('[data-satochiche-inbox] input')`);
		await b.click('[data-satochiche-inbox] button[aria-label="Filter by source"]');
		await b.evaluate(
			`(()=>{const s=document.querySelector('[data-satochiche-inbox] select');s.value=[...s.options].find(o=>o.value.includes('Configuration')).value;s.dispatchEvent(new Event('change',{bubbles:true}));})()`,
		);
		await b.wait(
			`document.querySelectorAll('[data-inbox-row]').length===1 && document.querySelector('[data-inbox-row]').dataset.inboxRow === '${data.next}'`,
		);
		await b.click('button[aria-label="Clear and close filters"]');
		await b.click(`[data-inbox-row="${data.first}"]`);
		await b.click('[data-inbox-detail] button[aria-label="Next message"]');
		await exists(`${detail(data.next)} textarea`);
		await b.click('[data-inbox-detail] button[aria-label="Previous message"]');
		await exists(`${detail(data.first)} form`);
		await press(b, "1");
		assert.match(await b.evaluate<string>(`document.activeElement?.value`), /Staging/);
		assert.equal(await count(), 5);
		await b.enter();
		assert.equal(await count(), 5);
		await b.click(`${detail(data.first)} button[type=submit]`);
		await exists(`${detail(data.next)} textarea`);
		await exists('[data-satochiche-inbox-count="2"]');
		await b.type(`${detail(data.next)} textarea`, "Stable build");
		await b.click(`${detail(data.next)} button[type=submit]`);
		await exists(`${detail(data.last)} textarea`);
		await exists(
			'[data-satochiche-inbox-open][aria-label="Inbox, 1 pending decision"] [data-satochiche-inbox-count="1"]',
		);
		await press(b, "j");
		assert.ok(await b.evaluate(`!!document.querySelector('${detail(data.last)}')`));
		await b.type(`${detail(data.last)} textarea`, "Messages");
		await b.click(`${detail(data.last)} button[type=submit]`);
		await b.wait(
			`document.querySelector('[data-inbox-group=readGroup]') && !document.querySelector('[data-inbox-detail]') && !document.querySelector('[data-satochiche-inbox-count]')`,
		);
		assert.equal(await count(), 2);
		await shot("decided");
		await b.click("[data-inbox-tab=history]");
		await b.wait(`document.querySelectorAll('[data-inbox-group=history] [data-inbox-row]').length===3`);
		await b.click(`[data-inbox-row="${data.first}"]`);
		await b.wait(`document.querySelector('[data-inbox-detail]')?.innerText.includes('Staging')`);
		await shot("history");
		await privateFeed();
		await b.click("[data-inbox-tab=waiting]");
		const alert = "[data-inbox-group=readGroup] [data-inbox-row]";
		await b.click(alert);
		await exists('[data-inbox-detail] button[data-read="alert"]');
		await shot("report");
		assert.equal(await count(), 2);
		await b.size(PHONE);
		await b.click('[data-inbox-detail] button[aria-label="Back to list"]');
		await b.click(alert);
		await exists('[data-inbox-detail] button[data-read="alert"]');
		await shot("mobile-detail");
		await b.back();
		await b.wait(
			`document.querySelector('[data-satochiche-inbox]') && !document.querySelector('[data-inbox-detail]')`,
		);
		await shot("mobile-reports");
		assert.equal(await count(), 2);
		await b.click(alert);
		await b.click('[data-inbox-detail] button[data-read="alert"]');
		await client.root(async (ctx) => {
			const inbox = await ctx.get(RequestInbox, {});
			const revision = inbox.revision.value;
			if ((await inbox.count({}, ctx)) === 2) await until(inbox.revision, (next) => next !== revision, ctx);
			const { rows } = await inbox.actionablePage({ limit: 10 }, ctx);
			assert.equal(rows.length, 1);
			assert.equal((rows[0]?.input as { runId: string }).runId, "report");
		}, context);
		await privateFeed();
		await b.size(DESKTOP);
		await page.open(`/w/${data.pi}?app=pi.coding.app`);
		await b.click(open);
		await exists("[data-inbox-group=readGroup] [data-inbox-row]");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-inbox-detail]')`), false);
		await b.click("[data-coding-inbox-entry]");
		await b.wait(`location.pathname.includes('~inbox') && !document.querySelector('[data-satochiche-inbox]')`);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(context);
	}
});

it("An authorized session, a new request while typing and a keyboard reply", { skip: BROWSER_SKIP }, async (t) => {
	const { plugins, ask } = await fixture(t);
	const page = await openPage({ plugins, shipped: [TEST_MODEL_PROVIDER], as: demoOwner, viewport: DESKTOP }, context);
	const { browser: b, server } = page;
	try {
		await language(b, "en-US,en");
		const harness = await testHarness(server, { plugins: [ask] }, context);
		try {
			const run = scripted(harness);
			const question = (text: string) =>
				run(`return await tools.satochiche__ask__tools__ask({question:${JSON.stringify(text)},options:[]})`);
			const first = await question("What should we call the new edition?");
			const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
			await page.open(`/w/${pi}?app=pi.coding.app`);
			await b.click("[data-satochiche-inbox-open]");
			const form = `[data-inbox-detail="${first.request}"]`;
			await b.wait(`document.querySelector('${form} a[href*="${harness.session}"]')`);
			await b.type(`${form} form textarea`, "Mobile edition");
			const next = await question("Which app version should we check?");
			await b.wait(
				`document.querySelector('[data-satochiche-inbox-count="2"]') && document.querySelectorAll('[data-inbox-row]').length===2 && document.querySelector('${form} button[type=submit]:enabled')`,
			);
			assert.equal(await b.evaluate(`document.activeElement?.value`), "Mobile edition");
			await press(b, "Enter", 2, false, "Enter");
			await b.wait(
				`document.querySelector('[data-inbox-detail="${next.request}"] form') && document.querySelector('[data-satochiche-inbox-count="1"]')`,
			);
			assert.deepEqual(
				await run(`return await tools.satochiche__ask__tools__read({request:${JSON.stringify(first.request)}})`),
				{ kind: "custom", text: "Mobile edition" },
			);
			await b.type("[data-inbox-detail] form textarea", "8.4.0");
			await b.click("[data-inbox-detail] button[type=submit]");
			await b.wait(`document.querySelector('[data-satochiche-inbox]').innerText.includes('You’re all caught up.')`);
			assert.deepEqual(b.errors, []);
		} finally {
			await harness.close(context);
		}
	} finally {
		await page.close(context);
	}
});

it("Mac shortcuts and remapping in native preferences on a disposable Pi", { skip: BROWSER_SKIP }, async (t) => {
	const { plugins } = await fixture(t);
	const page = await openPage({ plugins, as: demoOwner, viewport: DESKTOP }, context);
	const { browser: b, server } = page;
	try {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		await language(b, "en-US,en", "MacIntel");
		await page.open(`/w/${pi}?app=pi.coding.app`);
		const exists = (selector: string) => b.wait(`document.querySelector(${JSON.stringify(selector)})`);
		await exists("[data-satochiche-inbox-open]");
		const rail = (shown: boolean) => exists(`[data-coding-rail-collapse][aria-expanded=${shown}]`);
		await rail(true);
		await b.click("[data-message]");
		await b.wait(`document.activeElement?.matches('[data-message][data-empty]')`);
		await press(b, "b", CMD_OPTION);
		await rail(false);
		await press(b, "b", CMD_OPTION);
		await rail(true);
		await press(b, "i", CMD_OPTION);
		const help = 'button[aria-label="Keyboard shortcuts"]';
		await b.click(help);
		await b.settled("[data-inbox-keys]");
		assert.match(await b.text("[data-inbox-keys]"), /⌥⌘B/);
		await b.screenshot(join(SHOTS, "mac-keys.png"));
		await b.click("[data-inbox-keys] a");
		await exists("[data-keys-editor]");
		// The native editor is writing to the disposable test account only.
		const row = '[data-command-keys="satochiche.inbox.toggle-sidebar"]';
		await exists(`${row} [data-key="mod+alt+b"]`);
		assert.equal(
			await b.evaluate(`document.querySelectorAll('[data-command-keys^="satochiche.inbox."]').length`),
			10,
		);
		await b.type("input[data-keys-search]", "Toggle the Coding sidebar");
		await b.click(`${row} [data-key-remove="mod+alt+b"]`);
		await exists(`${row} [data-key-removed="mod+alt+b"]`);
		await b.click(`${row} [data-key-add]`);
		await b.type(`${row} input[data-key-input]`, "mod+alt+u");
		await b.click(`${row} [data-key-save]`);
		await exists(`${row} [data-key="mod+alt+u"]`);
		await b.escape();
		await b.wait(`!document.querySelector('[data-keys-editor], [data-inbox-keys]')`);
		await b.click(help);
		await b.settled("[data-inbox-keys]");
		const hints = await b.text("[data-inbox-keys]");
		assert.match(hints, /⌥⌘U/);
		assert.doesNotMatch(hints, /⌥⌘B/);
		await b.escape();
		await b.wait(`!document.querySelector('[data-inbox-keys]')`);
		await press(b, "b", CMD_OPTION);
		await rail(true);
		await press(b, "u", CMD_OPTION);
		await rail(false);
		await press(b, "u", CMD_OPTION);
		await rail(true);
		// The empty composer may take the two shortcuts. As soon as typing starts, protect the draft.
		await page.open(`/w/${pi}?app=pi.coding.app`);
		await exists("[data-satochiche-inbox-open]");
		await b.type("[data-message]", "Draft");
		await b.wait(`document.activeElement?.matches('[data-message]:not([data-empty])')`);
		await press(b, "u", CMD_OPTION);
		await press(b, "i", CMD_OPTION);
		assert.equal(await b.evaluate("document.activeElement?.textContent"), "Draft");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-satochiche-inbox]')`), false);
		await rail(true);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(context);
	}
});

it(
	"French inbox: numbers never submit choices, narrow keyboard navigation and search",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const { plugins } = await fixture(t);
		const page = await openPage({ plugins, as: demoOwner, viewport: DESKTOP }, context);
		const { browser: b, server, as: principal } = page;
		try {
			await language(b, "fr-FR,fr");
			const { pi, checkboxes, radio } = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const by = { kind: "person", person: principal.person } as const;
				const { workspace } = await makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace: pi, name: "Versions", input: { shared: false, location: null }, by },
					ctx,
				);
				const question = {
					workspace,
					by: { kind: "agent", session: sessionOf(workspace) } as const,
					why: "Form test",
					to: [principal.person],
				};
				const radio = await things.raise(
					{
						...question,
						type: Question.name,
						input: { question: "Which version?", choices: ["Stable", "Beta", "Alpha"] },
					},
					ctx,
				);
				const checkboxes = await things.raise(
					{
						...question,
						type: "satochiche.ask.choice",
						input: {
							question: "Which platforms should we test?",
							multi: true,
							options: [
								{ label: "Web", recommendation: "Check playback." },
								{ label: "TV" },
								{ label: "Mobile" },
							],
						},
					},
					ctx,
				);
				return { pi, checkboxes: checkboxes.request, radio: radio.request };
			}, context);
			const client = await server.client(principal, context);
			const pending = () => client.root(async (ctx) => (await ctx.get(RequestInbox, {})).count({}, ctx), context);
			const form = `[data-inbox-detail="${checkboxes}"]`;
			const checked = () =>
				b.evaluate<string[]>(
					`Array.from(document.querySelectorAll('${form} :checked'),box=>box.parentElement.innerText)`,
				);
			await page.open(`/w/${pi}?app=pi.coding.app`);
			await b.click("[data-satochiche-inbox-open]");
			await b.wait(`document.querySelectorAll('${form} input[type=checkbox]:enabled').length===3`);
			await b.settled(`${form} input[type=checkbox]`);
			await b.wait(
				`document.querySelector('[data-satochiche-inbox][lang="fr"] button[aria-label="Raccourcis clavier"]')`,
			);
			assert.match(await b.text("[data-inbox-group=decide]"), /À décider/);
			assert.match(await b.text("[data-inbox-group=readGroup]"), /Aucune alerte ni aucun rapport à lire/);
			assert.equal(
				await b.evaluate(`document.querySelector('[data-satochiche-inbox-open]').getAttribute('aria-label')`),
				"Inbox, 2 décisions en attente",
			);
			await b.evaluate(
				`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'1',code:'Digit1',bubbles:true,isComposing:true}))`,
			);
			assert.deepEqual(await checked(), []);
			await press(b, "1");
			await press(b, "3");
			await press(b, "3", 0, true);
			assert.equal((await checked()).length, 2);
			await press(b, "1");
			assert.deepEqual(await checked(), ["Mobile"]);
			await b.click(`${form} textarea`);
			for (const key of "123jk/") await press(b, key);
			assert.equal(await b.evaluate("document.activeElement?.value"), "123jk/");
			assert.deepEqual(await checked(), ["Mobile"]);
			assert.equal(await pending(), 2);
			await b.click(`${form} button[type=submit]`);
			await b.wait(`document.querySelector('[data-inbox-detail="${radio}"] [data-coding-answer]')`);
			await press(b, "3");
			await b.wait(`document.querySelector('[data-coding-answer="Alpha"][aria-checked=true]')`);
			await press(b, "2");
			await b.wait(`document.querySelector('[data-coding-answer="Beta"][aria-checked=true]')`);
			await press(b, "j");
			assert.equal(await pending(), 1);
			await b.escape();
			await b.wait(`document.activeElement?.dataset.inboxRow==='${radio}'`);
			await b.size(PHONE);
			await b.wait(`document.querySelector('[data-satochiche-inbox][data-split=no]')`);
			await b.enter();
			await b.wait(`document.querySelector('[data-inbox-detail="${radio}"] [data-coding-answer]')`);
			await press(b, "/");
			await b.wait(`document.activeElement?.type==='search'`);
			for (const key of "jk/123") await press(b, key);
			assert.equal(await b.evaluate("document.activeElement?.value"), "jk/123");
			await b.escape();
			await b.wait(`!document.querySelector('[data-inbox-detail], [data-satochiche-inbox] input[type=search]')`);
			await press(b, "j");
			await b.wait(`document.activeElement?.dataset.inboxRow==='${radio}'`);
			await b.enter();
			await b.wait(`document.querySelector('[data-inbox-detail="${radio}"] [data-coding-answer]')`);
			await b.escape();
			await b.wait(`document.activeElement?.dataset.inboxRow==='${radio}'`);
			assert.equal(await pending(), 1);
			assert.deepEqual(b.errors, []);
		} finally {
			await page.close(context);
		}
	},
);
