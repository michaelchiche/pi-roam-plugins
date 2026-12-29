import { useLayoutEffect, useRef, useState } from "react";
import { excerpt, type Id, type Mark } from "./entries.ts";

const SCROLLER = "[data-transcript-scroller]";
const OWN = '[data-transcript-user="own"]';

// Each composer locates only its own pane, including when a subagent is open.
export function useScroller(conversation: string) {
	const anchor = useRef<HTMLTemplateElement>(null);
	const [scroller, set] = useState<HTMLElement | null>(null);
	useLayoutEffect(() => {
		const root = anchor.current?.closest("[data-attach-drop]");
		if (!root) return;
		const find = () => set(root.querySelector(`[data-transcript="${CSS.escape(conversation)}"] ${SCROLLER}`));
		const observer = new MutationObserver((records) => {
			if (
				records.some((r) =>
					[...r.addedNodes, ...r.removedNodes].some(
						(n) => n instanceof Element && (n.matches(SCROLLER) || n.querySelector(SCROLLER)),
					),
				)
			)
				find();
		});
		observer.observe(root, { childList: true, subtree: true });
		find();
		return () => observer.disconnect();
	}, [conversation]);
	return { anchor, scroller };
}

export function mounted(scroller: HTMLElement) {
	const rows = new Map<Id, HTMLElement>();
	for (const row of scroller.querySelectorAll<HTMLElement>(':scope > [data-selectable] > [data-row-key^="e:"]')) {
		if (!row.querySelector(`:scope > ${OWN}`)) continue;
		const id = Number(row.dataset.rowKey?.slice(2));
		if (Number.isSafeInteger(id) && id > 0) rows.set(id as Id, row);
	}
	return rows;
}

// Include older rows loaded by the reader via Pi's regular scroll path.
export function fromRows(rows: Map<Id, HTMLElement>): Mark[] {
	return Array.from(rows, ([id, row]) => ({
		id,
		text: excerpt(Array.from(row.querySelectorAll(`${OWN} p`), (p) => p.textContent).join(" ")),
	}));
}

export function usePosition(scroller: HTMLElement) {
	const [rows, setRows] = useState(() => mounted(scroller));
	const [active, select] = useState<Id>();
	useLayoutEffect(() => {
		let frame = 0;
		let current = mounted(scroller);
		let points = Array.from(current);
		setRows(current);
		function measure() {
			frame = 0;
			const top = scroller.getBoundingClientRect().top + 44;
			const bottom = scroller.hasAttribute("data-reversed") ? 0 : scroller.scrollHeight - scroller.clientHeight;
			let lo = 0;
			let hi = points.length;
			// Only measure logarithmically many row boxes, never off-screen descendants.
			while (lo < hi) {
				const mid = (lo + hi) >>> 1;
				if (points[mid][1].getBoundingClientRect().top <= top) lo = mid + 1;
				else hi = mid;
			}
			const index = scroller.scrollTop >= bottom - 1 ? points.length - 1 : Math.max(0, lo - 1);
			select(points[index]?.[0]);
		}
		function schedule() {
			if (!frame) frame = requestAnimationFrame(measure);
		}
		const resize = new ResizeObserver(schedule);
		resize.observe(scroller);
		const changes = new MutationObserver(() => {
			const next = mounted(scroller);
			if (current.size !== next.size || points.some(([id, row]) => next.get(id) !== row)) {
				current = next;
				points = Array.from(next);
				setRows(next);
			}
			schedule();
		});
		const content = scroller.querySelector(":scope > [data-selectable]");
		if (content) {
			resize.observe(content);
			changes.observe(content, { childList: true });
		}
		scroller.addEventListener("scroll", schedule, { passive: true });
		measure();
		return () => {
			cancelAnimationFrame(frame);
			changes.disconnect();
			resize.disconnect();
			scroller.removeEventListener("scroll", schedule);
		};
	}, [scroller]);
	return { rows, active };
}
