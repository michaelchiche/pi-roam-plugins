import {
	arr,
	bool,
	described,
	editor,
	invalid,
	lit,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages, qualified } from "./messages.ts";
import { askPlugin } from "./plugin.ts";
export { messages };

export const SWITCHES = ["ask", "read"] as const;
export const SEED = "Interactive choices";
export const Tools = askPlugin.thing("tools", toolSwitches(SWITCHES, SEED));

// Only self-contained raster previews: opening a question must not contact a third party.
const Preview = obj({
	src: described(
		str({ max: 120000, pattern: "^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$" }),
		"Inline PNG, JPEG or WebP data URL, up to 120000 characters. No links or paths.",
	),
	alt: described(str({ min: 1, max: 300, pattern: "\\S" }), "What visually distinguishes this option."),
});

const Excerpt = str({ min: 1, max: 1200, pattern: "\\S" });
const Example = described(
	union([
		obj({ kind: oneOf("code", "text"), before: Excerpt, after: Excerpt }),
		obj({ kind: lit("image"), before: Preview, after: Preview }),
	]),
	"Only when a change is clearer in context: the same example before and after this option. Use short raw strings (up to 1200 characters each) or two inline images. Omit for independent alternatives.",
);

const Explanation = obj({
	question: str({ min: 1, max: 120, pattern: "\\S" }),
	answer: str({ min: 1, max: 600, pattern: "\\S" }),
});

export const ChoiceInput = obj({
	question: str({ min: 1, max: 4000 }),
	context: opt(described(str({ max: 4000 }), "Brief background, shown under the question.")),
	options: described(
		arr(
			obj({
				label: str({ min: 1, max: 200 }),
				description: opt(str({ max: 400 })),
				image: opt(Preview),
				comparison: opt(Example),
				questions: opt(
					described(
						arr(Explanation, { min: 1, max: 2 }),
						"One or two short, concrete questions with factual answers to reveal without voting. Omit when unnecessary.",
					),
				),
				recommendation: opt(
					described(
						str({ min: 1, max: 180, pattern: "\\S" }),
						"On exactly one option, explain in one short sentence why you prefer it for this person.",
					),
				),
			}),
			{ max: 20 },
		),
		"Distinct labels. Set recommendation on exactly one option unless the list is empty. Optional description and either an image or a comparison (450000 characters total for all images). [] for free text only.",
	),
	multi: opt(
		described(
			bool(),
			"Require one or more choices, optionally with a note. With no options, ask for free text instead.",
		),
	),
});

// `text` and `alternatives` retain their existing wire format for earlier readers.
export const ChoiceAnswer = obj({
	kind: opt(oneOf("selection", "custom", "alternatives")),
	selected: opt(arr(str({ min: 1, max: 200 }), { min: 1, max: 20 })),
	note: opt(str({ min: 1, max: 4000, pattern: "\\S" })),
	text: str({ min: 1, max: 10000 }),
	alternatives: opt(described(bool(), "True when the person wants new options, not a selection or approval.")),
});

function validateReply(input: Static<typeof ChoiceInput>, reply: Static<typeof ChoiceAnswer>) {
	const { kind, selected, note, text, alternatives } = reply;
	if (!text.trim()) throw invalid("args", "A response cannot be blank.");
	if (kind === "selection") {
		if (alternatives || !selected?.length || (!input.multi && selected.length !== 1))
			throw invalid("args", "Select an available option.");
		const labels = input.options.filter((option) => selected.includes(option.label)).map((option) => option.label);
		if (labels.length !== selected.length || labels.some((label, i) => label !== selected[i]))
			throw invalid("args", "Use distinct options in display order.");
		const plain = labels.join("\n");
		if (note && !input.multi) {
			if (!Object.values(qualified).some((format) => format(plain, note) === text))
				throw invalid("args", "The qualification does not match the choice.");
		} else if (text !== (note ? `${plain}\n${note}` : plain))
			throw invalid("args", "The reply does not match the choices.");
		return;
	}
	if (
		selected ||
		(kind !== "alternatives" && note !== undefined) ||
		(kind !== undefined && (kind === "alternatives") !== !!alternatives)
	)
		throw invalid("args", "Choices, custom replies and requests for alternatives are separate.");
	if (input.multi && input.options.length && !alternatives)
		throw invalid("args", "Check at least one option before confirming.");
}

export const ChoiceRequest = askPlugin.request("choice", {
	version: 6,
	// All additions since V1 are optional. Never infer advice or intent for historical cards.
	migrate: {
		input: (old) => old as Static<typeof ChoiceInput>,
		answer: (old) => old as Static<typeof ChoiceAnswer>,
	},
	input: ChoiceInput,
	answer: ChoiceAnswer,
	raisedBy: "agents",
	workerRaise: true,
	answeredBy: { atLeast: editor },
	describe: ({ question }) => question,
	// Roam recognizes this default and localizes the status in the request card.
	waiting: "Waiting for an answer",
	validateAnswer: validateReply,
});
