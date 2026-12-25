import assert from "node:assert/strict";
import { it } from "node:test";
import { hasVisuals } from "../blocks.ts";

it("skips inactive fences and checks later languages regardless of case", () => {
	const source = "```d2\nx -> y\n```\n\n> ~~~~  New-Plot\n> {}\n> ~~~~";
	assert.equal(hasVisuals(source, new Set()), false);
	assert.equal(hasVisuals(source, new Set(["new"])), false);
	assert.equal(hasVisuals(source, new Set(["new-plot"])), true);
	assert.equal(hasVisuals(source, new Set(["d2"])), true);
	assert.equal(hasVisuals("texte `d2`", new Set(["d2"])), false);
});
