// Run only with an explicitly configured disposable Mastra server and its dummy secret.
// This file is intentionally outside the default *.test.ts suite. No call to the installed Pi or to an AI API.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type SessionId,
	sleep,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { ROOT_MAIN, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Automations } from "../contract.ts";
import type { Data, Flow, Run } from "../model.ts";

it("Mastra + Pi: manual approvals, concurrent sessions, durable join and cancellation", async (t) => {
	const url = process.env.MASTRA_LAB_URL ?? "";
	const key = await realpath(process.env.MASTRA_LAB_KEY ?? "/dev/null");
	assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
	assert.notEqual(new URL(url).port, "4111");
	assert.match(key, /^\/tmp\/[\w.-]+\/fake\/automations$/);
	const root = join(import.meta.dirname, "..");
	const fixture = await mkdtemp(join(root, "node_modules", "isolated-automations-"));
	for (const name of await readdir(root))
		if (/\.(ts|tsx|css|json)$/.test(name)) await copyFile(join(root, name), join(fixture, name));
	await writeFile(
		join(fixture, "mastra-connection.ts"),
		`export const connection=()=>(${JSON.stringify({ endpoint: `${url}/pi-automations/v1`, credential: key })});`,
	);
	let server = await testServer({ plugins: [fixture, TEST_MODEL_PROVIDER] }, context);
	t.after(async () => {
		try {
			await server.close(context);
		} finally {
			await rm(fixture, { recursive: true, force: true });
		}
	});
	const by = await owner(server, context);
	const folder = join(server.home, "private-test");
	await mkdir(folder);
	await copyFile(join(root, "test", "graph", "barrier.mjs"), join(folder, "barrier.mjs"));
	const project = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		return (
			await makeWorkspace(
				things,
				Project,
				{
					workspace: pi,
					name: "Temporary",
					input: { folder: ids.folder(folder) },
					by: { kind: "person", person: by.person },
				},
				ctx,
			)
		).workspace;
	}, context);
	const agent = async (name: string, response: string, barrier = false) => {
		const script = barrier ? [callAnswer("bash", { command: `node barrier.mjs ${name}` }), response] : [response];
		const provider = await testModelProvider(server, { workspace: project, by, name, script }, context);
		return {
			prompt: `${name} : {{sujet}}`,
			model: `${provider}/${name === "risques" ? "faux-thinking" : "faux-1"}`,
			thinking: name === "risques" ? "high" : "off",
			approval: false,
			retries: 0,
			condition: "",
		};
	};
	const flow: Flow = {
		id: "",
		name: "Revue locale",
		mastra: true,
		workflow: true,
		model: "",
		project,
		zone: "UTC",
		cron: "",
		enabled: false,
		steps: [
			{
				...(await agent("risques", "ESPACES", true)),
				approval: true,
				title: "Nom privé du bloc",
				offset: { x: 85, y: -97 },
			},
			{ ...(await agent("tests", "VIDE", true)), parallel: true },
			{ ...(await agent("bilan", "À VALIDER")), prompt: "Combiner {{previous}}" },
			{ ...(await agent("rapport", "PRÊT")), prompt: "Finaliser {{previous}}", approval: true },
		],
	};
	const bounded = () => withAbortSignal(AbortSignal.timeout(85000), context);
	const first = (raw: string): Run => (JSON.parse(raw) as Data).runs[0];
	const guest = await person(server, { name: "Project editor", in: [project] }, context);
	const outsider = await server.client(guest, context);
	const client = await server.client(by, context);
	const wait = await client.root(async (ctx) => {
		const board = await ctx.get(Automations, {});
		assert.equal(await board.act({ kind: "saveRun", flow, params: { sujet: "Recherche" } }, ctx), "");
		const gate = first(await until(board.snapshot, (s) => ["waiting", "failed"].includes(first(s)?.status), ctx));
		assert.equal(gate.status, "waiting", JSON.stringify(gate));
		assert.equal(gate.index, 0);
		assert.deepEqual(gate.flow.steps[0].offset, { x: 85, y: -97 });
		assert.equal(gate.flow.steps[0].title, "Nom privé du bloc");
		await assert.rejects(
			outsider.root(async (c) => {
				const foreign = await c.get(Automations, {});
				return foreign.act({ kind: "approve", id: gate.id, index: gate.index }, c);
			}, bounded()),
		);
		assert.ok(gate.branches?.every((b) => !b.session));
		assert.ok(await board.act({ kind: "approve", id: gate.id, index: 1 }, ctx));
		assert.equal(await board.act({ kind: "approve", id: gate.id, index: 0 }, ctx), "");
		assert.ok(await board.act({ kind: "approve", id: gate.id, index: 0 }, ctx));
		const workers = ["risques", "tests"];
		while (!workers.every((n) => existsSync(join(folder, `${n}.ready`)))) {
			const latest = first(board.snapshot.value);
			assert.ok(!latest.error && !latest.end, JSON.stringify(latest));
			await sleep(75, ctx);
		}
		t.diagnostic("Two Pi workers held at the same barrier; gate before dispatch.");
		await writeFile(join(folder, "tests.release"), "");
		const partial = first(
			await until(board.snapshot, (s) => !!first(s).end || first(s).branches?.[1].phase === "done", ctx),
		);
		assert.equal(partial.branches?.[1].output, "VIDE", JSON.stringify(partial));
		assert.ok(!partial.branches?.[2].session);
		await writeFile(join(folder, "risques.release"), "");
		const next = first(
			await until(
				board.snapshot,
				(s) => !!first(s).end || (first(s).status === "waiting" && first(s).index === 3),
				ctx,
			),
		);
		assert.equal(next.status, "waiting", JSON.stringify(next));
		assert.equal(next.output, "À VALIDER");
		assert.ok(!next.branches?.[3].session);
		return next;
	}, bounded());
	assert.deepEqual(server.errors, []);
	server = await server.restart(context);
	const after = await server.client(by, context);
	await after.root(async (ctx) => {
		const board = await ctx.get(Automations, {});
		assert.deepEqual(first(board.snapshot.value), wait);
		assert.equal(await board.act({ kind: "approve", id: wait.id, index: 3 }, ctx), "");
		const done = first(await until(board.snapshot, (s) => !!first(s).end, ctx));
		assert.equal(done.status, "done", JSON.stringify(done));
		assert.equal(done.output, "PRÊT");
		assert.equal(new Set(done.branches?.map((x) => x.session)).size, 4);
		assert.deepEqual(done.branches?.slice(0, 3), wait.branches?.slice(0, 3));
		t.diagnostic("Resumed after Pi restart. Four distinct private sessions. No replay of earlier steps.");
		const cancelled = { ...flow, name: "Annulation", steps: flow.steps.slice(0, 2) };
		assert.equal(await board.act({ kind: "saveRun", flow: cancelled, params: { sujet: "Ne pas lancer" } }, ctx), "");
		const pending = first(
			await until(board.snapshot, (s) => first(s).id !== wait.id && first(s).status === "waiting", ctx),
		);
		assert.equal(await board.act({ kind: "cancel", id: pending.id }, ctx), "");
		const stopped = first(await until(board.snapshot, (s) => !!first(s).end, ctx));
		assert.equal(stopped.status, "cancelled", JSON.stringify(stopped));
		assert.ok(!stopped.branches?.some((b) => b.session));
		assert.ok(await board.act({ kind: "approve", id: pending.id, index: 0 }, ctx));
		t.diagnostic("Cancelled at the gate without creating sessions; late approval rejected.");
		for (const n of ["risques", "tests"])
			for (const flag of ["ready", "release"]) await rm(join(folder, `${n}.${flag}`));
		const send = async (name: string, worker: string) => {
			const provider = await testModelProvider(
				server,
				{
					workspace: project,
					by,
					name,
					script: [callAnswer("bash", { command: `node barrier.mjs ${worker}` }), "DO NOT RESUME"],
				},
				context,
			);
			return `${provider}/faux-1`;
		};
		const live = {
			...flow,
			name: "Stop groupe",
			steps: [
				{ ...flow.steps[0], model: await send("cancelA", "risques"), thinking: "off", approval: false },
				{ ...flow.steps[1], model: await send("cancelB", "tests") },
			],
		};
		assert.equal(await board.act({ kind: "saveRun", flow: live, params: { sujet: "Stop" } }, ctx), "");
		while (!["risques", "tests"].every((n) => existsSync(join(folder, `${n}.ready`)))) {
			const latest = first(board.snapshot.value);
			assert.ok(!latest.error && !latest.end, JSON.stringify(latest));
			await sleep(75, ctx);
		}
		const busy = first(board.snapshot.value);
		assert.equal(busy.status, "running");
		assert.equal(await board.act({ kind: "cancel", id: busy.id }, ctx), "");
		const ended = first(await until(board.snapshot, (s) => !!first(s).end, ctx));
		assert.equal(ended.status, "cancelled");
		assert.ok(!ended.log.some((m) => m.includes("non confirmé")), JSON.stringify(ended));
		for (const b of ended.branches ?? [])
			await server.host.root(async (c) => {
				const control = await c.get(SessionControl, { session: b.session as SessionId });
				for (;;) {
					const answer = await control.answer({ conversation: ROOT_MAIN, entries: 100 }, c);
					if (answer.state !== "working") {
						assert.ok(!answer.answers.some((a) => a.text === "DO NOT RESUME"));
						return;
					}
					await sleep(75, c);
				}
			}, ctx);
		t.diagnostic("Cancelled two in-flight agent turns. Both workers stopped without releasing the barrier.");
	}, bounded());
	assert.deepEqual(server.errors, []);
});
