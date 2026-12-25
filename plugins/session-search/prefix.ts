// Keep punctuation-separated words in a phrase as in pi.search. Only a literal final token
// of two or more characters is expandable. Never interpolate caller-supplied FTS operators.
export function extraMatch(query: string) {
	const terms = query.split(/[\s\0]+/u).flatMap((part) => {
		const tokens = part.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu);
		if (!tokens) return [];
		const literal = `"${tokens.join(" ")}"`;
		const expandable = [...tokens.at(-1)!.normalize("NFC")].length >= 2;
		return [{ literal, prefix: expandable ? `${literal}*` : literal }];
	});
	if (!terms.some((t) => t.literal !== t.prefix)) return undefined;
	return `(${terms.map((t) => t.prefix).join(" AND ")}) NOT (${terms.map((t) => t.literal).join(" AND ")})`;
}
