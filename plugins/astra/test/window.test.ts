import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
	CompactionEntry,
	type ContextView,
	type Conversation,
	createModels,
	createRegistry,
	fauxAssistantMessage,
	fauxProvider,
	Harness,
	MemoryStorage,
	openAIResponsesApi,
} from "@earendil-works/pi-roam/v1/worker";
import { LONG, SHORT } from "../context.ts";
import { MODEL } from "../own.ts";
import { extension, needsCompaction, Settings } from "../worker.ts";

function reply(id: number, total: number) {
	const item = { id: `msg_${id}`, type: "message", role: "assistant", content: [{ type: "output_text", text: "OK" }] };
	const usage = { input_tokens: total - 1, output_tokens: 1, total_tokens: total };
	const events = [
		{ type: "response.output_item.done", output_index: 0, item },
		{ type: "response.completed", response: { status: "completed", output: [item], usage } },
	];
	return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
		headers: { "Content-Type": "text/event-stream" },
	});
}

async function turn(conversation: Conversation, content: string) {
	const task = await conversation.submit({ type: "input", content }, ctx);
	const result = await task.wait(ctx);
	assert.equal(result.status, "done", JSON.stringify(result));
	return conversation.context(ctx);
}

it("compacts the same 300k history only on short Astra, then compacts long Astra at 860k", async (t) => {
	const models = createModels();
	const streams = openAIResponsesApi();
	const sent: Record<string, unknown>[] = [];
	const totals = [300000, 860000];
	for (const [provider, contextWindow] of Object.entries({ short: SHORT, long: LONG })) {
		const api = "openai-responses";
		const fixture = fauxProvider({
			provider,
			api,
			models: [{ id: MODEL, reasoning: true, contextWindow, maxTokens: 128000 }],
		});
		models.setProvider({
			...fixture.provider,
			streamSimple: (m, c, opts) =>
				streams.streamSimple({ ...m, api, provider: "openai" }, c, {
					...opts,
					apiKey: crypto.randomUUID(),
					fetch: async (_url, request) => {
						sent.push({ ...JSON.parse(String(request?.body)), provider });
						return reply(sent.length, totals.shift() ?? 10);
					},
				}),
		});
	}
	const registry = createRegistry();
	registry.install(extension);
	// Let Durable cut a tiny transcript while keeping its native blocking thresholds.
	const settings = { compaction: { keepRecentTokens: 1, backgroundTokens: 0 }, retry: { enabled: false } };
	const harness = await Harness.open(new MemoryStorage(), { models, registry, settings }, ctx);
	t.after(() => harness.close(ctx));
	const long = await harness.root(ctx, { agent: { model: { provider: "long", modelId: MODEL } } });
	await long.commit(async (tx) => {
		const saved = await tx.doc(Settings, long.id);
		saved.provider = "long";
		saved.options.speed = "fast";
	}, ctx);
	const history = await turn(long, "Original question");
	assert.equal(needsCompaction(history), true);
	const short = await long.fork(history.entries.at(-1)!.id, { ownership: { kind: "ownerless" } }, ctx);
	await short.configure({ model: { provider: "short", modelId: MODEL } }, ctx);

	assert.equal((await turn(long, "Continue")).head, undefined);
	assert.equal(sent.length, 2);
	assert.equal(sent[1].service_tier, "priority");
	assert.equal(sent[1].max_output_tokens, 128000);
	assert.match(JSON.stringify(sent[1].input), /Original question/);
	for (const conversation of [short, long]) {
		const compacted = await turn(conversation, "Continue");
		assert.equal(needsCompaction(compacted), false);
		const { head } = compacted;
		assert.ok(head && CompactionEntry.is(head));
		assert.equal(head.data.reason, "threshold");
		assert.doesNotMatch(JSON.stringify(sent.at(-1)?.input), /Original question/);
	}
	assert.ok(sent.every((request) => request.model === MODEL));
	assert.deepEqual(
		sent.map((request) => request.provider),
		["long", "long", "short", "short", "long", "long"],
	);
});

it("counts tool results after the last measured prompt, including a history with no active measurement", () => {
	const tool = {
		role: "toolResult" as const,
		toolName: "example",
		toolCallId: "1",
		isError: false,
		timestamp: 2,
		content: [{ type: "text" as const, text: "x".repeat(105000) }],
	};
	const measured = fauxAssistantMessage("Done");
	const answer = { ...measured, usage: { ...measured.usage, totalTokens: 250000 } };
	const view = {
		head: undefined,
		entries: [{ id: 1 } as ContextView["entries"][number]],
		contributions: [[answer]],
		messages: [answer],
	};
	assert.equal(needsCompaction(view), false);
	assert.equal(needsCompaction({ ...view, messages: [answer, tool] }), true);
	assert.equal(needsCompaction({ ...view, head: view.entries[0], messages: [answer, tool] }), false);
	assert.equal(needsCompaction({ ...view, head: view.entries[0], messages: Array(10).fill(tool) }), true);
});
