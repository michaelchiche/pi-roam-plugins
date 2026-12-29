export type DiffLine = {
	change: "context" | "removed" | "added";
	number: number;
	text: string;
	marks: { start: number; end: number }[];
};

// Align whole lines first, then words within each replacement. The 1,200-character
// excerpt limit bounds either longest-common-subsequence table to less than 3 MiB.
function matches(left: string[], right: string[]) {
	const pairs: [number, number][] = [];
	const width = right.length + 1;
	const lengths = new Uint16Array((left.length + 1) * width);
	for (let i = left.length - 1; i >= 0; i--) {
		for (let j = right.length - 1; j >= 0; j--) {
			const at = i * width + j;
			lengths[at] =
				left[i] === right[j] ? 1 + lengths[at + width + 1] : Math.max(lengths[at + width], lengths[at + 1]);
		}
	}
	let i = 0;
	let j = 0;
	while (i < left.length && j < right.length) {
		const at = i * width + j;
		if (left[i] === right[j]) pairs.push([i++, j++]);
		else if (lengths[at + width] >= lengths[at + 1]) i++;
		else j++;
	}
	return pairs;
}

// Keep graphemes intact, and compare the entire block so wrapping a line doesn't
// mark every word that moved to the next line. Older browsers retain the line diff.
const words = Intl.Segmenter && new Intl.Segmenter(undefined, { granularity: "word" });

function tokens(lines: DiffLine[]) {
	return lines.flatMap((line) =>
		Array.from(words.segment(line.text), ({ segment, index }) => ({ line, segment, index, shared: false })),
	);
}

function highlight(removed: DiffLine[], added: DiffLine[]) {
	if (!words || !removed.length || !added.length) return;
	const left = tokens(removed);
	const right = tokens(added);
	for (const [i, j] of matches(
		left.map((word) => word.segment),
		right.map((word) => word.segment),
	)) {
		left[i].shared = true;
		right[j].shared = true;
	}
	for (const { line, segment, index, shared } of [...left, ...right]) {
		if (shared) continue;
		const last = line.marks.at(-1);
		if (last?.end === index) last.end += segment.length;
		else line.marks.push({ start: index, end: index + segment.length });
	}
}

export function diff(before: string, after: string) {
	const left = before.split("\n");
	const right = after.split("\n");
	const lines: DiffLine[] = [];
	const pairs = matches(left, right);
	pairs.push([left.length, right.length]);
	let i = 0;
	let j = 0;
	for (const [old, next] of pairs) {
		const removed: DiffLine[] = [];
		const added: DiffLine[] = [];
		for (; i < old; i++) removed.push({ change: "removed", number: i, text: left[i], marks: [] });
		for (; j < next; j++) added.push({ change: "added", number: j, text: right[j], marks: [] });
		highlight(removed, added);
		lines.push(...removed, ...added);
		if (old < left.length) lines.push({ change: "context", number: old, text: left[old], marks: [] });
		i++;
		j++;
	}
	return lines;
}
