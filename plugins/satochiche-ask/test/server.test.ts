import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { after, before, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	editor,
	Request,
	type RequestId,
	RequestInbox,
} from "@earendil-works/pi-roam/v1";
import { CodemodeKind } from "@earendil-works/pi-roam/v1/harness";
import {
	ids,
	kindServer,
	owner,
	runTool,
	TEST_MODEL_PROVIDER,
	testHarness,
	testServer,
	thingsStore,
	toolNames,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { ChoiceRequest, Tools } from "../contract.ts";
import { Answers } from "../own.ts";
import serverFacet from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const input = {
	question: "Quel format ?",
	context: "Pour demain",
	options: [{ label: "Note" }, { label: "Diaporama" }],
};

it("accepts a custom reply even with choices and refuses blank text", () => {
	assert.equal(ChoiceRequest.name, "satochiche.ask.choice");
	assert.equal(ChoiceRequest.atLeast, editor);
	assert.equal(ChoiceRequest.raisedBy, "agents");
	assert.equal(ChoiceRequest.workerRaise, true);
	assert.equal(ChoiceRequest.describeInput(input), input.question);
	assert.deepEqual(ChoiceRequest.inputAt({ ...input, options: [] }), { ...input, options: [] });
	assert.throws(() => ChoiceRequest.inputAt({ ...input, question: "" }));
	assert.throws(() => ChoiceRequest.validateAnswer(input, { text: "   " }));
	ChoiceRequest.validateAnswer(input, { text: "Audio" });
});

it("keeps existing question and answer records readable", () => {
	assert.deepEqual(ChoiceRequest.inputAt(input, 1), input);
	assert.deepEqual(ChoiceRequest.answerAt({ text: "Note" }, 1), { text: "Note" });
});

const preview = { src: "data:image/png;base64,AAAA", alt: "Page blanche" };
it("reads old illustrated cards without adding a recommendation", () => {
	const old = { ...input, options: [{ label: "Note", image: preview }] };
	assert.deepEqual(ChoiceRequest.inputAt(old, 2), old);
	assert.deepEqual(ChoiceRequest.answerAt({ text: "Note" }, 2), { text: "Note" });
});

it("preserves v3 recommendations and answers without inferring an alternatives request", () => {
	const old = { ...input, options: [{ label: "Note", recommendation: "Elle est plus courte." }, { label: "Slides" }] };
	assert.deepEqual(ChoiceRequest.inputAt(old, 3), old);
	const answer = { text: "Propose-moi autre chose." };
	assert.deepEqual(ChoiceRequest.answerAt(answer, 3), answer);
});

it("preserves v4 cards without inferring a comparison from separate images", () => {
	const old = { ...input, options: input.options.map((option) => ({ ...option, image: preview })) };
	assert.deepEqual(ChoiceRequest.inputAt(old, 4), old);
	const answer = { text: "Other ideas", alternatives: true };
	assert.deepEqual(ChoiceRequest.answerAt(answer, 4), answer);
});

const change = { kind: "code", before: "if (ok) save();", after: "if (ok) {\n  save();\n}" };
it("accepts one or two bounded explanations without inventing any for v5 cards", () => {
	const old = { ...input, options: [{ label: "Style", comparison: change }] };
	assert.deepEqual(ChoiceRequest.inputAt(old, 5), old);
	const historic = { text: "Note\nDiaporama" };
	assert.deepEqual(ChoiceRequest.answerAt(historic, 5), historic);
	const check = (questions: unknown) => ChoiceRequest.inputAt({ ...input, options: [{ label: "Memo", questions }] });
	const qa = { question: "How long?", answer: "One page." };
	check([qa]);
	check([qa, { question: "Printed?", answer: "Yes." }]);
	for (const bad of [
		[],
		[qa, qa, qa],
		[{ ...qa, question: " " }],
		[{ ...qa, answer: "\t" }],
		[{ ...qa, question: "?".repeat(121) }],
		[{ ...qa, answer: "!".repeat(601) }],
	])
		assert.throws(() => check(bad));
});

it("distinguishes identical text and validates selections at the server boundary", () => {
	const multi = { ...input, multi: true };
	const both = { kind: "selection", selected: ["Note", "Diaporama"], text: "Note\nDiaporama" };
	const noted = { ...both, selected: ["Note"], note: "Diaporama" };
	const check = (reply: unknown) => ChoiceRequest.validateAnswer(multi, ChoiceRequest.answerAt(reply));
	check(both);
	check(noted);
	assert.notDeepEqual(ChoiceRequest.answerAt(both), ChoiceRequest.answerAt(noted));
	check({ kind: "alternatives", alternatives: true, text: "Please suggest other options." });
	for (const bad of [
		{ text: "note only" },
		{ kind: "custom", text: "memo" },
		{ kind: "selection", text: "Note" },
		{ ...noted, selected: [] },
		{ ...both, selected: ["Diaporama", "Note"] },
		{ ...both, selected: ["Note", "Note"] },
		{ ...both, selected: ["Unknown"] },
		{ ...both, alternatives: true },
		{ ...noted, text: "Something else" },
		{ ...noted, kind: "custom" },
	])
		assert.throws(() => check(bad));
	assert.throws(() => ChoiceRequest.validateAnswer(input, both));
	ChoiceRequest.validateAnswer(input, { ...noted, text: "Note\nPrécision : Diaporama" });
	ChoiceRequest.validateAnswer(input, { ...noted, text: "Note\nNote: Diaporama" });
	ChoiceRequest.validateAnswer({ ...multi, options: [] }, { kind: "custom", text: "memo" });
});

it("requires two nonblank, bounded examples of the same kind and only inline images", () => {
	const check = (comparison: unknown) =>
		ChoiceRequest.inputAt({ ...input, options: [{ label: "Style", comparison }] });
	check(change);
	check({ ...change, kind: "text" });
	check({ kind: "image", before: preview, after: { ...preview, src: "data:image/png;base64,BBBB" } });
	for (const bad of [
		{ kind: "code", after: "only one side" },
		{ ...change, before: " \n " },
		{ ...change, after: "a".repeat(1201) },
		{ ...change, before: preview },
		{ kind: "image", before: { ...preview, src: "https://example.com/image.jpg" }, after: preview },
		{ kind: "image", before: preview, after: { ...preview, alt: "" } },
	])
		assert.throws(() => check(bad));
});

it("rejects blank and oversized recommendation reasons", () => {
	for (const recommendation of ["", "  ", "x".repeat(181)])
		assert.throws(() => ChoiceRequest.inputAt({ ...input, options: [{ label: "Note", recommendation }] }));
});

it("allows bounded inline previews only", () => {
	const withPreview = (src: string, alt = preview.alt) =>
		ChoiceRequest.inputAt({ ...input, options: [{ label: "Note", image: { src, alt } }] });
	for (const type of ["png", "jpeg", "webp"]) withPreview(`data:image/${type};base64,AAAA`);
	for (const bad of [
		"https://example.com/image.jpg",
		"file:///image.png",
		"data:image/svg+xml;base64,AAAA",
		"data:image/png;base64,",
		preview.src + "A".repeat(120000),
	])
		assert.throws(() => withPreview(bad));
	assert.throws(() => withPreview(preview.src, "  "));
});

// Keep the isolated plugin out of the SDK's built-ins and away from its install root in the OS temp directory.
let folder: string;
before(async () => {
	folder = await mkdtemp(join(ROOT, "node_modules", "satochiche-ask-test-"));
	for (const file of await readdir(ROOT, { withFileTypes: true }))
		if (file.isFile()) await copyFile(join(ROOT, file.name), join(folder, file.name));
	const scope = join(folder, "node_modules", "@earendil-works");
	await mkdir(scope, { recursive: true });
	await symlink(join(ROOT, "node_modules", "@earendil-works", "pi-roam"), join(scope, "pi-roam"), "dir");
});
after(async () => {
	if (folder) await rm(folder, { recursive: true, force: true });
});

it("withholds ask when read is off, including calls offered before the switch changed", async (t) => {
	const world = await kindServer({ name: "satochiche.ask", root: folder, server: serverFacet }, Tools, context);
	t.after(() => world.close());
	const session = ids.session("choices");
	const workspace = await world.workspace(session);
	const person = await world.person("Eve", workspace);
	const thing = await world.thingIn(workspace, "Choix", { disabled: [] });
	const at = { session, workspace };
	const ask = "satochiche__ask__tools__ask";
	const read = "satochiche__ask__tools__read";
	const flip = (tool: "ask" | "read", on: boolean) =>
		world.holding(person, workspace, thing, async (ref, ctx) => {
			assert.ok(ref.switchTool);
			return ref.switchTool({ tool, on }, ctx);
		});
	await world.giving(at, [thing], async (part, ctx) => {
		assert.deepEqual(toolNames(part), [ask, read]);
		const changed = Promise.withResolvers<void>();
		assert.ok(part.again);
		const stop = part.again(changed.resolve);
		try {
			assert.deepEqual(await flip("read", false), ["read"]);
			await changed.promise;
		} finally {
			stop();
		}
		const blocked = { code: "forbidden", message: /switched off/ };
		await assert.rejects(runTool(part, ask, { question: "Quel format ?", options: [] }, ctx), blocked);
		await assert.rejects(runTool(part, read, { request: "previous" }, ctx), blocked);
	});
	await world.giving(at, [thing], async (part) => {
		assert.deepEqual(toolNames(part), []);
		assert.equal(part.kindTools, undefined);
	});
	// Granting read again must not undo the person's independent choice to disable ask.
	assert.deepEqual(await flip("ask", false), ["ask", "read"]);
	await world.giving(at, [thing], async (part) => assert.deepEqual(toolNames(part), []));
	assert.deepEqual(await flip("read", true), ["ask"]);
	await world.giving(at, [thing], async (part, ctx) => {
		assert.deepEqual(toolNames(part), [read]);
		await world.giving(at, [], async (empty) => assert.deepEqual(toolNames(empty), []));
		await assert.rejects(runTool(part, read, { request: "previous" }, ctx), {
			code: "forbidden",
			message: /no longer given/,
		});
	});
});

async function withAgent(t: TestContext) {
	const server = await testServer({ plugins: [folder, TEST_MODEL_PROVIDER] }, context);
	let closeWorker: (() => Promise<void>) | undefined;
	t.after(async () => {
		try {
			await closeWorker?.();
		} finally {
			await server.close(context);
		}
	});
	const harness = await testHarness(server, { plugins: [folder] }, context);
	closeWorker = () => harness.close(context);
	const run = async (code: string) => {
		harness.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("OK")]),
		]);
		assert.equal((await harness.ask("Test", context)).status, "done");
		const result = harness.results().at(-1);
		assert.ok(result && !result.isError, result?.text);
		return JSON.parse(result.text.slice(result.text.indexOf("{")));
	};
	const principal = await owner(server, context);
	const things = await thingsStore(server.host, context);
	const where = { workspace: harness.workspace, by: { kind: "person", person: principal.person } } as const;
	return { server, harness, run, principal, things, where };
}

