// One pass of the Pi side of a Mastra run. Only Mastra asks for work. Chord owns the sessions,
// the evidence of a human decision, and the replies; none of those go to the workflow service.
import { checkpoint, type Dispatch, type SessionPort } from "./dispatch.ts";
import { groupIndices, groupOutput, render } from "./engine.ts";
import { MastraError, type MastraEvent, type MastraView } from "./mastra-api.ts";
import type { Run } from "./model.ts";

export interface MastraPort extends SessionPort {
	allowed(): Promise<boolean>;
	drive(event: MastraEvent): Promise<MastraView>;
	create(index: number): Promise<string>;
	stop(session: string): Promise<void>;
}

type Execution = Run & Required<Pick<Run, "branches" | "control">>;
// Only our own diagnostics may be stored. A thrown fetch/worker error can contain credentials or prompt data.
class Refused extends Error {}
class Unavailable extends Error {}
const inconsistent = "Mastra state does not match the Pi run. No new session started.";

function interrupt(run: Execution, error: string) {
	run.error = error;
	run.log.push(error);
	run.control.cancelling = true;
	run.status = "running";
}

// The cancellation intent was committed by the owner or a previous pass. Stop only our in-flight turns,
// not empty sessions or ones the owner might have resumed after the branch completed.
async function cleanup(run: Execution, io: MastraPort) {
	const active = run.branches.filter((b) => b.phase === "sent");
	const [remote, ...stops] = await Promise.allSettled([
		io.drive({ op: "cancel" }),
		...active.map((b) => io.stop(b.session)),
	]);
	if (remote.status === "rejected" || remote.value.status === "running" || remote.value.status === "suspended")
		run.log.push("Mastra has not confirmed it stopped. No further prompts will be sent.");
	if (stops.some((stop) => stop.status === "rejected"))
		run.log.push("At least one session has not confirmed it stopped. Check the sessions and use Stop if necessary.");
	delete run.control.cancelling;
	delete run.control.runningPolls;
	run.status = run.error ? "failed" : "cancelled";
	if (!run.error) run.log.push("Orchestration cancelled");
	run.end = Date.now();
}

// `queued` is durable intent to start/approve. A committed Pi answer is acknowledged only while
// Mastra still asks for that index. All these events can be replayed after a lost HTTP response.
async function current(run: Execution, io: MastraPort) {
	let event: MastraEvent = { op: "inspect" };
	if (run.status === "queued")
		event = run.control.approval === undefined ? { op: "start" } : { op: "approve", index: run.control.approval };
	const sent = new Set<number>();
	for (;;) {
		const view = await io.drive(event).catch((e) => {
			throw new Unavailable(
				e instanceof MastraError ? e.message : "Mastra unavailable. Check the service and its configuration.",
			);
		});
		if (view.status !== "suspended") return view;
		// Waiting for an agent or a person is not a stalled engine transition.
		delete run.control.runningPolls;
		const index = view.agents.find((i) => run.branches[i]?.phase === "done");
		if (index === undefined) return view;
		if (sent.has(index)) throw new Refused(inconsistent);
		sent.add(index);
		event = { op: "answer", index };
	}
}

async function bind(run: Execution, io: MastraPort, agents: number[]) {
	const created = await Promise.allSettled(agents.map((i) => io.create(i)));
	const sessions = new Set(run.branches.map((b) => b.session));
	for (const [pos, result] of created.entries()) {
		if (result.status === "rejected" || !result.value || sessions.has(result.value)) continue;
		sessions.add(result.value);
		run.branches[agents[pos]] = { session: result.value, phase: "bound", output: "" };
	}
	run.session = run.branches[run.index].session;
	if (agents.some((i) => run.branches[i].phase !== "bound"))
		interrupt(run, "Could not create private sessions for this group. Check the project and models.");
}

async function observe(run: Execution, io: MastraPort, agents: number[]) {
	const replies = await Promise.allSettled(agents.map((i) => io.answer(i, run.branches[i].session)));
	let size = run.branches.reduce((n, b) => n + b.output.length, 0);
	for (const [pos, reply] of replies.entries()) {
		if (reply.status === "rejected" || reply.value.state === "working") continue;
		const i = agents[pos];
		if (reply.value.state !== "answered")
			throw new Refused(`Step ${i + 1} · Could not verify the source of the reply. No automatic resend.`);
		const output = reply.value.text;
		if (output.length > 64000) throw new Refused(`Step ${i + 1} · Reply too long (64,000 characters maximum).`);
		size += output.length;
		if (size > 256000) throw new Refused("Replies too long (256,000 characters in total). Check the sessions.");
		run.branches[i].phase = "done";
		run.branches[i].output = output;
		run.log.push(`Step ${i + 1} · Reply received`);
	}
	if (replies.some((reply) => reply.status === "rejected"))
		throw new Unavailable("Could not read replies. No automatic resend.");
	if (groupIndices(run.flow, run.index).every((i) => run.branches[i].phase === "done")) {
		try {
			run.output = groupOutput(run, run.index);
		} catch {
			throw new Refused("Group result too long (64,000 characters maximum). Check the sessions.");
		}
	}
}

