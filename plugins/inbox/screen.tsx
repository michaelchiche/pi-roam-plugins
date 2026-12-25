import { IconButton } from "@earendil-works/elanor-react";
import { type EpochMs, NO_TIME, type RequestId, type RequestView } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	ArrowBackIcon,
	CloseIcon,
	ExpandLessIcon,
	ExpandMoreIcon,
	FolderOpenIcon,
	InboxIcon,
	plugin,
	RequestSheet,
	SearchIcon,
	useKeyMatch,
	useLinks,
	useMe,
	useMessages,
	useRequest,
	useSheet,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import { TranscriptEntryLink } from "@earendil-works/pi-roam/v1/web/transcript";
import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react";
import s from "./inbox.module.css";
import { messages } from "./messages.ts";
import {
	destination,
	type Group,
	groups,
	isReport,
	matches,
	reconcile,
	reportInfo,
	type Selection,
	source,
	type Tab,
} from "./model.ts";
import { keys, MessageList, Shortcuts, useChoiceKeys, useInboxKeys } from "./shortcuts.tsx";
import { useFeed } from "./use-feed.ts";

const NextActions = plugin("satochiche.followup").component<{ surface: "home" | "inbox" }>("list");

export function InboxScreen() {
	const me = useMe();
	const { t } = useMessages(messages);
	if (!me) return <output>{t("loading")}</output>;
	return me.kind === "person" ? <Screen key={me.person} /> : <p>{t("unavailable")}</p>;
}

// Account for the resizable Coding rail, not only the window width.
function useSplit(ref: RefObject<HTMLDivElement | null>) {
	const [split, set] = useState<boolean>();
	useLayoutEffect(() => {
		const node = ref.current;
		if (!node) return;
		const measure = () =>
			set(node.clientWidth >= 44 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize));
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(node);
		return () => observer.disconnect();
	}, [ref]);
	return split;
}

