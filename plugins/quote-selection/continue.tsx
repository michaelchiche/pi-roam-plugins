import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import { CallSplitIcon, useMessages, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { messages } from "./messages.ts";

const quote = "[data-transcript-quote]";
const chat = "[data-composer-chat-mode]";
const answer = '[data-transcript-answer="final"]';

// AnswerFoot has only one replacement (e.g. visualizations). Add to the
// existing actions instead, only within this writable composer's transcript.
export function ContinueActions({
	anchor,
	conversation,
	prepare,
}: {
	anchor: RefObject<HTMLTemplateElement | null>;
	conversation: string;
	prepare: (body: HTMLElement) => void;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [targets, setTargets] = useState<HTMLElement[]>([]);
	useLayoutEffect(() => {
		const marker = anchor.current;
		const area = marker?.closest("[data-attach-drop]");
		if (!marker || !area) return;
		const refresh = () => {
			const next: HTMLElement[] = [];
			if (!marker.closest("[data-main-foot]")?.querySelector('[data-composer-chat-mode="on"]')) {
				for (const button of area.querySelectorAll(`${answer} [data-transcript-answer-foot] ${quote}`)) {
					if (
						button.parentElement &&
						button.closest("[data-attach-drop]") === area &&
						button.closest("[data-transcript]")?.getAttribute("data-transcript") === conversation
					)
						next.push(button.parentElement);
				}
			}
			setTargets(next);
		};
		refresh();
		// Skip streaming text, composer edits and our own portal mounts.
		const changesActions = (node: Node) =>
			node instanceof Element && (node.matches(`${quote},${chat}`) || node.querySelector(`${quote},${chat}`));
		const observer = new MutationObserver((records) => {
			if (
				records.some(
					(record) =>
						record.type === "attributes" || [...record.addedNodes, ...record.removedNodes].some(changesActions),
				)
			)
				refresh();
		});
		observer.observe(area, {
			childList: true,
			subtree: true,
			attributeFilter: ["data-composer-chat-mode", "data-transcript"],
		});
		return () => observer.disconnect();
	}, [anchor, conversation]);

	const label = t("continueDiscussion");
	return targets.map((target) =>
		createPortal(
			<Tooltip.Root disabled={narrow}>
				<Tooltip.Trigger
					render={
						<IconButton
							data-quote-continue=""
							aria-label={label}
							aria-haspopup="dialog"
							onPointerDown={(event) => event.preventDefault()}
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => {
								const body = target.closest(answer)?.querySelector<HTMLElement>("[data-transcript-markdown]");
								if (body) prepare(body);
							}}
						>
							<CallSplitIcon />
						</IconButton>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner>
						<Tooltip.Popup>{label}</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>,
			target,
		),
	);
}
