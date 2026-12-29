import { parse } from "@earendil-works/elanor-markdown/core";
import { imageLinks, Markdown, type MarkdownComponents } from "@earendil-works/elanor-markdown/react";
import { Text } from "@earendil-works/elanor-react";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./markdown.module.css";

// There is no entryRenderer for built-in input rows. Keep the original paragraph
// in place for Pi, Quote and Minimap. Only insert a sibling inside Message.Text,
// so native disclosure, sender, attachments, quote blocks and time stay intact.
const ROW =
	':is([data-transcript-user="own"], [data-transcript-user="person"], [data-transcript-user="agent"]):not([data-pending])';
const SOURCE = '[class*="message-module_body"] > p';
const components: Partial<MarkdownComponents> = {
	...imageLinks,
	// Plugins reading `row.querySelectorAll("p")` should see the source just once.
	paragraph: ({ children }) => (
		// biome-ignore lint/a11y/useSemanticElements: keep the original p as the only paragraph queried by transcript plugins.
		<Text render={<div role="paragraph" />} dir="auto">
			{children}
		</Text>
	),
};

function formatted(source: HTMLElement): string | undefined {
	// Never flatten a mention, a search control or another plugin's UI.
	if (
		source.childElementCount ||
		!source.matches(SOURCE) ||
		!source.closest(ROW) ||
		source.closest("[data-transcript-drawn], [data-transcript-agent-output], [data-sent-markdown]")
	)
		return;
	const text = source.textContent;
	if (!text || text.length > 64_000) return;
	try {
		// Let the same parser decide: ordinary text keeps its exact whitespace.
		if (
			parse(text, { breaks: true }).some(
				(block) =>
					block.type !== "paragraph" ||
					block.children.some((child) => child.type !== "text" && child.type !== "break"),
			)
		)
			return text;
	} catch {
		// Malformed or deeply nested input: keep the original visible.
	}
}

type Slot = { host: HTMLElement; text: string; key: string };

export function SentMarkdown() {
	const [slots, setSlots] = useState<Slot[]>([]);
	useLayoutEffect(() => {
		const active = new Map<HTMLElement, Slot>();
		let next = 0;
		function update(sources: Set<HTMLElement>, removed: boolean) {
			let changed = false;
			if (removed) {
				for (const [source, slot] of active) {
					if (!source.isConnected || source.nextElementSibling !== slot.host) sources.add(source);
				}
			}
			for (const source of sources) {
				const slot = active.get(source);
				const text = source.isConnected ? formatted(source) : undefined;
				if (slot && text === slot.text && slot.host === source.nextElementSibling) continue;
				if (slot) {
					slot.host.remove();
					active.delete(source);
					changed = true;
				}
				if (!text) continue;
				const host = document.createElement("div");
				host.dataset.sentMarkdown = "";
				host.className = styles.sent;
				source.after(host);
				active.set(source, { host, text, key: String(next++) });
				changed = true;
			}
			if (changed) setSlots([...active.values()]);
		}
		// Virtualized history mounts in batches. Inspect only inserted subtrees
		// and changed paragraphs, never rescan the transcript on answer deltas.
		const observer = new MutationObserver((records) => {
			const sources = new Set<HTMLElement>();
			let removed = false;
			for (const record of records) {
				const target = record.target instanceof Element ? record.target : record.target.parentElement;
				if (!target || target.closest("[data-sent-markdown], [data-transcript-answer]")) continue;
				if (target instanceof HTMLElement && target.matches(SOURCE)) sources.add(target);
				if (record.type === "attributes") {
					for (const p of target.querySelectorAll<HTMLElement>(SOURCE)) sources.add(p);
				}
				for (const node of record.addedNodes) {
					if (!(node instanceof HTMLElement) || node.hasAttribute("data-sent-markdown")) continue;
					if (node.matches(SOURCE)) sources.add(node);
					for (const p of node.querySelectorAll<HTMLElement>(SOURCE)) sources.add(p);
				}
				removed ||= record.removedNodes.length > 0;
			}
			if (removed || sources.size) update(sources, removed);
		});
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
			attributeFilter: ["data-pending", "data-transcript-user"],
		});
		update(new Set(document.querySelectorAll<HTMLElement>(SOURCE)), false);
		return () => {
			observer.disconnect();
			for (const slot of active.values()) slot.host.remove();
		};
	}, []);
	return slots.map(({ host, text, key }) =>
		createPortal(<Markdown text={text} breaks components={components} />, host, key),
	);
}
