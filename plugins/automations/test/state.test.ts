import assert from "node:assert/strict";
import { it } from "node:test";
import { answered, apply, empty, fail, schedule } from "../state.ts";

const now = Date.parse("2026-03-02T09:00:00Z");
const first = { prompt: "Analyse", approval: false, retries: 1, condition: "" };
function fixture() {
	const state = empty();
	apply(
		state,
		{
			kind: "save",
			flow: {
				id: "",
				name: "Plan",
				project: "p",
				model: "",
				cron: "* * * * *",
				zone: "UTC",
				enabled: true,
				steps: [first, { ...first, condition: "OK", approval: true }],
			},
		},
		now,
	);
	return state;
}
it("prevents duplicate and overlapping schedules even across a restart", () => {
	const state = fixture();
	assert.ok(schedule(state, now));
	const run = state.runs[0];
	assert.equal(run.source, "cron");
	assert.throws(() => apply(state, { kind: "run", params: {}, id: run.flow.id }, now));
	schedule(state, now + 60000);
	assert.equal(state.runs.length, 1);
	answered(run, "no", now + 61000);
	assert.equal(run.status, "done");
	assert.match(run.log.join(" "), /Skipped/);
	const restored = JSON.parse(JSON.stringify(state));
	assert.equal(schedule(restored, now + 62000), false);
	assert.equal(restored.runs.length, 1);
	schedule(restored, now + 600000);
	assert.equal(restored.runs.length, 2);
});
it("uses a snapshot and requires approval of the exact pending step", () => {
	const state = fixture();
	schedule(state, now);
	const run = state.runs[0];
	apply(state, { kind: "save", flow: { ...run.flow, steps: [first] } }, now);
	answered(run, "OK", now + 1);
	assert.equal(run.status, "waiting");
	assert.equal(run.index, 1);
	assert.throws(() => apply(state, { kind: "approve", index: 0, id: run.id }, now));
	apply(state, { kind: "approve", index: 1, id: run.id }, now);
	assert.equal(run.status, "queued");
	apply(state, { kind: "cancel", id: run.id }, now + 2);
	assert.equal(run.status, "cancelled");
	assert.equal(run.end, now + 2);
	assert.throws(() => apply(state, { kind: "approve", index: 1, id: run.id }, now));
});
it("honours the retry budget and allows a new execution after failure", () => {
	const state = fixture();
	schedule(state, now);
	const run = state.runs[0];
	fail(run, "no reply", now, true);
	assert.equal(run.attempt, 2);
	assert.equal(run.status, "queued");
	fail(run, "no reply", now, true);
	assert.equal(run.status, "failed");
	apply(state, { kind: "run", id: run.flow.id, params: {} }, now + 1);
	assert.notEqual(state.runs[0].id, run.id);
});

it("never saves a duplicate or an unexpected edit on a rejected save and launch", () => {
	const state = fixture();
	schedule(state, now);
	const flow = { ...state.flows[0], name: "Not saved" };
	assert.throws(() => apply(state, { kind: "saveRun", flow, params: {} }, now));
	assert.throws(() => apply(state, { kind: "saveRun", flow: { ...flow, id: "" }, params: { extra: "error" } }, now));
	assert.equal(state.flows.length, 1);
	assert.equal(state.runs.length, 1);
	assert.equal(state.flows[0].name, "Plan");
});

it("does not undo a pause or start a run from a stale draft", () => {
	const state = fixture();
	const draft = { ...state.flows[0], name: "Travail en cours" };
	apply(state, { kind: "save", flow: { ...state.flows[0], enabled: false } }, now);
	assert.throws(() => apply(state, { kind: "save", flow: draft }, now), /edited elsewhere/);
	assert.throws(() => apply(state, { kind: "saveRun", flow: draft, params: {} }, now), /edited elsewhere/);
	assert.equal(state.flows[0].enabled, false);
	assert.equal(state.runs.length, 0);
	apply(state, { kind: "save", flow: { ...state.flows[0], name: draft.name } }, now);
	assert.equal(state.flows[0].name, draft.name);
	assert.equal(state.flows[0].enabled, false);
});

it("updates a legacy definition once and resets the revision when duplicating it", () => {
	const state = fixture();
	const legacy = state.flows[0];
	delete legacy.revision;
	apply(state, { kind: "save", flow: legacy }, now);
	assert.equal(state.flows[0].revision, 1);
	assert.throws(() => apply(state, { kind: "save", flow: legacy }, now), /edited elsewhere/);
	apply(state, { kind: "save", flow: state.flows[0] }, now);
	apply(state, { kind: "save", flow: { ...state.flows[0], id: "" } }, now);
	assert.deepEqual(
		state.flows.map((flow) => flow.revision),
		[2, 1],
	);
});
