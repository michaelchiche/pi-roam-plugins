import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
	createModels,
	createRegistry,
	Harness,
	MemoryStorage,
	type Model,
	openAIResponsesApi,
} from "@earendil-works/pi-roam/v1/worker";
import { defaults, MODEL, type Options } from "../own.ts";
import { adjust, checkpoint, resume } from "../request.ts";
import { extension, Settings } from "../worker.ts";

const model: Model<"openai-responses"> = {
	id: MODEL,
	name: MODEL,
	provider: "fixture",
	api: "openai-responses",
	baseUrl: "http://localhost:0",
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	reasoning: true,
	contextWindow: 272000,
	maxTokens: 128000,
	input: ["text"],
	compat: { supportsMidConvoEffort: true },
	thinkingLevelMap: { max: "max" },
};
const fast = { ...defaults, speed: "fast" } as const;
const body = {
	model: MODEL,
	input: [{ role: "user", content: "Question" }],
	reasoning: { effort: "high", summary: "auto" },
	text: { format: { type: "text" } },
};
it("is inert by default and refuses other model ids, APIs and bodies", () => {
	assert.equal(adjust(model, body, defaults), undefined);
	assert.equal(adjust({ ...model, id: `${MODEL}-healthcare` }, body, fast), undefined);
	assert.equal(adjust({ ...model, api: "openai-completions" }, body, fast), undefined);
	assert.equal(adjust(model, { ...body, model: "other" }, fast), undefined);
	assert.equal(adjust(model, {}, fast), undefined);
});
it("keeps Fast independent from effort and preserves structured output", () => {
	const payload = adjust({ ...model, api: "openai-codex-responses" }, body, {
		...fast,
		detail: "high",
		summary: "none",
	})?.payload;
	assert.deepEqual(payload, {
		...body,
		service_tier: "priority",
		text: { ...body.text, verbosity: "high" },
		reasoning: { effort: "high" },
	});
	assert.equal(body.reasoning.summary, "auto");
});
it("overrides both the Codex High baseline and subsequent effort updates without editing history", () => {
	const update = { type: "configuration_update", reasoning: { effort: "high" } };
	const source = { ...body, input: [...body.input, update] };
	const codex = { ...model, api: "openai-codex-responses" };
	const payload = adjust(codex, source, { ...fast, mode: "ultra" })?.payload;
	assert.equal(payload?.service_tier, "priority");
	assert.deepEqual(payload?.reasoning, { effort: "max", summary: "auto" });
	assert.ok(Array.isArray(payload?.input));
	assert.deepEqual(payload.input.at(-1), { ...update, reasoning: { effort: "max" } });
	assert.equal(source.reasoning.effort, "high");
	assert.equal(update.reasoning.effort, "high");
});
// The real Durable generation loop and pi-ai Responses encoder/stream decoder. Only fetch is fake.
async function run(
	t: TestContext,
	profiles: Options | Options[],
	answers: string[],
	provider = model.provider,
	maxTurns?: number,
	resetDuringRequest = false,
) {
	const sent: Record<string, unknown>[] = [];
	const streams = openAIResponsesApi();
	const models = createModels();
	models.setProvider({
		id: model.provider,
		name: "fixture",
		auth: { apiKey: { name: "fixture", resolve: async () => ({ auth: { apiKey: crypto.randomUUID() } }) } },
		getModels: () => [model],
		chatApis: [model.api],
		stream: streams.stream,
		streamSimple: (m, c, opts) =>
			streams.streamSimple({ ...m, provider: "openai" }, c, {
				...opts,
				fetch: async (_url, request) => {
					const text = answers[sent.length] ?? "overrun";
					sent.push(JSON.parse(String(request?.body)));
					if (resetDuringRequest) {
						await conversation.commit(async (tx) => {
							const settings = await tx.doc(Settings, conversation.id);
							settings.revision++;
							settings.options = { ...defaults };
						}, ctx);
					}
					const item = {
						id: `msg_${sent.length}`,
						type: "message",
						role: "assistant",
						content: [{ type: "output_text", text }],
					};
					const events = [
						{ type: "response.output_item.done", output_index: 0, item },
						{ type: "response.completed", response: { status: "completed", output: [item] } },
					];
					return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
						headers: { "Content-Type": "text/event-stream" },
					});
				},
			}),
	});
	const registry = createRegistry();
	registry.install(extension);
	const harness = await Harness.open(
		new MemoryStorage(),
		{ models, registry, settings: { retry: { enabled: false } } },
		ctx,
	);
	t.after(() => harness.close(ctx));
	const conversation = await harness.root(ctx, {
		agent: {
			model: { modelId: MODEL, provider: model.provider },
			thinkingLevel: "high",
			...(maxTurns ? { maxTurns } : {}),
		},
	});
	for (const options of Array.isArray(profiles) ? profiles : [profiles]) {
		await conversation.commit(async (tx) => {
			const settings = await tx.doc(Settings, conversation.id);
			settings.revision++;
			settings.provider = provider;
			settings.options = { ...options };
		}, ctx);
		const task = await conversation.submit({ type: "input", content: "Question" }, ctx);
		const result = await task.wait(ctx);
		assert.equal(result.status, "done", JSON.stringify(result));
		assert.equal((await conversation.agent(ctx)).thinkingLevel, "high");
	}
	return sent;
}
it("encodes Ultra and Fast on the wire, including mid-conversation effort updates", async (t) => {
	const [sent] = await run(t, { ...fast, mode: "ultra", detail: "medium", summary: "detailed" }, ["OK"]);
	assert.equal(sent?.service_tier, "priority");
	assert.deepEqual(sent?.reasoning, { effort: "max", summary: "detailed" });
	assert.deepEqual(sent?.text, { verbosity: "medium" });
	assert.match(JSON.stringify(sent?.input), /pi__subagents__tools__spawn/);
	assert.doesNotMatch(JSON.stringify(sent?.input), /"effort":"high"/);
});
it("keeps Fast and Pi High when switching from Ultra back to Normal in one conversation", async (t) => {
	const sent = await run(
		t,
		[
			{ ...fast, mode: "ultra" },
			{ ...fast, mode: "normal" },
		],
		["First", "Second"],
	);
	// With mid-conversation effort enabled, pi-ai uses a medium baseline and the last update wins.
	const requests = sent.map(({ service_tier, reasoning, input }) => {
		assert.ok(Array.isArray(input));
		const updates = input.filter((item) => item.type === "configuration_update").map((item) => item.reasoning.effort);
		return { service_tier, reasoning, updates };
	});
	assert.deepEqual(requests, [
		{ service_tier: "priority", reasoning: { effort: "max", summary: "auto" }, updates: ["max"] },
		{ service_tier: "priority", reasoning: { effort: "medium", summary: "auto" }, updates: ["high", "high"] },
	]);
	assert.doesNotMatch(JSON.stringify(sent[1]?.input), /Pi Ultra/);
});
it("bounds voluntary continuations at two and retains the selected effort", async (t) => {
	const sent = await run(t, { ...defaults, mode: "persistent" }, Array(4).fill(`Step\n${checkpoint}`));
	assert.equal(sent.length, 3);
	assert.ok(JSON.stringify(sent[2]?.input).includes(resume));
	assert.match(JSON.stringify(sent[2]?.input), /No automatic passes remain/);
	assert.doesNotMatch(JSON.stringify(sent), /"effort":"max"/);
});
it("never restarts after a normal answer or a question", async (t) => {
	const sent = await run(t, { ...defaults, mode: "persistent" }, [`${checkpoint}\nApprove?`]);
	assert.equal(sent.length, 1);
});
it("does not reset finite turn limits", async (t) => {
	const sent = await run(t, { ...defaults, mode: "persistent" }, [checkpoint], model.provider, 3);
	assert.equal(sent.length, 1);
});
it("a provider change disarms both priority and continuations", async (t) => {
	const sent = await run(t, { ...fast, mode: "persistent" }, [checkpoint], "previous");
	assert.equal(sent.length, 1);
	assert.equal(sent[0]?.service_tier, undefined);
});

it("reset disarms even an in-flight checkpoint", async (t) => {
	const sent = await run(t, { ...defaults, mode: "persistent" }, [checkpoint], model.provider, undefined, true);
	assert.equal(sent.length, 1);
});
it("does not delegate or resume under standard settings", async (t) => {
	const sent = await run(t, defaults, [checkpoint]);
	assert.equal(sent.length, 1);
	assert.equal(sent[0]?.service_tier, undefined);
	assert.doesNotMatch(JSON.stringify(sent[0]?.input), /Pi Ultra|Pi Persistent/);
});
