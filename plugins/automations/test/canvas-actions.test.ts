import assert from "node:assert/strict";
import { it } from "node:test";
import { type Edit, editSteps } from "../canvas-actions.ts";
import type { Block } from "../model.ts";

function block(key: number, patch: Partial<Block> = {}): Block {
	return {
		key,
		title: `Titre ${key}`,
		prompt: `Consigne ${key} : {{previous}}`,
		offset: { x: key, y: -key },
		model: `test/m${key}`,
		thinking: "high",
		condition: "",
		retries: 0,
		parallel: false,
		approval: false,
		...patch,
	};
}
const guarded = (key: number) => block(key, { approval: true });
const member = (key: number) => block(key, { parallel: true });

// Check immutability on both successful and rejected edits, including newly supplied blocks.
function apply(steps: Block[], edit: Edit) {
	const before = structuredClone({ steps, edit });
	try {
		return editSteps(steps, edit);
	} finally {
		assert.deepEqual({ steps, edit }, before);
	}
}

it("inserts one whole group after the containing group, allowing unfinished prompts", () => {
	const steps = [guarded(11), member(22), member(33), block(44)];
	const empty = block(3, { prompt: "" });
	assert.deepEqual(apply(steps, { kind: "insert", after: 1, blocks: [empty, guarded(6), block(9)] }), [
		guarded(11),
		member(22),
		member(33),
		{ ...empty, approval: true },
		member(6),
		member(9),
		block(44),
	]);
	assert.deepEqual(apply(steps, { kind: "insert", after: -1, blocks: [empty] }), [empty, ...steps]);
});

it("branches into the next group, moving any new approval to its leader, or inserts at the end", () => {
	const steps = [block(11), member(22), guarded(33), member(44), block(55)];
	assert.deepEqual(apply(steps, { kind: "branch", after: 0, blocks: [block(9)] }), [
		block(11),
		member(22),
		guarded(33),
		member(44),
		member(9),
		block(55),
	]);
	assert.deepEqual(apply(steps, { kind: "branch", after: -1, blocks: [guarded(9)] }), [
		guarded(11),
		member(22),
		member(9),
		guarded(33),
		member(44),
		block(55),
	]);
	assert.deepEqual(apply(steps, { kind: "branch", after: 4, blocks: [guarded(9), block(7)] }), [
		...steps,
		guarded(9),
		member(7),
	]);
});

const steps = [block(11), guarded(22), member(33), member(44), block(55)];

it("duplicates after the entire group, inheriting its approval but not the offset or key", () => {
	const result = apply(steps, { kind: "duplicate", index: 2, key: 77 });
	const { offset: _, ...copy } = guarded(33);
	assert.deepEqual(result, [block(11), guarded(22), member(33), member(44), { ...copy, key: 77 }, block(55)]);
	assert.ok(!Object.hasOwn(result[4], "offset"));
	const bare: Block = { key: 5, prompt: "", approval: false, condition: "", retries: 0 };
	assert.deepEqual(apply([bare], { kind: "duplicate", index: 0, key: 6 }), [bare, { ...bare, key: 6 }]);
});

it("removes a leader, member or singleton without merging neighbours or losing the group gate", () => {
	assert.deepEqual(apply(steps, { kind: "remove", index: 1 }), [block(11), guarded(33), member(44), block(55)]);
	assert.deepEqual(apply(steps, { kind: "remove", index: 2 }), [block(11), guarded(22), member(44), block(55)]);
	assert.deepEqual(apply(steps, { kind: "remove", index: 0 }), steps.slice(1));
	assert.throws(() => apply([guarded(22)], { kind: "remove", index: 0 }), /au moins une étape/);
});

it("splits a leader or a member after its peers, preserving approval on both sides", () => {
	assert.deepEqual(apply(steps, { kind: "split", index: 1 }), [
		block(11),
		guarded(33),
		member(44),
		guarded(22),
		block(55),
	]);
	assert.deepEqual(apply(steps, { kind: "split", index: 2 }), [
		block(11),
		guarded(22),
		member(44),
		guarded(33),
		block(55),
	]);
	assert.throws(() => apply(steps, { kind: "split", index: 0 }), /déjà seule/);
});

it("moves a step into a group in either direction, including via a target member", () => {
	const source = [guarded(11), member(22), block(33), guarded(44), member(55)];
	assert.deepEqual(apply(source, { kind: "parallel", index: 0, target: 4 }), [
		guarded(22),
		block(33),
		guarded(44),
		member(55),
		member(11),
	]);
	assert.deepEqual(apply(source, { kind: "parallel", index: 2, target: 0 }), [
		guarded(11),
		member(22),
		member(33),
		guarded(44),
		member(55),
	]);
	assert.deepEqual(apply([block(11), block(22)], { kind: "parallel", index: 0, target: 1 }), [block(22), member(11)]);
});

