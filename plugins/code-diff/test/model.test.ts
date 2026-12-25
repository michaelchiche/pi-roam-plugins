import assert from "node:assert/strict";
import { it } from "node:test";
import { introducedBy, patchFiles } from "../files.ts";
import { build, compare } from "../model.ts";

it("pairs JSON lines, keeps indentation and highlights only the changed value", () => {
	const a = '{\n  "method": "GET"\n}',
		b = a.replace("GET", "POST");
	const model = build(compare(a, b));
	assert.equal(model.before, a);
	assert.equal(model.after, b);
	assert.equal(model.split.length, 3);
	assert.equal(model.adds, 1);
	assert.equal(model.dels, 1);
	assert.deepEqual(model.split[1].left?.marks, [[13, 16]]);
});
it("counts patch lines, not headers, preserves multiple hunk offsets and empty sides", () => {
	const m = build([
		"--- a/file.ts",
		"+++ b/file.ts",
		"@@ -30,2 +32,3 @@",
		" abc",
		"-x",
		"+y",
		"+z",
		"@@ -50 +53 @@",
		"-old",
		"+new",
	]);
	assert.equal(m.adds, 3);
	assert.equal(m.dels, 2);
	assert.equal(m.split[5].left, undefined);
	assert.equal(m.split[5].right?.right, 34);
	assert.equal(m.split.at(-1)?.left?.left, 50);
	assert.equal(m.split.at(-1)?.right?.right, 53);
});
it("leaves leading signs, unicode and blank lines alone in code and comparisons", () => {
	const s = "-a\n\n+b\n🚀";
	assert.equal(build(s.split("\n"), true).after, s);
	assert.equal(build(compare(s, s)).after, s);
	assert.equal(build(compare(s, s)).adds, 0);
});

it("reads the path and line even if a file chip shortens the visible label", () => {
	const node = { type: "paragraph", children: [{ type: "inlineCode", code: "src/instrumentation.ts:34" }] };
	assert.deepEqual(introducedBy(node), { path: "src/instrumentation.ts", line: 34 });
	assert.equal(introducedBy({ ...node, children: [...node.children, ...node.children] }), undefined);
	assert.equal(introducedBy({ ...node, children: [{ type: "inlineCode", code: "request.path" }] }), undefined);
});
it("reads multiple git headers, renames, deletions and ignores signed look-alikes inside hunks", () => {
	assert.deepEqual(
		patchFiles(
			"diff --git a/old.ts b/new.ts\n--- a/old.ts\n+++ b/new.ts\n@@ -13 +10 @@\n--- abc\n+++ xyz\ndiff --git a/src/gone.ts b/src/gone.ts\n--- a/src/gone.ts\n+++ /dev/null\n@@ -3 +0,0 @@\n-gone",
		),
		[{ path: "new.ts", line: 10 }, { path: "src/gone.ts" }],
	);
	assert.deepEqual(
		patchFiles(
			"diff --git a/src/old file.ts b/src/new file.ts\nrename from src/old file.ts\nrename to src/new file.ts",
		),
		[{ path: "src/new file.ts" }],
	);
});

it("indexes unchanged lines against each side’s own token stream after insertions and deletions", () => {
	const lines = ["const x = 1;", "const y = 2;"];
	const extra = ["const before = 0;", ...lines];
	for (const [left, right] of [
		[lines, extra],
		[extra, lines],
	]) {
		const model = build(compare(left.join("\n"), right.join("\n")));
		for (const row of model.split) {
			if (row.left) assert.equal(left[row.left.index], row.left.text);
			if (row.right) assert.equal(right[row.right.index], row.right.text);
		}
	}
});
