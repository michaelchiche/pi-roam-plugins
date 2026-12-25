import { type CodeBlockNode, githubTags, parse } from "@earendil-works/elanor-markdown/core";

type Languages = { has(name: string): boolean };
export type Block = { language: string; source: string; index: number };
export type Target = Block & { host: HTMLElement };

// Cheap guard for ordinary answers. Elanor, not a regex, decides what is actually a fence.
export function hasVisuals(markdown: string, languages: Languages) {
	for (const match of markdown.matchAll(/(?:`{3}|~{3})[ \t]*([\w-]+)/g)) {
		if (languages.has(match[1].toLowerCase())) return true;
	}
	return false;
}

function collect(nodes: readonly unknown[], result: CodeBlockNode[]) {
	for (const node of nodes) {
		if (!node || typeof node !== "object") continue;
		if ("type" in node && node.type === "codeBlock") result.push(node as CodeBlockNode);
		else if ("children" in node && Array.isArray(node.children)) collect(node.children, result);
	}
}

// Each text may occur in multiple languages. Match the exact code AND its occurrence, or leave
// those snippets untouched if the host markup is different (e.g. after a Roam upgrade).
export function targets(markdown: string, article: HTMLElement, languages: Languages): Target[] {
	const root = article.querySelector("[data-transcript-markdown]");
	if (!root) return [];
	const nodes: CodeBlockNode[] = [];
	collect(parse(markdown, { allowedTags: githubTags, breaks: true }), nodes);
	const slots = new Map<string, HTMLElement[]>();
	const counts = new Map<string, number>();
	for (const { code } of nodes) counts.set(code, (counts.get(code) ?? 0) + 1);
	for (const host of root.querySelectorAll<HTMLElement>('[data-code-snippet][data-variant="block"]')) {
		const code = host.querySelector(":scope > div > pre > code")?.textContent;
		if (code === undefined || code === null) continue;
		const group = slots.get(code) ?? [];
		group.push(host);
		slots.set(code, group);
	}
	const picked: Target[] = [];
	for (const [index, { code, language, open }] of nodes.entries()) {
		const hosts = slots.get(code);
		const remaining = counts.get(code)!;
		counts.set(code, remaining - 1);
		if (!hosts || hosts.length !== remaining) {
			slots.delete(code);
			continue;
		}
		const host = hosts.shift();
		if (!host || open || !code.trim() || !language || !languages.has(language)) continue;
		picked.push({ host, index, language, source: code });
		if (picked.length === 12) break;
	}
	return picked;
}
