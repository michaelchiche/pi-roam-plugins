import assert from "node:assert/strict";
import { it } from "node:test";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { elapsed, groups, type Session } from "../activity.ts";

function session(id: string, attention: Session["attention"], read?: number, answeredAt = 2) {
	return {
		row: ids.workspace(id),
		attention,
		summary: { answeredAt },
		marks: read === undefined ? {} : { [ReadAt.name]: read },
	};
}

it("keeps Pi's unread, failed, waiting and working states out of recent sessions", () => {
	const unread = session("reply", "none", 1);
	const busy = session("busy", "working", 1);
	const failed = session("failed", "failed");
	const request = session("ask", "needs-you");
	const old = session("old", "none", 2);
	const rows = [busy, failed, unread, request, old];
	assert.deepEqual(groups([busy, failed, unread, request], [busy], rows, new Set()), {
		pending: [failed, unread, request],
		earlier: [old],
	});
});

it("only surfaces first replies seen working on this visit, respecting reads elsewhere", () => {
	const fresh = session("fresh", "none");
	const other = session("not-seen", "none");
	const noAnswer = session("stopped", "none", undefined, 0);
	const watched = new Set([fresh.row, noAnswer.row]);
	assert.deepEqual(groups([], [], [fresh, other, noAnswer], watched), {
		pending: [fresh],
		earlier: [other, noAnswer],
	});
	const read = session("fresh", "none", 2);
	assert.deepEqual(groups([], [], [read], watched), { pending: [], earlier: [read] });
});

it("never duplicates a session when live lists overlap", () => {
	const busy = session("reply", "working");
	const reply = session("reply", "none", 1);
	assert.deepEqual(groups([reply], [busy], [reply], new Set()), { pending: [], earlier: [] });
});

it("keeps elapsed time non-negative and pads seconds", () => {
	assert.deepEqual([-20, 2.9, 60, 246].map(elapsed), ["0s", "2s", "1m 00s", "4m 06s"]);
});
