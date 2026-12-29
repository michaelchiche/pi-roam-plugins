import { defineFacet, type PersonId, Translations } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	type ConversationView,
	RefreshIcon,
	slotOf,
	useComponent,
	useHeld,
	useHost,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart, TranscriptEntryLink } from "@earendil-works/pi-roam/v1/web/transcript";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { partOf } from "./cache.ts";
import { type Id, type Mark, merge } from "./entries.ts";
import type { Source } from "./history.ts";
import { messages } from "./messages.ts";
import styles from "./minimap.module.css";
import { minimap } from "./plugin.ts";
import { fromRows, usePosition, useScroller } from "./transcript.ts";
import { MarkIndex, useIndex } from "./use-index.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "below", part: minimap.id("marks"), component: Anchor });
});

function Anchor({ where: { session, conversation } }: ComposerButtonProps) {
	const me = useMe();
	if (!session || !conversation || me?.kind !== "person") {
		return null;
	}
	const source = { session, conversation };
	return <Pane key={partOf(me.person, source)} source={source} reader={me.person} />;
}

function Pane({ source, reader }: { source: Source; reader: PersonId }) {
	const { anchor, scroller } = useScroller(source.conversation);
	const feed = useHeld(AgentConversation, source, ["view"]);
	const ready = feed.kind === "ready" ? feed.held : undefined;
	const view = ready?.data.view as ConversationView | null;
	const host = useHost();
	const part = partOf(reader, source);
	const denied = feed.kind === "unavailable" || (ready !== undefined && (!ready.can.read || view === null));
	useEffect(() => {
		if (denied) {
			slotOf(host, MarkIndex, part).remove();
		}
	}, [host, part, denied]);

	return (
		<>
			<template ref={anchor} className={styles.anchor} />
			{ready?.can.read &&
				view &&
				scroller?.parentElement &&
				createPortal(
					<Index source={source} reader={reader} view={view} scroller={scroller} />,
					scroller.parentElement,
				)}
		</>
	);
}

