export type IndexFormat = 1 | 2;

// pi.search format 2 gives each CJK character its own token. A punctuation gap between two
// such tokens is searchable too: the phrase 压缩 must not match 解压，缩小.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u30fc\uff70]/u;
export const GAP_TOKEN = "\ue000gap\ue000";

// Build a literal FTS phrase, never copying operators or quotes. Keep marks with their base.
function phrase(part: string, format: IndexFormat) {
	const tokens: string[] = [];
	let previousCjk = false;
	let end = -1;
	for (const { 0: unit, index } of part.matchAll(/[\p{L}\p{N}]\p{M}*/gu)) {
		const cjk = format === 2 && CJK.test(unit);
		const gap = index > end;
		if (gap && previousCjk && cjk) tokens.push(GAP_TOKEN);
		if (gap || previousCjk || cjk) tokens.push(unit);
		else tokens[tokens.length - 1] += unit;
		previousCjk = cjk;
		end = index + unit.length;
	}
	const last = tokens.at(-1);
	if (!last) return undefined;
	const literal = `"${tokens.join(" ")}"`;
	const expandable = !previousCjk && [...last.normalize("NFC")].length >= 2;
	return { literal, prefix: expandable ? `${literal}*` : literal };
}

export function extraMatch(query: string, format: IndexFormat = 2) {
	const terms = [];
	for (const part of query.match(/[^\s\0]+/gu) ?? []) {
		const term = phrase(part, format);
		if (!term) return undefined;
		terms.push(term);
	}
	if (!terms.some((t) => t.literal !== t.prefix)) return undefined;
	return `(${terms.map((t) => t.prefix).join(" AND ")}) NOT (${terms.map((t) => t.literal).join(" AND ")})`;
}
