import assert from "node:assert/strict";
import { it } from "node:test";
import { badge, comments, dimensions, empty, limit, type Note, place, point } from "../annotation.ts";

it("comments on the whole image don't need a point, but do need text", () => {
	assert.throws(() => comments("Image", empty()), /Fill in or delete empty comments/);
	assert.throws(() => comments("Image", [{ id: 1, text: "\n " }]));
	assert.equal(comments("Image", [{ id: 1, text: "  Lisibilité ? " }]), "Image · Comment\nLisibilité ?");
});

it("a click anchors a general note, then creates new points; only one empty note can be placed", () => {
	const first = place([{ id: 1, text: "Bright text" }], point(0.2, 0.3));
	const more = place(place(first, point(1, 1)), point(0.5, 0.5));
	assert.deepEqual(more, [
		{ id: 1, text: "Bright text", point: { x: 0.2, y: 0.3 } },
		{ id: 2, text: "", point: { x: 0.5, y: 0.5 } },
	]);
	assert.throws(() => comments("D2", more));
	const filled = more.map((n) => ({ ...n, text: n.text || "Border" }));
	assert.match(comments("D2", filled), /1\. \(20%, 30%\) Bright text\n2\. \(50%, 50%\) Border$/);
	assert.match(comments("D2", filled.slice(1)), /1\. \(50%, 50%\) Border$/);
});

it("keeps existing work at the per-image limit and bounds exports", () => {
	const full: Note[] = Array.from({ length: limit }, (_, i) => ({
		id: i,
		point: { x: 0.5, y: 0.1 },
		text: "Message",
	}));
	assert.equal(place(full, point(0, 0)), full);
	assert.throws(() => comments("Image", [...full, ...full]));
	assert.throws(() => comments("Image", [{ id: 1, text: "x".repeat(2001) }]));
	assert.throws(() => dimensions(0, 200), /image isn’t ready/);
	assert.throws(() => dimensions(Infinity, 100));
	assert.deepEqual(dimensions(732, 1539), { width: 732, height: 1539 });
	assert.deepEqual(dimensions(16000, 1), { width: 4096, height: 1 });
	const { width, height } = dimensions(30000, 43000);
	assert.ok(width * height <= 8_000_000 && height <= 4096);
});

it("bounds anchors and keeps the badge on the same bitmap near each corner", () => {
	assert.deepEqual(point(-1, 4), { x: 0, y: 1 });
	for (const x of [0, 0.5, 1])
		for (const y of [0, 0.5, 1]) {
			const b = badge({ x, y }, 300, 200, 13);
			assert.ok(b.x >= 15 && b.x <= 285 && b.y >= 15 && b.y <= 185);
		}
	assert.deepEqual(badge({ x: 0, y: 1 }, 8, 16, 13), { x: 4, y: 8 });
});
