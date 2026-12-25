import { RequestInbox, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	AddIcon,
	ChevronRightIcon,
	ErrorLine,
	homePath,
	InboxIcon,
	PageConnection,
	type PagedHold,
	PiMark,
	plugin,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMessages,
	useRegistry,
	useSelection,
	useTargetNames,
} from "@earendil-works/pi-roam/v1/web";
import { SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { elapsed, groups, type Session } from "./activity.ts";
import styles from "./home.module.css";
import { messages } from "./messages.ts";
import { FollowUp, Recent, Working } from "./own.ts";
import { Sidebar } from "./sidebar.tsx";

const NextActions = plugin("satochiche.followup").component<{ surface: "home" | "inbox" }>("list");

type List = PagedHold<Session>;

// The inbox is personal. Its revision invalidates the count; stale replies must not erase a newer request.
function useInboxCount(connected: boolean) {
	const hold = useHeld(RequestInbox, {}, ["revision"]);
	const inbox = hold.kind === "ready" ? hold.held : undefined;
	const revision = inbox?.data.revision;
	const { overlap } = useAction(inbox);
	const visit = useMemo(() => ({ inbox, revision, connected }), [inbox, revision, connected]);
	const [read, setRead] = useState<{ visit: object; count: number | "unavailable" }>();
	useEffect(() => {
		if (!visit.inbox || !visit.connected) return;
		let current = true;
		const { inbox } = visit;
		void overlap((ctx) => inbox.plain.count({}, ctx)).then((result) => {
			if (current) setRead({ visit, count: result.kind === "done" ? result.value : "unavailable" });
		});
		return () => {
			current = false;
		};
	}, [visit, overlap]);
	if (hold.kind === "failed" || hold.kind === "unavailable") return "unavailable";
	return read?.visit === visit ? read.count : "loading";
}

const empty: readonly Session[] = [];
function entries(list: List) {
	return list.kind === "ready" ? list.rows : empty;
}

function more(list: List) {
	return list.kind === "ready" && list.moreAfter;
}

type DashboardProps = {
	pi: WorkspaceId;
	name: string;
	canCreate: boolean;
	onClassic: () => void;
};

export function Dashboard({ pi, name, canCreate, onClassic }: DashboardProps) {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	const connected = (useRegistry(PageConnection) ?? "connected") === "connected";
	const inbox = useInboxCount(connected);
	const followUp = useSelection(FollowUp, { workspace: pi });
	const working = useSelection(Working, { workspace: pi });
	const recent = useSelection(Recent, { workspace: pi });
	const active = entries(working);
	const [firstRuns, setFirstRuns] = useState<ReadonlySet<WorkspaceId>>(() => new Set());
	useEffect(() => {
		const started = active.filter((row) => row.summary?.answeredAt === 0 && !firstRuns.has(row.row));
		if (started.length) setFirstRuns(new Set([...firstRuns, ...started.map((row) => row.row)]));
	}, [active, firstRuns]);
	const { pending, earlier } = groups(entries(followUp), active, entries(recent), firstRuns);
	const requests = typeof inbox === "number" ? inbox : 0;
	const waiting = pending.length + requests;
	const problem = !connected
		? "offline"
		: inbox === "unavailable" ||
				[followUp, working].some((list) => list.kind === "failed" || list.kind === "unavailable")
			? "unavailable"
			: inbox === "loading" || followUp.kind === "loading" || working.kind === "loading"
				? "loading"
				: null;
	const coding = href(homePath([], CodingApp));
	const inboxPath = href(homePath(["~inbox"], CodingApp));
	return (
		<div className={styles.board} data-session-home="">
			<header className={styles.welcome}>
				<div>
					<h1>{t("greeting", name, new Date().getHours())}</h1>
					<p aria-live="polite" aria-atomic="true">
						{problem
							? t(problem)
							: [
									t("waiting", waiting, more(followUp)),
									active.length ? t("working", active.length, more(working)) : null,
								]
									.filter(Boolean)
									.join(" ")}
					</p>
				</div>
				<a
					className={styles.start}
					data-home-start=""
					href={canCreate ? href(homePath(["~new", pi], CodingApp)) : coding}
				>
					{canCreate && <AddIcon />}
					{canCreate ? t("start") : t("coding")}
				</a>
			</header>
			<div className={styles.activity}>
				<section className={styles.focus} data-home-priority="">
					{waiting > 0 || more(followUp) ? (
						<SessionList pi={pi} label={t("pending")} rows={pending} list={followUp} kind="pending">
							{requests > 0 && (
								<a className={styles.row} href={inboxPath} data-home-inbox="">
									<InboxIcon />
									<span className={styles.name}>{t("requests", requests)}</span>
									<ChevronRightIcon />
								</a>
							)}
						</SessionList>
					) : (
						<div className={styles.empty} data-home-empty="" data-home-settled={problem ? undefined : ""}>
							<PiMark size={52} />
							{problem ? (
								problem !== "loading" && (
									<a className={styles.textLink} href={inbox === "unavailable" ? inboxPath : coding}>
										{inbox === "unavailable" ? t("inbox") : t("coding")}
									</a>
								)
							) : (
								<>
									<h2>{t("caughtUp")}</h2>
									<p>{t("next")}</p>
								</>
							)}
						</div>
					)}
				</section>
				<NextActions surface="home" />
				{active.length > 0 && (
					<SessionList pi={pi} label={t("active")} rows={active} list={working} kind="working" />
				)}
				<SessionList pi={pi} label={t("earlier")} rows={earlier} list={recent} kind="earlier" />
			</div>
			<Sidebar pi={pi} onClassic={onClassic} />
		</div>
	);
}

function LastMessage({ row }: { row: Session }) {
	const title = new Date(row.touchedAt).toLocaleString();
	const [now, setNow] = useState(Date.now);
	const live = row.attention === "working" && now - row.touchedAt < 3600000;
	useEffect(() => {
		if (!live) return;
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [live]);
	return live ? (
		<span className={styles.time} title={title}>
			{elapsed((now - row.touchedAt) / 1000)}
		</span>
	) : (
		<TimeAgo at={row.touchedAt} className={styles.time} title={title} />
	);
}

const statusKey = { working: "inProgress", "needs-you": "needsYou", failed: "failed", none: "unread" } as const;
const preview = 3;
function SessionList({
	pi,
	label,
	rows,
	list,
	kind,
	children,
}: {
	pi: WorkspaceId;
	label: string;
	rows: readonly Session[];
	list: List;
	kind: "pending" | "working" | "earlier";
	children?: ReactNode;
}) {
	const [expanded, setExpanded] = useState(false);
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const visible = expanded ? rows : rows.slice(0, preview);
	const parents = useTargetNames({ workspaces: visible.map((row) => row.parent).filter((id) => id !== pi) });
	const extra = rows.length > preview || more(list);
	return (
		<section data-home-list={kind}>
			<div className={styles.heading}>
				<h2>{label}</h2>
				{extra && (
					<button
						className={styles.textLink}
						type="button"
						aria-expanded={expanded}
						onClick={() => {
							if (!expanded && rows.length <= preview && list.kind === "ready" && list.moreAfter)
								void action.run(list.more);
							setExpanded(!expanded);
						}}
					>
						{expanded ? t("fewer") : kind === "earlier" ? t("all") : t("more")}
					</button>
				)}
			</div>
			{children}
			{visible.map((row) => {
				const project = row.parent === pi ? t("noProject") : parents.workspaces.get(row.parent)?.name;
				const status = statusKey[row.attention];
				const detail = kind === "earlier" ? project : [project, t(status)].filter(Boolean).join(" · ");
				return (
					<a
						className={styles.row}
						href={links.href({ kind: "workspace", workspace: row.row }, { kind: "app", app: CodingApp })}
						key={row.row}
						data-home-session={row.row}
					>
						{kind === "working" && <WorkingMark working />}
						{kind === "pending" && <SessionMark status={status === "failed" ? "failed" : "unread"} />}
						<span className={kind === "earlier" ? styles.past : styles.current}>
							<span className={styles.name} title={row.name}>
								{row.name}
							</span>
							{detail && (
								<span className={styles.detail} title={detail}>
									{detail}
								</span>
							)}
						</span>
						<LastMessage row={row} />
					</a>
				);
			})}
			{list.kind !== "ready" ? (
				<p className={styles.note}>{list.kind === "loading" ? t("loading") : t("unavailable")}</p>
			) : (
				<>
					{!rows.length && !list.moreAfter && kind === "earlier" && (
						<p className={styles.note}>{t("pastEmpty")}</p>
					)}
					{expanded && list.moreAfter && (
						<button
							className={styles.load}
							type="button"
							disabled={action.pending}
							onClick={() => action.run(list.more)}
						>
							{t("more")}
						</button>
					)}
					<ErrorLine text={action.error} />
				</>
			)}
		</section>
	);
}
