import { checkValue, type PersonId } from "@earendil-works/pi-roam/v1";
import type { Id, Mark } from "./entries.ts";
import { Checkpoint, type Source } from "./history.ts";

export const partOf = (reader: PersonId, { session, conversation }: Source) => {
	return `${reader}:${session}:${conversation}`;
};

// Refuse a corrupt or out-of-order prefix rather than silently skipping part of the history.
export const parseIndex = (value: unknown): Checkpoint | undefined => {
	if (checkValue(Checkpoint, value) !== undefined) {
		return;
	}

	const index = value as Checkpoint;
	let previous = 0;
	for (const mark of index.marks) {
		if (mark.id <= previous || mark.id > index.through) {
			return;
		}
		previous = mark.id;
	}
	return index;
};

// A second pane may have advanced the same slot while the worker was reading.
export const appendPage = (index: Checkpoint | null, after: number, page: Checkpoint): Checkpoint | null => {
	if ((index?.through ?? 0) !== after || page.through <= after) {
		return index;
	}

	const prefix = index?.marks ?? [];
	const marks = page.marks.length ? [...prefix, ...page.marks] : prefix;
	return { through: page.through, marks };
};

// `before` is the last entry OUTSIDE the live window, inclusive. Keep only the older part of
// the cached index. When the live window contains the same prompts, reuse the entire array:
// an assistant update should neither copy thousands of marks nor rewrite browser storage.
export const reconcile = (saved: Checkpoint | null, live: Mark[], before: Id | undefined, end: Id | undefined) => {
	const index = saved && end && saved.through <= end ? saved : null;
	const cached = index?.marks ?? [];
	const start =
		cached.findLastIndex(({ id }) => {
			return id <= (before ?? 0);
		}) + 1;
	const unchanged =
		cached.length === start + live.length &&
		live.every(({ id, text }, i) => {
			const mark = cached[start + i];
			return mark.id === id && mark.text === text;
		});
	const marks = unchanged ? cached : [...cached.slice(0, start), ...live];

	// Show live prompts immediately but never checkpoint past a gap, even if a send races a scan.
	const missing = before !== undefined && before > (index?.through ?? 0);
	if (missing || !end) {
		return { marks, checkpoint: index, missing };
	}

	const caughtUp = index?.through === before && before !== end;
	const checkpoint = !index || !unchanged || caughtUp ? { through: end, marks } : index;
	return { marks, checkpoint, missing };
};
