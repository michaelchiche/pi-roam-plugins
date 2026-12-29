import { type Context, defineFacet, forbidden, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	admitBySessionAccess,
	defineDoc,
	defineExtension,
	GenerationTask,
	type HookApi,
	hook,
	LiveDoc,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, type OpenHarness, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { astra, Controls, defaults, MODEL, type State } from "./own.ts";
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

export default defineFacet((host, self) => {
	self.contribute(HarnessPlugins, [extension]);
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
