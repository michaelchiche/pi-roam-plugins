import { ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
export const commandName = "archive";
export const commandText = `/${commandName}`;

// A suggestion pick appends a space. Never treat a quote, a file, an argument or a
// second line as a command, even when its visible text looks like the command.
export function isCommand(value: readonly unknown[]) {
	return value.length === 1 && typeof value[0] === "string" && /^\/archive[ \t]*$/.test(value[0]);
}

export function blocked(
	activity: { attention: string; summary: Record<string, unknown> | null },
	conversation: string,
	live: { run?: unknown; generation?: unknown; compactions?: unknown[] },
	queue: unknown,
) {
	const s = activity.summary;
	if ((s?.main ?? ROOT_MAIN) !== conversation) return "mainOnly";
	if (
		s?.run === "busy" ||
		(s?.busy ?? 0) !== 0 ||
		activity.attention === "working" ||
		live.run ||
		live.generation ||
		live.compactions?.length ||
		(queue !== undefined && (!Array.isArray(queue) || queue.length))
	)
		return "working";
	return undefined;
}
