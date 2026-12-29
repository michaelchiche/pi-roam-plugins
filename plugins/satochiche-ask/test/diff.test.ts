import assert from "node:assert/strict";
import { it } from "node:test";
import { type DiffLine, diff } from "../diff.ts";

function marked(line: DiffLine) {
	return line.marks.map(({ start, end }) => line.text.slice(start, end));
}

function roundTrip(before: string, after: string) {
	const lines = diff(before, after);
	const without = (change: DiffLine["change"]) =>
		lines
			.filter((line) => line.change !== change)
			.map((line) => line.text)
			.join("\n");
	assert.equal(without("added"), before);
	assert.equal(without("removed"), after);
	return lines;
}

it("keeps common lines once and highlights the insertion, not the following punctuation", () => {
	const lines = roundTrip("start\n  return value;\nend", "start\n  return value ?? 0;\nend");
	assert.deepEqual(
		lines.map((line) => line.change),
		["context", "removed", "added", "context"],
	);
	assert.deepEqual(lines.map(marked), [[], [], [" ?? 0"], []]);
});

it("isolates multiple edits on both sides without splitting graphemes", () => {
	const lines = roundTrip("Count: 2, flag: 🇬🇧", "Count: 3, flag: 🇬🇷");
	assert.deepEqual(lines.map(marked), [
		["2", "🇬🇧"],
		["3", "🇬🇷"],
	]);
});

it("keeps words that move across a line break in a replacement", () => {
	const lines = roundTrip("one two", "one\ntwo three");
	assert.deepEqual(lines.map(marked), [[" "], [], [" three"]]);
});

it("handles repeated lines, leading and trailing blanks, indentation and raw markup literally", () => {
	const lines = roundTrip("\t<item>\r\nline\n\nline\n", "\n\t<item>\r\nline\nline");
	assert.deepEqual(
		lines.map((line) => line.change),
		["added", "context", "context", "removed", "context", "removed"],
	);
});

it("preserves both full-length inputs with many lines or many tokens", () => {
	const breaks = "\n".repeat(1199);
	roundTrip(`${breaks}a`, `b${breaks}`);
	const lines = roundTrip("+".repeat(1200), "-".repeat(1200));
	assert.deepEqual(lines.map(marked), [["+".repeat(1200)], ["-".repeat(1200)]]);
});
