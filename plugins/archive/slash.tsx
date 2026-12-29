import { Composer } from "@earendil-works/elanor-react";
import type { FacetSelf, SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { AgentConversation, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import {
	type ConversationView,
	type LiveState,
	PageConnection,
	useAction,
	useHeld,
	useKeyMatch,
	useMessages,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import {
	type ComposerButtonProps,
	composerPart,
	type TextSourceProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./archive.module.css";
import { blocked, commandName, commandText, isCommand } from "./command.ts";
import { messages } from "./messages.ts";
import { archive } from "./plugin.ts";

export function slash(self: FacetSelf) {
	composerPart(self, {
		slot: "suggestions",
		part: archive.id("commands"),
		trigger: { character: "/", position: "start" },
		completes: { kind: "text", title: messages.message("commands"), source: Source },
	});
	composerPart(self, { slot: "below", part: archive.id("command"), component: Command });
}
function Source({ query, where, report }: TextSourceProps) {
	const { t } = useMessages(messages);
	const hint = t("commandLabel");
	const place = useWorkspace(where.session, ["info", "activity"]);
	const data = place.kind === "ready" ? place.held.data : undefined;
	const parent = data?.info.parent;
	const main = data?.activity.summary?.main ?? ROOT_MAIN;
	const above = useWorkspace(parent ?? undefined, []);
	const allowed = where.conversation === main && above.kind === "ready" && !!above.held.can.move;
	useEffect(() => {
		const score = rankLabel(query, commandName);
		report({
			query,
			items:
				allowed && score > 0
					? [{ key: commandName, label: commandName, score, hint, insert: `${commandText} ` }]
					: [],
			done: true,
		});
	}, [allowed, hint, query, report]);
	return null;
}
function Command({ where: { session, conversation } }: ComposerButtonProps) {
	const match = Composer.useValue(isCommand);
	if (!session || !conversation) return null;
	return <Local key={`${session}:${conversation}`} session={session} conversation={conversation} match={match} />;
}
// Match Pi's configured Send key rather than assuming every Enter is a send.
const send = { id: "pi.transcript.send", title: messages.message("commands") };
function Local({
	session,
	conversation,
	match,
}: {
	session: SessionId;
	conversation: ConversationKey;
	match: boolean;
}) {
	const { t } = useMessages(messages);
	const anchor = useRef<HTMLOutputElement>(null);
	const [status, setStatus] = useState<"archiving" | "failure" | "directOnly">();
	const active = match || status === "archiving";
	const actions = Composer.useActions();
	const isSend = useKeyMatch(send);
	const connection = useRegistry(PageConnection);
	// The transcript already holds these workspace rows. Keep access ready for a quick Enter.
	const place = useWorkspace(session, ["info", "activity"]);
	const data = place.kind === "ready" ? place.held.data : undefined;
	const info = data?.info;
	const activity = data?.activity;
	const above = useWorkspace(info?.parent ?? undefined, []);
	const move = above.kind === "ready" ? above.held.can.move : undefined;
	const feed = useHeld(AgentConversation, active ? { session, conversation } : undefined, ["view"]);
	const view = feed.kind === "ready" ? (feed.held.data.view as ConversationView | null) : null;
	const action = useAction(move);
	const locked = useRef(false);
	const reason =
		connection && connection !== "connected"
			? "offline"
			: place.kind === "loading" || above.kind === "loading" || feed.kind === "loading"
				? "checking"
				: !info?.present || !activity || !move || feed.kind !== "ready" || !feed.held.can.send
					? "denied"
					: !view
						? "checking"
						: blocked(
								activity,
								conversation,
								(view.docs["pi.live"] ?? {}) as LiveState,
								view.docs["pi.inbox"]?.items,
							);
	useEffect(() => {
		if (!match && status !== "archiving") setStatus(undefined);
	}, [match, status]);
	useLayoutEffect(() => {
		if (!match) return;
		// In Pi 1.12 slash completions insert text but have no submit callback. The
		// below slot follows its own panel. Never intercept a key on the whole page.
		const panel = anchor.current?.closest("[data-composer-below]")?.previousElementSibling;
		if (!(panel instanceof HTMLElement) || !panel.matches("[data-composer]")) return;
		function run(event: Event) {
			const value = actions.getValue();
			if (!isCommand(value) || event.defaultPrevented) return;
			event.preventDefault();
			event.stopPropagation();
			if (
				!event.isTrusted ||
				locked.current ||
				!move ||
				reason ||
				!panel?.querySelector("[data-composer-send]:enabled")
			)
				return;
			if (panel.querySelector('[data-composer-chat-mode="on"]')) {
				setStatus("directOnly");
				return;
			}
			locked.current = true;
			setStatus("archiving");
			actions.insert("", { at: { start: 0, end: String(value[0]).length } });
			actions.clearHistory();
			void action
				.run((ctx) => move.archiveWorkspace({ workspace: session, archived: true }, ctx))
				.then((result) => {
					locked.current = false;
					if (result.kind !== "done" && !actions.getValue().length) actions.insert(commandText);
					setStatus(result.kind === "done" ? undefined : "failure");
				});
		}
		function key(event: KeyboardEvent) {
			if (
				!(event.target instanceof Element) ||
				!event.target.closest("[data-message]") ||
				event.isComposing ||
				!isSend(event) ||
				window.matchMedia("(pointer: coarse)").matches
			)
				return;
			if (event.repeat) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			const selected = event.target.closest("[data-message]")?.getAttribute("aria-activedescendant");
			const item = selected ? document.getElementById(selected)?.getAttribute("data-suggestion") : null;
			if (item && item !== commandName) return;
			run(event);
		}
		function click(event: MouseEvent) {
			if (
				event.target instanceof Element &&
				event.target.closest("[data-composer-send]") &&
				!document.querySelector("[data-composer-send-menu]")
			)
				run(event);
		}
		panel.addEventListener("keydown", key, true);
		panel.addEventListener("click", click, true);
		return () => {
			panel.removeEventListener("keydown", key, true);
			panel.removeEventListener("click", click, true);
		};
	}, [match, actions, session, action, isSend, move, reason]);
	if (!active) return null;
	const label = status === "archiving" ? status : (reason ?? status ?? "commandHint");
	return (
		<output data-archive-command={label} ref={anchor} className={styles.command}>
			{t(label)}
		</output>
	);
}
