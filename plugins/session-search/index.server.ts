import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { SearchHit } from "@earendil-works/pi-roam/v1/search";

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
export function ranked(db: DatabaseSync, match: string, visible: readonly SessionId[], limit: number) {
	if (!visible.length) return [];
	const marker = randomUUID();
	const rows = db.prepare(RANKED).all({ marker }, match, JSON.stringify(visible), limit) as unknown as Omit<
		SearchHit,
		"place"
	>[];
	return rows.map((row) => {
		const text = row.snippet.replaceAll(marker, "");
		const start = text.length > 300 ? Math.max(0, row.snippet.indexOf(marker) - 48) : 0;
		return { ...row, snippet: ((start ? "…" : "") + text.slice(start)).slice(0, 300).toWellFormed() };
	});
}

// pi.search owns this derived file. Never create it, update it or try to repair it on format changes.
export async function readIndex<T>(file: string, read: (db: DatabaseSync) => Promise<T>) {
	const db = new DatabaseSync(file, { readOnly: true });
	try {
		if (db.prepare("PRAGMA user_version").get()?.user_version !== 1) return null;
		return await read(db);
	} finally {
		db.close();
	}
}
