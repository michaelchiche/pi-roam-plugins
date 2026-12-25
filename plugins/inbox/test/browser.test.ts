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
} from "@earendil-works/pi-roam/v1/testing";

import { fixture, scripted } from "./fixture.ts";

// DevTools modifier mask: Alt 1, Control 2, Meta 4, Shift 8.
const CTRL_ALT = 3,
	CMD_OPTION = 5,
	SHIFT = 8;
async function press(
	b: Awaited<ReturnType<typeof openPage>>["browser"],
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
it("Inbox personnelle : 3 décisions, 2 rapports, réponse, historique et mobile", { skip: BROWSER_SKIP }, async (t) => {
	const { temp, plugins } = await fixture(t, true);
	const page = await openPage({ plugins, as: owner, viewport: { ...DESKTOP, width: 1440 } }, context);
	const { browser: b, server, as: principal } = page;
	const by = { kind: "person", person: principal.person } as const;
	try {
		const data = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const { workspace } = await makeWorkspace(
				things,
				Project,
				{ workspace: pi, name: "Demo", input: { folder: temp }, by },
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
			const reports = await makeSession("Rapports");
			for (const alert of [false, true]) {
				await things.raise(
					{
						workspace: reports,
						by: { kind: "agent", session: sessionOf(reports) },
						type: "hermes.reports.report",
						input: {
							heading: alert ? "Tests · Alerte" : "Notes de version",
							summary: alert ? "Une requête GraphQL échoue en préproduction." : "Deux nouveaux champs.",
							runId: alert ? "alerte" : "rapport",
						},
						why: "Rapport de démonstration",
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
							why: "Pour préparer la prochaine livraison.",
							to: [by.person],
						},
						ctx,
					)
				).request;
			};
			const last = await ask("Recherche", "Quels résultats afficher en premier ?");
			const next = await ask("Configuration", "Quelle configuration utiliser pour la recette ?");
			const session = await makeSession("Reprise de lecture");
			const first = (
				await things.raise(
					{
						workspace: session,
						by: { kind: "agent", session: sessionOf(session) },
						type: "hermes.ask.choice",
						input: {
							question: "Où lancer la recette du lecteur vidéo ?",
							options: [
								{
									label: "Préproduction",
									recommendation: "La version du lecteur est la même qu’en production.",
								},
								{ label: "DEV2", description: "Le prochain lecteur y est déjà activé." },
							],
						},
						why: "La correction de la reprise de lecture est prête. Les tests locaux passent. Il reste à vérifier le parcours complet avec un compte de test.",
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
		const guest = await person(server, { name: "Visiteur", in: [data.pi], role: "viewer" }, context);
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
					`Array.from(document.querySelectorAll('[data-hermes-inbox], [data-hermes-inbox] article, [data-inbox-row], [data-inbox-detail] form, [data-inbox-keys]')).every(el=>el.scrollWidth<=el.clientWidth+1)`,
				),
				true,
				`pas de débordement : ${name}`,
			);
			await b.screenshot(join(SHOTS, `${name}.png`));
		};
		const exists = (selector: string) => b.wait(`document.querySelector(${JSON.stringify(selector)})`);
		const detail = (id: string) => `[data-inbox-detail="${id}"]`;
		const open = "[data-hermes-inbox-open]";
		await page.open(`/w/${data.pi}?app=pi.coding.app`);
		await exists('[data-hermes-inbox-count="3"]');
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
		await shot("desktop");
		await b.click('button[aria-label="Raccourcis clavier"]');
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
		await b.click(`${detail(data.first)} button[aria-label^="Préciser mon choix"]`);
		await b.wait(`document.activeElement?.type==='text'`);
		for (const key of "123jk/") await press(b, key);
		assert.equal(await b.evaluate("document.activeElement?.value"), "123jk/");
		await b.escape();
		await b.wait(`document.activeElement?.getAttribute('aria-label')?.startsWith('Préciser mon choix')`);
		await press(b, "2", SHIFT);
		assert.match(await b.evaluate<string>(`document.activeElement?.innerText`), /DEV2/);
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
		await b.click('[data-inbox-detail] button[aria-label="Message précédent"]');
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
		await exists('[data-hermes-inbox][data-split="no"][data-selected="no"] [data-inbox-row]');
		await b.settled("[data-inbox-row]");
		await shot("mobile");
		await b.click('button[aria-label="Raccourcis clavier"]');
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
		await exists('[data-hermes-inbox][data-split="yes"]');
		await press(b, "/");
		await b.wait(`document.activeElement?.type==='search'`);
		await b.type("[data-hermes-inbox] input", "preproduction");
		await b.wait(
			`document.querySelectorAll('[data-inbox-row]').length===1 && document.activeElement?.type === 'search'`,
		);
		assert.match(await b.text("[data-inbox-row]"), /GraphQL/);
		await shot("filter");
		await b.type("[data-hermes-inbox] input", "introuvable");
		await b.wait(`document.querySelector('[data-hermes-inbox]').innerText.includes('Aucun résultat')`);
		await b.escape();
		await b.wait(`!document.querySelector('[data-hermes-inbox] input')`);
		await b.click('[data-hermes-inbox] button[aria-label="Filtrer par source"]');
		await b.evaluate(
			`(()=>{const s=document.querySelector('[data-hermes-inbox] select');s.value=[...s.options].find(o=>o.value.includes('Configuration')).value;s.dispatchEvent(new Event('change',{bubbles:true}));})()`,
		);
		await b.wait(
			`document.querySelectorAll('[data-inbox-row]').length===1 && document.querySelector('[data-inbox-row]').dataset.inboxRow === '${data.next}'`,
		);
		await b.click('button[aria-label="Fermer et effacer les filtres"]');
		await b.click(`[data-inbox-row="${data.first}"]`);
		await b.click('[data-inbox-detail] button[aria-label="Message suivant"]');
		await exists(`${detail(data.next)} textarea`);
		await b.click('[data-inbox-detail] button[aria-label="Message précédent"]');
		await exists(`${detail(data.first)} form`);
		await press(b, "1");
		assert.match(await b.evaluate<string>(`document.activeElement?.innerText`), /Préproduction/);
		assert.equal(await count(), 5);
		await b.enter();
		await exists(`${detail(data.next)} textarea`);
		await exists('[data-hermes-inbox-count="2"]');
		await b.type(`${detail(data.next)} textarea`, "Version stable");
		await b.click(`${detail(data.next)} button[type=submit]`);
		await exists(`${detail(data.last)} textarea`);
		await exists('[data-hermes-inbox-count="1"]');
		await press(b, "j");
		assert.ok(await b.evaluate(`!!document.querySelector('${detail(data.last)}')`));
		await b.type(`${detail(data.last)} textarea`, "Messages");
		await b.click(`${detail(data.last)} button[type=submit]`);
		await b.wait(
			`document.querySelector('[data-inbox-group=readGroup]') && !document.querySelector('[data-inbox-detail]') && !document.querySelector('[data-hermes-inbox-count]')`,
		);
		assert.equal(await count(), 2);
		await shot("decided");
		await b.click("[data-inbox-tab=history]");
		await b.wait(`document.querySelectorAll('[data-inbox-group=history] [data-inbox-row]').length===3`);
		await b.click(`[data-inbox-row="${data.first}"]`);
		await b.wait(`document.querySelector('[data-inbox-detail]')?.innerText.includes('Préproduction')`);
		await shot("history");
		await privateFeed();
		await b.click("[data-inbox-tab=waiting]");
		const alert = "[data-inbox-group=readGroup] [data-inbox-row]";
		await b.click(alert);
		await exists('[data-inbox-detail] button[data-read="alerte"]');
		await shot("report");
		assert.equal(await count(), 2);
		await b.size(PHONE);
		await b.click('[data-inbox-detail] button[aria-label="Retour à la liste"]');
		await b.click(alert);
		await exists('[data-inbox-detail] button[data-read="alerte"]');
		await shot("mobile-detail");
		await b.back();
		await b.wait(`document.querySelector('[data-hermes-inbox]') && !document.querySelector('[data-inbox-detail]')`);
		await shot("mobile-reports");
		assert.equal(await count(), 2);
		await b.click(alert);
		await b.click('[data-inbox-detail] button[data-read="alerte"]');
		await client.root(async (ctx) => {
			const inbox = await ctx.get(RequestInbox, {});
			const revision = inbox.revision.value;
			if ((await inbox.count({}, ctx)) === 2) await until(inbox.revision, (next) => next !== revision, ctx);
			const { rows } = await inbox.actionablePage({ limit: 10 }, ctx);
			assert.equal(rows.length, 1);
			assert.equal((rows[0]?.input as { runId: string }).runId, "rapport");
		}, context);
		await privateFeed();
		await b.size(DESKTOP);
		await page.open(`/w/${data.pi}?app=pi.coding.app`);
		await b.click(open);
		await exists("[data-inbox-group=readGroup] [data-inbox-row]");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-inbox-detail]')`), false);
		await b.click("[data-coding-inbox-entry]");
		await b.wait(`location.pathname.includes('~inbox') && !document.querySelector('[data-hermes-inbox]')`);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(context);
	}
});

