import type { PersonId } from "@earendil-works/pi-roam/v1";
import { INPUT_ENTRY, inputAuthor } from "@earendil-works/pi-roam/v1/harness";

export type Item = {
	readonly id: number;
	readonly mode: string;
	readonly content?: unknown;
	readonly entry?: { readonly kind?: unknown; readonly data?: unknown } | undefined;
};

export function mine(item: Item, person: PersonId) {
	if (item.mode !== "steer" || item.entry?.kind !== INPUT_ENTRY) return false;
	const author = inputAuthor({ kind: INPUT_ENTRY, data: item.entry.data });
	return author?.kind === "person" && author.person === person;
}

type Run<T> = { readonly taskId: T; readonly afterRun?: unknown };
type Failure<T> = { readonly taskId: T; readonly reason: string };

// A stale button must never stop the next generation. Allow a retry if the worker
// closed between the abort and the continuation, leaving the same steer queued.
export function target<T extends number>(run: Run<T> | undefined, failure: Failure<T> | undefined) {
	if (run) return run.afterRun === undefined ? run.taskId : undefined;
	return failure?.reason === "aborted" ? failure.taskId : undefined;
}

// Treat unknown and nested tools conservatively: even an innocent-looking shell command
// may run a deployment script. Never parse, send or store the tool arguments here.
type Slot = {
	readonly callId: string;
	readonly name: string;
	readonly status: string;
	readonly taskId?: number | undefined;
};
export function protectedCalls(live: { readonly tools?: readonly Slot[]; readonly nestedTools?: readonly Slot[] }) {
	return [...(live.tools ?? []), ...(live.nestedTools ?? [])]
		.filter((slot) => slot.status !== "done" && slot.name !== "read")
		.map((slot) => ({ key: JSON.stringify([slot.callId, slot.taskId, slot.name]), name: slot.name }));
}

export function queueIds(items: readonly Item[]) {
	return items.filter((item) => item.mode !== "write").map((item) => item.id);
}

export function same<T>(expected: readonly T[], actual: readonly T[]) {
	return expected.length === actual.length && expected.every((value, index) => value === actual[index]);
}
