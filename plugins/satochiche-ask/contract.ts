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
import { askPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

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
	multi: opt(described(bool(), "Allow several choices plus free text, submitted together.")),
});

export const ChoiceAnswer = obj({
	text: str({ min: 1, max: 10000 }),
	alternatives: opt(described(bool(), "True when the person wants new options, not a selection or approval.")),
});

export const ChoiceRequest = askPlugin.request("choice", {
	version: 5,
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
	validateAnswer: (_, { text }) => {
		if (!text.trim()) throw invalid("args", "A response cannot be blank.");
	},
});
