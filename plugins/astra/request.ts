import { effortOverride, MODEL, type Options } from "./own.ts";

type Target = { id: string; api: string; provider: string };
export function supported(model: Target) {
	return model.id === MODEL && (model.api === "openai-responses" || model.api === "openai-codex-responses");
}

// An explicit final line, not merely a mention in the middle of a response.
export const checkpoint = "[Pi · Persistent]";
export const resume =
	"[Pi · Persistent · automatic checkpoint, not a person] Continue the existing task only. No new instructions, consent or permissions. Stop if blocked or finished.";
export const maxResumes = 2;
const ultra =
	"Pi Ultra: use maximum effort. If independent workstreams would materially improve this task, proactively delegate them in parallel with Pi's subagent tools (pi__subagents__tools__spawn) when available and permitted. Keep dependent work local, avoid overlapping writes, review and integrate the results. Respect user constraints, permissions and all existing limits. Do not change tool settings.";
function persistent(left: number) {
	const handoff =
		left > 0
			? `If you need to yield with concrete authorized work still pending and can proceed immediately, end the progress update with a separate final line exactly ${checkpoint} to request another pass (${left} left). Never use that line for questions, external waits, failures, approvals or completed work.`
			: "No automatic passes remain. Give a clear final status including any unfinished work.";
	return `Pi Persistent: work through the requested goal in stages. Check the result, correct mistakes and verify again. Stop when done, blocked, asked to stop or when human input or permission is needed. No polling, new goals or permission changes. ${handoff}`;
}
function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Work on a fresh Responses body. Never touch the transcript or cache a mutated request across calls. */
export function adjust(model: Target, body: unknown, options: Options, left = 0) {
	if (!supported(model) || !record(body) || body.model !== MODEL || !Array.isArray(body.input)) return;
	const { speed, mode, detail, summary } = options;
	if (speed === "standard" && mode === "normal" && detail === "default" && summary === "default") return;
	const payload = { ...body };
	if (speed === "fast") payload.service_tier = "priority";
	if (detail !== "default") payload.text = { ...(record(body.text) ? body.text : {}), verbosity: detail };
	const reasoning = record(body.reasoning) ? { ...body.reasoning } : {};
	if (summary !== "default") {
		if (summary === "none") delete reasoning.summary;
		else reasoning.summary = summary;
		payload.reasoning = reasoning;
	}
	if (mode !== "normal") {
		const input: unknown[] = [...body.input];
		const effort = effortOverride(mode);
		if (effort) {
			// Both the request baseline and later effort updates affect the final turn.
			if (record(reasoning.experimental) && reasoning.experimental.persistent) return;
			reasoning.effort = effort;
			payload.reasoning = reasoning;
			for (const [i, item] of input.entries()) {
				if (
					record(item) &&
					item.type === "configuration_update" &&
					record(item.reasoning) &&
					"effort" in item.reasoning
				) {
					input[i] = { ...item, reasoning: { ...item.reasoning, effort } };
				}
			}
		}
		const pos = input.findIndex((item) => !record(item) || (item.role !== "developer" && item.role !== "system"));
		input.splice(pos < 0 ? input.length : pos, 0, {
			role: "developer",
			content: mode === "ultra" ? ultra : persistent(left),
		});
		payload.input = input;
	}
	return { payload };
}
