import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import { INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import { ChatEntry } from "@earendil-works/pi-roam/v1/sessions";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { excerpt, type Id, merge, own } from "../entries.ts";

it("selects only the reader’s own inputs and chat, without mention expansions or chat context", () => {
	const author = { kind: "person", person: "me" };
	const data = { author, chat: { messages: 1 }, mentions: [{ blocks: 1 }] };
	const model = [
		{
			role: "user",
			content: ["sender", "chat digest", " My\n question ", "expanded context"].map((text) => ({
				type: "text",
				text,
			})),
		},
	];
	const entries = [
		{ id: 1, kind: INPUT_ENTRY, data, model },
		{ id: 2, kind: INPUT_ENTRY, data: { ...data, author: { kind: "person", person: "other" } }, model },
		{ id: 3, kind: INPUT_ENTRY, data: { ...data, author: { kind: "agent" } }, model },
		{ id: 4, kind: "pi.assistant", data, model },
		{ id: 5, kind: ChatEntry.kind, data: { author, said: "Hi!" } },
		{
			id: 6,
			kind: INPUT_ENTRY,
			data: { author },
			model: [{ role: "user", content: [{ type: "text", text: "sender" }, { type: "image" }] }],
		},
	] as unknown as EntryRecord[];
	assert.deepEqual(own(entries, "me" as PersonId), [
		{ id: 1, text: "My question" },
		{ id: 5, text: "Hi!" },
		{ id: 6, text: "" },
	]);
});
it("merges rendered and indexed marks by stable ID even for repeated prompts", () => {
	const mark = (id: number) => ({ id: id as Id, text: "Same" });
	const rows = merge([mark(8), mark(12)], [mark(8), mark(4), mark(1)]);
	assert.deepEqual(
		rows.map((m) => m.id),
		[1, 4, 8, 12],
	);
	assert.equal(merge(rows, [mark(12)]), rows);
});
it("keeps excerpts short and well formed", () => {
	assert.equal(excerpt("  A\n\tB  "), "A B");
	assert.equal(excerpt("x".repeat(100_000)), `${"x".repeat(159)}…`);
	assert.equal(excerpt(`${"x".repeat(160)}  `), "x".repeat(160));
	const text = excerpt(`${"a".repeat(158)}🌿🌿`);
	assert.ok(text.isWellFormed() && text.endsWith("…") && text.length <= 160);
});
