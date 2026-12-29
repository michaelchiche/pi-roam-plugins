import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT, type PersonId, type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type ConversationKey, conversationId } from "@earendil-works/pi-roam/v1/harness";
import { ChatEntry } from "@earendil-works/pi-roam/v1/sessions";
import type { Conversation, EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import { appendPage, parseIndex, partOf, reconcile } from "../cache.ts";
import type { Id, Mark } from "../entries.ts";
import type { Checkpoint } from "../history.ts";
import { scan } from "../worker.ts";

const me = "reader" as PersonId;
const conversation = conversationId("1" as ConversationKey);
const id = (n: number) => {
	return n as Id;
};
const mark = (n: number, text = `Prompt ${n}`): Mark => {
	return { id: id(n), text };
};

it("scopes the slot to one reader, session and conversation", () => {
	const source = { session: "first" as SessionId, conversation: "1" as ConversationKey };
	const key = partOf(me, source);
	assert.notEqual(partOf("another" as PersonId, source), key);
	assert.notEqual(partOf(me, { ...source, session: "second" as SessionId }), key);
	assert.notEqual(partOf(me, { ...source, conversation: "2" as ConversationKey }), key);
});

it("rejects invalid, unordered, duplicate, oversized or incomplete storage records", () => {
	const valid = { through: id(6), marks: [mark(2), mark(3)] };
	assert.equal(parseIndex(valid), valid);
	assert.equal(parseIndex(null), undefined);
	assert.equal(parseIndex({ through: 0, marks: [] }), undefined);
	assert.equal(parseIndex({ through: 2 }), undefined);
	for (const marks of [[mark(3), mark(1)], [mark(1), mark(1)], [mark(7)], [mark(2, "x".repeat(161))]]) {
		assert.equal(parseIndex({ through: 6, marks }), undefined);
	}
});

it("indexes sparse history in bounded reads, including batches with no personal messages", async () => {
	// IDs need not be consecutive (forks and concurrent conversations). Generate records only
	// as each page is requested, rather than constructing an entire transcript for the test.
	const through = id(4001);
	const reads: number[] = [];
	const entries: Conversation["entries"] = async (query, limit) => {
		assert.equal(query.order, "ascending");
		assert.equal(query.maxEntryId, through);
		assert.ok(limit <= 24);
		assert.ok(query.minEntryId !== undefined);
		reads.push(query.minEntryId);
		const items: EntryRecord[] = [];
		const firstOdd = query.minEntryId % 2 === 0 ? query.minEntryId + 1 : query.minEntryId;
		for (let n = firstOdd; n <= through && items.length < limit; n += 2) {
			const person = n % 1000 === 1 ? me : "someone else";
			const kind = n % 10 === 1 ? ChatEntry.kind : "tool.result";
			const data = { author: { person }, said: `Prompt ${n}`, payload: "private tool data" };
			items.push({ id: id(n), conversationId: conversation, kind, data });
		}
		return { items };
	};

	let index: Checkpoint | null = null;
	let emptyBatches = 0;
	do {
		const after: number = index?.through ?? 0;
		const page = await scan({ entries }, me, { after, through }, BACKGROUND_CONTEXT);
		assert.ok(page.through > after);
		if (page.marks.length === 0) {
			emptyBatches++;
		}
		index = appendPage(index, after, page);
		assert.ok(index);
	} while (index.through < through);

	assert.ok(emptyBatches > 0);
	assert.equal(new Set(reads).size, reads.length);
	assert.deepEqual(index.marks, [mark(1), mark(1001), mark(2001), mark(3001), mark(4001)]);
	assert.ok(JSON.stringify(index).length < 256);
});

it("cancels a scan between reads and refuses intervals that cannot make progress", async () => {
	const abort = new AbortController();
	const ctx = withAbortSignal(abort.signal, BACKGROUND_CONTEXT);
	const range = { after: 12, through: id(55) };
	let calls = 0;
	const entries: Conversation["entries"] = async () => {
		calls++;
		abort.abort();
		return { items: [{ id: id(45), conversationId: conversation, kind: "tool.result" }] };
	};
	await assert.rejects(scan({ entries }, me, range, ctx), { name: "AbortError" });
	assert.equal(calls, 1);
	const empty: Conversation["entries"] = async () => {
		return { items: [] };
	};
	await assert.rejects(scan({ entries: empty }, me, range, BACKGROUND_CONTEXT));
	await assert.rejects(scan({ entries }, me, { after: 55, through: id(55) }, BACKGROUND_CONTEXT));
	assert.equal(calls, 1);
});

it("preserves live arrivals while catching up and resumes only from a contiguous checkpoint", () => {
	const prefix = { through: id(7), marks: [mark(2)] };
	const live = [mark(41)];
	const cold = reconcile(null, live, id(40), id(41));
	assert.equal(cold.checkpoint, null);
	assert.deepEqual(cold.marks, live);
	const arrival = reconcile(prefix, [...live, mark(50)], id(40), id(51));
	assert.equal(arrival.missing, true);
	assert.equal(arrival.checkpoint, prefix);
	assert.deepEqual(arrival.marks, [mark(2), mark(41), mark(50)]);

	const page = { through: id(40), marks: [mark(40)] };
	const older = appendPage(prefix, 7, page);
	assert.equal(appendPage(older, 7, page), older);
	assert.equal(appendPage(null, 7, page), null);
	const complete = reconcile(older, [...live, mark(50)], id(40), id(51));
	assert.equal(complete.missing, false);
	assert.deepEqual(complete.checkpoint, { through: 51, marks: [mark(2), mark(40), mark(41), mark(50)] });

	const warm = reconcile(complete.checkpoint, [mark(50)], id(41), id(52));
	assert.equal(warm.missing, false);
	assert.equal(warm.checkpoint, complete.checkpoint);
	assert.equal(warm.marks, complete.marks);
	const restored = reconcile(warm.checkpoint, [mark(15)], id(14), id(15));
	assert.equal(restored.missing, true);
	assert.equal(restored.checkpoint, null);
	assert.deepEqual(restored.marks, [mark(15)]);
});
