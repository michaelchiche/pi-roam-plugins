import { foldName, NO_TIME, type RolePlaceRow, type WorkspaceId, wordsOf } from "@earendil-works/pi-roam/v1";
import type { SearchHit } from "@earendil-works/pi-roam/v1/search";

export const LIMIT = 100;
export type RankedHit = SearchHit & { prefixOnly?: boolean };
export type Scope = "all" | "user" | "assistant" | "title";
export type Group = { id: WorkspaceId; title: string; parent: string; at: typeof NO_TIME; hits: RankedHit[] };

// Keep the full-text engine's order within each role; a prompt usually identifies a thread better than a long answer.
export function results(
	rows: readonly RolePlaceRow[],
	hits: readonly RankedHit[],
	query: string,
	scope: Scope,
	current: WorkspaceId | undefined,
) {
	const terms = wordsOf(query);
	const groups = new Map<WorkspaceId, Group>();
	if (terms.length && scope !== "title") {
		// Stable ranking: exact before expanded, then human requests before answers, then BM25.
		const priority = (h: RankedHit) => (h.prefixOnly ? 2 : 0) + (h.role === "user" ? 0 : 1);
		for (const hit of [...hits].sort((a, b) => priority(a) - priority(b))) {
			if (scope !== "all" && hit.role !== scope) continue;
			const group = groups.get(hit.session);
			if (group) group.hits.push(hit);
			else
				groups.set(hit.session, {
					id: hit.session,
					title: hit.place.title,
					parent: hit.place.path.length > 1 ? (hit.place.path.at(-1)?.name ?? "") : "",
					at: hit.messageAt,
					hits: [hit],
				});
		}
	}
	if (!query || scope === "all" || scope === "title") {
		const titles = rows
			.filter((row) => {
				if (groups.has(row.workspace) || !row.name) return false;
				const title = foldName(row.name);
				return !query || (terms.length > 0 && terms.every((term) => title.includes(term)));
			})
			.sort((a, b) => (b.activity?.touchedAt ?? 0) - (a.activity?.touchedAt ?? 0));
		for (const row of titles)
			groups.set(row.workspace, {
				id: row.workspace,
				title: row.name,
				parent: row.path.length > 2 ? (row.path.at(-2)?.name ?? "") : "",
				at: row.activity?.touchedAt ?? NO_TIME,
				hits: [],
			});
	}
	const here = current && groups.get(current);
	if (here) {
		groups.delete(here.id);
		groups.set(here.id, here);
	}
	return [...groups.values()];
}

// Keep the visible excerpt centred even when the matched word ends a long snippet.
export function excerpt(snippet: string, words: readonly string[]) {
	const text = snippet.replace(/\s+/gu, " ").trim();
	const tokens = text.split(/([\p{L}\p{N}][\p{L}\p{N}\p{M}]*)/gu);
	const folded = tokens.map(foldName);
	const prefixes = words.filter((word) => word.length >= 2 && !folded.includes(word));
	const matches = folded.map((token) => words.includes(token) || prefixes.some((prefix) => token.startsWith(prefix)));
	const match = matches.indexOf(true);
	const start = match < 0 ? 0 : Math.max(0, match - 8);
	return tokens.slice(start).map((token, i) => ({
		text: start > 0 && i === 0 ? `…${token}` : token,
		match: matches[start + i] === true,
	}));
}