async function prepare(run: Execution, io: MastraPort): Promise<Dispatch | undefined> {
	if (!(await io.allowed())) throw new Refused("Owner or Coding project unavailable.");
	const view = await current(run, io);
	run.status = "running";
	switch (view.status) {
		case "running":
			run.control.runningPolls = (run.control.runningPolls ?? 0) + 1;
			if (run.control.runningPolls >= 30)
				throw new Refused("Mastra is still in transition after 30 checks. Check the service.");
			return;
		case "missing":
			throw new Refused("Run not found in Mastra. No automatic restart.");
		case "failed":
			throw new Refused("Mastra reported a workflow failure.");
		case "cancelled":
			run.control.cancelling = true;
			return;
		case "success":
			if (run.branches.some((b) => b.phase !== "done")) throw new Refused(inconsistent);
			run.status = "done";
			run.end = Date.now();
			return;
	}

	// Never let a bad or stale view skip a local result or bypass a required human decision.
	const group = groupIndices(
		run.flow,
		run.branches.findIndex((b) => b.phase !== "done"),
	);
	const first = group[0];
	if (!group.length) throw new Refused(inconsistent);
	run.index = first;
	run.session = run.branches[first].session;
	const needsApproval = run.flow.steps[first].approval && run.control.approval !== first;
	if (view.approval !== undefined) {
		if (!needsApproval || view.approval !== first || group.some((i) => run.branches[i].phase !== "pending"))
			throw new Refused(inconsistent);
		run.status = "waiting";
		run.log.push(`Step ${first + 1} · Approval required before the group`);
		return;
	}
	const { agents } = view;
	const unfinished = group.filter((i) => run.branches[i].phase !== "done");
	if (needsApproval || agents.length !== unfinished.length || !unfinished.every((i) => agents.includes(i)))
		throw new Refused(inconsistent);
	const phase = run.branches[agents[0]].phase;
	if (!agents.every((i) => run.branches[i].phase === phase)) throw new Refused(inconsistent);
	if (phase === "sent") {
		await observe(run, io, agents);
		return;
	}
	// Validate every prompt before creating any session or sending any member of a batch.
	const prompts = agents.map((i) => {
		try {
			return render(run.flow, i, run.params, run.output);
		} catch {
			throw new Refused(`Step ${i + 1} · Generated prompt too long (64,000 characters maximum).`);
		}
	});
	if (phase === "pending") {
		for (const i of agents) run.log.push(`Step ${i + 1} · Opening a private session`);
		return () => bind(run, io, agents);
	}
	if (phase !== "bound" || agents.some((i) => !run.branches[i].session)) throw new Refused(inconsistent);
	// Sent means dispatch was reserved, not that the worker acknowledged it. On a crash in this window
	// we may have to fail without an answer, but we will never submit the same prompt again.
	for (const i of agents) {
		run.branches[i].phase = "sent";
		run.log.push(`Step ${i + 1} · Sending`);
	}
	return async () => {
		const results = await Promise.allSettled(agents.map((i, j) => io.send(i, run.branches[i].session, prompts[j])));
		for (const [pos, result] of results.entries())
			if (result.status === "rejected") run.log.push(`Step ${agents[pos] + 1} · Send not confirmed. No resend.`);
	};
}

/** A shutdown leaves the last checkpoint intact. Only the winner of the write may create or send. */
export async function executeMastra(run: Run, io: MastraPort, shutdown?: AbortSignal) {
	if (!run.flow.mastra || run.end || run.status === "waiting") return;
	const before = JSON.stringify(run);
	let dispatch: Dispatch | undefined;
	if (!run.flow.workflow || !run.control || !run.branches || run.branches.length !== run.flow.steps.length) {
		run.error = inconsistent;
		run.status = "failed";
		run.end = Date.now();
	} else {
		// Fresh and deserialized Mastra runs have both fields. They are absent on V1 runs.
		const execution = run as Execution;
		try {
			if (run.control.cancelling) await cleanup(execution, io);
			else dispatch = await prepare(execution, io);
			delete run.control.failures;
		} catch (e) {
			shutdown?.throwIfAborted();
			if (e instanceof Unavailable) {
				run.control.failures = (run.control.failures ?? 0) + 1;
				if (run.control.failures >= 3) interrupt(execution, e.message);
			} else interrupt(execution, e instanceof Refused ? e.message : "Could not process the workflow.");
		}
	}
	await checkpoint(run, before, io, dispatch, shutdown);
}
