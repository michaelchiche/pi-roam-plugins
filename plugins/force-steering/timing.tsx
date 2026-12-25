import { Composer } from "@earendil-works/elanor-react";
import { saidParts } from "@earendil-works/pi-roam/v1/harness";
import { useKeyMatch } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useLayoutEffect, useRef, useState } from "react";
import { Timing } from "./preference.ts";
import { SendForce } from "./settings.tsx";
import type { Item } from "./target.ts";

export type Plan = { item: number; task: number; due: number; shortcut: boolean; delay: number };

// A shortcut only arms the next new steer of this author and task. Text-only drafts
// can also be matched exactly. A subsequent send disarms it, but typing the next draft must not.
type Intent = { task: number; until: number; text?: string | undefined };
function matches(intent: Intent | undefined, task: number, item: Item) {
	if (!intent || intent.task !== task || intent.until < Date.now()) return false;
	if (intent.text === undefined) return true;
	if (!Array.isArray(item.content) || item.entry?.kind === undefined) return false;
	const parts = saidParts(item.content, { kind: String(item.entry.kind), data: item.entry.data });
	return (
		parts
			.map((part) => part?.text ?? "")
			.join("")
			.trim() === intent.text
	);
}

export function useTiming(item: Item | undefined, task: number | undefined) {
	const [delay] = usePreference(Timing);
	const anchor = useRef<HTMLTemplateElement>(null);
	const actions = Composer.useActions();
	const match = useKeyMatch(SendForce);
	const intent = useRef<Intent | undefined>(undefined);
	const [plan, setPlan] = useState<Plan>();
	const [chatWarning, setChatWarning] = useState(false);
	useLayoutEffect(() => {
		const zone = anchor.current?.closest<HTMLElement>("[data-attach-drop]");
		if (!zone) return;
		function press(e: KeyboardEvent) {
			if (!(e.target instanceof Element) || e.target.closest("[data-attach-drop]") !== zone) return;
			const field = e.target.closest("[data-message]");
			if (
				!field ||
				e.isComposing ||
				e.keyCode === 229 ||
				e.defaultPrevented ||
				field.hasAttribute("data-popup-open")
			)
				return;
			if (!match(e)) {
				if (e.key === "Enter") intent.current = undefined;
				return;
			}
			e.preventDefault();
			e.stopPropagation();
			if (e.repeat || !task) return;
			const panel = field.closest("[data-composer]");
			if (panel?.querySelector('[data-composer-chat-mode="on"]')) {
				setChatWarning(true);
				return;
			}
			if (!panel?.querySelector("[data-composer-send]:not(:disabled)")) return;
			const value = actions.getValue();
			const text = value.every((v) => typeof v === "string") ? value.join("").trim() : undefined;
			if (text === "") return;
			intent.current = { task, text, until: Date.now() + 5000 };
			actions.submit(e);
		}
		function clear(event: Event) {
			if (event.target instanceof Element && event.target.closest("[data-composer-send], [data-composer-stop]"))
				intent.current = undefined;
			setChatWarning(false);
		}
		zone.addEventListener("keydown", press, true);
		zone.addEventListener("click", clear, true);
		zone.addEventListener("beforeinput", clear, true);
		return () => {
			zone.removeEventListener("keydown", press, true);
			zone.removeEventListener("click", clear, true);
			zone.removeEventListener("beforeinput", clear, true);
		};
	}, [actions, match, task]);

	// Never arm on a reload, a preference change, or when cancelling the newest
	// correction reveals an older one. Start the delay at the live inbox update.
	const newest = useRef(item?.id ?? 0);
	useLayoutEffect(() => {
		if (plan && (item?.id !== plan.item || task !== plan.task || (!plan.shortcut && delay !== plan.delay)))
			setPlan(undefined);
	}, [plan, item?.id, task, delay]);
	useLayoutEffect(() => {
		if (!item || item.id <= newest.current) return;
		newest.current = item.id;
		const pending = intent.current;
		intent.current = undefined;
		if (!task || document.hidden || !anchor.current?.closest("[data-attach-drop]")?.getClientRects().length) return;
		const shortcut = matches(pending, task, item);
		if (shortcut || delay >= 0)
			setPlan({ item: item.id, task, due: Date.now() + (shortcut ? 0 : delay * 1000), shortcut, delay });
	}, [item, task, delay]);
	return {
		anchor,
		chatWarning,
		plan:
			plan && plan.item === item?.id && task === plan.task && (plan.shortcut || plan.delay === delay)
				? plan
				: undefined,
	};
}
