import { mayMake, type SessionId, sessionOf, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useLinks, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { Composer, type ComposerHandle } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Draft } from "./annotation.ts";
import { messages } from "./messages.ts";
import { privateInput } from "./private-input.ts";

// The person, not a server identity, makes the private sibling. Never fall back to the
// current conversation if the parent is not accessible. Do not copy transcript history.
export function useDestination(session: SessionId) {
	const { t } = useMessages(messages);
	const current = useWorkspace(session, ["info"] as const);
	const parent = current.kind === "ready" ? current.held.data.info.parent : undefined;
	const hold = useWorkspace(parent ?? undefined, ["makes"] as const);
	const place = hold.kind === "ready" ? hold.held : undefined;
	const make = place && mayMake(place.data.makes, SessionWorkspace) ? place.can.make : undefined;
	const action = useAction(place);
	// Follow Coding's start composer when this project has no default model.
	const defaults = useNearestDefaults(parent ?? session);
	const offered = useSessionModels(parent ?? undefined, "new");
	const input = privateInput(defaults, offered);
	// Making a workspace may already have committed when the person stops waiting. Keep the
	// request (never the notes) for retries in this dialog; release it when the dialog goes away.
	const request = useRef<{ result: Promise<SessionId>; controller: AbortController }>(undefined);
	const [created, setCreated] = useState(false);
	useLayoutEffect(() => () => request.current?.controller.abort(), []);
	return {
		available: !!make && !!input,
		loading: (!!make && !input) || current.kind === "loading" || (!!parent && hold.kind === "loading"),
		creating: action.pending,
		created,
		async create(name: string) {
			if (request.current) return request.current.result;
			if (!make || !input) throw Error(t("cannotCreate"));
			const controller = new AbortController();
			const result = action
				.run((ctx) =>
					make.makeWorkspace(
						{ kind: SessionWorkspace.name, name, input },
						withAbortSignal(controller.signal, ctx),
					),
				)
				.then((answer) => {
					if (answer.kind === "done") {
						if (!controller.signal.aborted) setCreated(true);
						return sessionOf(answer.value.workspace);
					}
					request.current = undefined;
					throw Error(answer.kind === "failed" ? answer.error : t("creationPending"));
				});
			request.current = { result, controller };
			return result;
		},
	};
}

// The public Composer shares its draft by <session>/<conversation>. Stage the new
// draft before navigating, so no pending data can end up in another open chat. Pi's
// own upload chips carry progress, permission errors, retry and cancellation.
const slots = ["attach"] as const;
export function NewDraft({
	session,
	draft,
	signal,
	done,
}: {
	session: SessionId;
	draft: Draft;
	signal: AbortSignal;
	done: () => void;
}) {
	const { t } = useMessages(messages);
	const neverSend = useCallback(async (): Promise<never> => {
		throw Error(t("reviewFirst"));
	}, [t]);
	const links = useLinks();
	const where = useMemo(() => ({ workspace: session, session, conversation: ROOT_MAIN }), [session]);
	const [handle, bind] = useState<ComposerHandle | null>(null);
	const finished = useRef(false);
	useEffect(() => {
		if (signal.aborted || finished.current || !handle?.attach) return;
		finished.current = true;
		handle.insert(draft.text);
		handle.attach(draft.files);
		done();
		links.open({ kind: "workspace", workspace: session });
	}, [handle, session, draft, links, signal, done]);
	return (
		<div hidden inert>
			<Composer slots={slots} ref={bind} draft={`${session}/${ROOT_MAIN}`} where={where} send={neverSend} />
		</div>
	);
}
