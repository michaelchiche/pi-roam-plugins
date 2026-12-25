import assert from "node:assert/strict";
import { it } from "node:test";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { adopt, type Note, prefix, read, tomorrow, write } from "../store.ts";

function site() {
	const map = new Map<string, string>();
	return {
		get length() {
			return map.size;
		},
		key: (i: number) => [...map.keys()][i] ?? null,
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => {
			map.set(k, v);
		},
		removeItem: (k: string) => {
			map.delete(k);
		},
		clear: () => map.clear(),
	} satisfies Storage;
}
const scope = prefix("test");
const a: Note = {
	project: ids.workspace("project"),
	session: ids.workspace("one"),
	updated: 1,
	wake: 0,
	text: "Read the draft",
};
const b = { ...a, session: ids.workspace("two"), updated: 2 };
it("isolates accounts, rejects stale writes and never erases a different session", () => {
	const s = site();
	assert.equal(write(s, scope, undefined, a), "saved");
	assert.equal(write(s, scope, undefined, b), "saved");
	assert.deepEqual(read(s, prefix("test:other")).notes, []);
	assert.deepEqual(read(s, scope).notes, [b, a]);
	const edited = { ...a, text: "Review" };
	assert.equal(write(s, scope, a, edited), "saved");
	assert.equal(write(s, scope, a, undefined), "conflict");
	assert.equal(write(s, scope, edited, undefined), "saved");
	assert.deepEqual(read(s, scope).notes, [b]);
});
it("keeps valid rows readable through corruption and failed writes", () => {
	const s = site();
	write(s, scope, undefined, a);
	s.setItem(scope + b.session, "{");
	assert.deepEqual(read(s, scope), { notes: [a], damaged: true });
	assert.equal(write(s, scope, undefined, b), "storage");
	assert.equal(s.getItem(scope + b.session), "{");
	s.setItem = () => {
		throw new Error("quota");
	};
	assert.equal(write(s, scope, a, { ...a, wake: 99 }), "storage");
	assert.deepEqual(read(s, scope).notes, [a]);
});
it("acknowledges idempotent imports but keeps conflicts and invalid data at the source", () => {
	const s = site();
	const rows = [a, b];
	assert.equal(adopt(s, scope, a.project, rows).length, 2);
	assert.equal(adopt(s, scope, a.project, rows).length, 2);
	assert.equal(
		adopt(s, scope, a.project, [
			{ ...a, text: "different" },
			{ ...b, text: "" },
		]).length,
		0,
	);
	assert.equal(read(s, scope).notes.length, 2);
});
it("defers to local midnight, including month and year boundaries", () => {
	assert.equal(tomorrow(+new Date(2026, 11, 31, 23, 59)), +new Date(2027, 0, 1));
});