it("does not expose ask in Code Mode or create an Inbox card when a local override disables read", async (t) => {
	const { server, harness, run, principal, things, where } = await withAgent(t);
	const local = await things.make(
		{ ...where, kind: Tools.name, name: "Sans lecture", input: { disabled: ["read"] } },
		context,
	);
	await harness.held(local, (entry) => entry.granted.has("use"), context);
	const result = await run(`
		try { return await tools.satochiche__ask__tools__ask({question:"Quel format ?", options:[]}) }
		catch (error) { return {error: String(error), docs: await api("satochiche__ask__tools")} }
	`);
	assert.match(result.error, /satochiche__ask__tools__ask/);
	assert.match(result.docs, /satochiche__ask__tools__config/);
	assert.doesNotMatch(result.docs, /satochiche__ask__tools__(ask|read)|Use ask/);
	assert.equal(harness.sections().has("satochiche_choices"), false);
	await server.host.root(
		async (ctx) => {
			const inbox = await ctx.get(RequestInbox, {});
			const open = await inbox.actionablePage({ limit: 10 }, ctx);
			assert.ok(!open.rows.some((row) => row.type === ChoiceRequest.name));
		},
		context,
		{ principal },
	);
	assert.deepEqual(harness.errors, []);
	assert.deepEqual(server.errors, []);
});