it("refuses to bypass an approval, including for a member without its own approval flag", () => {
	for (const index of [1, 2, 3]) {
		assert.throws(() => apply(steps, { kind: "parallel", index, target: 4 }), /accord.*groupe cible/);
		assert.throws(() => apply(steps, { kind: "parallel", index, target: 1 }), /même groupe/);
	}
});

it("connects a later step after the entire source, keeping intervening groups and guarding both fragments", () => {
	const source = [block(11), member(22), member(33), block(44), member(55), guarded(66), member(77), block(88)];
	assert.deepEqual(apply(source, { kind: "connect", from: 1, to: 6 }), [
		block(11),
		member(22),
		member(33),
		guarded(77),
		block(44),
		member(55),
		guarded(66),
		block(88),
	]);
	assert.deepEqual(apply(source, { kind: "connect", from: -1, to: 5 }), [
		guarded(66),
		block(11),
		member(22),
		member(33),
		block(44),
		member(55),
		guarded(77),
		block(88),
	]);
	assert.deepEqual(apply(steps, { kind: "connect", from: 0, to: 4 }), [block(11), block(55), ...steps.slice(1, 4)]);
});

it("refuses existing all-to-all connections with an insertion hint and rejects cycles", () => {
	for (const [from, to] of [
		[-1, 0],
		[0, 1],
		[0, 3],
		[2, 4],
	]) {
		assert.throws(() => apply(steps, { kind: "connect", from, to }), /existe déjà.*Insérez/);
	}
	for (const [from, to] of [
		[0, 0],
		[1, 3],
		[3, 1],
		[4, 0],
	]) {
		assert.throws(() => apply(steps, { kind: "connect", from, to }), /cycle/);
	}
});

it("enforces 1–3 steps per group and 1–20 overall, including after merges and batch inserts", () => {
	const full = Array.from({ length: 20 }, (_, i) => block(i));
	assert.deepEqual(apply(full.slice(0, 19), { kind: "insert", after: 18, blocks: [block(19)] }), full);
	assert.throws(() => apply(full, { kind: "duplicate", index: 0, key: 20 }), /20 étapes/);
	for (const kind of ["insert", "branch"] as const) {
		assert.throws(() => apply(full.slice(0, 19), { kind, after: 0, blocks: [block(19), block(20)] }), /20 étapes/);
		for (const blocks of [[], full.slice(0, 4)]) {
			assert.throws(() => apply(steps, { kind, after: -1, blocks }), /1 et 3/);
		}
	}
	assert.throws(() => apply(steps, { kind: "branch", after: 0, blocks: [block(1)] }), /Trois étapes/);
	assert.throws(() => apply(steps, { kind: "parallel", index: 4, target: 3 }), /Trois étapes/);
});

it("rejects stale or non-integral positions and only allows -1 for the trigger", () => {
	for (const index of [-2, -1, 0.5, 5, Number.NaN]) {
		assert.throws(() => apply(steps, { kind: "remove", index }), /Étape introuvable/);
		assert.throws(() => apply(steps, { kind: "parallel", index: 0, target: index }), /Étape introuvable/);
		assert.throws(() => apply(steps, { kind: "connect", from: 0, to: index }), /Étape introuvable/);
		if (index === -1) continue;
		assert.throws(() => apply(steps, { kind: "connect", from: index, to: 4 }), /Étape introuvable/);
		assert.throws(() => apply(steps, { kind: "insert", after: index, blocks: [block(1)] }), /Étape introuvable/);
	}
});

it("rejects malformed source groups or conflicting React keys instead of silently repairing them", () => {
	const edit: Edit = { kind: "duplicate", index: 0, key: 11 };
	assert.throws(() => apply([], edit), /au moins une/);
	assert.throws(() => apply([member(1)], edit), /première étape/);
	assert.throws(() => apply([block(1), { ...member(2), approval: true }], edit), /accord/);
	assert.throws(() => apply([block(1), member(2), member(3), member(4)], edit), /Trois étapes/);
	assert.throws(() => apply([block(1), block(1)], edit), /clé unique/);
	assert.throws(() => apply(steps, edit), /clé unique/);
	assert.throws(() => apply(steps, { kind: "branch", after: -1, blocks: [block(33)] }), /clé unique/);
	assert.throws(() => apply(steps, { kind: "insert", after: 2, blocks: [block(1), block(1)] }), /clé unique/);
});
