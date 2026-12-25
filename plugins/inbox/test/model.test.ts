import assert from "node:assert/strict";
import { it } from "node:test";
import { NO_TIME, type RequestId, type RequestView } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { collect, destination, groups, isReport, matches, reconcile, reportInfo, source } from "../model.ts";

function row(name: string, type = "satochiche.ask.choice"): RequestView {
	return {
		request: name as RequestId,
		type,
		workspace: ids.workspace("test"),
		place: "Root › Demo › Lecteur",
		asker: "Lecteur's agent",
		why: "Recette à préparer",
		description: "Quel environnement ?",
		input: null,
		available: true,
		youAnswered: false,
		canAnswer: true,
		canWithdraw: false,
		atLeast: "editor",
		raisedAt: ids.epochMs(42),
		expiresAt: NO_TIME,
		eligible: 1,
		answered: 0,
		rule: { kind: "first" },
		outcome: null,
	};
}
const a = row("a"),
	b = row("b", "other.approval"),
	c = row("c", "other.alert");
const report = row("rapport", "satochiche.reports.report");
const alert = row("incident", "satochiche.reports.alert");
const rows = [a, report, b, alert, c];
const lists = groups(rows, "waiting");

it("Decisions come first, preserving order and leaving history ungrouped", () => {
	assert.deepEqual(lists, { decide: [a, b, c], readGroup: [report, alert], history: [] });
	assert.deepEqual(groups(rows, "history"), { decide: [], readGroup: [], history: rows });
	assert.equal(isReport({ type: "satochiche.reports.report" }), true);
	assert.equal(isReport(b), false);
	assert.equal(isReport(c), false);
	assert.equal(reportInfo(alert)?.alert, true);
});

it("Alert headings work in English and French and never reclassify questions", () => {
	assert.deepEqual(reportInfo({ ...report, input: { heading: "Tests · Alert", summary: "  Check failed  " } }), {
		alert: true,
		summary: "Check failed",
	});
	assert.equal(reportInfo({ ...report, input: { heading: "Not an Alert" } })?.alert, false);
	const input = { heading: "25/12 13:15 · Alerte", summary: "   Échec du test  " };
	assert.deepEqual(reportInfo({ ...report, input }), { alert: true, summary: "Échec du test" });
	assert.equal(reportInfo({ ...report, input: { heading: "Changements", summary: "Alerte" } })?.alert, false);
	assert.equal(reportInfo({ ...c, input }), undefined);
	assert.equal(reportInfo({ ...report, input, available: false }), undefined);
	assert.equal(reportInfo({ ...report, input: [] }), undefined);
	assert.equal(matches({ ...report, input }, "Demo", " ECHEC "), true);
	assert.equal(matches({ ...report, input, available: false }, "Demo", "echec"), false);
});

it("Case- and accent-insensitive search and deduplicated source names", () => {
	const name = source(a, "Global", "Veille");
	assert.equal(name, "Demo › Lecteur");
	assert.equal(source({ ...report, place: "Root" }, "Global", "Veille"), "Veille");
	assert.equal(source({ ...a, place: "Root", asker: "Agent" }, "Global", "Veille"), "Global");
	assert.equal(source({ ...a, place: "Root › Demo", asker: "Zoé" }, "Global", "Veille"), "Demo · Zoé");
	for (const q of ["PREparer", " LectEur", "Demo", "environnement", ""]) assert.ok(matches(a, name, q));
	assert.ok(!matches(a, name, "inconnu"));
});

it("Link only to an authorized session or an exact published entry", () => {
	const conversation = { session: ids.session("session"), key: "1", entry: "25" };
	assert.deepEqual(destination({ ...a, conversation }), {
		kind: "entry",
		session: conversation.session,
		conversation: "1",
		entry: 25,
	});
	assert.equal(destination(a), undefined);
	assert.equal(destination({ ...a, conversation, available: false }), undefined);
	assert.deepEqual(destination({ ...a, conversation: { session: conversation.session, key: "1" } }), {
		kind: "session",
		session: conversation.session,
	});
	for (const field of ["key", "entry"])
		for (const value of ["0", "-1", "01", " ", "+1", "1.1", "1e3", "9007199254740993"]) {
			assert.equal(destination({ ...a, conversation: { ...conversation, [field]: value } }), undefined);
		}
});

it("Preserve the selection or advance to the next surviving decision despite new arrivals", () => {
	const selection = reconcile(undefined, lists, true);
	assert.ok(selection);
	assert.equal(selection.id, a.request);
	const fresh = row("fresh");
	assert.equal(reconcile(selection, groups([fresh, ...rows], "waiting"), false)?.id, a.request);
	assert.equal(reconcile(selection, groups([fresh, report, c], "waiting"), false)?.id, c.request);
	assert.equal(reconcile({ ...selection, id: c.request }, groups([a, b, report], "waiting"), false)?.id, b.request);
	assert.equal(reconcile(selection, groups([fresh, report], "waiting"), false)?.id, fresh.request);
});

it("Never open a report implicitly, on mobile, or in history", () => {
	const news = groups([report, alert], "waiting");
	assert.equal(reconcile(undefined, lists, false), undefined);
	assert.equal(reconcile(undefined, news, true), undefined);
	assert.equal(reconcile(reconcile(undefined, lists, true), news, false), undefined);
	assert.equal(reconcile(undefined, groups(rows, "history"), true), undefined);
	assert.equal(
		reconcile(
			{ group: "readGroup", id: alert.request, order: [alert.request] },
			groups([a, report], "waiting"),
			false,
		),
		undefined,
	);
});

it("Count across pages without duplicates or retaining content in the rail", async () => {
	const read = async (after?: RequestId) =>
		after === undefined ? { rows: [a, report, b], next: b.request } : { rows: [b, alert, c] };
	assert.deepEqual(await collect(read, true, () => true), { rows, decisions: 3 });
	assert.deepEqual(await collect(read, false, () => true), { rows: [], decisions: 3 });
	assert.deepEqual(
		await collect(
			async () => ({ rows: [] }),
			true,
			() => true,
		),
		{ rows: [], decisions: 0 },
	);
});

it("Stop superseded reads and reject cursor cycles", async () => {
	let calls = 0;
	const cycle = async (after?: RequestId) => {
		calls++;
		return { rows: [a], next: after === a.request ? b.request : a.request };
	};
	await collect(cycle, false, () => false);
	assert.equal(calls, 1);
	await assert.rejects(
		collect(cycle, true, () => true),
		/Repeated inbox cursor/,
	);
	assert.equal(calls, 4);
});
