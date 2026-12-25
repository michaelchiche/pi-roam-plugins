import { Button, IconButton } from "@earendil-works/elanor-react";
import { defineFacet, type PersonId, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	BoltIcon,
	ConfirmSheet,
	createPortal,
	type LiveState,
	useAction,
	useHeld,
	useMe,
} from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import styles from "./controls.module.css";
import markerStyles from "./markers.module.css";
import { Markers } from "./markers.tsx";
import { Steering } from "./own.ts";
import { steering } from "./plugin.ts";
import { settings } from "./settings.tsx";
import { type Item, mine, protectedCalls, queueIds, target } from "./target.ts";
import { type Plan, useTiming } from "./timing.tsx";

export default defineFacet((_host, self) => {
	settings(self);
	composerPart(self, { slot: "below", part: steering.id("force"), component: Steer });
});

const VIEW = ["view"] as const;
const NO_READ = [] as const;
type View = {
	readonly docs: { readonly "pi.live"?: LiveState; readonly "pi.inbox"?: { readonly items: readonly Item[] } };
};

function Steer({ where: { session, conversation } }: ComposerButtonProps) {
	if (!session || !conversation) return null;
	return (
		<>
			<Markers key={`markers/${session}/${conversation}`} session={session} conversation={conversation} />
			<Queued key={`${session}/${conversation}`} session={session} conversation={conversation} />
		</>
	);
}

function Queued(params: { session: SessionId; conversation: ConversationKey }) {
	const me = useMe();
	const feed = useHeld(AgentConversation, params, VIEW);
	if (me?.kind !== "person" || feed.kind !== "ready" || !feed.held.can.send || !feed.held.can.stop) return null;
	// Reuse the transcript's live replica. No polling, text extraction or message replay.
	const view = feed.held.data.view as View | null | undefined;
	return view ? <Controls params={params} person={me.person} view={view} /> : null;
}

type Params = { session: SessionId; conversation: ConversationKey };
function Controls({ params, person, view }: { params: Params; person: PersonId; view: View }) {
	const live = view.docs["pi.live"];
	const task = target(live?.run, live?.runFailure);
	const inbox = view.docs["pi.inbox"]?.items ?? [];
	const item = inbox.findLast((row) => mine(row, person));
	const { anchor, chatWarning, plan } = useTiming(item, live?.run && task);
	return (
		<>
			<template ref={anchor} className={markerStyles.anchor} />
			{chatWarning && <output className={styles.notice}>Désactive le mode chat pour envoyer à Pi.</output>}
			{task && item && live ? (
				<Force
					key={`${task}/${item.id}`}
					params={params}
					task={task}
					item={item.id}
					queue={queueIds(inbox)}
					other={inbox.some((row) => row.mode !== "write" && !mine(row, person))}
					calls={protectedCalls(live)}
					plan={plan}
				/>
			) : null}
		</>
	);
}