function Index({
	source,
	reader,
	view,
	scroller,
}: {
	source: Source;
	reader: PersonId;
	view: ConversationView;
	scroller: HTMLElement;
}) {
	const { t } = useMessages(messages);
	const links = useComponent(TranscriptEntryLink);
	const { rows, active } = usePosition(scroller);
	const index = useIndex(source, reader, view, !!links);
	const marks = useMemo(() => {
		if (links && !index.missing) {
			return index.marks;
		}
		// During the first scan, previously rendered rows remain usable. Never persist DOM text.
		const available = merge(fromRows(rows), index.marks);
		if (links) {
			return available;
		}
		return available.filter((mark) => {
			return rows.has(mark.id);
		});
	}, [rows, index.marks, index.missing, links]);

	const list = useRef<HTMLDivElement>(null);
	const hovered = useRef<HTMLElement | null>(null);
	const [tip, show] = useState<{ label: string; top: number; position?: string }>();
	function preview(el: HTMLElement) {
		const box = el.getBoundingClientRect();
		show({
			label: el.dataset.preview ?? "",
			position: el.dataset.position,
			top: box.top + box.height / 2 - scroller.getBoundingClientRect().top,
		});
	}
	const dismiss = useCallback(() => {
		show(undefined);
	}, []);
	useLayoutEffect(() => {
		const rail = list.current;
		const id = active ?? marks.at(-1)?.id;
		const item = rail?.querySelector<HTMLElement>(`[data-minimap-entry="${id}"]`);
		if (!rail || !item || id === undefined) {
			return;
		}

		const row = rows.get(id);
		const follow = () => {
			if (rail.matches(":has(:focus-visible)")) {
				return;
			}
			if (rail.matches(":hover")) {
				// A link outside the window becomes a button when Pi reveals its row. Keep that
				// selection in sight across the replacement, but never interrupt browsing the rail.
				const visible =
					item.offsetTop >= rail.scrollTop &&
					item.offsetTop + item.offsetHeight <= rail.scrollTop + rail.clientHeight;
				if (visible || !row?.hasAttribute("data-reveal-entry")) {
					return;
				}
			}
			rail.scrollTop = item.offsetTop - (rail.clientHeight - item.offsetHeight) / 2;
		};
		follow();
		const resize = new ResizeObserver(follow);
		resize.observe(rail);
		return () => {
			resize.disconnect();
		};
	}, [active, marks, rows]);
	if (!index.failed && marks.length < 2) {
		return null;
	}
	const current = active ?? marks.at(-1)?.id;
	return (
		<nav aria-label={t("title")} className={styles.map} data-conversation-minimap="">
			<div
				ref={list}
				role="toolbar"
				aria-orientation="vertical"
				aria-busy={index.loading}
				aria-label={t("title")}
				className={styles.list}
				onScroll={() => {
					hovered.current = null;
					dismiss();
				}}
				onPointerLeave={() => {
					hovered.current = null;
					dismiss();
				}}
				onBlur={dismiss}
				onKeyDown={(event) => {
					if (event.key === "Escape") return dismiss();
					const rail = event.currentTarget;
					const at = event.target as HTMLElement;
					const next = {
						ArrowUp: at.previousElementSibling,
						ArrowDown: at.nextElementSibling,
						Home: rail.firstElementChild,
						End: rail.lastElementChild,
					}[event.key];
					if (!(next instanceof HTMLElement)) return;
					event.preventDefault();
					next.focus();
				}}
				onFocus={(event) => {
					if (event.target.matches(":focus-visible")) preview(event.target);
				}}
				onPointerMove={(event) => {
					if (event.pointerType === "touch") return;
					if (
						event.target instanceof HTMLElement &&
						event.target.dataset.preview &&
						event.target !== hovered.current
					) {
						hovered.current = event.target;
						preview(event.target);
					}
				}}
			>
				{index.failed && (
					<button
						className={styles.retry}
						type="button"
						data-minimap-retry=""
						aria-label={t("retry")}
						data-preview={t("retry")}
						onClick={() => {
							dismiss();
							index.retry();
						}}
					>
						<RefreshIcon />
					</button>
				)}
				<Ticks {...source} marks={marks} rows={rows} current={current} scroller={scroller} dismiss={dismiss} />
			</div>
			{tip && (
				<div aria-hidden="true" className={styles.tip} style={{ top: tip.top }} dir="auto">
					{tip.position && <span className={styles.position}>{tip.position}</span>}
					<span className={styles.excerpt}>{tip.label}</span>
				</div>
			)}
		</nav>
	);
}

// A moving preview or a streaming answer must not rebuild every link in a long conversation.
type TickProps = Source & {
	marks: Mark[];
	rows: Map<Id, HTMLElement>;
	current: Id | undefined;
	scroller: HTMLElement;
	dismiss: () => void;
};

const Ticks = memo(({ session, conversation, marks, rows, current, scroller, dismiss }: TickProps) => {
	const { t } = useMessages(messages);
	return marks.map(({ id, text }, i) => {
		const row = rows.get(id);
		const label = text || t("attachment");
		const props = {
			className: styles.tick,
			"data-minimap-entry": id,
			"data-preview": label,
			"data-position": `${i + 1} / ${marks.length}`,
			"aria-label": t("message", i + 1, label),
			"aria-current": current === id ? ("location" as const) : undefined,
			tabIndex: current === id ? 0 : -1,
		};
		if (!row) {
			return (
				<TranscriptEntryLink key={id} session={session} conversation={conversation} entry={id}>
					{(href) => {
						return <a href={href} {...props} onClick={dismiss} />;
					}}
				</TranscriptEntryLink>
			);
		}

		return (
			<button
				key={id}
				type="button"
				{...props}
				onClick={() => {
					dismiss();
					const delta = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 32;
					scroller.scrollBy({ top: delta, behavior: "instant" });
					if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
						row.querySelector<HTMLElement>('[data-transcript-user="own"] > :first-child')?.animate(
							[
								{ boxShadow: "0 0 0 2px var(--semantic-color-icon-information)" },
								{ boxShadow: "0 0 0 2px transparent" },
							],
							{ duration: 850, easing: "ease-out" },
						);
					}
				}}
			/>
		);
	});
});
