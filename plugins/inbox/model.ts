import type { EntryId } from "@earendil-works/pi-durable";
import {
	checkValue,
	type RequestId,
	type RequestInboxPage,
	type RequestView,
	type Static,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";

export type Tab = "waiting" | "history";
export type Group = "decide" | "readGroup" | "history";
export type Page = Static<typeof RequestInboxPage>;

// Only known informational requests move below the decisions. Unknown plugins may require a reply.
const reportType = "hermes.reports.report";
const alertType = "hermes.reports.alert";
export function isReport({ type }: Pick<RequestView, "type">) {
	return type === reportType || type === alertType;
}
export function groups(rows: readonly RequestView[], tab: Tab): Record<Group, RequestView[]> {
	const result: Record<Group, RequestView[]> = { decide: [], readGroup: [], history: [] };
	for (const row of rows) result[tab === "history" ? "history" : isReport(row) ? "readGroup" : "decide"].push(row);
	return result;
}

// The server supplies a localized heading ending in the alert reason. Never use free text for routing.
export function reportInfo(row: RequestView) {
	const { input } = row;
	if (!row.available || !isReport(row)) return undefined;
	if (row.type === alertType) return { alert: true, summary: "" };
	if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
	return {
		alert: typeof input.heading === "string" && /(?:^|·\s*)Alerte$/.test(input.heading),
		summary: typeof input.summary === "string" ? input.summary.trim() : "",
	};
}
export function source(row: RequestView, global: string, report: string) {
	const place = row.place === "Root" ? global : row.place.replace(/^Root › /, "");
	const asker = row.asker.replace(/'s agent$/, "");
	const who = isReport(row) ? report : asker === "Agent" || asker === "Plugin" ? "" : asker;
	if (!who || place === who || place.endsWith(` › ${who}`)) return place;
	return place === global ? who : `${place} · ${who}`;
}
export function normalize(value: string) {
	return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").trim();
}
export function matches(row: RequestView, name: string, query: string) {
	return (
		!query ||
		normalize([name, row.description, row.why, reportInfo(row)?.summary].join(" ")).includes(normalize(query))
	);
}

// The request may be visible without the original transcript; never synthesize an address in that case.
export function destination(row: RequestView) {
	if (!row.available || !row.conversation) return undefined;
	const { session, key, entry } = row.conversation;
	if (checkValue(ConversationKey, key) !== undefined || !positiveId(key)) return undefined;
	// The server projects conversation only after its transcript access check. The session may
	// be readable before the card has a committed address; never invent an entry in that case.
	if (entry === undefined) return { kind: "session", session } as const;
	if (!positiveId(entry)) return undefined;
	return { kind: "entry", session, conversation: key as ConversationKey, entry: Number(entry) as EntryId } as const;
}
function positiveId(s: string) {
	return /^[1-9]\d*$/.test(s) && Number.isSafeInteger(Number(s));
}

export type Selection = { group: Group; id: RequestId; order: readonly RequestId[] };
// Keep the next surviving decision, even if a newer one arrived. Never open a report as a side effect.
export function reconcile(
	previous: Selection | undefined,
	lists: Record<Group, RequestView[]>,
	initial: boolean,
): Selection | undefined {
	const group = previous?.group ?? "decide";
	const order = lists[group].map((row) => row.request);
	if (!previous) return initial && order[0] ? { group, id: order[0], order } : undefined;
	if (order.includes(previous.id)) return { group, id: previous.id, order };
	if (group !== "decide") return undefined;
	const at = previous.order.indexOf(previous.id);
	const current = new Set(order);
	const id =
		previous.order.slice(at + 1).find((item) => current.has(item)) ??
		previous.order.slice(0, at).findLast((item) => current.has(item)) ??
		order[0];
	return id ? { group, id, order } : undefined;
}

// The native count includes reports. Walk the cursor, rather than counting only the first page.
// A rail-only reader consumes rows page by page without retaining form inputs or image previews.
export async function collect(read: (after?: RequestId) => Promise<Page>, keepRows: boolean, active: () => boolean) {
	const rows: RequestView[] = [];
	const seen = new Set<RequestId>();
	const cursors = new Set<RequestId>();
	let after: RequestId | undefined;
	let decisions = 0;
	do {
		const page = await read(after);
		for (const row of page.rows) {
			if (seen.has(row.request)) continue;
			seen.add(row.request);
			if (!isReport(row)) decisions++;
			if (keepRows) rows.push(row);
		}
		after = page.next;
		if (after !== undefined) {
			if (cursors.has(after)) throw new Error("Curseur Inbox déjà parcouru");
			cursors.add(after);
		}
	} while (after !== undefined && active());
	return { rows, decisions };
}