it(
	"session autorisée, arrivée en direct pendant la saisie et réponse au clavier",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const { plugins, ask } = await fixture(t);
		const page = await openPage({ plugins, shipped: [TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
		const { browser: b, server } = page;
		try {
			const harness = await testHarness(server, { plugins: [ask] }, context);
			try {
				const run = scripted(harness);
				const question = (text: string) =>
					run(`return await tools.hermes__ask__tools__ask({question:${JSON.stringify(text)},options:[]})`);
				const first = await question("Quel titre donner à la nouvelle édition ?");
				const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
				await page.open(`/w/${pi}?app=pi.coding.app`);
				await b.click("[data-hermes-inbox-open]");
				const form = `[data-inbox-detail="${first.request}"]`;
				await b.wait(`document.querySelector('${form} a[href*="${harness.session}"]')`);
				await b.type(`${form} form input[type=text]`, "Édition mobile");
				const next = await question("Quelle version de l’application faut-il vérifier ?");
				await b.wait(
					`document.querySelector('[data-hermes-inbox-count="2"]') && document.querySelectorAll('[data-inbox-row]').length===2 && document.querySelector('${form} button[type=submit]:enabled')`,
				);
				assert.equal(await b.evaluate(`document.activeElement?.value`), "Édition mobile");
				await b.enter();
				await b.wait(
					`document.querySelector('[data-inbox-detail="${next.request}"] form') && document.querySelector('[data-hermes-inbox-count="1"]')`,
				);
				assert.deepEqual(
					await run(`return await tools.hermes__ask__tools__read({request:${JSON.stringify(first.request)}})`),
					{ text: "Édition mobile" },
				);
				await b.type("[data-inbox-detail] form input[type=text]", "8.4.0");
				await b.enter();
				await b.wait(`document.querySelector('[data-hermes-inbox]').innerText.includes('Tout est à jour.')`);
				assert.deepEqual(b.errors, []);
			} finally {
				await harness.close(context);
			}
		} finally {
			await page.close(context);
		}
	},
);

it(
	"raccourcis Mac et réaffectation dans les préférences natives du Pi temporaire",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const { plugins } = await fixture(t);
		const page = await openPage({ plugins, as: owner, viewport: DESKTOP }, context);
		const { browser: b, server } = page;
		try {
			const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
			await b.call("Emulation.setUserAgentOverride", {
				userAgent: await b.evaluate<string>("navigator.userAgent"),
				platform: "MacIntel",
			});
			await page.open(`/w/${pi}?app=pi.coding.app`);
			const exists = (selector: string) => b.wait(`document.querySelector(${JSON.stringify(selector)})`);
			await exists("[data-hermes-inbox-open]");
			const rail = (shown: boolean) => exists(`[data-coding-rail-collapse][aria-expanded=${shown}]`);
			await rail(true);
			await b.click("[data-message]");
			await b.wait(`document.activeElement?.matches('[data-message][data-empty]')`);
			await press(b, "b", CMD_OPTION);
			await rail(false);
			await press(b, "b", CMD_OPTION);
			await rail(true);
			await press(b, "i", CMD_OPTION);
			const help = 'button[aria-label="Raccourcis clavier"]';
			await b.click(help);
			await b.settled("[data-inbox-keys]");
			assert.match(await b.text("[data-inbox-keys]"), /⌥⌘B/);
			await b.screenshot(join(SHOTS, "mac-keys.png"));
			await b.click("[data-inbox-keys] a");
			await exists("[data-keys-editor]");
			// The native editor is writing to the disposable test account only.
			const row = '[data-command-keys="hermes.inbox.toggle-sidebar"]';
			await exists(`${row} [data-key="mod+alt+b"]`);
			assert.equal(await b.evaluate(`document.querySelectorAll('[data-command-keys^="hermes.inbox."]').length`), 10);
			await b.type("input[data-keys-search]", "Replier ou déplier");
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
			await exists("[data-hermes-inbox-open]");
			await b.type("[data-message]", "Brouillon");
			await b.wait(`document.activeElement?.matches('[data-message]:not([data-empty])')`);
			await press(b, "u", CMD_OPTION);
			await press(b, "i", CMD_OPTION);
			assert.equal(await b.evaluate("document.activeElement?.textContent"), "Brouillon");
			assert.equal(await b.evaluate(`!!document.querySelector('[data-hermes-inbox]')`), false);
			await rail(true);
			assert.deepEqual(b.errors, []);
		} finally {
			await page.close(context);
		}
	},
);

it(
	"chiffres : choix multiples et question Pi sans envoi implicite, clavier et recherche en vue étroite",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const { plugins } = await fixture(t);
		const page = await openPage({ plugins, as: owner, viewport: DESKTOP }, context);
		const { browser: b, server, as: principal } = page;
		try {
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
					why: "Test des formulaires",
					to: [principal.person],
				};
				const radio = await things.raise(
					{
						...question,
						type: Question.name,
						input: { question: "Quelle version ?", choices: ["Stable", "Bêta", "Alpha"] },
					},
					ctx,
				);
				const checkboxes = await things.raise(
					{
						...question,
						type: "hermes.ask.choice",
						input: {
							question: "Où tester ?",
							multi: true,
							options: [
								{ label: "Web", recommendation: "Vérifier le lecteur." },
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
			await b.click("[data-hermes-inbox-open]");
			await b.wait(`document.querySelectorAll('${form} input[type=checkbox]:enabled').length===3`);
			await b.settled(`${form} input[type=checkbox]`);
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
			await b.click(`${form} input[type=text]`);
			for (const key of "123jk/") await press(b, key);
			assert.equal(await b.evaluate("document.activeElement?.value"), "123jk/");
			assert.deepEqual(await checked(), ["Mobile"]);
			assert.equal(await pending(), 2);
			await b.enter();
			await b.wait(`document.querySelector('[data-inbox-detail="${radio}"] [data-coding-answer]')`);
			await press(b, "3");
			await b.wait(`document.querySelector('[data-coding-answer="Alpha"][aria-checked=true]')`);
			await press(b, "2");
			await b.wait(`document.querySelector('[data-coding-answer="Bêta"][aria-checked=true]')`);
			await press(b, "j");
			assert.equal(await pending(), 1);
			await b.escape();
			await b.wait(`document.activeElement?.dataset.inboxRow==='${radio}'`);
			await b.size(PHONE);
			await b.wait(`document.querySelector('[data-hermes-inbox][data-split=no]')`);
			await b.enter();
			await b.wait(`document.querySelector('[data-inbox-detail="${radio}"] [data-coding-answer]')`);
			await press(b, "/");
			await b.wait(`document.activeElement?.type==='search'`);
			for (const key of "jk/123") await press(b, key);
			assert.equal(await b.evaluate("document.activeElement?.value"), "jk/123");
			await b.escape();
			await b.wait(`!document.querySelector('[data-inbox-detail], [data-hermes-inbox] input[type=search]')`);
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
