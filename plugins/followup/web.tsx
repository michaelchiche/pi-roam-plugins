import { defineFacet, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	Components,
	componentOf,
	plugin,
	TaskAltIcon,
	useLinks,
	useMe,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { type SessionPartProps, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useEffect, useRef, useState } from "react";
import s from "./followup.module.css";
import { messages } from "./messages.ts";
import { followupPlugin } from "./plugin.ts";
import { adopt, type Change, limit, type Note, prefix, pulse, read, type Seed, tomorrow, write } from "./store.ts";

const api = plugin(followupPlugin.name);
type Slots = { list: ReactNode; editor: ReactNode; count: number };
type ProjectProps = {
	project: WorkspaceId;
	session?: WorkspaceId | undefined;
	importNotes?: (accept: (rows: readonly Seed[]) => readonly Seed[]) => void;
	children: (slots: Slots) => ReactNode;
};
type EmbedProps = { surface: "home" | "inbox" };
const Embed = api.component<EmbedProps>("list");
const Project = api.component<ProjectProps>("project");
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(Embed, Embedded), componentOf(Project, ProjectView)]);
	self.contribute(SessionParts, [
		sidePart({
			token: api.sidePart<undefined>("panel"),
			title: messages.message("title"),
			icon: TaskAltIcon,
			opens: "menu",
			component: Panel,
			keepMounted: true,
		}),
	]);
});
function Panel({ session }: SessionPartProps) {
	const place = useWorkspace(session, ["info"]);
	const project = place.kind === "ready" ? place.held.data.info.parent : undefined;
	return (
		<div className={s.panel}>
			<Personal>
				{(state) => (
					<>
						{project && <Editor key={session} state={state} project={project} session={session} />}
						<List state={state} />
					</>
				)}
			</Personal>
		</div>
	);
}
function Embedded({ surface }: EmbedProps) {
	return <Personal>{(state) => <List state={state} surface={surface} />}</Personal>;
}
function ProjectView({ children, project, session, importNotes }: ProjectProps) {
	return (
		<Personal project={project} importNotes={importNotes}>
			{(state) =>
				children({
					count: state.due.length,
					editor: session ? <Editor key={session} session={session} project={project} state={state} /> : null,
					list: <List state={state} />,
				})
			}
		</Personal>
	);
}

