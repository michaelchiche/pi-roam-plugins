import { Button } from "@earendil-works/elanor-react";
import { defineFacet, PI_WORKSPACE, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	command,
	InboxIcon,
	thingPage,
	useCommandKeys,
	useLinks,
	useMe,
	useMessages,
	usePageView,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { Inbox, InboxView } from "./contract.ts";
import s from "./inbox.module.css";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { InboxScreen } from "./screen.tsx";
import { keys, useRailKeys } from "./shortcuts.tsx";
import { useFeed } from "./use-feed.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	thingPage(self, Inbox, {
		title: messages.message("title"),
		icon: InboxIcon,
		views: [{ id: InboxView, area: "main", title: messages.message("title"), component: InboxScreen }],
	});
	self.contribute(CodingRailSections, [
		{ slot: "header", order: 3, part: inboxPlugin.id("shortcut"), component: Entry },
	]);
	// Coding also lists every local thing with a view. Mark only our own seed's row so the
	// rail can omit that duplicate when (and only when) it already has our shortcut.
	self.contribute(CodingRailRows, [
		{
			kind: Inbox.name,
			line: ({ row }) =>
				row.kind === "thing" && row.fixed && !row.from ? <span hidden className={s.duplicate} /> : null,
		},
	]);
	for (const action of Object.values(keys)) command(self, action);
});
function Entry() {
	const me = useMe();
	return me?.kind === "person" ? <Shortcut key={me.person} /> : null;
}
function Shortcut() {
	const { t } = useMessages(messages);
	const links = useLinks();
	const page = usePageView();
	const pi = useWorkspace(PI_WORKSPACE, ["info"]);
	const workspace = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const targets = useThings(PI_WORKSPACE, { kind: Inbox, from: "here" });
	const thing =
		targets.kind === "ready"
			? targets.rows.find((row) => row.fixed && row.available && row.letIn && !row.hidden)?.thing
			: undefined;
	const active =
		page.kind === "app" &&
		page.target?.kind === "thing" &&
		page.target.thing === thing &&
		!page.piece[0]?.startsWith("~");
	const open =
		workspace && thing
			? () => links.open({ kind: "thing", workspace, thing }, { kind: "app", app: CodingApp })
			: undefined;
	useRailKeys(open);
	if (!open) return null;
	return <RailButton active={active} open={open} name={t("title")} />;
}
function RailButton({ active, open, name }: { active: boolean; open: () => void; name: string }) {
	const { t } = useMessages(messages);
	const key = useCommandKeys(keys.open);
	const count = useFeed("count").items?.decisions;
	return (
		<Button
			hierarchy="tertiary"
			iconStart={<InboxIcon />}
			data-satochiche-inbox-open=""
			title={key ? `${name} (${key})` : name}
			aria-pressed={active}
			aria-label={count === undefined ? name : t("count", count)}
			onClick={open}
		>
			<span className={s.rail}>
				{name}
				{count !== undefined && count > 0 && (
					<span className={s.badge} data-satochiche-inbox-count={count}>
						{count}
					</span>
				)}
			</span>
		</Button>
	);
}
