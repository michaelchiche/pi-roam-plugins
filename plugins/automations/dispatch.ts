// The scheduler gives both engines the same transactional checkpoint and session operations.
import type { Run } from "./model.ts";

export type Reply = { state: "working" | "unknown" } | { state: "answered"; text: string };
export interface SessionPort {
	progress(before: string, after: string): Promise<boolean>;
	send(index: number, session: string, text: string): Promise<void>;
	answer(index: number, session: string): Promise<Reply>;
}
export type Dispatch = () => Promise<void>;

/** Only the winner of the compare-and-swap may dispatch. A later write must not undo a cancellation. */
export async function checkpoint(
	run: Run,
	before: string,
	io: SessionPort,
	dispatch: Dispatch | undefined,
	shutdown?: AbortSignal,
) {
	shutdown?.throwIfAborted();
	const reserved = JSON.stringify(run);
	if (reserved === before) return;
	const accepted = await io.progress(before, reserved);
	if (!accepted || !dispatch) return;
	shutdown?.throwIfAborted();
	await dispatch();
	shutdown?.throwIfAborted();
	const after = JSON.stringify(run);
	if (after !== reserved) await io.progress(reserved, after);
}
