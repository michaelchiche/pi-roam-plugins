import { Button, Composer } from "@earendil-works/elanor-react";
import { checkValue, defineFacet, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import {
	createPortal,
	pageHold,
	useAction,
	useHeld,
	useKeyMatch,
	useLinks,
	useMe,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import {
	type ComposerButtonProps,
	composerPart,
	type TextSourceProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import s from "./commands.module.css";
import { command, delay, type Reminder, Reminders, update } from "./later.ts";
import { messages } from "./messages.ts";
import { commands } from "./plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, {
		slot: "suggestions",
		part: commands.id("later"),
		trigger: { character: "/", position: "start" },
		completes: { kind: "text", title: messages.message("group"), source: Source },
	});
	composerPart(self, { slot: "below", part: commands.id("send"), component: Command });
	pageHold(self, Personal);
});
function Source({ query, where, report }: TextSourceProps) {
	const { t } = useMessages(messages);
	const hint = t("hint");
	useEffect(() => {
		const score = rankLabel(query, "later");
		report({
			query,
			items: where.session && score > 0 ? [{ key: "later", label: "later", insert: "/later ", hint, score }] : [],
			done: true,
		});
	}, [query, where.session, report, hint]);
	return null;
}
function useReminders() {
	const hold = useHeld(MyPreferences, { key: Reminders.name }, ["current"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const current = held?.data.current;
	const action = useAction(held);
	const list =
		current?.version === Reminders.version && !checkValue(Reminders.schema, current.value)
			? (current.value as Reminder[])
			: undefined;
	async function save(session: WorkspaceId, at: number) {
		if (!held || !list || action.pending) return "error";
		const value = update(list, session, at);
		if (!value) return "full";
		const result = await action.run((ctx) => held.plain.set({ version: Reminders.version, value }, ctx));
		return result.kind === "done" ? "ok" : "error";
	}
	return { list, save, pending: action.pending };
}
function Command({ where: { session } }: ComposerButtonProps) {
	const draft = Composer.useValue(command);
	return session ? <Local key={session} session={session} draft={draft} /> : null;
}
const send = { id: "pi.transcript.send", title: messages.message("group") };
function Local({ session, draft }: { session: WorkspaceId; draft: string | undefined }) {
	const { t, locale } = useMessages(messages);
	const isSend = useKeyMatch(send);
	const { save, pending } = useReminders();
	const locked = useRef(false);
	const mounted = useRef(false);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const actions = Composer.useActions();
	const anchor = useRef<HTMLOutputElement>(null);
	const [notice, show] = useState("");
	const format = (at: number) =>
		new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(at);
	useEffect(() => {
		if (!notice) return;
		const id = setTimeout(() => show(""), 5000);
		return () => clearTimeout(id);
	}, [notice]);
	useEffect(() => {
		if (draft !== undefined) show("");
	}, [draft]);
	useLayoutEffect(() => {
		if (draft === undefined) return;
		// Pi's below slot is adjacent to its own panel. Only catch the normal send gesture
		// for a single typed command in this editor; never submit on timer or suggestion pick.
		const panel = anchor.current?.closest("[data-composer-below]")?.previousElementSibling;
		if (!(panel instanceof HTMLElement) || !panel.matches("[data-composer]")) return;
		function run(event: Event) {
			const text = command(actions.getValue());
			if (text === undefined || event.defaultPrevented) return;
			event.preventDefault();
			event.stopPropagation();
			if (!event.isTrusted || locked.current || !panel?.querySelector("[data-composer-send]:enabled")) return;
			if (panel.querySelector('[data-composer-chat-mode="on"]')) {
				show(t("direct"));
				return;
			}
			const ms = delay(text);
			if (ms === undefined) {
				show(t("usage"));
				return;
			}
			const at = ms === 0 ? 0 : Date.now() + ms;
			locked.current = true;
			void save(session, at).then((result) => {
				locked.current = false;
				if (!mounted.current) return;
				if (result !== "ok") {
					show(t(result));
					return;
				}
				if (command(actions.getValue()) === text) {
					actions.insert("", { at: { start: 0, end: text.length } });
					actions.clearHistory();
				}
				show(at ? t("saved", format(at)) : t("removed"));
			});
		}
		function key(event: KeyboardEvent) {
			if (
				event.isComposing ||
				!(event.target instanceof Element) ||
				!event.target.closest("[data-message]") ||
				!isSend(event) ||
				window.matchMedia("(pointer: coarse)").matches
			)
				return;
			if (event.repeat) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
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
	});
	if (draft === undefined && !notice && !pending) return null;
	const ms = draft === undefined ? undefined : delay(draft);
	const preview = ms === undefined ? t("usage") : ms === 0 ? t("remove") : t("preview", format(Date.now() + ms));
	return (
		<output ref={anchor} data-later-command="" className={s.note}>
			{pending ? t("saving") : notice || preview}
		</output>
	);
}
function Personal() {
	const me = useMe();
	return me?.kind === "person" ? <Schedule key={me.person} /> : null;
}
function Schedule() {
	const { list, save, pending } = useReminders();
	const [now, tick] = useState(Date.now);
	const next = list?.[0];
	const at = next?.at;
	useEffect(() => {
		if (!at || at <= now) return;
		const refresh = () => tick(Date.now());
		const timer = setTimeout(refresh, Math.min(2147483647, Math.max(1, at - Date.now())));
		document.addEventListener("visibilitychange", refresh);
		window.addEventListener("focus", refresh);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("focus", refresh);
		};
	}, [at, now]);
	if (!next || at === undefined || at > now) return null;
	return (
		<Due
			key={`${next.session}:${at}`}
			session={next.session}
			pending={pending}
			remove={() => save(next.session, 0)}
		/>
	);
}
function Due({ session, pending, remove }: { session: WorkspaceId; pending: boolean; remove: () => Promise<string> }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const [failed, setFailed] = useState(false);
	const place = useWorkspace(session, ["info"]);
	const info = place.kind === "ready" ? place.held.data.info : undefined;
	async function clear(open: boolean) {
		if ((await remove()) !== "ok") {
			setFailed(true);
			return;
		}
		if (open) links.open({ kind: "workspace", workspace: session }, { kind: "app", app: CodingApp });
	}
	return createPortal(
		<aside className={s.reminder} data-later-due="" aria-label={t("due")}>
			<span>{t("due")}</span>
			<strong aria-live="polite">{info?.present ? info.name : t("unavailable")}</strong>
			{failed && <p role="alert">{t("error")}</p>}
			<div>
				<Button type="button" hierarchy="tertiary" disabled={pending} onClick={() => clear(false)}>
					{t("dismiss")}
				</Button>
				{info?.present && (
					<Button
						type="button"
						hierarchy="secondary"
						data-later-open=""
						disabled={pending}
						onClick={() => clear(true)}
					>
						{t("open")}
					</Button>
				)}
			</div>
		</aside>,
		document.body,
	);
}
