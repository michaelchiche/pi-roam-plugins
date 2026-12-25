import { Composer } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, useMessages, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { capture, type Snapshot, type Subject } from "./annotation.ts";
import { messages } from "./messages.ts";
import s from "./review.module.css";
import { Review } from "./review.tsx";

// A Coding session may have several independent transcripts open. Associate the answer
// with the composer in its own drop zone only. No global current session or synthetic paste.
const zone = "[data-attach-drop]";
type Open = (el: HTMLImageElement | HTMLCanvasElement, subject: Subject, dark: boolean) => void;
const writers = new WeakMap<Element, Open>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
export function useReview(host: HTMLElement) {
	return useSyncExternalStore(subscribe, () => {
		const area = host.closest(zone);
		return area ? writers.get(area) : undefined;
	});
}

// A click on a thumbnail or a file chip opens Pi's viewer in a portal. Observe only
// until that specific dialog has opened. A different click cancels the pending lookup.
function afterOpen(selector: string, found: (el: Element) => void) {
	const changes = new MutationObserver(() => {
		const matches = document.querySelectorAll(selector);
		if (!matches.length) return;
		stop();
		if (matches.length === 1) found(matches[0]!);
	});
	function stop() {
		changes.disconnect();
		clearTimeout(timer);
		document.removeEventListener("click", stop, true);
	}
	const timer = setTimeout(stop, 8000);
	document.addEventListener("click", stop, true);
	changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-open"] });
	return stop;
}

// Steps in Coding are a sibling tab. Match the exact pane, conversation and run;
// never guess based on whichever transcript happens to be visible.
function ownSteps(target: Element, frame: Element | null, conversation: string) {
	const run = target.closest("[data-transcript-steps]")?.getAttribute("data-transcript-steps");
	const route = location.pathname.match(/\/~side\/pi\.transcript\.steps\/([^/]+)\/([^/]+)/);
	if (!frame || target.closest("[data-coding-session]") !== frame || !run || route?.[1] !== conversation) return false;
	try {
		return decodeURIComponent(route[2]!) === run;
	} catch {
		return false;
	}
}
function watchPictures(area: Element, conversation: string, narrow: boolean, setBar: (bar?: Element) => void) {
	const frame = area.closest("[data-coding-session]");
	const main = frame && !area.querySelector("[data-subagents-pane]");
	const parent = frame ?? area;
	let stop = () => {};
	let releaseSheet = () => {};
	function looking(event: Event) {
		const target = event.target;
		if (!(target instanceof Element)) return;
		const own = target.closest(zone) === area;
		// Phones open a sheet outside the frame, without a route. Bind just the sheet
		// opened by a press on a run in this transcript, never one already on screen.
		if (narrow && own && target.closest("[data-transcript-activity],[data-transcript-step-row]")) {
			releaseSheet();
			const steps = "[data-sheet-frame][data-open] [data-transcript-steps]";
			if (!document.querySelector(steps))
				releaseSheet = afterOpen(steps, (sheet) => {
					const drawer = sheet.closest("[data-sheet-frame]");
					if (!drawer) return;
					sheet.addEventListener("click", looking, true);
					const watcher = new MutationObserver(() => {
						if (!drawer.hasAttribute("data-open")) releaseSheet();
					});
					watcher.observe(drawer, { attributes: true, attributeFilter: ["data-open"] });
					releaseSheet = () => {
						watcher.disconnect();
						sheet.removeEventListener("click", looking, true);
						releaseSheet = () => {};
					};
				});
			return;
		}
		const file = own
			? target.closest('[data-mention-look][data-mention-open="pi.files.file"]')
			: main && !target.closest(zone) && target.closest("[data-files-picture-open]");
		const grid = target.closest("[data-transcript-images] [data-image-grid-item]");
		if (!file && !grid) return;
		if (grid && !own && event.currentTarget === parent && !ownSteps(target, frame, conversation)) return;
		stop();
		const key = file ? "files" : "transcript";
		const selector = `[data-${key}-viewer][data-open]`;
		if (document.querySelector(selector)) return;
		stop = afterOpen(`${selector} [data-${key}-viewer-save]`, (save) => {
			const bar = save.closest("[role=group]");
			const viewer = save.closest(selector);
			if (!bar || !viewer) return;
			setBar(bar);
			const watcher = new MutationObserver(() => {
				if (!viewer.hasAttribute("data-open")) stop();
			});
			watcher.observe(viewer, { attributes: true, attributeFilter: ["data-open"] });
			stop = () => {
				watcher.disconnect();
				setBar();
			};
		});
	}
	parent.addEventListener("click", looking, true);
	return () => {
		stop();
		releaseSheet();
		parent.removeEventListener("click", looking, true);
	};
}

