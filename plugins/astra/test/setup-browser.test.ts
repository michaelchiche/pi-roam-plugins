import assert from "node:assert/strict";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
import { type AttemptId, CredentialSignIn, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { builtInKindOf, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { CredentialSignIns } from "@earendil-works/pi-roam/v1/server/auth";
import { ConversationChoice, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { LONG, LONG_NAME, SHORT } from "../context.ts";
import { MODEL } from "../own.ts";
import { pluginFixture } from "./fixture.ts";

async function fixture(t: TestContext) {
	const page = await openPage(
		{
			plugins: [await pluginFixture(t), ...(process.env.ASTRA_FAVORITES ? [process.env.ASTRA_FAVORITES] : [])],
			as: owner,
			viewport: DESKTOP,
		},
		ctx,
	);
	t.after(() => page.close(ctx));
	const { server, as: me, browser: b } = page;
	const workspace = (await thingsStore(server.host, ctx)).pi;
	const client = await server.client(me, ctx);
	const kind = builtInKindOf("openai")!;
	const by = { kind: "person" as const, person: me.person };
	const model = ids.model(MODEL);
	const open = (attempt: AttemptId) =>
		server.host.root(async (root) => {
			const things = await root.get(Things, {});
			const { thing: provider } = await makeThing(
				things,
				kind,
				{ workspace, by, name: "OpenAI", input: { attempt } },
				root,
			);
			const { workspace: session } = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace, by, name: "Setup", input: { shared: true, model: { provider, model, thinking: "high" } } },
				root,
			);
			return { session, provider };
		}, ctx);
	return { page, b, server, workspace, me, client, kind, model, by, open };
}

it("offers only ChatGPT for a subscription and blocks a long API-key login", { skip: BROWSER_SKIP }, async (t) => {
	const { page, b, server, workspace, me, client, kind, model, by, open } = await fixture(t);
	// Disposable, synthetic sign-ins. Never open an OAuth page or authorize a request.
	const hold = (credential: object) =>
		server.host.root(async (root) => {
			const signIns = await root.get(CredentialSignIns, { person: me.person });
			return signIns.hold({ flow: flowOf(kind), credential }, root);
		}, ctx);
	const { session, provider } = await open(
		await hold({
			type: "oauth",
			access: crypto.randomUUID(),
			refresh: crypto.randomUUID(),
			expires: Date.now() + 3600000,
		}),
	);
	await page.open(`/w/${workspace}/${session}?app=pi.coding.app`);
	await b.settled("[data-astra]");
	await b.evaluate(
		`Object.defineProperty(navigator,'languages',{ configurable:true,value:['fr-FR'] }); window.dispatchEvent(new Event('languagechange'))`,
	);
	await b.wait(`document.querySelector('[data-astra]')?.getAttribute('aria-label')?.includes('Réglages Astra')`);
	await b.click("[data-astra]");
	await b.settled("[data-astra-setup]");
	await b.settled("[data-astra-popup]");
	await b.screenshot(join(SHOTS, "astra-context-setup-fr.png"));
	await b.click("[data-astra-setup]");
	await b.settled("[data-astra-profile] [data-providers-start]");
	const text = await b.text("[data-astra-profile]");
	assert.match(text, /Se connecter avec ChatGPT/);
	assert.doesNotMatch(text, /API/);
	assert.equal(await b.evaluate(`!!document.querySelector('[data-astra-create]')`), false);
	await b.screenshot(join(SHOTS, "astra-context-chatgpt-fr.png"));
	await b.escape();
	await b.wait(`!document.querySelector('[data-astra-profile]')`);
	const attempt = await hold({ type: "api_key", key: crypto.randomUUID() });
	const { thing } = await server.host.root(
		async (root) =>
			makeThing(await root.get(Things, {}), kind, { workspace, by, name: LONG_NAME, input: { attempt } }, root),
		ctx,
	);
	await client.root(async (root) => {
		const login = await root.get(kind.contract, { workspace, thing });
		await login.setOverride!({ model, patch: { contextWindow: LONG } }, root);
	}, ctx);
	await b.click("[data-astra]");
	await b.wait(`document.querySelector('[data-astra-options] [role="alert"]')?.innerText.includes('même type')`);
	assert.equal(
		await b.evaluate(`document.querySelector('[data-astra-field="context"][value="${LONG}"]')?.disabled`),
		true,
	);
	const active = await client.root(
		async (root) =>
			(await root.get(ConversationChoice, { session: ids.session(session), conversation: ROOT_MAIN })).model.value,
		ctx,
	);
	assert.equal(active?.provider, provider);
});

it(
	"creates a separate long profile through Pi sign-in without changing the existing login or chat",
	{ skip: BROWSER_SKIP },
	async (t) => {
		// Pi's offline key prompt in an isolated test server. No inference, OAuth or external account.
		const { page, b, server, workspace, client, kind, model, open } = await fixture(t);
		const attempt = await client.root(async (root) => {
			const auth = await root.get(CredentialSignIn, {});
			const attempt = await auth.start({ flow: flowOf(kind), method: "api_key" }, root);
			const question = await until(auth.attempt, (a) => a?.status === "working" && !!a.prompt, root);
			assert.ok(question?.status === "working" && question.prompt?.type === "secret");
			await auth.answer({ prompt: question.prompt.prompt, value: crypto.randomUUID() }, root);
			await until(auth.attempt, (a) => a?.status === "done", root);
			return attempt;
		}, ctx);
		const { session, provider } = await open(attempt);
		const list = () =>
			server.host.root(async (root) => {
				const choices = await root.get(SessionModels, { workspace: session, agents: "own" });
				await until(choices.complete, Boolean, root);
				return choices.list!({}, root);
			}, ctx);
		const read = (thing: typeof provider) =>
			client.root(async (root) => {
				const login = await root.get(kind.contract, { workspace, thing });
				return (await login.model!({ model }, root)).effective.contextWindow;
			}, ctx);
		assert.equal(await read(provider), SHORT);
		const path = `/w/${workspace}/${session}?app=pi.coding.app`;
		await page.open(path);
		const setup = async () => {
			await b.settled("[data-astra]");
			await b.click("[data-astra]");
			await b.settled("[data-astra-setup]");
			await b.click("[data-astra-setup]");
			await b.settled("[data-astra-profile]");
			await b.settled("[data-astra-profile] [data-providers-start]");
			assert.equal(await b.evaluate(`!!document.querySelector('[data-astra-create]')`), false);
			assert.match(await b.text("[data-astra-profile]"), /API key/);
		};
		await b.settled("[data-astra]");
		await b.click("[data-astra]");
		await b.settled("[data-astra-popup]");
		await b.click('[data-astra-field="speed"][value="fast"]');
		await b.wait(`document.querySelector('[data-astra-setup]')?.disabled`);
		await b.escape();
		await b.wait(`!document.querySelector('[data-astra-popup]')`);
		// A second tab with Pi's native Sign in again row must not adopt a new provider's attempt.
		await b.evaluate(`window.other = window.open('/w/${workspace}/t/${provider}/settings'); !!window.other`);
		const idleRow = `!!window.other?.document.querySelector('[data-providers-sign-in-again] [data-providers-start]')`;
		await b.wait(idleRow);
		const finish = async () => {
			await b.click("[data-astra-profile] [data-providers-start]");
			await b.settled('[data-providers-prompt="secret"]');
			await b.type('[data-providers-prompt="secret"]', crypto.randomUUID());
			await b.click("[data-providers-submit]");
			await b.settled("[data-astra-create]");
			assert.equal(await b.evaluate(idleRow), true);
			await client.root(async (root) => {
				const auth = await root.get(CredentialSignIn, {});
				assert.equal(auth.attempt.value?.status, "done");
			}, ctx);
		};
		await setup();
		await b.screenshot(join(SHOTS, "astra-sign-in.png"));
		const discarded = () =>
			client.root(async (root) => {
				const auth = await root.get(CredentialSignIn, {});
				await until(auth.attempt, (attempt) => attempt === null, root);
			}, ctx);
		await finish();
		// Another admin takes the name then releases it. Remounting the form cannot restore consent.
		const rename = (name: string) =>
			server.host.root(async (root) => (await root.get(Things, {})).rename({ thing: provider, name }, root), ctx);
		await rename(LONG_NAME);
		await b.wait(`document.querySelector('[data-astra-profile]')?.innerText.includes('already')`);
		await discarded();
		await rename("OpenAI");
		await b.settled("[data-astra-profile] [data-providers-start]");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-astra-create]')`), false);
		await finish();
		await b.escape();
		await b.wait(`!document.querySelector('[data-astra-profile]')`);
		await discarded();
		assert.equal((await list()).length, 1);
		await b.size(PHONE);
		await setup();
		await b.screenshot(join(SHOTS, "astra-sign-in-phone.png"));
		await finish();
		await b.click("[data-astra-create]");
		await b.wait(`document.querySelector('[data-astra-profile]')?.innerText.includes('Profile ready')`);
		await b.evaluate("window.other.close()");
		const rows = await list();
		assert.equal(rows.length, 2);
		const second = rows.find((row) => row.name === LONG_NAME);
		assert.ok(second && second.provider !== provider);
		assert.equal(await read(second.provider), LONG);
		assert.equal(await read(provider), SHORT);
		const conversation = { session: ids.session(session), conversation: ROOT_MAIN };
		const active = () =>
			client.root(async (root) => (await root.get(ConversationChoice, conversation)).model.value, ctx);
		assert.equal((await active())?.provider, provider);
		assert.deepEqual(
			rows.find((row) => row.provider === provider)?.models.filter((m) => m.model !== MODEL),
			second.models.filter((m) => m.model !== MODEL),
		);
		await b.click("[data-astra-profile] button");
		await b.wait(`!document.querySelector('[data-astra-profile]')`);
		await b.click("[data-astra]");
		await b.settled("[data-astra-popup]");
		assert.equal(
			await b.evaluate(`document.querySelector('[data-astra-field="context"]:checked').value`),
			String(SHORT),
		);
		await b.evaluate(
			`Object.defineProperty(navigator,'languages',{ configurable:true,value:['fr-FR'] }); window.dispatchEvent(new Event('languagechange'))`,
		);
		await b.wait(`document.querySelector('[data-astra]')?.getAttribute('aria-label')?.includes('Réglages Astra')`);
		const choose = async (window: number) => {
			await b.settled("[data-astra-popup]");
			await b.click(`[data-astra-field="context"][value="${window}"]`);
			await b.wait(
				`document.querySelector('[data-astra-field="context"]:checked')?.value==='${window}' && !document.querySelector('[data-astra-apply]')?.disabled`,
			);
			await b.evaluate(
				`new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))`,
			);
			await b.settled("[data-astra-apply]");
		};
		for (const size of [LONG, SHORT]) {
			await choose(size);
			if (size === LONG) {
				assert.match(await b.text("[data-astra-context-note]"), /Astra · 872 k/);
				await b.screenshot(join(SHOTS, "astra-context-fr.png"));
			} else assert.match(await b.text("[data-astra-context-note]"), /\/compact/);
			await b.click("[data-astra-apply]");
			await b.wait(`!document.querySelector('[data-astra-popup]')`);
			assert.deepEqual(await active(), {
				provider: size === LONG ? second.provider : provider,
				model,
				thinking: "high",
			});
			await b.click("[data-astra]");
		}
		// Simulate an admin clearing the override with a draft open. Do not silently retarget or make a duplicate.
		await choose(LONG);
		await client.root(async (root) => {
			const login = await root.get(kind.contract, { workspace, thing: second.provider });
			await login.setOverride!({ model, patch: { contextWindow: null } }, root);
		}, ctx);
		await b.wait(
			`document.querySelector('[data-astra-apply]')?.disabled && document.querySelector('[data-astra-options] [role="alert"]')`,
		);
		assert.equal((await active())?.provider, provider);
		await b.escape();
		await b.wait(`!document.querySelector('[data-astra-popup]')`);
		await b.click("[data-astra]");
		await b.settled("[data-astra-setup]");
		await b.click("[data-astra-setup]");
		await b.wait(`document.querySelector('[data-astra-profile]')?.innerText.includes('existe déjà')`);
		assert.equal(await b.evaluate(`!!document.querySelector('[data-astra-profile] [data-providers-start]')`), false);
		assert.equal((await list()).length, 2);
	},
);
