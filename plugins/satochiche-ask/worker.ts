import {
	agentTool,
	defineFacet,
	forbidden,
	invalid,
	SessionRequestReceipt,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { switchOf } from "@earendil-works/pi-roam/v1/harness";
import { CODEMODE_TOOL_NAME, chord, raiseAsAgents, section } from "@earendil-works/pi-roam/v1/worker";
import {
	againWhen,
	answered,
	type CodeModeTool,
	defineTool,
	type HeldThing,
	managedPart,
	switchesTools,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ChoiceAnswer, ChoiceInput, ChoiceRequest, SEED, SWITCHES, Tools } from "./contract.ts";
import { Answers, ByRequest } from "./own.ts";

const ASK = agentTool(Tools.name, "ask");
const READ = agentTool(Tools.name, "read");

const ask = defineTool({
	name: ASK,
	description:
		"Ask a person in this session to decide using selectable cards and explicit confirmation or a custom answer in chat and Inbox. Write the question, context, labels, descriptions, alt text and recommendation in the person’s language. For non-empty options, give exactly one recommendation with your reason. Add a comparison instead of an image only if seeing the same example before and after clarifies a proposed change. Returns a receipt immediately, NOT the answer. The response arrives later as a status message in this conversation. On resolved, call " +
		READ +
		"({request}) for the structured reply. End your turn after asking without repeating the options in prose, unless you still have independent work. Answers are shared with the session; never ask for secrets.",
	parameters: ChoiceInput,
	structuredOutputSchema: SessionRequestReceipt,
	execute: async (args, _api, context) => {
		const question = args.question.trim();
		const options = args.options.map((option) => ({ ...option, label: option.label.trim() }));
		const labels = new Set(options.map((option) => option.label));
		if (!question || labels.has("") || labels.size !== options.length)
			throw invalid("args", "Give a non-blank question and distinct, non-blank labels.");
		if (options.length && options.filter((option) => option.recommendation !== undefined).length !== 1)
			throw invalid("args", "Set recommendation on exactly one option: a short reason why you prefer it.");
		let imageSize = 0;
		for (const { image, comparison } of options) {
			if (image && comparison) {
				throw invalid("args", "Use either image or comparison on an option, not both.");
			}
			if (image) {
				imageSize += image.src.length;
			} else if (comparison?.kind === "image") {
				const { before, after } = comparison;
				if (before.src === after.src) {
					throw invalid("args", "Use different images or omit the comparison.");
				}
				imageSize += before.src.length + after.src.length;
			} else if (comparison && comparison.before === comparison.after) {
				throw invalid("args", "Show what changes or omit the comparison.");
			}
		}
		if (imageSize > 450000) {
			throw invalid("args", "Resize the image previews to at most 450000 data URL characters in total.");
		}
		const input = { ...args, question, options };
		// Like native ask, raiseAsAgents opens its own Chord scope and binds the invocation.
		return answered(await raiseAsAgents(ChoiceRequest, { input, why: input.context ?? "" }, context));
	},
});

const read = defineTool({
	name: READ,
	description:
		"Read the person's reply to this session's satochiche.ask card by request id, only after its resolved status message. Returns {text, kind?, selected?, note?, alternatives?}. Prefer selected over parsing text; historical answers may have only text. If alternatives is true, the person requested new options, not a decision. Do not poll.",
	parameters: ByRequest,
	structuredOutputSchema: ChoiceAnswer,
	replay: "safe",
	execute: async (args, _api, context) =>
		answered(await chord(async (ctx) => (await ctx.get(Answers, {})).read(args, ctx), context)),
});

const choices = section("satochiche_choices", ({ agent }) => {
	const has = (tool: string) => agent.callable.some(({ name }) => name === tool);
	if (!agent.tools.some(({ name }) => name === CODEMODE_TOOL_NAME) || !has(READ)) return undefined;
	const reply =
		"On a resolved status for a satochiche.ask card, get the person's answer with tools." +
		READ +
		"({request}). Never poll. Use selected for the exact labels and note for the qualification; never split text to infer a vote. Older replies may have text only. If alternatives is true, no choice was made.";
	return has(ASK)
		? "When a person needs to choose between 2+ options, use tools." +
				ASK +
				"({question, options:[{label, description?, recommendation?, image?:{src,alt}, comparison?, questions?:[{question,answer}]}], multi?}) instead of Markdown lists. Always set recommendation on exactly one option, even for multi: a short sentence in the person’s language explaining why you prefer it for their goal. Do not mark the label itself. If a trade-off needs explanation, add one or two short, concrete questions with accurate answers to that option, in the person’s language. Omit them for obvious choices. With multi, a note alone is not a choice. " +
				"Only when seeing the change helps decide, show the same example before and after within that option using comparison:{kind:'code'|'text'|'image',before,after} instead of image. For lint or formatting rules use short raw code strings, not screenshots. Use the actual starting point or clearly flag an illustrative example. Never invent a current state or compare unrelated alternatives as before/after. " +
				"For visual choices, show each alternative with a preview (two for an image comparison): small inline PNG/JPEG/WebP data URL (from tools.read: 'data:' + file.mimeType + ';base64,' + file.data) and descriptive alt text. End your turn without repeating options unless independent work remains. " +
				reply +
				" In that case, use the feedback in text to ask again with genuinely different options."
		: reply;
});

// Roam 1.10's switchedTools checks one switch per tool. Both tools need read:
// a resolved status alone contains no answer. Never change the saved switches.
function blockedBy(tool: CodeModeTool, off: readonly string[]) {
	if (off.includes("read")) return "read";
	const name = switchOf(tool.name);
	return off.includes(name) ? name : undefined;
}

type SwitchesRef = HeldThing<typeof Tools>["ref"];

// A script may still have the previous tools. Check the current grant and both
// switches before any effect, even if the harness has not refreshed its offer yet.
function guarded(tool: CodeModeTool, ref: SwitchesRef, current: () => boolean): CodeModeTool {
	return {
		...tool,
		execute: async (args, api, context) => {
			if (ref.state.value.kind === "loading") {
				try {
					await until(ref.state, (state) => state.kind !== "loading", context);
				} catch {
					context.abortSignal?.throwIfAborted();
				}
			}
			const use = current() && ref.state.value.kind === "live" ? withTicks(ref, "use") : undefined;
			if (!use) throw forbidden(`${tool.name} is no longer given here`);
			const blocked = blockedBy(tool, use.disabled.value);
			if (blocked) throw forbidden(`${tool.name} is unavailable: ${blocked} is switched off here`);
			return tool.execute(args, api, context);
		},
	};
}

export default defineFacet((_host, self) => {
	let current: SwitchesRef | undefined;
	thingHarness(self, Tools, (things) => {
		const nearest = things.at(-1);
		const ref = nearest?.granted.has("use") ? nearest.ref : undefined;
		current = ref;
		if (!ref?.disabled) return {};
		const off = ref.disabled.value;
		return {
			tools: [ask, read]
				.filter((tool) => !blockedBy(tool, off))
				.map((tool) => guarded(tool, ref, () => current === ref)),
			prompt: [choices],
			...managedPart(off),
			again: againWhen([ref.disabled], (names) => names.join(",")),
		};
	});
	switchesTools(self, Tools, {
		description:
			"Decision cards: explicit confirmation, multiple selection, image galleries, explanations and custom replies.",
		names: SWITCHES,
		seed: SEED,
	});
});
