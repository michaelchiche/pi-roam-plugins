// One pass of a routine or a workflow sharing a single session across its steps.
import { checkpoint, type Dispatch, type SessionPort } from "./dispatch.ts";
import { render } from "./engine.ts";
import type { Run } from "./model.ts";
import { answered, fail } from "./state.ts";

export interface SequentialPort extends SessionPort {
	check(): Promise<void>;
	create(): Promise<string>;
}

function failed(run: Run, error: unknown) {
	fail(run, error instanceof Error ? error.message.slice(0, 500) : "Session unavailable.", Date.now(), false);
}

async function advance(run: Run, io: SequentialPort): Promise<Dispatch | undefined> {
	await io.check();
	if (!run.session) {
		// Commit the session separately. Losing this write can leave an empty session, never a prompt.
		run.session = await io.create();
		return;
	}
	if (run.status === "queued") {
		const text = render(run.flow, run.index, run.params, run.output);
		// Running reserves this attempt. After a restart, observe it rather than submitting it again.
		run.status = "running";
		run.log.push(`Step ${run.index + 1} · Send attempt ${run.attempt} reserved`);
		return async () => {
			try {
				await io.send(run.index, run.session, text);
			} catch (error) {
				failed(run, error);
			}
		};
	}
	const answer = await io.answer(run.index, run.session);
	if (answer.state === "working") return;
	if (answer.state === "answered") answered(run, answer.text, Date.now());
	else fail(run, "Session inactive with no reply attributable to this step.", Date.now(), true);
}

export async function executeSequential(run: Run, io: SequentialPort, shutdown?: AbortSignal) {
	if (run.flow.mastra || run.end || (run.status !== "queued" && run.status !== "running")) return;
	const before = JSON.stringify(run);
	let dispatch: Dispatch | undefined;
	try {
		dispatch = await advance(run, io);
	} catch (error) {
		failed(run, error);
	}
	await checkpoint(run, before, io, dispatch, shutdown);
}
