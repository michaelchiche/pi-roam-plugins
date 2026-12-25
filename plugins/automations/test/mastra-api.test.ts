import assert from "node:assert/strict";
import { it } from "node:test";
import { groupIndices, groupOutput, render, validate } from "../engine.ts";
import { stages, transition, view } from "../mastra-api.ts";
import { connection } from "../mastra-connection.ts";
import type { Flow, Run, Step } from "../model.ts";
import { planSource } from "../plan-source.ts";

import { apply, empty } from "../state.ts";

const first: Step = { prompt: "Consigne privée {{sujet}}", condition: "", approval: false, retries: 0 };
const next = { ...first, parallel: true, thinking: "high", model: "provider/custom" };
const flow: Flow = {
	name: "Révision",
	project: "project",
	id: "",
	model: "",
	cron: "",
	zone: "UTC",
	enabled: false,
	mastra: true,
	workflow: true,
	steps: [first, next, { ...first, prompt: "Synthèse : {{previous}}", approval: true }],
};
it("sends only stages and approval markers, with explicit opt-in and <=3 parallel branches", () => {
	validate(flow);
	assert.deepEqual(stages(flow), [
		{ size: 2, approval: false },
		{ size: 1, approval: true },
	]);
	assert.deepEqual(groupIndices(flow, 1), [0, 1]);
	assert.deepEqual(groupIndices(flow, 2), [2]);
	for (const patch of [
		{ workflow: false },
		{ mastra: false },
		{ steps: [next] },
		{ steps: [first, next, next, next] },
		{ steps: [first, { ...next, approval: true }] },
		{ steps: [{ ...first, retries: 1 }] },
		{ steps: [first, { ...first, condition: "OK" }] },
		{ steps: [{ ...first, thinking: "high" }] },
		{ steps: [{ ...first, thinking: "invalid", model: "a/b" }] },
		{ steps: [{ ...first, model: "noprovider" }] },
	])
		assert.throws(() => validate({ ...flow, ...patch }));
});
it("joins only finished siblings in display order, never re-evaluating placeholders in their outputs", () => {
	const run = {
		flow,
		branches: [
			{ phase: "done", output: "A {{sujet}}" },
			{ phase: "done", output: "B" },
		],
	} as Run;
	assert.equal(render(flow, 2, { sujet: "C" }, groupOutput(run, 1)), "Synthèse : Étape 1 : A {{sujet}}\nÉtape 2 : B");
	assert.throws(() => groupOutput(run, 2));
});
it("accepts a sub-set of one stage or a single defined gate; rejects inconsistent replies before dispatch", () => {
	const a = { status: "suspended", agents: [1] };
	assert.deepEqual(view(flow, a), a);
	const b = { status: "suspended", agents: [], approval: 2 };
	assert.deepEqual(view(flow, b), b);
	for (const wrong of [
		null,
		{},
		{ status: "liquid", agents: [] },
		{ ...a, agents: [-1] },
		{ ...a, agents: [0, 0] },
		{ ...a, agents: [1, 2] },
		{ ...b, approval: 0 },
		{ ...a, approval: 2 },
		{ ...a, status: "success" },
		{ ...a, agents: [] },
		{ ...b, approval: 1 },
	])
		assert.throws(() => view(flow, wrong));
});

it("draws only true dependencies in D2; free text cannot create a link, statement or import", () => {
	const s = planSource(flow, ["Analyse", `\${env} "; icon: https://example.invalid`, "Bilan"]);
	assert.ok(s.includes("start -> s0\n"));
	assert.ok(s.includes("start -> s1\n"));
	assert.ok(s.includes("s0 -> gate2\ns1 -> gate2"));
	assert.ok(s.includes("gate2 -> s2"));
	assert.doesNotMatch(s, /s0 -> s1|icon:|https:|\$\{/);
});

it("bounds visual edits in Pi and leaves both prompts and the Mastra stages unchanged", () => {
	const styled = {
		...flow,
		steps: flow.steps.map((item) => ({ ...item, title: "Titre privé", offset: { x: -2000, y: 2000 } })),
	};
	validate(styled);
	assert.deepEqual(stages(styled), stages(flow));
	assert.equal(render(styled, 0, { sujet: "Exemple" }, ""), "Consigne privée Exemple");
	for (const patch of [
		{ title: "X".repeat(81) },
		{ offset: { x: 2001, y: 0 } },
		{ offset: { x: 1.5, y: 1 } },
		{ offset: { x: 0, y: -2001 } },
	])
		assert.throws(() => validate({ ...flow, steps: [{ ...first, ...patch }] }));
	assert.throws(() => validate({ ...styled, workflow: false, mastra: false, steps: [styled.steps[0]] }));
});

it("never sends project metadata or routing flags, even on resume", () => {
	const state = empty();
	apply(state, { kind: "saveRun", flow, params: { sujet: "sample" } }, Date.now());
	const run = state.runs[0];
	const common = { id: run.id, stages: stages(flow) };
	assert.deepEqual(transition(run, { op: "start" }), { ...common, op: "start" });
	assert.deepEqual(transition(JSON.parse(JSON.stringify(run)), { op: "approve", index: 2 }), {
		...common,
		op: "approve",
		index: 2,
	});
});

it("requires a dedicated HTTPS endpoint and an absolute key path", () => {
	const endpoint = "https://example.org/pi-automations/v1";
	const credential = "/etc/pi/automations";
	const env = { PI_AUTOMATIONS_MASTRA_URL: endpoint, PI_AUTOMATIONS_MASTRA_KEY_FILE: credential };
	assert.equal(connection({}), undefined);
	assert.deepEqual(connection(env), { endpoint, credential });
	assert.equal(connection({ ...env, PI_AUTOMATIONS_MASTRA_KEY_FILE: "relative" }), undefined);
	for (const url of ["bad", "http://example.org", "https://a:b@example.org", `${endpoint}?key=no`, `${endpoint}#key`])
		assert.equal(connection({ ...env, PI_AUTOMATIONS_MASTRA_URL: url }), undefined);
});
