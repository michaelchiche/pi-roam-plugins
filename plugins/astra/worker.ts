import { type Context, defineFacet, forbidden, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	AgentDoc,
	admitBySessionAccess,
	type ContextView,
	DEFAULT_COMPACTION_POLICY,
	defineDoc,
	defineExtension,
	GenerationTask,
	getSystemMessageText,
	type HookApi,
	hook,
	LiveDoc,
	type Message,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, type OpenHarness, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { SHORT } from "./context.ts";
import { astra, CheckWindow, Controls, defaults, MODEL, type State } from "./own.ts";
import { adjust, checkpoint, maxResumes, resume, supported } from "./request.ts";

const initial = (): State => ({ provider: "", revision: 0, options: { ...defaults } });
export const Settings = defineDoc<State>({
	kind: astra.id("preferences"),
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial,
	checkpointWhen: (_value, _ops, info) => info.deltasSinceBase >= 16,
});

// onYield resets Durable's tool-round counter. Never reset a caller's finite limit.
// Count committed continuations since the run began, including after worker restarts.
async function remaining(api: HookApi, ctx: Context) {
	const { conversationId: id } = api;
	const live = await api.snapshot(LiveDoc, id, ctx);
	const first = live?.run?.first;
	if (!first || live.run?.taskId !== api.taskId || (await api.agent(ctx)).maxTurns !== undefined) return 0;
	const page = await api.entries({ minEntryId: first }, 128, undefined, ctx);
	if (page.next !== undefined || !page.items.some((entry) => entry.id === first)) return 0;
	const used = page.items.filter((entry) =>
		entry.model?.some((item) => item.role === "user" && item.content === resume),
	).length;
	return Math.max(0, maxResumes - used);
}

const permit = astra.id("checkpoint");
export const extension = defineExtension({
	name: astra.id("generation"),
	hooks: [
		hook(GenerationTask, {
			async beforeProviderRequest({ model, payload }, api, ctx) {
				if (!supported(model)) return;
				const saved = await api.snapshot(Settings, api.conversationId, ctx);
				if (!saved || saved.provider !== model.provider) return;
				const left = saved.options.mode === "persistent" ? await remaining(api, ctx) : 0;
				const result = adjust(model, payload, saved.options, left);
				if (left > 0 && result) await api.memo(permit, { provider: model.provider, revision: saved.revision }, ctx);
				return result;
			},
			async onYield(answer, api, ctx) {
				if (answer.model !== MODEL || answer.stopReason !== "stop") return;
				const last = answer.content.at(-1);
				if (last?.type !== "text" || last.text.trimEnd().split("\n").at(-1) !== checkpoint) return;
				const saved = await api.snapshot(Settings, api.conversationId, ctx);
				// Pi uses the provider thing's ID for the request, but the underlying API's ID in replies.
				const armed = await api.memo<{ provider: string; revision: number }>(permit, ctx);
				if (
					saved?.options.mode !== "persistent" ||
					saved.provider !== armed?.provider ||
					saved.revision !== armed.revision
				)
					return;
				const selected = (await api.agent(ctx)).model;
				if (selected?.provider !== saved.provider || selected.modelId !== MODEL) return;
				const model = api.models.getModel(saved.provider, answer.model);
				if (!model || !supported(model) || !(await remaining(api, ctx))) return;
				return { kind: "continue", continue: resume };
			},
		}),
	],
});

// Pi 1.12 does not export Durable's estimateContext. Match its last *active* usage plus the
// unmeasured suffix, using pi-ai's 3.5 characters per token and 4,800 characters per image.
function estimate(message: Message) {
	const tokens = (chars: number) => Math.ceil(chars / 3.5);
	if (message.role === "system") {
		const tools = (items?: readonly unknown[]) => (items?.length ? tokens(JSON.stringify(items).length) : 0);
		return tokens(getSystemMessageText(message).length) + tools(message.toolsAdded) + tools(message.toolsRemoved);
	}
	if (typeof message.content === "string") return tokens(message.content.length);
	let chars = 0;
	for (const part of message.content) {
		if (part.type === "text") chars += part.text.length;
		else if (part.type === "image") chars += 4800;
		else if (part.type === "thinking") chars += part.thinking.length;
		else chars += part.name.length + JSON.stringify(part.arguments).length;
	}
	return tokens(chars);
}

// Don't switch to a model too small to summarize this conversation. No model call or transcript leaves here.
export function needsCompaction(view: ContextView) {
	let total = 0;
	let start = 0;
	for (let i = view.entries.length - 1; i >= 0 && !total; i--) {
		if (view.head && view.entries[i].id <= view.head.id) continue;
		for (const message of view.contributions[i].toReversed()) {
			if (message.role !== "assistant") continue;
			const u = message.usage;
			total = u.totalTokens || u.input + u.output + u.cacheRead + u.cacheWrite;
			if (total) {
				start = view.messages.lastIndexOf(message) + 1;
				break;
			}
		}
	}
	const limit = SHORT - DEFAULT_COMPACTION_POLICY.reserveTokens;
	for (let i = start; i < view.messages.length && total < limit; i++) total += estimate(view.messages[i]);
	return total >= limit;
}

export default defineFacet((host, self) => {
	self.contribute(HarnessPlugins, [extension]);
	host.serve(
		CheckWindow,
		({ conversation }, principal, grants, part) => {
			const id = conversationId(conversation);
			const harness = part.registry(SessionHarness);
			part.retryOn(harness);
			return {
				check: async ({ provider, revision, tokens }, ctx) => {
					if (principal.kind !== "person" || !grants.granted.has("configure"))
						throw forbidden("Astra requires Configure");
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					await open.ready(ctx);
					const conversation = await open.durable.conversation(id, ctx);
					if (open.closing || !conversation) return "changed";
					const { model } = await conversation.agent(ctx);
					if (model?.modelId !== MODEL || model.provider !== provider) return "changed";
					if ((await open.durable.snapshot(Settings, id, ctx))?.revision !== revision) return "changed";
					return tokens === SHORT && needsCompaction(await conversation.context(ctx)) ? "tooLong" : "ok";
				},
			};
		},
		{ admit: admitBySessionAccess(CheckWindow) },
	);
	host.serve(
		Controls,
		({ conversation }, principal, grants, part) => {
			const id = conversationId(conversation);
			const harness = part.registry(SessionHarness);
			part.retryOn(harness);
			const current = part.follow(harness, async (open: OpenHarness, observer, ctx) => {
				const target = await open.durable.conversation(id, ctx);
				if (!target) return { value: initial(), detach: () => {} };
				const existing = await open.durable.observeDoc(Settings, id, observer, ctx);
				if (existing) return existing;
				await target.commit(async (tx) => {
					await tx.doc(Settings, id);
				}, ctx);
				return (await open.durable.observeDoc(Settings, id, observer, ctx))!;
			});
			return {
				current: () => current,
				save: async (next, ctx) => {
					if (principal.kind !== "person" || !grants.granted.has("configure"))
						throw forbidden("Astra requires Configure");
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					await open.ready(ctx);
					const target = await open.durable.conversation(id, ctx);
					if (!target || open.closing) return "changed";
					const { model } = await target.agent(ctx);
					if (model?.modelId !== MODEL || model.provider !== next.provider) return "changed";
					return target.commit(async (tx) => {
						const applied = (await tx.doc(AgentDoc, id)).model;
						if (applied?.modelId !== MODEL || applied.provider !== next.provider) return "changed" as const;
						const saved = await tx.doc(Settings, id);
						if (saved.revision !== next.revision) return "changed" as const;
						saved.revision++;
						saved.provider = next.provider;
						saved.options = { ...next.options };
						return "ok" as const;
					}, ctx);
				},
			};
		},
		{ admit: admitBySessionAccess(Controls) },
	);
});