it("rejects ambiguous examples and counts both sides towards the image limit", async (t) => {
	const { run } = await withAgent(t);
	const invalidExamples = await run(`
		const image = (letter) => ({src:"data:image/png;base64," + letter.repeat(115000),alt:letter});
		const pair = {kind:"image",before:image("A"),after:image("B")};
		const errors = [];
		for (const options of [
			[{image: image("A"), comparison:pair}],
			[{comparison:{kind:"code",before:"a",after:"a"}}],
			[{comparison:{...pair,after:pair.before}}],
			[{comparison:pair},{image:image("C")},{image:image("D")}],
		]) {
			options[0].recommendation = "Shorter";
			try {
				await tools.satochiche__ask__tools__ask({question:"Which?",options:options.map((o,i) => ({...o,label:String(i)}))});
			} catch (error) { errors.push(String(error)) }
		}
		return {errors}
	`);
	assert.equal(invalidExamples.errors.length, 4);
	assert.match(invalidExamples.errors[0], /either image or comparison/);
	assert.match(invalidExamples.errors[1], /omit the comparison/);
	assert.match(invalidExamples.errors[2], /omit the comparison/);
	assert.match(invalidExamples.errors[3], /450000/);
});

it("offers the seeded tool, places the request in the Inbox and returns only its session's answer", async (t) => {
	const { server, harness, run, principal, things, where } = await withAgent(t);
	const recommendation = "Une page suffit pour la réunion de demain.";
	for (const options of [input.options, input.options.map((option) => ({ ...option, recommendation }))]) {
		const invalid = await run(
			`try {return await tools.satochiche__ask__tools__ask(${JSON.stringify({ ...input, options })})} catch (error) {return {error: String(error)}}`,
		);
		assert.match(invalid.error, /recommendation on exactly one option/);
	}
	const illustrated = {
		...input,
		options: [
			{
				label: "Note",
				image: preview,
				recommendation,
				questions: [{ question: "Combien de pages ?", answer: "Une seule." }],
			},
			{ label: "Diaporama", comparison: { kind: "text", before: "OK", after: "Présenter" } },
		],
	};
	const receipt = await run(`return await tools.satochiche__ask__tools__ask(${JSON.stringify(illustrated)})`);
	assert.equal(receipt.status, "open");
	assert.match(
		harness.sections().get("satochiche_choices") ?? "",
		/satochiche__ask__tools__ask.*recommendation on exactly one option/,
	);
	assert.match(harness.sections().get("satochiche_choices") ?? "", /Only when.*before and after.*not screenshots/);
	const request: RequestId = receipt.request;
	await server.host.root(
		async (ctx) => {
			const inbox = await ctx.get(RequestInbox, {});
			const open = await inbox.actionablePage({ limit: 10 }, ctx);
			assert.ok(open.rows.some((row) => row.request === request && row.type === ChoiceRequest.name));
			const card = await ctx.get(Request, { request });
			assert.ok(card.read && card.answer);
			const view = await card.read({}, ctx);
			assert.equal(view.type, ChoiceRequest.name);
			assert.equal(view.why, input.context);
			assert.deepEqual(view.input, illustrated);
			assert.equal(view.canAnswer, true);
			assert.equal((await card.answer({ answer: { text: "Audio" } }, ctx))?.kind, "resolved");
		},
		context,
		{ principal },
	);
	assert.deepEqual(await run(`return await tools.satochiche__ask__tools__read({request:"${request}"})`), {
		text: "Audio",
	});
	await assert.rejects(
		server.host.root(async (ctx) => (await ctx.get(Answers, {})).read({ request }, ctx), context, {
			principal: { kind: "worker", session: ids.session("another-session") },
		}),
	);
	await assert.rejects(
		server.host.root(async (ctx) => (await ctx.get(Answers, {})).read({ request }, ctx), context, { principal }),
	);
	const next = await run(`return await tools.satochiche__ask__tools__ask(${JSON.stringify(illustrated)})`);
	const alternative = { text: "Propose-moi autre chose.\nPlus court", alternatives: true };
	await server.host.root(
		async (ctx) => {
			const card = await ctx.get(Request, { request: next.request });
			assert.ok(card.answer);
			assert.equal((await card.answer({ answer: alternative }, ctx))?.kind, "resolved");
		},
		context,
		{ principal },
	);
	assert.deepEqual(
		await run(`return await tools.satochiche__ask__tools__read({request:"${next.request}"})`),
		alternative,
	);
	assert.match(harness.sections().get("satochiche_choices") ?? "", /alternatives is true.*different options/);

	const extra = await run(
		`return await tools.satochiche__ask__tools__ask(${JSON.stringify({ ...illustrated, multi: true })})`,
	);
	const mixed = { kind: "selection", selected: ["Note"], note: "Diaporama", text: "Note\nDiaporama" };
	await server.host.root(
		async (ctx) => {
			const card = await ctx.get(Request, { request: extra.request });
			assert.ok(card.answer);
			await assert.rejects(card.answer({ answer: { kind: "custom", text: "Not a choice" } }, ctx));
			assert.equal((await card.answer({ answer: mixed }, ctx))?.kind, "resolved");
		},
		context,
		{ principal },
	);
	assert.deepEqual(await run(`return await tools.satochiche__ask__tools__read({request:"${extra.request}"})`), mixed);
	// A local override replaces the inherited preferences, without losing past answers.
	const local = await things.make(
		{ ...where, kind: Tools.name, name: "Lecture seule", input: { disabled: ["ask", "manage"] } },
		context,
	);
	await harness.held(local, (entry) => entry.granted.has("use"), context);
	assert.deepEqual(await run(`return await tools.satochiche__ask__tools__read({request:"${request}"})`), {
		text: "Audio",
	});
	const { docs } = await run('return {docs: await api("satochiche__ask__tools")}');
	assert.match(docs, /satochiche__ask__tools__read/);
	assert.doesNotMatch(docs, /satochiche__ask__tools__(ask|switch|make|config)|Use ask/);
	const guidance = harness.sections().get("satochiche_choices") ?? "";
	assert.match(guidance, /satochiche__ask__tools__read/);
	assert.doesNotMatch(guidance, /satochiche__ask__tools__ask|ask again/);

	const off = await things.make(
		{ ...where, kind: CodemodeKind.name, name: "Sans scripts", input: { enabled: false } },
		context,
	);
	await harness.held(off, (entry) => entry.granted.has("use"), context);
	harness.respond([fauxAssistantMessage([fauxText("OK")])]);
	assert.equal((await harness.ask("Test", context)).status, "done");
	assert.equal(harness.sections().has("codemode"), false);
	assert.equal(harness.sections().has("satochiche_choices"), false);
	assert.deepEqual(harness.errors, []);
	assert.deepEqual(server.errors, []);
});
