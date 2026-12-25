// Deterministic Chord/worker/service doubles. Each pass reads *only* what the previous CAS committed.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Reply } from "../dispatch.ts";
import { MastraError, type MastraEvent, type MastraView } from "../mastra-api.ts";
import { executeMastra, type MastraPort } from "../mastra-executor.ts";
import type { Flow, Step } from "../model.ts";
import { apply, empty, schedule } from "../state.ts";

const now = Date.parse("2026-03-02T09:00:00Z");
const step = { prompt: "Analyse", condition: "", retries: 0, approval: false };
const pair = [step, { ...step, parallel: true }];
const gate = { ...step, approval: true };
const agents = (...agents: number[]): MastraView => ({ status: "suspended", agents });
const approval = (approval: number): MastraView => ({ ...agents(), approval });
const status = (status: MastraView["status"]): MastraView => ({ status, agents: [] });
const privateError = new Error("private-test-value");
function definition(steps: Step[]): Flow {
	return {
		id: "",
		workflow: true,
		mastra: true,
		project: "p",
		model: "",
		name: "Revue",
		cron: "",
		zone: "UTC",
		enabled: false,
		steps,
	};
}
function lab(steps: Step[] = [step], params = {}) {
	const state = empty();
	apply(state, { kind: "saveRun", flow: definition(steps), params }, now);
	const run = () => state.runs[0];
	const replies: (string | Reply | Error)[] = [];
	const events: MastraEvent[] = [];
	const opens: number[] = [];
	const stops: string[] = [];
	const sends: { index: number; session: string; text: string; reserved?: boolean }[] = [];
	let concurrent = 0;
	let peak = 0;
	let views: (MastraView | Error)[] = [agents(0)];
	const io: MastraPort = {
		progress: async (before, after) => {
			if (JSON.stringify(run()) !== before) return false;
			state.runs[0] = JSON.parse(after);
			return true;
		},
		allowed: async () => true,
		drive: async (event) => {
			events.push(event);
			if (event.op === "cancel") return status("cancelled");
			const view = views.length > 1 ? views.shift() : views[0];
			if (!view || view instanceof Error) throw view;
			return view;
		},
		create: async (index) => {
			opens.push(index);
			return `session-${index}`;
		},
		send: async (index, session, text) => {
			const branch = run().branches?.[index];
			sends.push({ index, text, session, reserved: branch?.session === session && branch.phase === "sent" });
			peak = Math.max(peak, ++concurrent);
			await Promise.resolve();
			concurrent--;
		},
		answer: async (index) => {
			const reply = replies[index];
			if (reply instanceof Error) throw reply;
			if (typeof reply === "string") return { state: "answered", text: reply };
			return reply ?? { state: "working" };
		},
		stop: async (session) => {
			stops.push(session);
		},
	};
	const tick = async (...next: (MastraView | Error)[]) => {
		if (next.length) views = next;
		await executeMastra(structuredClone(run()), io);
	};
	const approve = (index: number) => apply(state, { kind: "approve", id: run().id, index }, now);
	const cancel = () => apply(state, { kind: "cancel", id: run().id }, now);
	return { state, run, io, replies, events, opens, stops, sends, peak: () => peak, tick, approve, cancel };
}

it("waits for the exact human decisions, races dispatchers, runs three turns concurrently and joins in step order", async () => {
	const h = lab(
		[{ ...gate, prompt: "Risques : {{topic}}" }, pair[1], pair[1], { ...gate, prompt: "Bilan : {{previous}}" }],
		{ topic: "{{previous}}" },
	);
	await h.tick(status("running"));
	await h.tick(approval(0));
	assert.equal(h.run().status, "waiting");
	assert.deepEqual(h.opens, []);
	assert.throws(() => h.approve(1));
	h.approve(0);
	assert.throws(() => h.approve(0));
	assert.equal(h.run().control?.approval, 0);
	// Editing the definition must not change this run's groups, template or gate.
	apply(h.state, { kind: "save", flow: { ...h.run().flow, steps: [step] } }, now);
	await h.tick(agents(0, 1, 2));
	assert.deepEqual(
		h.run().branches?.map((b) => b.phase),
		["bound", "bound", "bound", "pending"],
	);
	await Promise.all([h.tick(), h.tick()]);
	assert.equal(h.peak(), 3);
	assert.equal(h.sends.length, 3);
	assert.equal(h.sends[0].text, "Risques : {{previous}}");
	h.replies[2] = "C";
	await h.tick();
	h.replies[1] = "B";
	await h.tick(agents(0, 1, 2), agents(0, 1));
	assert.equal(h.run().output, "");
	assert.equal(h.opens.length, 3);
	h.replies[0] = "{{topic}}";
	await h.tick(agents(0, 1), agents(0));
	const joined = "Step 1: {{topic}}\nStep 2: B\nStep 3: C";
	assert.equal(h.run().output, joined);
	await h.tick(agents(0), approval(3));
	assert.equal(h.run().index, 3);
	assert.equal(h.run().status, "waiting");
	assert.throws(() => h.approve(0));
	h.approve(3);
	await h.tick(agents(3));
	await h.tick();
	assert.equal(h.sends[3].text, `Bilan : ${joined}`);
	assert.equal(new Set(h.sends.map((s) => s.session)).size, 4);
	assert.ok(h.sends.every((s) => s.reserved));
	h.replies[3] = "Livré";
	await h.tick();
	await h.tick(agents(3), status("success"));
	assert.equal(h.run().status, "done");
	assert.equal(h.run().output, "Livré");
	assert.deepEqual(
		h.events.filter((e) => e.op !== "inspect"),
		[
			{ op: "start" },
			{ op: "approve", index: 0 },
			{ op: "answer", index: 2 },
			{ op: "answer", index: 1 },
			{ op: "answer", index: 0 },
			{ op: "approve", index: 3 },
			{ op: "answer", index: 3 },
		],
	);
});