const fallback = messages.in(undefined);
const waiting: Group[] = ["decide", "readGroup"];
const history: Group[] = ["history"];
function Screen() {
	const { t, locale } = useMessages(messages);
	const root = useRef<HTMLDivElement>(null);
	const split = useSplit(root);
	const sheet = useSheet();
	const [tab, setTab] = useState<Tab>("waiting");
	const [query, setQuery] = useState("");
	const [origin, setOrigin] = useState("");
	const [tools, setTools] = useState(false);
	const search = useRef<HTMLInputElement>(null);
	const filters = useRef<HTMLDivElement>(null);
	const feed = useFeed(tab);
	const rows = feed.items?.rows;
	const names = useMemo(
		() => new Map(rows?.map((row) => [row.request, source(row, t("global"), t("report"))])),
		[rows, t],
	);
	// Keep the source filter stable if the person switches languages while reading.
	const sourceKeys = useMemo(
		() => new Map(rows?.map((row) => [row.request, source(row, fallback("global"), fallback("report"))])),
		[rows],
	);
	const sources = useMemo(() => {
		const labels = new Map<string, string>();
		for (const [id, key] of sourceKeys) labels.set(key, names.get(id) ?? "");
		return Array.from(labels).sort(([, a], [, b]) => a.localeCompare(b, locale ?? "en"));
	}, [names, sourceKeys, locale]);
	const lists = useMemo(
		() =>
			groups(
				rows?.filter((row) => {
					const name = names.get(row.request) ?? "";
					return (!origin || sourceKeys.get(row.request) === origin) && matches(row, name, query);
				}) ?? [],
				tab,
			),
		[rows, tab, names, sourceKeys, query, origin],
	);
	const [selection, setSelection] = useState<Selection>();
	const [initial, setInitial] = useState(true);
	const current = rows
		? reconcile(selection, lists, initial && split === true && tab === "waiting")
		: feed.status === "loading"
			? selection
			: undefined;
	const id = current?.id;
	const state = useRequest(id, { onRefresh: feed.refresh });
	const list = useRef<HTMLDivElement>(null);
	const focus = useRef<HTMLHeadingElement>(null);
	const detail = useRef<HTMLElement>(null);
	const first = useRef(true);
	const returnToSearch = useRef(false);
	useLayoutEffect(() => {
		// A click can leave focus on the rail, outside the new view’s command scope.
		if (document.activeElement?.closest("[data-satochiche-inbox-open]"))
			focus.current?.focus({ preventScroll: true });
	}, []);
	const scroll = useRef(0);
	const restored = useRef<RequestId>(undefined);
	const { close, isOpen } = sheet;
	const browsing = isOpen("message");
	useLayoutEffect(() => {
		if (!rows || split === undefined) return;
		if (initial) setInitial(false);
		if (
			current?.id !== selection?.id ||
			current?.order.some((item, i) => item !== selection?.order[i]) ||
			current?.order.length !== selection?.order.length
		)
			setSelection(current);
		if (!current && browsing) close();
	}, [current, selection, rows, split, initial, browsing, close]);
	useLayoutEffect(() => {
		if (rows && list.current) list.current.scrollTop = scroll.current;
	}, [rows]);
	useLayoutEffect(() => {
		if (!rows) return;
		if (id) {
			if (split) list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
			if (
				(!first.current || !split) &&
				restored.current !== id &&
				!filters.current?.contains(document.activeElement)
			)
				detail.current?.focus({ preventScroll: true });
			restored.current = id;
		} else if (restored.current) {
			const last = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("[data-inbox-row]") ?? []).find(
				(el) => el.dataset.inboxRow === restored.current,
			);
			if (
				!split ||
				document.activeElement === document.body ||
				document.activeElement === focus.current ||
				detail.current?.contains(document.activeElement)
			)
				(last ?? focus.current)?.focus({ preventScroll: true });
			restored.current = undefined;
		}
		first.current = false;
	}, [id, split, rows]);
	const pick = (group: Group, value: RequestId) => {
		if (value === id) {
			detail.current?.focus({ preventScroll: true });
			return;
		}
		setSelection({ group, id: value, order: lists[group].map((row) => row.request) });
		if (!split && !browsing) sheet.open("message", { ended: () => setSelection(undefined) });
	};
	const reset = () => {
		setSelection(undefined);
		scroll.current = 0;
		if (list.current) list.current.scrollTop = 0;
	};
	const switchTab = (next: Tab) => {
		if (next === tab) return;
		if (browsing) close();
		setQuery("");
		setOrigin("");
		setTools(false);
		reset();
		setInitial(true);
		setTab(next);
	};
	const hideTools = () => {
		if (filters.current?.contains(document.activeElement)) focus.current?.focus({ preventScroll: true });
		setTools(false);
		setQuery("");
		setOrigin("");
	};
	const openTools = () => {
		setTools(true);
		requestAnimationFrame(() => search.current?.focus());
	};
	const back = () => {
		if (browsing) close();
		else setSelection(undefined);
	};
	const filtered = !!query.trim() || !!origin;
	const allSections = tab === "waiting" ? waiting : history;
	const sections = filtered ? allSections.filter((group) => lists[group].length > 0) : allSections;
	const noMatch = sections.every((section) => !lists[section].length);
	const exitSearch = useKeyMatch(keys.back);
	useInboxKeys({
		list,
		current,
		ready: !!rows && !noMatch,
		select: setSelection,
		back: tools && (split || !current) ? hideTools : current ? back : undefined,
		search: () => {
			if (!split && current) {
				returnToSearch.current = true;
				back();
			} else openTools();
		},
	});
	useLayoutEffect(() => {
		if (!current && returnToSearch.current) {
			returnToSearch.current = false;
			setTools(true);
			requestAnimationFrame(() => search.current?.focus());
		}
	}, [current]);
	useChoiceKeys(detail, rows && state.canAnswer && state.supported ? state.view : undefined);
	return (
		<div
			ref={root}
			className={s.inbox}
			lang={t("lang")}
			data-satochiche-inbox=""
			data-split={split ? "yes" : "no"}
			data-selected={id ? "yes" : "no"}
		>
			<section aria-label={t("title")} className={s.column}>
				<div className={s.heading}>
					<h1 tabIndex={-1} ref={focus}>
						{t("title")}
					</h1>
					<Shortcuts />
					<IconButton
						hierarchy="tertiary"
						aria-label={t("search")}
						title={t("search")}
						aria-pressed={tools}
						onClick={tools ? hideTools : openTools}
					>
						<SearchIcon />
					</IconButton>
					<IconButton
						hierarchy="tertiary"
						aria-label={t("filter")}
						title={t("filter")}
						aria-pressed={!!origin}
						onClick={() => {
							setTools(true);
							requestAnimationFrame(() => root.current?.querySelector("select")?.focus());
						}}
					>
						<FolderOpenIcon />
					</IconButton>
				</div>
				<div className={s.tabs}>
					{(["waiting", "history"] as const).map((item) => (
						<button
							type="button"
							data-inbox-tab={item}
							key={item}
							aria-pressed={item === tab}
							onClick={() => switchTab(item)}
						>
							{t(item)}
						</button>
					))}
				</div>
				{tools && (
					<div className={s.filters} ref={filters}>
						<div>
							<input
								type="search"
								onKeyDown={(event) => {
									// Even a printable remap of Back must remain text here.
									if (
										event.key === "Escape" &&
										!event.nativeEvent.isComposing &&
										exitSearch(event.nativeEvent)
									) {
										event.preventDefault();
										hideTools();
									}
								}}
								value={query}
								ref={search}
								onChange={(e) => setQuery(e.currentTarget.value)}
								placeholder={t("search")}
								aria-label={t("search")}
							/>
							<IconButton hierarchy="tertiary" aria-label={t("clear")} onClick={hideTools}>
								<CloseIcon />
							</IconButton>
						</div>
						<select aria-label={t("filter")} value={origin} onChange={(e) => setOrigin(e.currentTarget.value)}>
							<option value="">{t("all")}</option>
							{origin && !sources.some(([key]) => key === origin) && (
								<option value={origin} disabled>
									{t("sourceGone")}
								</option>
							)}
							{sources.map(([key, name]) => (
								<option key={key} value={key}>
									{name}
								</option>
							))}
						</select>
					</div>
				)}
				<div
					className={s.scroll}
					ref={list}
					onScroll={(e) => {
						if (rows) scroll.current = e.currentTarget.scrollTop;
					}}
				>
					{tab === "waiting" && !filtered && <NextActions surface="inbox" />}
					{feed.status !== "ready" ? (
						<div className={s.notice}>
							<output>{t(feed.status)}</output>
							{feed.status === "error" && (
								<button type="button" onClick={feed.retry}>
									{t("retry")}
								</button>
							)}
						</div>
					) : filtered && noMatch ? (
						<p className={s.notice} aria-live="polite">
							{t("noResult")}
						</p>
					) : (
						sections.map((group) => (
							<section key={group} className={s.group} data-inbox-group={group}>
								{group !== "history" && (
									<h2>
										{t(group)} <span className={s.badge}>{lists[group].length}</span>
									</h2>
								)}
								{lists[group].length === 0 ? (
									<p className={s.empty}>
										{t(group === "history" ? "noHistory" : group === "decide" ? "empty" : "noReport")}
									</p>
								) : (
									<MessageList>
										{lists[group].map((row) => (
											<li key={row.request}>
												<Message
													row={row}
													name={names.get(row.request) ?? ""}
													selected={id === row.request}
													onOpen={() => pick(group, row.request)}
													state={state}
												/>
											</li>
										))}
									</MessageList>
								)}
							</section>
						))
					)}
					{feed.items?.next && (
						<button type="button" className={s.more} disabled={feed.moreState === "loading"} onClick={feed.more}>
							{t(feed.moreState === "failed" ? "retry" : feed.moreState === "loading" ? "loading" : "more")}
						</button>
					)}
				</div>
			</section>
			<article className={s.detail} ref={detail} aria-label={t("detail")} tabIndex={-1} data-inbox-detail={id}>
				{current ? (
					<Detail
						key={current.id}
						state={state}
						selection={current}
						select={rows ? (value) => pick(current.group, value) : undefined}
						back={back}
					/>
				) : (
					<p className={s.placeholder} aria-live="polite">
						{!rows || (noMatch && (filtered || tab === "history"))
							? null
							: t(
									noMatch
										? "caughtUp"
										: lists.readGroup.length && !lists.decide.length
											? "chooseReport"
											: "choose",
								)}
					</p>
				)}
			</article>
		</div>
	);
}

