import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type SearchHit, SessionSearch } from "@earendil-works/pi-roam/v1/search";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { PrefixSearch } from "./own.ts";
import { extraMatch } from "./prefix.ts";
import { LIMIT, type RankedHit } from "./results.ts";

const PARAMS = {};
const EMPTY: SearchHit[] = [];
const READ = [] as const;
// Mounted only for a valid message query. Changing query invalidates prior results synchronously.
export function useSearch(query: string) {
	const exact = useQuery(SessionSearch, query);
	const extra = useQuery(PrefixSearch, extraMatch(query) ? query : "");
	return useMemo(() => {
		if (exact === undefined || extra === undefined) return undefined;
		if (!exact || !extra?.length || exact.length >= LIMIT) return exact;
		// The two reads can straddle an index update. Keep a single link for each entry.
		const key = (hit: SearchHit) => `${hit.session}/${hit.entry}`;
		const seen = new Set(exact.map(key));
		const hits: RankedHit[] = [...exact];
		for (const hit of extra) {
			if (!seen.has(key(hit))) hits.push({ ...hit, prefixOnly: true });
			if (hits.length === LIMIT) break;
		}
		return hits;
	}, [exact, extra]);
}
function useQuery(contract: typeof SessionSearch | typeof PrefixSearch, query: string) {
	const hold = useHeld(contract, query ? PARAMS : undefined, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const search = held?.plain.search;
	const { overlap } = useAction(held);
	const run = useEffectEvent(overlap);
	const request = useMemo(() => ({ query, search }), [query, search]);
	const [answer, setAnswer] = useState<{ request: typeof request; hits: SearchHit[] | null }>();
	useEffect(() => {
		const { search, query } = request;
		if (!search || !query) return;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			void run((ctx) => search({ query, limit: LIMIT }, withAbortSignal(controller.signal, ctx))).then((result) => {
				if (!controller.signal.aborted) setAnswer({ request, hits: result.kind === "done" ? result.value : null });
			});
		}, 180);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [request]);
	if (!query) return EMPTY;
	if (hold.kind === "loading") return undefined;
	if (!search) return null;
	return answer?.request === request ? answer.hits : undefined;
}
