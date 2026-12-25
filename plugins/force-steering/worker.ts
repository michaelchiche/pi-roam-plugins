import {
	BACKGROUND_CONTEXT,
	type Context,
	defineFacet,
	forbidden,
	type PersonId,
	until,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	admitBySessionAccess,
	type Conversation,
	defineDoc,
	InboxDoc,
	LiveDoc,
} from "@earendil-works/pi-roam/v1/worker";
import { type OpenHarness, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { StopsDoc } from "@earendil-works/pi-roam/v1/worker/sessions";
import { messages } from "./messages.ts";
import { Steering } from "./own.ts";
import { steering } from "./plugin.ts";
import { mine, protectedCalls, queueIds, same, target } from "./target.ts";

// Only the IDs of interrupted answers, never a message or an extra entry in the model's history.
export const ForcedDoc = defineDoc<{ entries: number[] }>({
	kind: steering.id("forced"),
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial: () => ({ entries: [] }),
	checkpointWhen: (_value, _ops, info) => info.deltasSinceBase >= 32,
});

export default defineFacet((host) => {
	host.serve(
		Steering,
		({ conversation }, principal, admitted, self) => {
			const harness = self.registry(SessionHarness);
			self.retryOn(harness);
			const forced = self.follow(harness, async (open: OpenHarness, observer, ctx) => {
				const id = conversationId(conversation);
				if (!(await open.durable.conversation(id, ctx))) return { value: { entries: [] }, detach: () => {} };
				const existing = await open.durable.observeDoc(ForcedDoc, id, observer, ctx);
				if (existing) return existing;
				// Durable can only observe an existing document, even for the first interrupted answer.
				await open.durable.commit(async (tx) => {
					await tx.doc(ForcedDoc, id);
				}, ctx);
				return (await open.durable.observeDoc(ForcedDoc, id, observer, ctx))!;
			});
			return {
				forced: () => forced,
				force: async (request, ctx) => {
					if (principal.kind !== "person" || !admitted.granted.has("send") || !admitted.granted.has("stop"))
						throw forbidden("Steering requires Send and Stop", { message: messages.message("permissions") });
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					await open.ready(ctx);
					const current = await open.durable.conversation(conversationId(conversation), ctx);
					if (!current) return "changed";
					return force(open, current, principal.person, request, ctx);
				},
			};
		},
		{ admit: admitBySessionAccess(Steering) },
	);
});

/** Interrupt the checked task, then resume with the caller's original queued input. */
export async function force(
	open: Pick<OpenHarness, "durable" | "closing">,
	current: Conversation,
	person: PersonId,
	{
		item,
		task,
		queue,
		confirmed,
	}: { item: number; task: number; queue: readonly number[]; confirmed: readonly string[] },
	ctx: Context,
): Promise<"changed" | "ok"> {
	const checked = await current.commit(async (tx) => {
		const live = await tx.doc(LiveDoc, current.id);
		const id = target(live.run, live.runFailure);
		if (id !== task) return;
		const inbox = await tx.doc(InboxDoc, current.id);
		if (!inbox.items.some((row) => row.id === item && mine(row, person))) return;
		// Recheck the page's confirmation against the current queue and protected tools.
		if (
			!same(queue, queueIds(inbox.items)) ||
			!same(
				confirmed,
				protectedCalls(live).map((c) => c.key),
			)
		)
			return;
		if (live.run && (await tx.task(id))?.abortRequested) return;
		// Stop records the run before withdrawing its inbox. Generation IDs can change
		// between tool rounds; Pi identifies a run by its first input when available.
		const { count, run: stop } = await tx.doc(StopsDoc, current.id);
		const run = live.run ?? live.runFailure;
		if (stop?.kind === "submission" ? stop.id === run?.inputs[0] : stop?.id === id) return;
		return { id, active: !!live.run, count };
	}, ctx);
	if (!checked || open.closing) return "changed";
	ctx.abortSignal?.throwIfAborted();
	// Unlike Stop, abortTask leaves the original queue, mentions and authors
	// intact. Finish on the worker even if the initiating page goes away.
	if (checked.active) {
		if ((await open.durable.abortTask(checked.id, BACKGROUND_CONTEXT)) !== "marked") return "changed";
		const { outcome } = (await open.durable.waitForTask(checked.id, BACKGROUND_CONTEXT)).state;
		if (outcome.status !== "aborted") return "changed";
	}
	if (open.closing) return "changed";
	// Atomic with admission: an edit, another send, a real Stop, or a duplicate
	// click that won the race must not start a second turn.
	await current.commit(async (tx) => {
		const { run, runFailure } = await tx.doc(LiveDoc, current.id);
		if (run) return;
		// abortTask can catch the same generation in afterRun: the answer stands,
		// no runFailure is recorded, but the normal queue drain never happened.
		// Only our marked, confirmed abort can resume without a matching failure.
		if (runFailure ? target(run, runFailure) !== task : !checked.active) return;
		if ((await tx.doc(StopsDoc, current.id)).count !== checked.count) return;
		const inbox = await tx.doc(InboxDoc, current.id);
		if (!inbox.items.some((row) => row.id === item && mine(row, person))) return;
		// Never relabel a completed answer, an idle retry, or an unrelated Stopped row.
		if (checked.active && runFailure) {
			const [last] = (await tx.scanEntries({ conversationId: current.id, order: "descending" }, 1)).items;
			const message = last?.model?.[0];
			if (last?.byTaskId === task && message?.role === "assistant" && message.stopReason === "aborted") {
				(await tx.doc(ForcedDoc, current.id)).entries.push(last.id);
			}
		}
		await current.admit(tx, { type: "continue" });
	}, BACKGROUND_CONTEXT);
	return "ok";
}
