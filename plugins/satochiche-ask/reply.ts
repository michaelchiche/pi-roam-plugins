import type { Static } from "@earendil-works/pi-roam/v1";
import type { ChoiceAnswer, ChoiceInput } from "./contract.ts";
import type { messages } from "./messages.ts";

// A draft is not an answer. In particular it may contain words for several mutually
// exclusive options. Only compose() projects the active editor onto the wire.
export type Draft = {
	selected: string[];
	custom: boolean;
	free: string;
	notes: Record<number, string>;
	editing: boolean;
	alternatives: boolean;
	reason: string;
	review: boolean;
};

export function initialDraft(input: Static<typeof ChoiceInput>, previous?: Static<typeof ChoiceAnswer>): Draft {
	// The older form only kept the free text, never a set of selected labels.
	const free = previous?.text ?? "";
	return {
		selected: [],
		custom: !input.options.length || (!input.multi && !!free),
		free,
		notes: {},
		editing: false,
		alternatives: false,
		reason: "",
		review: false,
	};
}

export function compose(
	t: ReturnType<typeof messages.in>,
	draft: Draft,
	value: string,
	multi: boolean,
): Static<typeof ChoiceAnswer> | undefined {
	const { selected, alternatives, custom } = draft;
	const note = value.trim();
	if (alternatives)
		return {
			kind: "alternatives",
			alternatives: true,
			...(note && { note }),
			text: [t("suggestReply"), note].filter(Boolean).join("\n"),
		};
	if (custom && !multi && note) return { kind: "custom", text: note };
	if (!selected.length) return undefined;
	const labels = selected.join("\n");
	const text = !note ? labels : multi ? `${labels}\n${note}` : t("qualified", labels, note);
	return { kind: "selection", selected, ...(note && { note }), text };
}