// Absolute, local timestamps: the exact time also remains available to assistive technology.
function Stamp({ at }: { at: EpochMs }) {
	const { t } = useMessages(messages);
	if (at === NO_TIME) return null;
	const date = new Date(at);
	const label = t("fullTime", at);
	return (
		<time dateTime={date.toISOString()} title={label}>
			{t("dayTime", at)}
		</time>
	);
}

type State = ReturnType<typeof useRequest>;
function Message({
	row,
	name,
	selected,
	state,
	onOpen,
}: {
	row: RequestView;
	name: string;
	selected: boolean;
	state: State;
	onOpen: () => void;
}) {
	const { t } = useMessages(messages);
	const report = reportInfo(row);
	const Icon = report?.alert ? WarningIcon : (state.iconFor(row) ?? InboxIcon);
	return (
		<button
			type="button"
			className={s.row}
			data-inbox-row={row.request}
			aria-current={selected ? "true" : undefined}
			onClick={onOpen}
		>
			<span className={s.meta}>
				<span title={name} className={report?.alert ? s.warning : s.source}>
					<Icon />
					<span>
						{report?.alert ? `${t("alert")} · ` : null}
						{name}
					</span>
				</span>
				<Stamp at={row.outcome?.at ?? row.raisedAt} />
			</span>
			<strong>{report?.summary || state.renderDescription(row)}</strong>
			{row.outcome && (
				<span className={s.status}>
					{t(row.outcome.kind === "resolved" && isReport(row) ? "accepted" : row.outcome.kind)}
				</span>
			)}
		</button>
	);
}

