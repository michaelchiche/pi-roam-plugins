import { Marker } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { BoltIcon, createPortal, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState } from "react";
import styles from "./markers.module.css";
import { messages } from "./messages.ts";
import { Steering } from "./own.ts";

const READ = ["forced"] as const;
const STOP = '[data-transcript-marker="stopped"]';

// Transcript rows may appear on scroll or after a reload. Match the durable entry ID,
// never the text, the position of a message, or the time of a click.
export function Markers(params: { session: SessionId; conversation: ConversationKey }) {
	const { t } = useMessages(messages);
	const anchor = useRef<HTMLTemplateElement>(null);
	const [rows, setRows] = useState<Map<number, Element>>(new Map());
	useLayoutEffect(() => {
		const root = anchor.current?.closest("[data-attach-drop]");
		if (!root) return;
		const selector = `[data-transcript="${CSS.escape(params.conversation)}"] [data-row-key^="stop:"] ${STOP}`;
		const scan = () => {
			const next = new Map<number, Element>();
			for (const el of root.querySelectorAll(selector)) {
				const key = el.closest("[data-row-key]")?.getAttribute("data-row-key");
				if (key?.startsWith("stop:")) next.set(Number(key.slice(5)), el);
			}
			setRows(next);
		};
		const changed = (node: Node) => node instanceof Element && (node.matches(STOP) || node.querySelector(STOP));
		const observer = new MutationObserver((records) => {
			if (records.some((r) => [...r.addedNodes, ...r.removedNodes].some(changed))) scan();
		});
		observer.observe(root, { childList: true, subtree: true });
		scan();
		return () => observer.disconnect();
	}, [params.conversation]);
	const remote = useHeld(Steering, rows.size ? params : undefined, READ);
	const entries = remote.kind === "ready" ? remote.held.data.forced?.entries : undefined;
	return (
		<>
			<template ref={anchor} className={styles.anchor} />
			{entries?.map((id) => {
				const row = rows.get(id);
				return row
					? createPortal(
							<Marker.Label className={styles.forced} data-steering-forced="">
								<BoltIcon />
								{t("forced")}
							</Marker.Label>,
							row,
							String(id),
						)
					: null;
			})}
		</>
	);
}