function PictureAction({ bar, open }: { bar: Element; open: Open }) {
	const { t } = useMessages(messages);
	const viewer = bar.closest("[role=dialog]");
	const buttons = viewer?.querySelectorAll<HTMLButtonElement>(
		":scope > button[data-icon-button]:not([data-direction])",
	);
	if (!viewer || buttons?.length !== 1) return null;
	const annotate = () => {
		const image = viewer.querySelector<HTMLImageElement>(
			"[data-current] img[data-image-viewer-picture][fetchpriority=high]",
		);
		if (!image?.src.startsWith("blob:") || !viewer.isConnected || !viewer.hasAttribute("data-open")) return;
		const dark = getComputedStyle(viewer).colorScheme === "dark";
		open(image, { language: "image", title: "Image" }, dark);
		buttons[0]?.click(); // Close through the viewer's sheet, so Back still works.
	};
	return createPortal(
		<button type="button" className={s.viewer} data-annotate-picture="" onClick={annotate}>
			<ChatBubbleIcon />
			{t("annotate")}
		</button>,
		bar,
	);
}

export function ReviewBridge({ where }: ComposerButtonProps) {
	if (!where.session || !where.conversation) return null;
	return (
		<Writer
			key={`${where.session}/${where.conversation}`}
			session={where.session}
			conversation={where.conversation}
		/>
	);
}
function Writer({ session, conversation }: { session: SessionId; conversation: string }) {
	const { t } = useMessages(messages);
	const actions = Composer.useActions();
	const narrow = useNarrowViewport();
	const anchor = useRef<HTMLTemplateElement>(null);
	const [bar, setBar] = useState<Element>();
	const [image, setImage] = useState<Snapshot>();
	const [error, setError] = useState(false);
	const open = useCallback<Open>(
		(el, subject, dark) => {
			try {
				setImage(capture(el, subject, dark, t));
				setError(false);
			} catch {
				setError(true);
			}
		},
		[t],
	);
	const close = useCallback(() => setImage(undefined), []);

	useLayoutEffect(() => {
		const area = anchor.current?.closest(zone);
		if (!area) return;
		writers.set(area, open);
		for (const update of listeners) update();
		return () => {
			if (writers.get(area) === open) writers.delete(area);
			for (const update of listeners) update();
		};
	}, [open]);

	// A language change updates the action, not the viewer it belongs to.
	useLayoutEffect(() => {
		const area = anchor.current?.closest(zone);
		if (area) return watchPictures(area, conversation, narrow, setBar);
	}, [narrow, conversation]);

	return (
		<>
			<template ref={anchor} className={s.anchor} />
			{error && (
				<button className={s.error} type="button" onClick={() => setError(false)}>
					{t("unavailable")}
				</button>
			)}
			{bar && <PictureAction bar={bar} open={open} />}
			{image &&
				createPortal(
					<Review
						image={image}
						session={session}
						close={close}
						here={(draft) => {
							const composer = anchor.current?.closest("[data-main-foot]");
							if (!composer?.isConnected || !composer.querySelector("[data-composer-attach]")) return false;
							// Never replace a selection; the prompt can be blurred while the dialog is modal.
							if (!actions.insert(draft.text, { at: "end", startLine: true })) return false;
							actions.attach(draft.files);
							close();
							requestAnimationFrame(() => {
								if (anchor.current?.isConnected) actions.focus({ at: "end" });
							});
							return true;
						}}
					/>,
					document.body,
				)}
		</>
	);
}
