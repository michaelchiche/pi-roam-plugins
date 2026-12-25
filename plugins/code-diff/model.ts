import { diffLines, diffWordsWithSpace } from "@pierre/patches";

export type Kind = "same" | "add" | "del" | "meta";
export type Line = {
	kind: Kind;
	text: string;
	left?: number;
	right?: number;
	index: number;
	marks?: [number, number][];
};
export type Row = { left?: Line; right?: Line; meta?: Line };
export type Model = ReturnType<typeof build>;

// A final newline is synthetic on both sides: Markdown does not include the fence's line break.
export function compare(before: string, after: string) {
	return diffLines(`${before}\n`, `${after}\n`).flatMap(({ added, removed, value }) =>
		value
			.slice(0, -1)
			.split("\n")
			.map((line) => (added ? "+" : removed ? "-" : " ") + line),
	);
}

function mark(left: Line, right: Line) {
	if (left.text.length + right.text.length > 700) return;
	const changes = diffWordsWithSpace(left.text, right.text);
	const shared = changes.reduce((n, c) => n + (c.added || c.removed ? 0 : c.value.trim().length), 0);
	if (shared < Math.min(left.text.trim().length, right.text.trim().length) * 0.35 || shared < 2) return;
	let a = 0,
		b = 0;
	for (const c of changes) {
		const n = c.value.length;
		if (c.removed) {
			left.marks ??= [];
			left.marks.push([a, a + n]);
		}
		if (c.added) {
			right.marks ??= [];
			right.marks.push([b, b + n]);
		}
		if (!c.added) a += n;
		if (!c.removed) b += n;
	}
}

// Preserve original hunk offsets and metadata; an abbreviated patch may have no headers at all.
export function build(raw: string[], plain = false) {
	const unified: Line[] = [],
		split: Row[] = [];
	const before: string[] = [],
		after: string[] = [];
	const removed: Line[] = [],
		added: Line[] = [];
	let a = 1,
		b = 1,
		adds = 0,
		dels = 0;
	let inHunk = false;
	function flush() {
		for (let i = 0; i < Math.max(removed.length, added.length); i++) {
			const left = removed[i],
				right = added[i];
			if (left && right) mark(left, right);
			split.push({ left, right });
		}
		removed.length = added.length = 0;
	}
	for (const [i, s] of raw.entries()) {
		const hunk = !plain && /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(s);
		if (hunk) {
			a = Number(hunk[1]);
			b = Number(hunk[2]);
			inHunk = true;
		}
		if (s.startsWith("diff --git ")) inHunk = false;
		const fileHeader =
			!inHunk &&
			((s.startsWith("--- ") && raw[i + 1]?.startsWith("+++ ")) ||
				(s.startsWith("+++ ") && raw[i - 1]?.startsWith("--- ")));
		const meta =
			!plain &&
			(fileHeader ||
				/^(?:@@|diff --git |index |(?:new|deleted) file mode |(?:old|new) mode |rename (?:from|to) |similarity index |\\ No newline)/.test(
					s,
				));
		const kind = plain ? "same" : meta ? "meta" : s.startsWith("+") ? "add" : s.startsWith("-") ? "del" : "same";
		const text = plain || meta ? s : s.replace(/^[ +-]/, "");
		const line: Line = { kind, text, index: kind === "del" ? before.length : after.length };
		unified.push(line);
		if (kind === "meta") {
			flush();
			split.push({ meta: line });
			continue;
		}
		if (kind !== "add") {
			line.left = a++;
			before.push(text);
		}
		if (kind !== "del") {
			line.right = b++;
			after.push(text);
		}
		if (kind === "same") {
			flush();
			// Unified context uses the after tokens. Insertions and deletions shift the before tokens independently.
			const index = before.length - 1;
			split.push({ left: index === line.index ? line : { ...line, index }, right: line });
		} else if (kind === "del") {
			if (added.length) flush();
			removed.push(line);
			dels++;
		} else {
			added.push(line);
			adds++;
		}
	}
	flush();
	return { unified, split, adds, dels, before: before.join("\n"), after: after.join("\n") };
}
