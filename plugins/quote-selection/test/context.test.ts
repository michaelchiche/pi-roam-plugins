import assert from "node:assert/strict";
import { it } from "node:test";
import { contextText } from "../context.ts";

it("does not repeat a whole selection or mark the wrong occurrence", () => {
	assert.equal(contextText(" Tout ", "Tout"), "");
	assert.equal(contextText("A ou A", "A"), "A ou A");
	assert.equal(contextText("A ou B", "B"), "A ou [quoted excerpt]");
});

it("keeps surrounding text near the excerpt and normalizes quoted lines", () => {
	const preview = contextText(`${"a".repeat(5000)} avant\u2028ici\r\naprès ${"b".repeat(5000)}`, "ici");
	assert.ok(preview.length <= 1602);
	assert.ok(preview.startsWith("…") && preview.endsWith("…"));
	assert.ok(preview.includes("avant\n[quoted excerpt]\naprès"));
});