function Detail({
	state,
	selection,
	select,
	back,
}: {
	state: State;
	selection: Selection;
	select?: (id: RequestId) => void;
	back: () => void;
}) {
	const { t } = useMessages(messages);
	const view = state.shown;
	const target = state.view && destination(state.view);
	const links = useLinks();
	const { id, order } = selection;
	const index = order.indexOf(id);
	const previous = order[index - 1],
		next = order[index + 1];
	return (
		<>
			<div className={s.toolbar}>
				<button type="button" className={s.back} aria-label={t("back")} onClick={back}>
					<ArrowBackIcon />
					{t("back")}
				</button>
				{target?.kind === "entry" ? (
					<TranscriptEntryLink session={target.session} conversation={target.conversation} entry={target.entry}>
						{(href) => <a href={href}>{t("session")}</a>}
					</TranscriptEntryLink>
				) : (
					target && (
						<a
							href={links.href(
								{ kind: "workspace", workspace: target.session },
								{ kind: "app", app: CodingApp },
							)}
						>
							{t("session")}
						</a>
					)
				)}
				<span className={s.position}>{t("position", index + 1, order.length)}</span>
				<IconButton
					aria-label={t("prev")}
					hierarchy="tertiary"
					disabled={!previous || !select}
					onClick={() => previous && select?.(previous)}
				>
					<ExpandLessIcon />
				</IconButton>
				<IconButton
					aria-label={t("next")}
					hierarchy="tertiary"
					disabled={!next || !select}
					onClick={() => next && select?.(next)}
				>
					<ExpandMoreIcon />
				</IconButton>
			</div>
			<div className={s.body}>
				{state.failed ? (
					<p role="alert">
						{t("failed")}{" "}
						<button type="button" onClick={state.retry}>
							{t("retry")}
						</button>
					</p>
				) : state.unavailable ? (
					<output>{t("missing")}</output>
				) : (
					<RequestSheet
						state={state}
						requester={
							view && (
								<div className={s.meta}>
									<span>{source(view, t("global"), t("report"))}</span>
									<Stamp at={view.outcome?.at ?? view.raisedAt} />
								</div>
							)
						}
					/>
				)}
			</div>
		</>
	);
}