function Force({
	params,
	task,
	item,
	queue,
	other,
	calls,
	plan,
}: {
	params: Params;
	task: number;
	item: number;
	queue: number[];
	other: boolean;
	calls: ReturnType<typeof protectedCalls>;
	plan: Plan | undefined;
}) {
	const remote = useHeld(Steering, params, NO_READ);
	const access = remote.kind === "ready" ? remote.held.can.stop : undefined;
	const action = useAction(access);
	const fallback = useRef<HTMLSpanElement>(null);
	const [toolbar, setToolbar] = useState<Element | null>(null);
	const enabled = !!access;
	useLayoutEffect(() => {
		// Pi 1.10 has no queued-action slot. Only use the matching row in this composer's own session.
		if (!enabled) {
			setToolbar(null);
			return;
		}
		const root = fallback.current?.closest("[data-attach-drop]");
		if (!root) return;
		const selector = `[data-transcript="${CSS.escape(params.conversation)}"] [data-row-key="q:${item}"] [data-transcript-actions]`;
		let current: Element | null = null;
		const update = () => {
			if (current && root.contains(current)) return;
			const bar = root.querySelector(selector);
			current = bar?.querySelector('[data-transcript-action="cancel"]') ? bar : null;
			setToolbar(current);
		};
		update();
		// The live row can mount after the inbox update or be replaced during a layout change.
		const observer = new MutationObserver(update);
		observer.observe(root, { subtree: true, childList: true });
		return () => observer.disconnect();
	}, [enabled, params.conversation, item]);
	const [asking, setAsking] = useState<string>();
	const [notice, setNotice] = useState("");
	const handled = useRef(false);
	const signature = JSON.stringify([queue, calls]);
	const sensitive = calls.length > 0 || other;
	const amount = queue.length > 1 ? `Forcer les ${queue.length} messages` : "Forcer maintenant";
	const names = [...new Set(calls.map((c) => c.name))].join(", ");
	const warning = [
		calls.length ? `Outil en cours : ${names}. Les effets déjà produits ne seront pas annulés.` : "",
		other ? "La file contient aussi un suivi ou un message d’un autre participant." : "",
	]
		.filter(Boolean)
		.join(" ");
	async function start(confirmed: boolean) {
		if (!access || action.pending || (sensitive && !confirmed)) return;
		setNotice("");
		const result = await action.run((ctx) =>
			access.force({ item, task, queue, confirmed: confirmed ? calls.map((c) => c.key) : [] }, ctx),
		);
		if (result.kind === "done" && result.value === "changed")
			setNotice("La file ou l’outil a changé. Vérifie avant de réessayer.");
	}
	function press() {
		handled.current = true;
		if (sensitive) setAsking(signature);
		else void start(false);
	}
	const fire = useEffectEvent(() => {
		if (handled.current || !plan || !access || action.pending) return;
		handled.current = true;
		const root = (toolbar ?? fallback.current)?.closest("[data-attach-drop]");
		if (document.hidden || !root?.getClientRects().length) return;
		if (sensitive && !plan.shortcut) {
			setNotice("Forçage automatique suspendu. Clique sur l’éclair pour confirmer.");
			return;
		}
		press();
	});
	useEffect(() => {
		if (!enabled || !plan || handled.current) return;
		const timer = setTimeout(fire, Math.max(0, plan.due - Date.now()));
		return () => clearTimeout(timer);
	}, [enabled, plan]);
	if (remote.kind === "failed") return <span role="alert">{remote.error}</span>;
	if (!access) return null;
	const label = action.pending ? "Interruption…" : amount;
	const hint = sensitive ? warning : "Interrompre la réponse et reprendre avec les messages en attente";
	const icon = action.pending ? <span className={styles.spinner} aria-hidden="true" /> : <BoltIcon />;
	return (
		<>
			{toolbar ? (
				createPortal(
					<IconButton
						type="button"
						data-force-steering=""
						aria-label={label}
						aria-busy={action.pending}
						title={label}
						aria-description={hint}
						disabled={action.pending}
						onClick={press}
						className={queue.length > 1 ? `${styles.force} ${styles.grouped}` : styles.force}
					>
						{icon}
						{queue.length > 1 && (
							<span data-force-count="" aria-hidden="true" className={styles.count}>
								{queue.length}
							</span>
						)}
					</IconButton>,
					toolbar,
				)
			) : (
				<span ref={fallback}>
					<Button
						type="button"
						data-force-steering=""
						iconStart={icon}
						hierarchy="secondary"
						title={hint}
						aria-description={hint}
						disabled={action.pending}
						onClick={press}
					>
						{label}
					</Button>
				</span>
			)}
			{asking === signature && sensitive && (
				<ConfirmSheet
					data={{ "data-steering-confirm": "" }}
					title="Interrompre la tâche en cours ?"
					text={warning}
					act={amount}
					onClose={() => setAsking(undefined)}
					onConfirm={() => start(true)}
				/>
			)}
			{notice && (
				<output className={styles.notice} data-steering-notice="">
					{notice}
				</output>
			)}
			{action.error && <span role="alert">{action.error}</span>}
		</>
	);
}
