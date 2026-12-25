import { useReducer } from "react";
import type { Block } from "./model.ts";

// Only the ordered steps are undoable. Do not copy launch parameters or a calendar into history.
interface State {
	steps: Block[];
	past: Block[][];
	future: Block[][];
	merge?: string;
	at: number;
}
type Change = { kind: "edit"; steps: Block[]; at: number; merge?: string } | { kind: "undo" | "redo" | "reset" };
function fresh(steps: Block[]): State {
	return { steps, past: [], future: [], at: 0 };
}
export function timeline(state: State, event: Change): State {
	const { past, steps, future } = state;
	switch (event.kind) {
		case "reset":
			return fresh(steps);
		case "undo":
			return past.length
				? { steps: past.at(-1)!, past: past.slice(0, -1), future: [steps, ...future], at: 0 }
				: state;
		case "redo":
			return future.length ? { steps: future[0], past: [...past, steps], future: future.slice(1), at: 0 } : state;
		case "edit": {
			if (event.steps === steps) return state;
			const merge = event.merge && state.merge === event.merge && event.at - state.at < 1300;
			return {
				steps: event.steps,
				past: merge ? past : [...past.slice(-49), steps],
				future: [],
				merge: event.merge,
				at: event.at,
			};
		}
	}
}
export function useTimeline(initial: Block[]) {
	const [state, dispatch] = useReducer(timeline, initial, fresh);
	return {
		steps: state.steps,
		canUndo: !!state.past.length,
		canRedo: !!state.future.length,
		undo: () => dispatch({ kind: "undo" }),
		redo: () => dispatch({ kind: "redo" }),
		reset: () => dispatch({ kind: "reset" }),
		write: (steps: Block[], merge?: string) => dispatch({ kind: "edit", steps, merge, at: Date.now() }),
	};
}
export type Timeline = ReturnType<typeof useTimeline>;
