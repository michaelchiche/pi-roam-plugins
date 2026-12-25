import { type RequestId, RequestInbox, type RequestView } from "@earendil-works/pi-roam/v1";
import { PageConnection, useAction, useHeld, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { collect, type Tab } from "./model.ts";

type Items = { rows: RequestView[]; decisions: number; next?: RequestId };
type Result = { generation: object; items?: Items; failed?: boolean; more?: "loading" | "failed" };

// Native reads only, for the current signed-in person. No shared or persistent request cache.
export function useFeed(mode: Tab | "count") {
	const [retake, setRetake] = useState(false);
	const hold = useHeld(RequestInbox, retake ? undefined : {}, ["revision"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const connection = useRegistry(PageConnection);
	const connected = connection === undefined || connection === "connected";
	const { overlap } = useAction(held);
	const [attempt, setAttempt] = useState(0);
	// Revoke the old projection synchronously on every revision, including permissions changes.
	const generation = useMemo(
		() => ({ mode, held, revision, connected, attempt }),
		[mode, held, revision, connected, attempt],
	);
	// A response that already advanced revision must not trigger a second traversal.
	const committed = useRef(generation);
	useLayoutEffect(() => {
		committed.current = generation;
	}, [generation]);
	const refresh = useCallback(() => {
		if (committed.current === generation) setAttempt((n) => n + 1);
	}, [generation]);
	const [result, setResult] = useState<Result>();
	const live = result?.generation === generation ? result : undefined;
	useEffect(() => {
		if (retake) setRetake(false);
	}, [retake]);
	useEffect(() => {
		if (!held || !connected) {
			setResult(undefined);
			return;
		}
		let active = true;
		queueMicrotask(() => {
			if (!active) return;
			void overlap<Items>(async (ctx) => {
				if (mode === "history")
					return { ...(await held.plain.page({ closed: true, limit: 30 }, ctx)), decisions: 0 };
				return collect(
					(after) => held.plain.actionablePage({ limit: 50, ...(after ? { after } : {}) }, ctx),
					mode !== "count",
					() => active,
				);
			}).then((reply) => {
				if (active)
					setResult(reply.kind === "done" ? { generation, items: reply.value } : { generation, failed: true });
			});
		});
		return () => {
			active = false;
		};
	}, [generation, mode, held, connected, overlap]);
	const more = () => {
		const after = live?.items?.next;
		if (!held || !after || live.more === "loading" || mode !== "history") return;
		const pending: Result = { ...live, more: "loading" };
		setResult(pending);
		void overlap((ctx) => held.plain.page({ closed: true, limit: 30, after }, ctx)).then((reply) => {
			setResult((last) => {
				if (last !== pending || !last.items) return last;
				if (reply.kind === "failed") return { ...last, more: "failed" };
				return {
					generation,
					items: { ...reply.value, rows: [...last.items.rows, ...reply.value.rows], decisions: 0 },
				};
			});
		});
	};
	const status: "offline" | "unavailable" | "error" | "ready" | "loading" = !connected
		? "offline"
		: hold.kind === "unavailable"
			? "unavailable"
			: hold.kind === "failed" || live?.failed
				? "error"
				: live?.items
					? "ready"
					: "loading";
	return {
		items: live?.items,
		status,
		refresh,
		more,
		moreState: live?.more,
		retry: () => (hold.kind === "failed" ? setRetake(true) : refresh()),
	};
}
