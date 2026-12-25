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
		if (blocks.length > 3) throw Error("Trois étapes en parallèle au maximum.");
		for (const { key } of blocks) {
			if (!Number.isFinite(key) || keys.has(key)) throw Error("Chaque étape doit avoir une clé unique.");
			keys.add(key);
		}
	}
	if (!keys.size) throw Error("Conservez au moins une étape.");
	if (keys.size > 20) throw Error("Un workflow peut contenir 20 étapes au maximum.");
}

/** Edit a draft by absolute step index (-1 is the trigger), without validating unfinished prompts. */
export function editSteps(steps: Block[], edit: Edit): Block[] {
	const groups: Group[] = [];
	const positions: number[] = [];
	for (const block of steps) {
		if (!block.parallel) groups.push({ blocks: [], approval: block.approval });
		const group = groups.at(-1);
		if (!group) throw Error("La première étape ne peut pas rejoindre un groupe précédent.");
		if (block.parallel && block.approval) throw Error("L’accord se règle sur la première étape du groupe.");
		group.blocks.push(block);
		positions.push(groups.length - 1);
	}
	checkGroups(groups);

	function position(index: number) {
		if (!Number.isInteger(index) || positions[index] === undefined) throw Error("Étape introuvable.");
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
			if (blocks.length < 1 || blocks.length > 3) throw Error("Ajoutez entre 1 et 3 étapes à la fois.");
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
			if (groups[source].blocks.length === 1) throw Error("Cette étape est déjà seule dans son groupe.");
			groups.splice(source + 1, 0, extract(edit.index));
			break;
		}
		case "parallel": {
			const source = groups[position(edit.index)];
			const target = groups[position(edit.target)];
			if (source === target) throw Error("Ces étapes font déjà partie du même groupe.");
			if (source.approval && !target.approval)
				throw Error("Cette étape nécessite votre accord. Activez d’abord la demande d’accord sur le groupe cible.");
			target.blocks.push(...extract(edit.index).blocks);
			break;
		}
		case "connect": {
			const next = after(edit.from);
			const target = position(edit.to);
			if (target < next) throw Error("Cette connexion créerait un cycle. Choisissez un groupe plus loin.");
			if (target === next) throw Error("Cette connexion existe déjà. Insérez une étape entre les deux.");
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
