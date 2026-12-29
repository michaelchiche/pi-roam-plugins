import { Button, Composer, Stack } from "@earendil-works/elanor-react";
import { mayMake, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	CallSplitIcon,
	ChatBubbleIcon,
	CheckRow,
	ErrorLine,
	RowList,
	RowSheet,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useWatch,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useRef, useState } from "react";
import { recentContext } from "./context.ts";
import { discussionInput } from "./discussion-input.ts";
import { messages } from "./messages.ts";
import styles from "./quote.module.css";
import { quoteChip } from "./quote.ts";

export type Source = { session: SessionId; conversation: ConversationKey };
type Chip = NonNullable<ReturnType<typeof quoteChip>>;
// One-shot handoff inside this page only. No excerpt in a URL, a session
// title or a shared start draft. Pi persists the destination draft itself.
const pending = new Map<string, Chip[]>();
export function useIncomingQuote({ session, conversation }: Source) {
	const actions = Composer.useActions();
	useEffect(() => {
		if (conversation !== ROOT_MAIN) return;
		const chips = pending.get(session);
		if (!chips) return;
		const frame = requestAnimationFrame(() => {
			if (pending.get(session) !== chips) return;
			if (
				!actions.insert(
					chips.flatMap((chip) => [chip, "\n"]),
					{ at: "end", startLine: true },
				)
			)
				return;
			pending.delete(session);
			actions.focus({ at: "end" });
		});
		return () => cancelAnimationFrame(frame);
	}, [actions, session, conversation]);
}

export function useDiscussion({ session, conversation }: Source) {
	const { t } = useMessages(messages);
	const own = useWorkspace(session, ["info"]);
	const parentId = own.kind === "ready" ? (own.held.data.info.parent ?? undefined) : undefined;
	const [proposal, setProposal] = useState<{ excerpt: string; chip: Chip; context: string; whole: boolean }>();
	// Outside the sheet only the parent’s permissions are needed, not its name.
	const parent = useWorkspace(parentId, proposal ? ["info"] : []);
	const place = parent.kind === "ready" ? parent.held : undefined;
	const makes = useWatch(place?.can.present?.makes);
	const make = makes && mayMake(makes, SessionWorkspace) ? place?.can.make : undefined;
	const action = useAction(make);
	const links = useLinks();
	const choice = useHeld(ConversationChoice, { session, conversation }, ["model"]);
	const nearest = useNearestDefaults(parentId ?? session);
	const offered = useSessionModels(proposal && make ? parentId : undefined, "new");
	const input =
		choice.kind === "loading"
			? undefined
			: discussionInput(choice.kind === "ready" ? choice.held.data.model : null, nearest, offered);
	const [include, setInclude] = useState(false);
	const active = useRef<Chip | undefined>(undefined);
	useEffect(
		() => () => {
			active.current = undefined;
		},
		[],
	);
	function prepare(body: HTMLElement, selection?: string) {
		const whole = selection === undefined;
		const excerpt = selection ?? body.innerText;
		const chip = quoteChip(excerpt, t, whole ? "reply" : "excerpt");
		if (!chip) return;
		const context = recentContext(body, selection, t);
		setInclude(whole && !!context);
		setProposal({ excerpt, chip, context, whole });
		active.current = chip;
	}
	async function create(close: () => void) {
		if (!make || !proposal || !input || action.pending) return;
		const result = await action.run((ctx) =>
			make.makeWorkspace({ kind: SessionWorkspace.name, name: t("newDiscussion"), input }, ctx),
		);
		if (result.kind !== "done" || active.current !== proposal.chip) return;
		const { workspace } = result.value;
		const chips = [proposal.chip];
		if (include && proposal.context) {
			const context: Chip = {
				kind: "quote",
				id: `quote:context:${crypto.randomUUID()}`,
				label: t("contextLabel"),
				text: `${t(proposal.whole ? "previous" : "context")}\n${proposal.context}`,
			};
			if (proposal.whole) chips.unshift(context);
			else chips.push(context);
		}
		pending.set(workspace, chips);
		window.setTimeout(() => pending.delete(workspace), 60000);
		close();
		links.open({ kind: "workspace", workspace });
	}
	const sheet = proposal && (
		<RowSheet
			title={t(proposal.whole ? "continueTitle" : "newDiscussion")}
			line={t("destination", (place && "info" in place.data && place.data.info.name) || "Global")}
			Icon={proposal.whole ? CallSplitIcon : ChatBubbleIcon}
			onClose={() => {
				active.current = undefined;
				setProposal(undefined);
			}}
			data={{ "data-quote-sheet": "" }}
		>
			{({ close }) => (
				<Stack align="stretch" gap="medium">
					<blockquote className={styles.preview}>{proposal.excerpt}</blockquote>
					{proposal.context && (
						<RowList>
							<CheckRow
								label={t("include")}
								description={t(proposal.whole ? "previousLimit" : "contextLimit")}
								checked={include}
								disabled={action.pending}
								onChange={setInclude}
								data={{ "data-quote-context": "" }}
							/>
						</RowList>
					)}
					{include && (
						<div className={styles.preview} data-quote-preview="">
							{proposal.context}
						</div>
					)}
					<ErrorLine text={make ? action.error : t("unavailable")} />
					<Stack direction="row" align="center" gap="auto">
						<Button type="button" hierarchy="tertiary" disabled={action.pending} onClick={close}>
							{t("cancel")}
						</Button>
						<Button
							type="button"
							pending={action.pending}
							disabled={!make || !input}
							onClick={() => create(close)}
							data-quote-create=""
						>
							{t("openDraft")}
						</Button>
					</Stack>
				</Stack>
			)}
		</RowSheet>
	);
	return { sheet, prepare: make ? prepare : undefined };
}
