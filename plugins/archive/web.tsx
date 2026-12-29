import { Button, Composer } from "@earendil-works/elanor-react";
import {
	type Context,
	defineFacet,
	RequestInbox,
	type SessionId,
	Translations,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	type ConversationView,
	type EntryRecord,
	PageConnection,
	useAction,
	useHeld,
	useMe,
	useMessages,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./archive.module.css";
import { messages } from "./messages.ts";
import { archive, COMPLETION_TOOL } from "./plugin.ts";
import { candidate } from "./policy.ts";

import { slash } from "./slash.tsx";
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	slash(self);
	toolCard(self, COMPLETION_TOOL, {
		describe: () => ({ kind: "agent", verb: messages.message("report") }),
		summary: (count, place) => ({ message: messages.message("reports", count, place), count }),
		input: () => null,
	});
	composerPart(self, { slot: "below", part: archive.id("suggestion"), component: Suggestion });
});
function Suggestion({ where: { session, conversation } }: ComposerButtonProps) {
	const me = useMe();
	const connection = useRegistry(PageConnection);
	const { empty } = Composer.useStatus();
	if (!empty || !session || !conversation || me?.kind !== "person" || (connection && connection !== "connected"))
		return null;
	const scope = `satochiche.archive:${me.person}:${session}`;
	return <Watch key={scope} scope={scope} session={session} conversation={conversation} person={me.person} />;
}
function dismissed(key: string) {
	try {
		return window.localStorage.getItem(key) !== null;
	} catch {
		return true;
	}
}
type WatchProps = {
	session: SessionId;
	conversation: ConversationKey;
	scope: string;
	person: Parameters<typeof candidate>[3];
};
function Watch({ session, conversation, scope, person }: WatchProps) {
	const [hidden, hide] = useState(() => dismissed(scope));
	useEffect(() => {
		const update = (e: StorageEvent) => {
			if (e.key === scope && e.newValue) hide(true);
		};
		window.addEventListener("storage", update);
		return () => window.removeEventListener("storage", update);
	}, [scope]);
	const place = useWorkspace(hidden ? undefined : session, ["info", "activity"]);
	const feed = useHeld(AgentConversation, hidden ? undefined : { session, conversation }, ["view"]);
	const data = place.kind === "ready" ? place.held.data : undefined;
	const info = data?.info;
	const activity = data?.activity;
	const view = feed.kind === "ready" ? (feed.held.data.view as ConversationView | null) : null;
	const read = feed.kind === "ready" ? feed.held.can.read : undefined;
	if (hidden || !info?.present || !info.parent || !activity || feed.kind !== "ready" || !feed.held.can.send || !read)
		return null;
	const offer = candidate(activity, conversation, view, person, Date.now());
	if (!offer) return null;
	function keep() {
		hide(true);
		try {
			window.localStorage.setItem(scope, "1");
		} catch {
			/* Still hidden until unmount. */
		}
	}
	return (
		<Check
			key={`${conversation}:${offer.id}`}
			session={session}
			parent={info.parent}
			expires={offer.expires}
			current={async (ctx) => {
				const page = await read.entries({ order: "descending", limit: 1 }, ctx);
				return (page.items.at(-1) as EntryRecord | undefined)?.id === offer.id;
			}}
			keep={keep}
			scope={scope}
		/>
	);
}
type Props = {
	current: (ctx: Context) => Promise<boolean>;
	session: SessionId;
	parent: WorkspaceId;
	expires: number;
	scope: string;
	keep: () => void;
};
function Check(props: Props) {
	const requests = useHeld(RequestInbox, {}, ["revision"]);
	const inbox = requests.kind === "ready" ? requests.held : undefined;
	const revision = inbox?.data.revision;
	const { overlap } = useAction(inbox);
	const [checked, mark] = useState<string>();
	useEffect(() => {
		if (!inbox) return;
		let current = true;
		// Read only for a qualifying turn. Fail closed if there are more requests than this page.
		void overlap((ctx) => inbox.plain.page({ closed: false, limit: 50 }, ctx)).then((result) => {
			if (
				current &&
				result.kind === "done" &&
				!result.value.next &&
				!result.value.rows.some(
					(row) => row.workspace === props.session || row.conversation?.session === props.session,
				)
			)
				mark(revision);
		});
		return () => {
			current = false;
		};
	}, [inbox, revision, overlap, props.session]);
	return revision !== undefined && checked === revision ? <Offer {...props} /> : null;
}
function Offer({ session, parent, expires, keep, scope, current }: Props) {
	const { t } = useMessages(messages);
	const above = useWorkspace(parent, []);
	const move = above.kind === "ready" ? above.held.can.move : undefined;
	const action = useAction(move);
	const [expired, expire] = useState(false);
	const locked = useRef(false);
	const mounted = useRef(false);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	useEffect(() => {
		const timer = setTimeout(() => expire(true), Math.max(0, expires - Date.now()));
		return () => clearTimeout(timer);
	}, [expires]);
	if (!move || expired) return null;
	async function confirm() {
		if (!move || locked.current || Date.now() >= expires || dismissed(scope)) return;
		locked.current = true;
		// Do not apply a click to a newer turn or after a draft/request has displaced the offer.
		const result = await action.run(async (ctx) => {
			if (
				!(await current(ctx)) ||
				!mounted.current ||
				ctx.abortSignal?.aborted ||
				Date.now() >= expires ||
				dismissed(scope)
			)
				return false;
			await move.archiveWorkspace({ workspace: session, archived: true }, ctx);
			return true;
		});
		if (result.kind === "done" && result.value) keep();
		else if (result.kind === "done") expire(true);
		else locked.current = false;
	}
	return (
		<section className={styles.offer} aria-label={t("title")} data-archive-offer="">
			<div className={styles.copy}>
				<strong>{t("title")}</strong>
				<span>{t("hint")}</span>
				{action.error && <span role="alert">{t("failure")}</span>}
			</div>
			<div className={styles.actions}>
				<Button type="button" hierarchy="tertiary" disabled={action.pending} onClick={keep} data-archive-keep="">
					{t("keep")}
				</Button>
				<Button
					type="button"
					hierarchy="secondary"
					disabled={action.pending}
					onClick={confirm}
					data-archive-confirm=""
				>
					{t("archive")}
				</Button>
			</div>
		</section>
	);
}
