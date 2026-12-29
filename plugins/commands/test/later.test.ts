import assert from "node:assert/strict";
import { it } from "node:test";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { command, delay, max, update } from "../later.ts";

it("accepts one bounded delay, never free text or chips", () => {
	for (const [value, ms] of [
		["30m", 1800000],
		["2h", 7200000],
		["1j", 86400000],
		["30d", 2592000000],
		["cancel", 0],
		["annuler", 0],
	] as const)
		assert.equal(delay(`/later ${value}`), ms);
	for (const value of ["", "-1h", "0m", "2h note", "31d", "1.5h", "1s", "1e10m"])
		assert.equal(delay(`/later ${value}`), undefined);
	for (const value of [["what is /later"], ["/later 2h\nmore"], ["/later 2h", {}], ["/laterally"]])
		assert.equal(command(value), undefined);
	assert.equal(command(["/later 2h"]), "/later 2h");
});
it("replaces or cancels one reminder, sorts and respects the cap", () => {
	const a = "a" as WorkspaceId,
		b = "b" as WorkspaceId;
	const first = update([], a, 100)!;
	const both = update(first, b, 90)!;
	assert.deepEqual(both, [
		{ session: b, at: 90 },
		{ session: a, at: 100 },
	]);
	assert.deepEqual(update(both, b, 0), first);
	assert.deepEqual(update(both, a, 80)?.[0], { session: a, at: 80 });
	const full = Array.from({ length: max }, (_, i) => ({ session: String(i) as WorkspaceId, at: 1 }));
	assert.equal(update(full, b, 2), undefined);
	assert.equal(update(full, full[0].session, 2)?.length, max);
});
