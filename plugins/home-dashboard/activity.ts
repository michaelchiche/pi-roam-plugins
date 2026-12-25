import type { SelectionRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";

export type Session = SelectionRow<WorkspaceId>;

// A first reply has no earlier read mark to compare to. Only highlight first replies we actually
// saw in progress on this Home visit. Never write a mark: that is the transcript's job.
export function groups<T extends Pick<Session, "row" | "summary" | "attention" | "marks">>(
	followUp: readonly T[],
	active: readonly T[],
	recent: readonly T[],
	firstRuns: ReadonlySet<WorkspaceId>,
) {
	const working = new Set(active.map((row) => row.row));
	const pending = new Map(
		followUp.filter((row) => row.attention !== "working" && !working.has(row.row)).map((row) => [row.row, row]),
	);
	const earlier: T[] = [];
	for (const row of recent) {
		if (working.has(row.row) || pending.has(row.row) || row.attention === "needs-you" || markOf(row) !== "idle")
			continue;
		const answer = row.summary?.answeredAt;
		if (firstRuns.has(row.row) && typeof answer === "number" && answer > 0 && row.marks[ReadAt.name] === undefined) {
			pending.set(row.row, row);
		} else {
			earlier.push(row);
		}
	}
	return { pending: [...pending.values()], earlier };
}

// While Pi works the session's last message is normally the user's input. Do not infer a tool or a run start.
export function elapsed(seconds: number) {
	const value = Math.max(0, Math.floor(seconds));
	return value < 60 ? `${value}s` : `${Math.floor(value / 60)}m ${String(value % 60).padStart(2, "0")}s`;
}
