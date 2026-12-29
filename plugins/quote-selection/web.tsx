import { Button, Composer } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, ReplyIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ContinueActions } from "./continue.tsx";
import { type Source, useDiscussion, useIncomingQuote } from "./discussion.tsx";
import { messages } from "./messages.ts";
import { quotePlugin } from "./plugin.ts";
import styles from "./quote.module.css";
import { quoteChip } from "./quote.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "below", part: quotePlugin.id("cite"), component: SelectionAction });
});

// A page can have several transcripts (including a subagent). Never pick the
// first composer in the document or read text spanning different answers.
function selected(anchor: HTMLTemplateElement, conversation: string) {
	const selection = window.getSelection();
	if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return;
	const range = selection.getRangeAt(0);
	const node = range.commonAncestorContainer;
	const parent = node instanceof Element ? node : node.parentElement;
	const body = parent?.closest<HTMLElement>('[data-transcript-answer="final"] [data-transcript-markdown]');
	const area = anchor.closest("[data-attach-drop]");
	if (
		!body ||
		!area ||
		body.closest("[data-attach-drop]") !== area ||
		body.closest("[data-transcript]")?.getAttribute("data-transcript") !== conversation ||
		anchor.closest("[data-main-foot]")?.querySelector('[data-composer-chat-mode="on"]')
	)
		return;
	const text = selection.toString();
	if (!text.trim()) return;
	return { range, text, body };
}

type Point = { left: number; top: number; below: boolean };
function position(range: Range, body: Element): Point | undefined {
	const viewport = window.visualViewport;
	const left = viewport?.offsetLeft ?? 0;
	const top = viewport?.offsetTop ?? 0;
	const right = left + (viewport?.width ?? window.innerWidth);
	const bottom = top + (viewport?.height ?? window.innerHeight);
	const frame = body.closest("[data-transcript-scroller]")?.getBoundingClientRect();
	if (!frame) return;
	const first = Math.max(frame.top, top);
	const last = Math.min(frame.bottom, bottom);
	const box = range.getBoundingClientRect();
	if (!box.height || box.bottom <= first || box.top >= last || box.right <= left || box.left >= right) return;
	// On touch devices leave room for the system selection menu above the text
	// and for the drag handles below it.
	const touch = window.matchMedia("(pointer: coarse)").matches;
	const gap = touch ? 24 : 8;
	const below = box.top < first + 60 || (touch && box.bottom + gap + 52 <= last);
	const inset = Math.min(144, (right - left) / 2);
	const edge = below ? Math.min(last - 54, box.bottom + gap) : box.top - 8;
	return {
		left: Math.max(left + inset, Math.min(right - inset, box.left + box.width / 2)),
		top: edge,
		below,
	};
}

function SelectionAction({ where }: ComposerButtonProps) {
	if (!where.session || !where.conversation) return null;
	return (
		<Writer
			key={`${where.session}:${where.conversation}`}
			session={where.session}
			conversation={where.conversation}
		/>
	);
}

function Writer(source: Source) {
	const { conversation } = source;
	const { t } = useMessages(messages);
	useIncomingQuote(source);
	const { sheet, prepare } = useDiscussion(source);
	const anchor = useRef<HTMLTemplateElement>(null);
	const actions = Composer.useActions();
	const [point, setPoint] = useState<Point>();
	function cite(another: boolean) {
		const current = anchor.current && selected(anchor.current, conversation);
		if (!current) return;
		if (another) {
			prepare?.(current.body, current.text);
		} else {
			const chip = quoteChip(current.text, t);
			if (!chip || !actions.insert([chip, "\n"], { at: "end", startLine: true })) return;
		}
		setPoint(undefined);
		window.getSelection()?.removeAllRanges();
		if (!another) actions.focus({ at: "end" });
	}
	useLayoutEffect(() => {
		const marker = anchor.current;
		if (!marker) return;
		let frame = 0;
		let active = false;
		function update() {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const current = marker && selected(marker, conversation);
				active = !!current;
				setPoint(current ? position(current.range, current.body) : undefined);
			});
		}
		function move() {
			if (active) update();
		}
		function dismiss(event: KeyboardEvent) {
			if (event.key !== "Escape" || !active) return;
			active = false;
			cancelAnimationFrame(frame);
			setPoint(undefined);
		}
		const controller = new AbortController();
		const options = { signal: controller.signal, capture: true };
		document.addEventListener("selectionchange", update, options);
		document.addEventListener("keydown", dismiss, options);
		window.addEventListener("scroll", move, options);
		window.addEventListener("resize", move, options);
		window.visualViewport?.addEventListener("resize", move, options);
		window.visualViewport?.addEventListener("scroll", move, options);
		return () => {
			controller.abort();
			cancelAnimationFrame(frame);
		};
	}, [conversation]);
	return (
		<>
			<template ref={anchor} className={styles.marker} />
			{prepare && <ContinueActions anchor={anchor} conversation={conversation} prepare={prepare} />}
			{sheet}
			{point &&
				!sheet &&
				createPortal(
					<div
						className={styles.toolbar}
						style={{ left: point.left, top: point.top, translate: point.below ? "-50% 0" : "-50% -100%" }}
					>
						<Button
							type="button"
							data-quote-selection=""
							hierarchy="primary"
							iconStart={<ReplyIcon />}
							onPointerDown={(event) => event.preventDefault()}
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => cite(false)}
						>
							{t("quote")}
						</Button>
						{prepare && (
							<Button
								type="button"
								data-quote-discussion=""
								hierarchy="tertiary"
								iconStart={<ChatBubbleIcon />}
								aria-haspopup="dialog"
								onPointerDown={(event) => event.preventDefault()}
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => cite(true)}
							>
								{t("newDiscussion")}
							</Button>
						)}
					</div>,
					document.body,
				)}
		</>
	);
}