it("recovers a lost send acknowledgement, a failed read and an uncertain Mastra transition without another send", async () => {
	const h = lab();
	const send = h.io.send;
	h.io.send = async (...args) => {
		await send(...args);
		throw privateError;
	};
	await h.tick();
	await h.tick();
	h.replies[0] = privateError;
	await h.tick();
	h.replies[0] = "Résultat";
	await h.tick();
	await h.tick(agents(0), privateError);
	await h.tick(status("success"));
	assert.equal(h.run().status, "done");
	assert.equal(h.run().output, "Résultat");
	assert.deepEqual(h.opens, [0]);
	assert.equal(h.sends.length, 1);
	assert.ok(!JSON.stringify(h.run()).includes(privateError.message));
});

it("never replays a reservation if the host shut down between commit and send", async () => {
	const h = lab();
	await h.tick();
	const shutdown = new AbortController();
	const progress = h.io.progress;
	h.io.progress = async (...args) => {
		const accepted = await progress(...args);
		shutdown.abort();
		return accepted;
	};
	await assert.rejects(executeMastra(structuredClone(h.run()), h.io, shutdown.signal), { name: "AbortError" });
	assert.equal(h.run().branches?.[0].phase, "sent");
	h.replies[0] = { state: "unknown" };
	await h.tick();
	await h.tick();
	assert.equal(h.run().status, "failed");
	assert.match(h.run().error, /No automatic resend/);
	assert.equal(h.sends.length, 0);
});

it("respects a cancellation winning the send CAS, and wakes a waiting run for cleanup", async () => {
	const h = lab();
	await h.tick();
	const progress = h.io.progress;
	h.io.progress = (...args) => {
		h.cancel();
		h.io.progress = progress;
		return progress(...args);
	};
	await h.tick();
	assert.equal(h.sends.length, 0);
	assert.ok(h.run().control?.cancelling);
	await h.tick();
	assert.equal(h.run().status, "cancelled");
	assert.deepEqual(h.stops, []);
	const paused = lab([gate]);
	await paused.tick(approval(0));
	paused.cancel();
	assert.throws(() => paused.approve(0));
	await paused.tick();
	assert.deepEqual(paused.events, [{ op: "start" }, { op: "cancel" }]);
	assert.equal(paused.run().status, "cancelled");
});

it("replays a durable approval, not a prompt, and discards a late answer after cancellation", async () => {
	const h = lab([gate]);
	await h.tick(approval(0));
	h.approve(0);
	await h.tick(privateError);
	assert.equal(h.run().status, "queued");
	await h.tick(agents(0));
	await h.tick();
	assert.deepEqual(h.events.slice(1, 3), [
		{ op: "approve", index: 0 },
		{ op: "approve", index: 0 },
	]);
	assert.equal(h.sends.length, 1);
	h.io.answer = async () => {
		h.cancel();
		return { state: "answered", text: "réponse tardive" };
	};
	await h.tick();
	await h.tick();
	assert.equal(h.run().status, "cancelled");
	assert.equal(h.run().output, "");
	assert.deepEqual(h.stops, ["session-0"]);
	assert.ok(!h.events.some((event) => event.op === "answer"));
});

it("stops only outstanding sessions, with an explicit warning when cleanup cannot be confirmed", async () => {
	const h = lab(pair);
	await h.tick(agents(0, 1));
	await h.tick();
	h.replies[0] = "déjà fini";
	await h.tick();
	h.cancel();
	h.io.stop = async (session) => {
		h.stops.push(session);
		throw privateError;
	};
	h.io.drive = async () => {
		throw privateError;
	};
	await h.tick();
	assert.equal(h.run().status, "cancelled");
	assert.deepEqual(h.stops, ["session-1"]);
	assert.match(h.run().log.join(" "), /not confirmed/);
	assert.ok(!JSON.stringify(h.run()).includes(privateError.message));
});

