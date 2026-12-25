import { type CodeBlockNode, githubTags, parse } from "@earendil-works/elanor-markdown/core";

import { type FileRef, introducedBy, patchFiles } from "./files.ts";

export type Slot = {
	host: HTMLElement;
	files: FileRef[];
	code: string;
	language: string;
	index: number;
	pair?: { after: string; hide: HTMLElement[] };
};
function collect(nodes: readonly unknown[], result: (CodeBlockNode & { file?: FileRef; prior?: FileRef })[]) {
	for (const [i, node] of nodes.entries()) {
		if (!node || typeof node !== "object") continue;
		if ("type" in node && node.type === "codeBlock")
			result.push({
				...(node as CodeBlockNode),
				file: introducedBy(nodes[i - 1]),
				prior: introducedBy(nodes[i - 2]),
			});
		else if ("children" in node && Array.isArray(node.children)) collect(node.children, result);
	}
}
function label(host: HTMLElement, pattern: RegExp) {
	const el = host.previousElementSibling;
	if (
		el instanceof HTMLElement &&
		el.matches("p,h2,h3,h4,h5,h6") &&
		!el.querySelector("a,button,img") &&
		pattern.test(el.textContent.trim())
	)
		return el;
}
export function targets(markdown: string, article: HTMLElement, reservedLanguages?: ReadonlySet<string>) {
	const blocks: Parameters<typeof collect>[1] = [];
	collect(parse(markdown, { allowedTags: githubTags, breaks: true }), blocks);
	const hosts = Array.from(
		article.querySelectorAll<HTMLElement>('[data-transcript-markdown] [data-code-snippet][data-variant="block"]'),
	);
	// Refuse ambiguous matches, including extra native snippets from another renderer.
	if (hosts.length !== blocks.length) return [];
	const slots: Slot[] = [];
	for (const [index, { language, code, open }] of blocks.entries()) {
		const host = hosts[index];
		if (
			host.querySelector(":scope > div > pre > code")?.textContent !== code ||
			open ||
			!language ||
			!code.trim() ||
			reservedLanguages?.has(language) ||
			/^(d2|flint|mermaid|text|plaintext)$/i.test(language) ||
			code.length > 60000 ||
			code.split("\n").length > 600
		)
			continue;
		const prev = slots.at(-1);
		if (
			prev &&
			!prev.pair &&
			prev.index + 1 === index &&
			language === prev.language &&
			!/^(diff|patch)$/.test(language)
		) {
			const a = label(prev.host, /^(avant|before)\s*:?$/i),
				b = label(host, /^(apr[eè]s|after)\s*:?$/i);
			if (a && b && prev.host.nextElementSibling === b) {
				const prior = blocks[prev.index].prior;
				if (prior) prev.files = [prior];
				prev.pair = { after: code, hide: [a, b, host] };
				continue;
			}
		}
		const files = /^(diff|patch)$/.test(language) ? patchFiles(code) : [];
		const file = blocks[index].file;
		if (!files.length && file) files.push(file);
		slots.push({ index, host, code, language, files });
	}
	return slots.slice(0, 20);
}