type Props = {
	project?: WorkspaceId;
	importNotes?: ProjectProps["importNotes"];
	children: (state: State) => ReactNode;
};
function Personal(props: Props) {
	const me = useMe();
	if (me?.kind !== "person") return null;
	return <Account key={`${me.person}:${props.project ?? ""}`} scope={prefix(me.person)} {...props} />;
}
function snapshot(scope: string) {
	try {
		return read(window.localStorage, scope);
	} catch {
		return { notes: [], damaged: true };
	}
}
function useNotes(scope: string, project: WorkspaceId | undefined, importNotes: Props["importNotes"]) {
	const [data, set] = useState(() => snapshot(scope));
	const [now, tick] = useState(Date.now);
	const [last, remember] = useState<Note>();
	const [problem, report] = useState<"storage" | "conflict">();
	const [partial, mark] = useState(false);
	useEffect(() => {
		function refresh() {
			set(snapshot(scope));
			tick(Date.now());
		}
		function sync(e: StorageEvent) {
			if (!e.key || e.key.startsWith(scope)) refresh();
		}
		window.addEventListener("storage", sync);
		window.addEventListener(pulse, refresh);
		window.addEventListener("focus", refresh);
		refresh();
		return () => {
			window.removeEventListener("storage", sync);
			window.removeEventListener(pulse, refresh);
			window.removeEventListener("focus", refresh);
		};
	}, [scope]);
	useEffect(() => {
		if (!project || !importNotes) return;
		let failed = false;
		try {
			importNotes((rows) => {
				const accepted = adopt(window.localStorage, scope, project, rows);
				failed = accepted.length !== rows.length;
				if (accepted.length) window.dispatchEvent(new Event(pulse));
				return accepted;
			});
		} catch {
			failed = true;
		}
		mark(failed);
	}, [scope, project, importNotes]);
	const all = project ? data.notes.filter((note) => note.project === project) : data.notes;
	const due = all.filter((note) => note.wake <= now);
	const later = all.filter((note) => note.wake > now).sort((a, b) => a.wake - b.wake);
	const wake = later[0]?.wake;
	useEffect(() => {
		if (!wake) return;
		const timer = window.setTimeout(
			() => tick(Date.now()),
			Math.max(1, Math.min(wake - Math.max(now, Date.now()), 86400000)),
		);
		return () => window.clearTimeout(timer);
	}, [wake, now]);
	const change: Change = (old, next) => {
		try {
			const result = write(window.localStorage, scope, old, next);
			if (result === "saved") remember(next ? undefined : old);
			report(result === "saved" ? undefined : result);
			window.dispatchEvent(new Event(pulse));
			return result;
		} catch {
			report("storage");
			return "storage";
		}
	};
	return {
		due,
		later,
		all,
		change,
		last: last && !all.some((item) => item.session === last.session) ? last : undefined,
		warning: data.damaged ? ("storage" as const) : (problem ?? (partial ? ("transfer" as const) : undefined)),
	};
}
type State = ReturnType<typeof useNotes>;
function Account({ scope, project, importNotes, children }: Props & { scope: string }) {
	return children(useNotes(scope, project, importNotes));
}
function Editor({ state, session, project }: { state: State; session: WorkspaceId; project: WorkspaceId }) {
	const { t } = useMessages(messages);
	const note = state.all.find((item) => item.session === session);
	const [draft, edit] = useState<{ value: string; original: Note | undefined }>();
	const input = useRef<HTMLInputElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const editing = !!draft;
	useEffect(() => {
		if (editing) input.current?.focus();
	}, [editing]);
	function close() {
		edit(undefined);
		button.current?.focus();
	}
	return (
		<div className={s.root} data-followup-editor="">
			<button
				className={s.trigger}
				type="button"
				ref={button}
				aria-expanded={editing}
				onClick={() => (draft ? close() : edit({ value: note?.text ?? "", original: note }))}
			>
				{note ? `${t("list")} : ${note.text}` : t("add")}
			</button>
			{draft && (
				<form
					className={s.form}
					onSubmit={(event) => {
						event.preventDefault();
						const text = draft.value.trim();
						if (
							text &&
							state.change(draft.original, {
								project,
								session,
								text,
								updated: Date.now(),
								wake: draft.original?.wake ?? 0,
							}) === "saved"
						)
							close();
					}}
				>
					<label>
						{t("next")}
						<input
							ref={input}
							value={draft.value}
							maxLength={limit}
							placeholder={t("example")}
							onChange={(event) => edit({ ...draft, value: event.currentTarget.value })}
						/>
					</label>
					<small>{t("hint")}</small>
					<div className={s.tools}>
						<button type="submit" disabled={!draft.value.trim()}>
							{t("save")}
						</button>
						<button type="button" onClick={close}>
							{t("cancel")}
						</button>
					</div>
				</form>
			)}
			{state.warning && <p role="alert">{t(state.warning)}</p>}
		</div>
	);
}
function List({ state, surface }: { state: State; surface?: EmbedProps["surface"] }) {
	const { t } = useMessages(messages);
	const { due, later, change, last, warning } = state;
	const [size, show] = useState(3);
	if (surface && !due.length && !later.length && !last && !warning) return null;
	return (
		<section className={s.root} data-followup-list={surface ?? "all"} aria-label={t("actions")}>
			<h2>
				{t("list")} ({due.length})
			</h2>
			{warning && <p role="alert">{t(warning)}</p>}
			{due.slice(0, size).map((note) => (
				<Row key={note.session} note={note} change={change} />
			))}
			{due.length > size && (
				<button type="button" onClick={() => show((n) => n + 10)}>
					{t("more")}
				</button>
			)}
			{!due.length && !later.length && !last && !warning && <p>{t("empty")}</p>}
			{later.length > 0 && <Deferred notes={later} change={change} />}
			{last && (
				<div className={s.tools}>
					<output>
						{t("closed")} : {last.text}
					</output>
					<button type="button" onClick={() => change(undefined, last)}>
						{t("undo")}
					</button>
				</div>
			)}
		</section>
	);
}
function Deferred({ notes, change }: { notes: Note[]; change: Change }) {
	const { t } = useMessages(messages);
	const [open, set] = useState(false);
	return (
		<details onToggle={(e) => set(e.currentTarget.open)}>
			<summary>
				{t("postponed")} ({notes.length})
			</summary>
			{open && notes.map((note) => <Row key={note.session} note={note} change={change} deferred />)}
		</details>
	);
}
function Row({ note, change, deferred = false }: { note: Note; change: Change; deferred?: boolean }) {
	const { t, locale } = useMessages(messages);
	const links = useLinks();
	const place = useWorkspace(note.session, ["info"]);
	const info = place.kind === "ready" ? place.held.data.info : undefined;
	const available = info?.present && info.parent === note.project;
	const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
	return (
		<div className={s.row} data-followup-item="">
			<div>
				<strong>{note.text}</strong>
				<small>
					{available ? info.name : place.kind === "loading" ? t("loading") : t("unavailable")} ·{" "}
					{deferred ? `${t("wake")} ${date.format(note.wake)}` : date.format(note.updated)}
				</small>
			</div>
			<div className={s.tools}>
				{available && (
					<a
						aria-label={`${t("resume")} : ${note.text}`}
						href={links.href({ kind: "workspace", workspace: note.session }, { kind: "app", app: CodingApp })}
					>
						{t("resume")}
					</a>
				)}
				<button
					type="button"
					title={deferred ? t("now") : t("snooze")}
					aria-label={`${deferred ? t("now") : t("snooze")} : ${note.text}`}
					onClick={() => {
						const updated = Date.now();
						change(note, { ...note, updated, wake: deferred ? 0 : tomorrow(updated) });
					}}
				>
					{deferred ? t("now") : t("later")}
				</button>
				<button type="button" aria-label={`${t("done")} : ${note.text}`} onClick={() => change(note, undefined)}>
					{t("done")}
				</button>
			</div>
		</div>
	);
}