it("fails closed on bypassed approval, missing branch, skipped group, early success and lost remote state", async () => {
	for (const [steps, view] of [
		[[gate], agents(0)],
		[pair, agents(1)],
		[[step, step], agents(1)],
		[[step], status("success")],
		[[step], status("missing")],
		[[step], status("failed")],
	] as const) {
		const h = lab([...steps]);
		await h.tick(view);
		await h.tick();
		assert.equal(h.run().status, "failed");
		assert.deepEqual(h.opens, []);
	}
});

it("bounds stalled engine polls across restarts without timing out a suspension for Pi or a person", async () => {
	const h = lab([gate]);
	for (let i = 0; i < 29; i++) await h.tick(status("running"));
	assert.equal(h.run().control?.runningPolls, 29);
	await h.tick(approval(0));
	for (let i = 0; i < 32; i++) await h.tick();
	assert.equal(h.run().status, "waiting");
	assert.equal(h.run().control?.runningPolls, undefined);
	h.approve(0);
	await h.tick(agents(0));
	for (let i = 0; i < 32; i++) await h.tick();
	assert.equal(h.run().branches?.[0].phase, "sent");
	assert.equal(h.run().control?.runningPolls, undefined);
	h.replies[0] = "Réponse";
	await h.tick();
	await h.tick(agents(0), status("running"));
	for (let i = 0; i < 29; i++) await h.tick();
	assert.ok(h.run().control?.cancelling);
	await h.tick();
	assert.equal(h.run().status, "failed");
	assert.match(h.run().error, /30 checks/);
	assert.equal(h.sends.length, 1);
});

it("bounds retries of the HTTP protocol and only displays explicitly public Mastra errors", async () => {
	const h = lab();
	await h.tick(privateError);
	await h.tick();
	await h.tick(new MastraError("Service indisponible."));
	await h.tick();
	assert.equal(h.run().status, "failed");
	assert.equal(h.run().error, "Service indisponible.");
	assert.ok(!JSON.stringify(h.run()).includes(privateError.message));
	assert.deepEqual(
		h.events.map((e) => e.op),
		["start", "start", "start", "cancel"],
	);
});

it("never sends a partially bound group or reuses the same session twice", async () => {
	for (const failed of [true, false]) {
		const h = lab(pair);
		h.io.create = async (index) => {
			if (failed && index) throw privateError;
			return "one";
		};
		await h.tick(agents(0, 1));
		await h.tick();
		assert.equal(h.run().status, "failed");
		assert.deepEqual(h.sends, []);
		assert.ok(!JSON.stringify(h.run()).includes(privateError.message));
	}
});

it("rejects oversized replies, group joins, expanded prompts and cumulative snapshots before more work", async () => {
	for (const [size, width] of [
		[64001, 1],
		[32000, 2],
	]) {
		const h = lab(pair.slice(0, width));
		await h.tick(agents(...(width === 1 ? [0] : [0, 1])));
		await h.tick();
		h.replies.push(...Array(width).fill("x".repeat(size)));
		await h.tick();
		await h.tick();
		assert.equal(h.run().status, "failed");
		assert.match(h.run().error, /64,000/);
		assert.ok(!h.events.some((e) => e.op === "answer"));
	}
	const expanded = lab([step, { ...step, prompt: "{{previous}}{{previous}}" }]);
	await expanded.tick();
	await expanded.tick();
	expanded.replies[0] = "x".repeat(33000);
	await expanded.tick();
	await expanded.tick(agents(0), agents(1));
	assert.match(expanded.run().error, /Generated prompt/);
	assert.equal(expanded.opens.length, 1);
	const total = lab(Array(5).fill(step));
	for (let i = 0; i < 5; i++) {
		if (i) await total.tick(agents(i - 1), agents(i));
		else await total.tick();
		await total.tick();
		total.replies[i] = "x".repeat(64000);
		await total.tick();
	}
	assert.match(total.run().error, /256,000/);
});

it("schedules only once, freezes the Mastra definition and refuses dispatch after owner loss", async () => {
	const state = empty();
	const flow = { ...definition([gate]), enabled: true, cron: "* * * * *" };
	apply(state, { kind: "save", flow }, now);
	assert.ok(schedule(state, now));
	assert.equal(state.runs[0].status, "queued");
	assert.equal(state.runs[0].source, "cron");
	assert.equal(state.runs[0].branches?.[0].phase, "pending");
	schedule(state, now + 60000);
	assert.equal(state.runs.length, 1);
	const h = lab();
	await h.tick();
	h.io.allowed = async () => false;
	await h.tick();
	await h.tick();
	assert.equal(h.run().status, "failed");
	assert.deepEqual(h.sends, []);
});
