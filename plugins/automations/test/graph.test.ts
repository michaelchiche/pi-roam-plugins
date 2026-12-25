// Executable rules for the graph design. No active Pi, keys, timers or model requests.
import assert from "node:assert/strict";
import { it } from "node:test";
import { approve, bind, cancel, finish, key, reserve, retry, type Step, start } from "./graph/plan.ts";

const step = (id: string, parents: string[] = [], prompt = "Analyse"): Step => ({ id, parents, prompt });
const pair = () => [step("risques"), step("tests"), step("bilan", ["risques", "tests"], "{{previous}}")];

it("rejects cycles, ambiguous links, unconnected inputs and unavailable permissions before scheduling", () => {
	assert.throws(() => start("r", [step("a", ["b"]), step("b", ["a"])]), /Cycle/);
	assert.throws(() => start("r", [step("a", ["absent"])]), /Parent absent/);
	assert.throws(() => start("r", [step("a"), step("a")]), /double/);
	assert.throws(() => start("r", [step("a"), step("b", ["a", "a"])]), /invalide/);
	assert.throws(() => start("r", [step("a"), step("b", [], "{{steps.a.output}}")]), /non reliée/);
	assert.throws(() => start("r", [step("a", [], "{{sujet}}")]), /inconnue/);
	for (const config of [{ mcp: [] }, { skills: ["test"] }, { retries: 1 }, { condition: "yes" }]) {
		const unsupported = { ...step("x"), ...config };
		assert.throws(() => start("r", [unsupported]), /non prise en charge/);
	}
});

it("joins only completed parents, once, in link order even on reverse completion or replay", () => {
	for (const order of [
		[0, 1],
		[1, 0],
	]) {
		const run = start("r", pair());
		const jobs = reserve(run);
		assert.deepEqual(
			jobs.map((j) => j.step),
			["risques", "tests"],
		);
		for (const j of jobs) assert.ok(bind(run, j.requestId, j.step));
		for (const i of order) {
			const { requestId, step } = jobs[i];
			assert.deepEqual(reserve(run), []);
			assert.ok(finish(run, requestId, step, { output: `${i}` }));
			assert.equal(finish(run, requestId, step, { output: "double" }), false);
		}
		assert.deepEqual(
			reserve(run).map((j) => j.text),
			["risques : 0\ntests : 1"],
		);
		assert.deepEqual(reserve(run), []);
	}
});

it("freezes the definition and injects only requested inputs, in a single pass", () => {
	const flow = pair();
	flow[2].prompt = "{{sujet}} : {{steps.tests.output}}";
	const params = { sujet: "Diff" };
	const run = start("r", flow, params);
	params.sujet = "Modifié";
	flow[2].prompt = "Autre texte";
	for (const job of reserve(run)) {
		assert.ok(bind(run, job.requestId, job.step));
		assert.ok(finish(run, job.requestId, job.step, { output: job.step === "tests" ? "{{sujet}}" : "privé" }));
	}
	assert.equal(reserve(run)[0].text, "Diff : {{sujet}}");
});

it("counts reservations and active sessions against capacity, never human approvals", () => {
	const run = start("r", [{ ...step("gate"), approval: true }, ...Array.from({ length: 5 }, (_, i) => step(`a${i}`))]);
	assert.equal(reserve(run).length, 3);
	assert.equal(run.nodes[0].progress.phase, "waiting");
	assert.ok(bind(run, "r:a0:1", "session"));
	assert.equal(bind(run, "r:a1:1", "session"), false);
	assert.equal(finish(run, "r:a0:1", "other", { output: "x" }), false);
	assert.deepEqual(reserve(run), []);
	assert.ok(finish(run, "r:a0:1", "session", { output: "ok" }));
	assert.deepEqual(
		reserve(run).map((j) => j.step),
		["a3"],
	);
	assert.throws(() => start("r", pair(), {}, 4));
});

it("a failed branch blocks the join; only a new manual attempt on that branch can advance it", () => {
	const run = start("r", pair());
	for (const job of reserve(run)) {
		assert.ok(bind(run, job.requestId, job.step));
		assert.ok(
			finish(run, job.requestId, job.step, job.step === "tests" ? { error: "indisponible" } : { output: "ok" }),
		);
	}
	assert.deepEqual(reserve(run), []);
	assert.ok(retry(run, "r:tests:1"));
	assert.deepEqual(
		reserve(run).map((j) => j.requestId),
		["r:tests:2"],
	);
	assert.ok(bind(run, "r:tests:2", "fresh"));
	assert.equal(finish(run, "r:tests:1", "tests", { output: "obsolète" }), false);
	assert.ok(finish(run, "r:tests:2", "fresh", { output: "ok" }));
	assert.equal(reserve(run)[0].text, "risques : ok\ntests : ok");
});

it("an approval is bound to the exact run, node and attempt, including after reload", () => {
	const run = start("r", [{ ...step("action"), approval: true }]);
	assert.deepEqual(reserve(run), []);
	assert.equal(approve(run, "other:action:1"), false);
	const id = key(run, run.nodes[0]);
	assert.ok(approve(run, id));
	assert.equal(approve(run, id), false);
	assert.equal(reserve(run).length, 1);
	assert.ok(bind(run, id, "one"));
	assert.ok(finish(run, id, "one", { error: "refusé" }));
	assert.ok(retry(run, id));
	const restored = JSON.parse(JSON.stringify(run));
	assert.deepEqual(reserve(restored), []);
	assert.equal(approve(restored, id), false);
	assert.ok(approve(restored, "r:action:2"));
	assert.equal(reserve(restored).length, 1);
});

it("cancellation rejects late completions, late session bindings and approval clicks", () => {
	const run = start("r", [...pair(), { ...step("action"), approval: true }]);
	const [a, b] = reserve(run);
	assert.ok(bind(run, a.requestId, "one"));
	assert.deepEqual(cancel(run), ["one"]);
	assert.equal(bind(run, b.requestId, "two"), false);
	assert.equal(finish(run, a.requestId, "one", { output: "late" }), false);
	assert.equal(approve(run, "r:action:1"), false);
	assert.deepEqual(reserve(run), []);
});

it("does not send an oversized merge or block independent branches", () => {
	const run = start("r", [...pair(), step("autre", ["tests"], "suite")]);
	for (const j of reserve(run)) {
		bind(run, j.requestId, j.step);
		finish(run, j.requestId, j.step, { output: "x".repeat(33000) });
	}
	assert.deepEqual(
		reserve(run).map((j) => j.step),
		["autre"],
	);
	assert.equal(run.nodes[2].progress.phase, "blocked");
});
