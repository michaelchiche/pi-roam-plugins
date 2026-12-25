import assert from "node:assert/strict";
import { it } from "node:test";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { mine, protectedCalls, queueIds, same, target } from "../target.ts";

const person = ids.person("owner");
const author = { kind: "person", person, name: "Moi" } as const;
const item = { id: 42, mode: "steer", entry: inputDraft(author, "Corrige", []).entry };

it("selects only the caller's typed steering input", () => {
	assert.ok(mine(item, person));
	assert.ok(!mine(item, ids.person("other")));
	assert.ok(!mine({ ...item, mode: "followUp" }, person));
	assert.ok(!mine({ ...item, mode: "write" }, person));
	assert.ok(!mine({ ...item, entry: undefined }, person));
	assert.ok(
		!mine({ ...item, entry: inputDraft(author, "Widget", [], { kind: "test.widget", data: {} }).entry }, person),
	);
});

it("never targets post-answer hooks or a stale task from the previous turn", () => {
	assert.equal(target({ taskId: 2 }, { reason: "aborted", taskId: 1 }), 2);
	assert.equal(target({ taskId: 2, afterRun: {} }, { reason: "aborted", taskId: 1 }), undefined);
	assert.equal(target(undefined, undefined), undefined);
});

it("only permits an idle retry after interruption", () => {
	assert.equal(target(undefined, { reason: "aborted", taskId: 1 }), 1);
	assert.equal(target(undefined, { reason: "model_error", taskId: 1 }), undefined);
});

it("requires confirmation for active shell, writes, nested calls and unknown tools, not completed calls or reading", () => {
	const call = { name: "bash", callId: "a", taskId: 5, status: "running" };
	const active = protectedCalls({
		tools: [
			call,
			{ ...call, name: "read" },
			{ ...call, status: "done" },
			{ ...call, name: "edit", status: "pending" },
		],
		nestedTools: [{ ...call, name: "deploy", status: "waiting" }],
	});
	assert.deepEqual(
		active.map((c) => c.name),
		["bash", "edit", "deploy"],
	);
	assert.notEqual(active[0]?.key, protectedCalls({ tools: [{ ...call, taskId: 6 }] })[0]?.key);
});

it("counts follow-ups but not passive writes and invalidates a changed queue even at equal size", () => {
	const ids = queueIds([item, { id: 43, mode: "write" }, { id: 44, mode: "followUp" }]);
	assert.deepEqual(ids, [42, 44]);
	assert.ok(same(ids, [42, 44]));
	assert.ok(!same(ids, [42, 45]));
	assert.ok(!same(ids, [42]));
});
