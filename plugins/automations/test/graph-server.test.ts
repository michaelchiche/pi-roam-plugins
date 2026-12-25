// Feasibility test: two real Pi workers rendezvous on a disposable project. Every model
// response and tool call is scripted. No active server, user project or real provider.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { setImmediate } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { key, type Run } from "./graph/plan.ts";
import { Checkpoints, type Event, lab } from "./graph/store.ts";

it("runs both Pi sessions concurrently, joins once, then restarts at human approval without replaying either branch", async (t) => {
	const fixture = await mkdtemp(join(tmpdir(), "pi-graph-lab-"));
	const source = join(import.meta.dirname, "graph");
	await writeFile(
		join(fixture, "plugin.json"),
		JSON.stringify({ name: lab.name, title: "Graph Lab", version: "0.0.1", description: "Isolated graph store" }),
	);
	await copyFile(join(source, "store.ts"), join(fixture, "server.ts"));
	await copyFile(join(source, "plan.ts"), join(fixture, "plan.ts"));
	let server = await testServer({ plugins: [fixture, TEST_MODEL_PROVIDER] }, context);
	t.after(async () => {
		try {
			await server.close(context);
		} finally {
			await rm(fixture, { recursive: true, force: true });
		}
	});
	const by = await owner(server, context);
	const person = { kind: "person", person: by.person } as const;
	const folder = join(server.home, "graph-demo");
	await mkdir(folder);
	await copyFile(join(source, "barrier.mjs"), join(folder, "barrier.mjs"));
	const workspace = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		return (
			await makeWorkspace(
				things,
				Project,
				{ workspace: pi, name: "Lab", by: person, input: { folder: ids.folder(folder) } },
				ctx,
			)
		).workspace;
	}, context);
	async function model(name: string, script: string[], reasoning = false): Promise<ModelChoice> {
		const provider = await testModelProvider(server, { workspace, by, name, script }, context);
		return {
			provider,
			model: ids.model(reasoning ? "faux-thinking" : "faux-1"),
			thinking: reasoning ? "high" : "off",
		};
	}
	const spec = [
		{
			id: "risques",
			parents: [],
			prompt: "Risques : {{sujet}}",
			model: await model(
				"Risques",
				[callAnswer("bash", { command: "node barrier.mjs risques" }), "Espaces seuls"],
				true,
			),
		},
		{
			id: "tests",
			parents: [],
			prompt: "Tests : {{sujet}}",
			model: await model("Tests", [
				callAnswer("bash", { command: "node barrier.mjs tests" }),
				"Tester la saisie vide",
			]),
		},
		{
			id: "bilan",
			parents: ["risques", "tests"],
			prompt: "{{steps.risques.output}} / {{steps.tests.output}}",
			model: await model("Bilan", ["Compte rendu à valider"], true),
		},
		{
			id: "rapport",
			parents: ["bilan"],
			prompt: "Finaliser : {{previous}}",
			approval: true,
			model: await model("Rapport", ["Prêt"]),
		},
	];
	const act = (event: Event) =>
		server.host.root(async (ctx) => (await ctx.get(Checkpoints, {})).act({ id: "revue", event }, ctx), context);
	const read = async (): Promise<Run> => JSON.parse((await act({ kind: "read" })).snapshot);
	await act({ kind: "start", steps: spec, params: { sujet: "Recherche" } });
	async function launch() {
		const { jobs } = await act({ kind: "reserve" });
		const batch = await Promise.all(
			jobs.map(async (job) => {
				assert.ok(job.model);
				const session = await server.host.root(
					async (ctx) =>
						(
							await makeWorkspace(
								await ctx.get(Things, {}),
								SessionWorkspace,
								{
									workspace,
									by: person,
									name: job.step,
									input: { shared: false, nameFromFirstMessage: false, model: job.model },
								},
								ctx,
							)
						).workspace as SessionId,
					context,
				);
				return { ...job, session };
			}),
		);
		await Promise.all(
			batch.map(async ({ requestId, session }) => {
				assert.ok((await act({ kind: "bind", requestId, session })).accepted);
			}),
		);
		await Promise.all(
			batch.map((job) =>
				server.host.root(async (ctx) => {
					const control = await ctx.get(SessionControl, { session: job.session });
					await control.send(
						{
							conversation: ROOT_MAIN,
							author: { kind: "plugin", plugin: lab.name, name: job.requestId },
							text: job.text,
							requestId: job.requestId,
						},
						ctx,
					);
				}, context),
			),
		);
		return batch;
	}
	type Sent = Pick<Awaited<ReturnType<typeof launch>>[number], "step" | "session" | "requestId">;
	async function observe(job: Sent, phase: "rendezvous" | "answer") {
		return server.host.root(async (ctx) => {
			const control = await ctx.get(SessionControl, { session: job.session });
			for (;;) {
				const reply = await control.answer({ conversation: ROOT_MAIN, entries: 100 }, ctx);
				if (phase === "rendezvous") {
					assert.equal(reply.state, "working", `${job.step} finished without waiting for its peer`);
					if (existsSync(join(folder, `${job.step}.ready`))) return "";
				} else if (reply.state === "idle") {
					assert.equal(reply.answers.length, 1);
					const [answer] = reply.answers;
					assert.deepEqual(answer.author, { kind: "plugin", plugin: lab.name, name: job.requestId });
					return answer.text;
				}
				await setImmediate();
			}
		}, context);
	}
	const complete = ({ requestId, session }: Sent, output: string) =>
		act({ kind: "finish", requestId, session, output });
	const branches = await launch();
	assert.equal(branches.length, 2);
	const [risks, tests] = branches;
	assert.notEqual(risks.session, tests.session);
	await Promise.all(branches.map((job) => observe(job, "rendezvous")));
	t.diagnostic("Both private sessions are working at the same time (two scripted providers).");
	await writeFile(join(folder, "tests.release"), "");
	const testsOutput = await observe(tests, "answer");
	assert.deepEqual((await act({ kind: "reserve" })).jobs, []);
	await writeFile(join(folder, "risques.release"), "");
	const riskOutput = await observe(risks, "answer");
	// Race the completion transactions, then let two schedulers compete for the same join.
	const results = await Promise.all([complete(tests, testsOutput), complete(risks, riskOutput)]);
	assert.ok(results.every((r) => r.accepted));
	assert.equal((await complete(tests, "late duplicate")).accepted, false);
	const joined = (await Promise.all([launch(), launch()])).flat();
	assert.equal(joined.length, 1);
	const [joinJob] = joined;
	assert.equal(joinJob.text, "Espaces seuls / Tester la saisie vide");
	assert.ok((await complete(joinJob, await observe(joinJob, "answer"))).accepted);
	t.diagnostic("Both completion transactions committed; only one scheduler reserved the join.");
	assert.deepEqual(await launch(), []);
	const paused = await read();
	assert.deepEqual(
		paused.nodes.map((n) => n.progress.phase),
		["done", "done", "done", "waiting"],
	);
	assert.deepEqual(server.errors, []);
	server = await server.restart(context);
	const resumed = await read();
	assert.deepEqual(resumed, paused);
	assert.deepEqual((await act({ kind: "reserve" })).jobs, []);
	const requestId = key(resumed, resumed.nodes[3]);
	const approvals = await Promise.all([act({ kind: "approve", requestId }), act({ kind: "approve", requestId })]);
	assert.equal(approvals.filter((a) => a.accepted).length, 1);
	const last = await launch();
	assert.deepEqual(
		last.map((job) => job.step),
		["rapport"],
	);
	assert.equal(last[0].text, "Finaliser : Compte rendu à valider");
	assert.equal(await observe(last[0], "answer"), "Prêt");
	assert.deepEqual(server.errors, []);
	t.diagnostic("Restarted while waiting; only the approved step ran after reload.");

	// The worker answered but the scheduler stopped before it could record the result.
	// Rebuild the ticket from Pi storage, not the in-memory batch. No second send.
	server = await server.restart(context);
	const restored = await read();
	const active = restored.nodes.filter((n) => n.progress.phase === "active");
	assert.equal(active.length, 1);
	const [node] = active;
	assert.ok(node.progress.phase === "active");
	const ticket = { step: node.step.id, requestId: key(restored, node), session: node.progress.session as SessionId };
	assert.equal(ticket.session, last[0].session);
	assert.deepEqual((await act({ kind: "reserve" })).jobs, []);
	const recovered = await observe(ticket, "answer");
	assert.equal(recovered, "Prêt");
	assert.ok((await complete(ticket, recovered)).accepted);
	assert.ok((await read()).nodes.every((n) => n.progress.phase === "done" && n.attempt === 1));
	assert.equal(new Set([...branches, joinJob, ...last].map((job) => job.session)).size, 4);
	assert.deepEqual(server.errors, []);
	t.diagnostic("Recovered the final answer from its existing session after a second restart, without sending again.");
});
