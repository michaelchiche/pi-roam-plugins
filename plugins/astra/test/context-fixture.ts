import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
	DESKTOP,
	openPage,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { pluginFixture } from "./fixture.ts";

async function patch(path: string, changes: [string, string][]) {
	let source = await readFile(path, "utf8");
	for (const [from, to] of changes) {
		assert.ok(source.includes(from), `Missing fixture anchor in ${path}: ${from}`);
		source = source.replace(from, to);
	}
	await writeFile(path, source);
}

export async function contextFixture(t: TestContext) {
	const astra = await pluginFixture(t);
	await patch(join(astra, "own.ts"), [["gpt-6.3-astra", "faux-thinking"]]);
	await patch(join(astra, "context.ts"), [["OpenAI Codex", "Faux"]]);

	await cp(join(TEST_MODEL_PROVIDER, "contract.ts"), join(astra, "faux.ts"));
	await patch(join(astra, "web.tsx"), [
		[
			'import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";',
			'import { FauxModelProvider } from "./faux.ts";',
		],
		["builtInKindOf(model.type)!", "FauxModelProvider"],
	]);

	// Pi 1.12's shipped Faux shares one catalog across all accounts. Key it by thing
	// in a temporary copy, using the same definitions for Pi's picker and worker.
	const faux = await mkdtemp(join(tmpdir(), "astra-faux-"));
	t.after(() => rm(faux, { recursive: true, force: true }));
	await cp(TEST_MODEL_PROVIDER, faux, { recursive: true });
	await patch(join(faux, "server.ts"), [
		["params: {}, members: { rows: ModelRows }", "params: { thing: ThingId }, members: { rows: ModelRows }"],
		["const INFOS = FAUX_MODELS.map(modelInfo);", "const catalogs = new Map<ThingId, typeof FAUX_MODELS>();"],
		[
			"making: async ({ thing, input }, ctx) => {",
			`making: async ({ thing, input }, ctx) => {
			const contextWindow = input.script[0] === 'Long reply' ? 872000 : 272000;
			catalogs.set(thing, FAUX_MODELS.map(model => ({ ...model, contextWindow })));`,
		],
		["host.serve(FauxModelRows, (_params, object)", "host.serve(FauxModelRows, ({ thing }, object)"],
		["constant(INFOS)", "constant(catalogs.get(thing)!.map(modelInfo))"],
		["object.get(FauxModelRows, {})", "object.get(FauxModelRows, { thing })"],
		["FAUX_MODELS.find", "catalogs.get(_thing)!.find"],
	]);
	// Echo the actual model definition with the account's own scripted reply.
	await patch(join(faux, "worker.ts"), [
		["const answered =", `script[0] += ': ' + model.contextWindow; const answered =`],
		// Inflate only the simulated prompt for this one turn so Faux reports 300k, not a huge transcript.
		[
			"return faux.provider.streamSimple(model, context, options);",
			`if (JSON.stringify(context.messages).includes("Oversize")) {
			context = {...context,messages:[...context.messages,{role:"user",content:"x".repeat(1_200_000),timestamp:Date.now()}]};
		}
		return faux.provider.streamSimple(model, context, options);`,
		],
	]);
	const page = await openPage(
		{
			plugins: [astra, ...(process.env.ASTRA_FAVORITES ? [process.env.ASTRA_FAVORITES] : [])],
			shipped: [faux],
			as: async (server, c) => person(server, { name: "Editor", in: [(await thingsStore(server.host, c)).pi] }, c),
			viewport: DESKTOP,
		},
		ctx,
	);
	t.after(() => page.close(ctx));
	const { server } = page;
	const by = await owner(server, ctx);
	const workspace = (await thingsStore(server.host, ctx)).pi;
	const provider = (name: string) =>
		testModelProvider(server, { workspace, by, name, script: [`${name} reply`] }, ctx);
	return { page, workspace, short: await provider("Short"), long: await provider("Long") };
}
