import type { Block } from "./model.ts";

export type Edit =
	| { kind: "insert" | "branch"; after: number; blocks: Block[] }
	| { kind: "duplicate"; index: number; key: number }
	| { kind: "remove" | "split"; index: number }
	| { kind: "parallel"; index: number; target: number }
	| { kind: "connect"; from: number; to: number };

// Keep the gate on the group even while its leader is being moved or removed.
type Group = { blocks: Block[]; approval: boolean };

function checkGroups(groups: Group[]) {
	const keys = new Set<number>();
	for (const { blocks } of groups) {
		if (blocks.length > 3) throw Error("At most three steps can run in parallel.");
		for (const { key } of blocks) {
			if (!Number.isFinite(key) || keys.has(key)) throw Error("Each step must have a unique key.");
			keys.add(key);
		}
	}
	if (!keys.size) throw Error("Keep at least one step.");
	if (keys.size > 20) throw Error("A workflow can have at most 20 steps.");
}

/** Edit a draft by absolute step index (-1 is the trigger), without validating unfinished prompts. */
export function editSteps(steps: Block[], edit: Edit): Block[] {
	const groups: Group[] = [];
	const positions: number[] = [];
	for (const block of steps) {
		if (!block.parallel) groups.push({ blocks: [], approval: block.approval });
		const group = groups.at(-1);
		if (!group) throw Error("The first step can’t join a previous group.");
		if (block.parallel && block.approval) throw Error("Set approval on the first step of the group.");
		group.blocks.push(block);
		positions.push(groups.length - 1);
	}
	checkGroups(groups);

	function position(index: number) {
		if (!Number.isInteger(index) || positions[index] === undefined) throw Error("Step not found.");
		return positions[index];
	}
	function after(index: number) {
		return index === -1 ? 0 : position(index) + 1;
	}
	// Empty groups disappear only at flattening, so indices do not shift on extraction.
	function extract(index: number): Group {
		const { blocks, approval } = groups[position(index)];
		return { blocks: blocks.splice(blocks.indexOf(steps[index]), 1), approval };
	}

	switch (edit.kind) {
		case "insert":
		case "branch": {
			const next = after(edit.after);
			const { blocks } = edit;
			if (blocks.length < 1 || blocks.length > 3) throw Error("Add one to three steps at a time.");
			const approval = blocks.some((block) => block.approval);
			if (edit.kind === "branch" && groups[next]) {
				groups[next].blocks.push(...blocks);
				groups[next].approval ||= approval;
			} else groups.splice(next, 0, { blocks, approval });
			break;
		}
		case "duplicate": {
			const source = position(edit.index);
			const { offset: _, ...copy } = steps[edit.index];
			groups.splice(source + 1, 0, { blocks: [{ ...copy, key: edit.key }], approval: groups[source].approval });
			break;
		}
		case "remove":
			extract(edit.index);
			break;
		case "split": {
			const source = position(edit.index);
			if (groups[source].blocks.length === 1) throw Error("This step is already alone in its group.");
			groups.splice(source + 1, 0, extract(edit.index));
			break;
		}
		case "parallel": {
			const source = groups[position(edit.index)];
			const target = groups[position(edit.target)];
			if (source === target) throw Error("These steps are already in the same group.");
			if (source.approval && !target.approval)
				throw Error("This step needs approval. Enable approval for the target group first.");
			target.blocks.push(...extract(edit.index).blocks);
			break;
		}
		case "connect": {
			const next = after(edit.from);
			const target = position(edit.to);
			if (target < next) throw Error("This connection would create a cycle. Choose a later group.");
			if (target === next) throw Error("This connection already exists. Insert a step between the two.");
			groups.splice(next, 0, extract(edit.to));
			break;
		}
	}

	checkGroups(groups);
	return groups.flatMap(({ blocks, approval }) =>
		blocks.map((block, i) => {
			const step = { ...block, approval: i === 0 && approval };
			if (i > 0 || block.parallel) step.parallel = i > 0;
			return step;
		}),
	);
}
