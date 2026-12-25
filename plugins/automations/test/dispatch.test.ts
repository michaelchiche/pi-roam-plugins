// One local Chord store, a fresh account per case. No scheduler, worker or remote service runs:
// the test steps each executor explicitly, placing cancellation on either side of the real transaction.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet, uuidv7 } from "@earendil-works/pi-roam/v1";
import { ids, type KindServer, kindServer } from "@earendil-works/pi-roam/v1/testing";
import { Proposal } from "../contract.ts";
import type { SessionPort } from "../dispatch.ts";
import { executeMastra, type MastraPort } from "../mastra-executor.ts";
import type { Command, Flow, Run } from "../model.ts";
import { automationsPlugin } from "../plugin.ts";
import { executeSequential, type SequentialPort } from "../sequential-executor.ts";
import { Store, serveStore } from "../store.ts";

let server: KindServer<typeof Proposal>;
before(async () => {
	server = await kindServer(
		{ name: automationsPlugin.name, root: join(import.meta.dirname, ".."), server: defineFacet(serveStore) },
		Proposal,
		context,
	);
});
after(() => server?.close());

const step = { prompt: "Analyse", retries: 0, approval: false, condition: "" };
const flow: Flow = {
	id: "",
	name: "Test",
	project: "p",
	model: "",
	cron: "",
	zone: "UTC",
	enabled: false,
	steps: [step],
};

async function launch(definition: Flow) {
	const person = ids.person(uuidv7());
	const act = (cmd: Command) =>
		server.host.root(async (ctx) => {
			assert.equal(await (await ctx.get(Store, {})).act({ person, cmd }, ctx), "");
		}, context);
	const read = (): Promise<Run> =>
		server.host.root(async (ctx) => {
			const store = await ctx.get(Store, {});
			const [row] = (await store.accounts.one.page({ person }, 1, ctx)).items;
			return JSON.parse(row.snapshot).runs[0];
		}, context);
	await act({ kind: "saveRun", flow: definition, params: {} });
	const { id } = await read();
	const sent: { index: number; session: string; text: string; persisted: Run }[] = [];
	const progress: SessionPort["progress"] = (before, after) =>
		server.host.root(async (ctx) => (await ctx.get(Store, {})).progress({ person, before, after }, ctx), context);
	const io: SessionPort = {
		progress,
		send: async (index, session, text) => {
			sent.push({ index, session, text, persisted: await read() });
		},
		answer: async () => ({ state: "working" }),
	};
	const cancel = () => act({ kind: "cancel", id });
	const cancelFirst: SessionPort["progress"] = async (before, after) => {
		await cancel();
		return progress(before, after);
	};
	return { io, read, sent, cancel, cancelFirst };
}

async function sequential(retries = 0) {
	const h = await launch({ ...flow, steps: [{ ...step, retries }] });
	const io: SequentialPort = { ...h.io, check: async () => {}, create: async () => "session" };
	const tick = async (signal?: AbortSignal) => executeSequential(await h.read(), io, signal);
	await tick();
	assert.equal((await h.read()).session, "session");
	assert.equal(h.sent.length, 0, "binding the session is its own checkpoint");
	return { ...h, io, tick };
}

it("does not send a sequential prompt when cancellation commits just before the reservation", async () => {
	const h = await sequential();
	h.io.progress = h.cancelFirst;
	await h.tick();
	assert.equal(h.sent.length, 0);
	const stored = await h.read();
	assert.equal(stored.status, "cancelled");
	assert.doesNotMatch(stored.log.join(" "), /Send attempt/);
});

it("reserves once per attempt across competing schedulers, polls and an explicit retry", async () => {
	const h = await sequential(1);
	const queued = await h.read();
	await Promise.all([executeSequential(structuredClone(queued), h.io), executeSequential(queued, h.io)]);
	await h.tick();
	assert.equal(h.sent.length, 1);
	assert.equal(h.sent[0].persisted.status, "running");
	assert.equal(h.sent[0].persisted.attempt, 1);
	assert.equal(h.sent[0].session, "session");
	assert.equal(h.sent[0].text, step.prompt);
	h.io.answer = async () => ({ state: "unknown" });
	await h.tick();
	assert.equal((await h.read()).status, "queued");
	await h.tick();
	assert.equal(h.sent.length, 2);
	assert.equal(h.sent[1].persisted.attempt, 2);
	h.io.answer = async () => ({ state: "answered", text: "OK" });
	await h.tick();
	assert.equal((await h.read()).status, "done");
});

it("keeps the reservation on shutdown without resubmitting the same attempt", async () => {
	const h = await sequential();
	const shutdown = new AbortController();
	const progress = h.io.progress;
	h.io.progress = async (...args) => {
		const accepted = await progress(...args);
		shutdown.abort();
		return accepted;
	};
	await assert.rejects(h.tick(shutdown.signal), { name: "AbortError" });
	assert.equal((await h.read()).status, "running");
	h.io.progress = progress;
	h.io.answer = async () => ({ state: "unknown" });
	await h.tick();
	assert.equal((await h.read()).status, "failed");
	assert.equal(h.sent.length, 0);
});

it("records a rejected send against its reservation, never over a later cancellation", async () => {
	for (const cancel of [false, true]) {
		const h = await sequential();
		const send = h.io.send;
		h.io.send = async (...args) => {
			await send(...args);
			if (cancel) await h.cancel();
			throw Error("Session indisponible.");
		};
		await h.tick();
		assert.equal(h.sent.length, 1);
		assert.equal(h.sent[0].persisted.status, "running");
		const stored = await h.read();
		assert.equal(stored.status, cancel ? "cancelled" : "failed");
		assert.equal(stored.error, cancel ? "" : "Session indisponible.");
	}
});

it("cancels the whole Mastra group before its single send reservation", async () => {
	const h = await launch({ ...flow, workflow: true, mastra: true, steps: [step, { ...step, parallel: true }] });
	const io: MastraPort = {
		...h.io,
		allowed: async () => true,
		drive: async () => ({ status: "suspended", agents: [0, 1] }),
		create: async (i) => `session-${i}`,
		stop: async () => {},
	};
	await executeMastra(await h.read(), io);
	const bound = await h.read();
	assert.deepEqual(
		bound.branches?.map((b) => b.phase),
		["bound", "bound"],
	);
	await executeMastra(bound, { ...io, progress: h.cancelFirst });
	assert.equal(h.sent.length, 0);
	const stored = await h.read();
	assert.ok(stored.control?.cancelling);
	assert.deepEqual(
		stored.branches?.map((b) => b.phase),
		["bound", "bound"],
	);
});
