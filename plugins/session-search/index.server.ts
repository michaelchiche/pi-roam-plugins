import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { SearchHit } from "@earendil-works/pi-roam/v1/search";
import { GAP_TOKEN, type IndexFormat } from "./prefix.ts";

const FROM = `FROM message_search JOIN messages m ON m.rowid=message_search.rowid WHERE message_search MATCH ?`;
// SQLite's FTS5 rank is BM25. Restrict results to live, readable sessions before LIMIT or snippet extraction.
const RANKED = `SELECT m.session,m.conversation,m.entry,m.role,m.messageAt,
 snippet(message_search,0,$marker,'','…',24) AS snippet
 ${FROM} AND m.session IN (SELECT value FROM json_each(?))
 ORDER BY rank, m.messageAt DESC, m.session, m.entry DESC LIMIT ?`;

export function candidates(db: DatabaseSync, match: string) {
	return db
		.prepare(`SELECT DISTINCT m.session ${FROM}`)
		.all(match)
		.map((row) => row.session as SessionId);
}
export function ranked(
	db: DatabaseSync,
	match: string,
	visible: readonly SessionId[],
	limit: number,
	format: IndexFormat,
) {
	if (!visible.length) return [];
	const marker = randomUUID();
	const rows = db.prepare(RANKED).all({ marker }, match, JSON.stringify(visible), limit) as unknown as Omit<
		SearchHit,
		"place"
	>[];
	return rows.map((row) => {
		// Strip format 2's synthetic gaps and token breaks before calculating the excerpt's offsets.
		const marked = format === 2 ? row.snippet.replaceAll(GAP_TOKEN, "").replaceAll("\u001f", "") : row.snippet;
		const text = marked.replaceAll(marker, "");
		const start = text.length > 300 ? Math.max(0, marked.indexOf(marker) - 48) : 0;
		return { ...row, snippet: ((start ? "…" : "") + text.slice(start)).slice(0, 300).toWellFormed() };
	});
}

// pi.search owns this derived file. Never create it, update it or try to repair it on format changes.
export async function readIndex<T>(file: string, read: (db: DatabaseSync, format: IndexFormat) => Promise<T>) {
	try {
		using db = new DatabaseSync(file, { readOnly: true });
		const format = db.prepare("PRAGMA user_version").get()?.user_version;
		if (format !== 1 && format !== 2) return null;
		return await read(db, format);
	} catch (error) {
		// The optional index can be missing or unavailable. Don't swallow cancellations or access errors.
		if (error instanceof Error && "code" in error && error.code === "ERR_SQLITE_ERROR") return null;
		throw error;
	}
}
