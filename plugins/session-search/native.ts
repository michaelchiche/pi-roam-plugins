import { type FacetSelf, int, obj, QUERY_MAX, SessionId, type Static, wordsOf } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { ChatBubbleIcon } from "@earendil-works/pi-roam/v1/web";
import { mentionType, type SourceProps } from "@earendil-works/pi-roam/v1/web/mentions";
import { useEffect } from "react";
import { messages } from "./messages.ts";
import { finder } from "./plugin.ts";
import { excerpt, results } from "./results.ts";
import { useSearch } from "./use-search.ts";

// Search / Go to accepts destinations, not React links. Use Coding's exact-message route.
const Passage = obj({ session: SessionId, conversation: ConversationKey, entry: int({ min: 1 }) });
export function registerPassages(self: FacetSelf) {
	mentionType(self, defineMentionType(finder.id("passage"), Passage), {
		title: messages.message("passages"),
		icon: ChatBubbleIcon,
		source: Passages,
		open: ({ session, conversation, entry }) => ({
			kind: "target",
			target: { kind: "workspace", workspace: session },
			to: { kind: "app", app: CodingApp, piece: ["~c", conversation, "~entry", String(entry)] },
		}),
	});
}
function Passages({ purpose, query, where, report }: SourceProps<Static<typeof Passage>>) {
	// This is a Search source only. Never fetch transcripts or offer snippets for @ insertion.
	const enabled = purpose === "open" && query.length <= QUERY_MAX && wordsOf(query).length > 0;
	const hits = useSearch(enabled ? query : "");
	const current = where.workspace;
	useEffect(() => {
		if (!enabled || !hits) return report({ query, items: [], done: !enabled || hits !== undefined });
		const terms = wordsOf(query);
		const groups = results([], hits, query, "all", current).slice(0, 4);
		const items = groups.flatMap((group, index) => {
			const hit = group.hits[0];
			if (!hit) return [];
			const { session, conversation, entry } = hit;
			const preview = excerpt(hit.snippet, terms)
				.map((part) => part.text)
				.join("");
			return [
				{
					key: `${session}/${entry}`,
					subject: { session, conversation, entry },
					label: preview.length > 58 ? `${preview.slice(0, 57).toWellFormed()}…` : preview,
					hint: [group.parent, group.title].filter(Boolean).join(" · "),
					score: 45 - index,
				},
			];
		});
		report({ query, items, done: true });
	}, [enabled, query, current, report, hits]);
	return null;
}
