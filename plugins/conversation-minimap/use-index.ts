import { type PersonId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type ConversationView, plugin, useAction, useHeld, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo, useState } from "react";
import { appendPage, parseIndex, partOf, reconcile } from "./cache.ts";
import { own } from "./entries.ts";
import { type Checkpoint, History, type Source } from "./history.ts";
import { minimap } from "./plugin.ts";

export const MarkIndex = plugin(minimap.name).pageSlot<Checkpoint | null>("index", {
	initial: null,
	stored: { version: 1, parse: parseIndex },
});

export const useIndex = (source: Source, reader: PersonId, view: ConversationView, linked: boolean) => {
	const [saved, save] = usePageSlot(MarkIndex, partOf(reader, source));
	const [failedAt, setFailedAt] = useState<number>();
	const before = view.before;
	const end = view.entries.at(-1)?.id ?? before;
	const live = useMemo(() => {
		return own(view.entries, reader);
	}, [view.entries, reader]);
	const { marks, checkpoint, missing } = useMemo(() => {
		return reconcile(saved, live, before, end);
	}, [saved, live, before, end]);

	useEffect(() => {
		if (checkpoint !== saved) {
			save((current) => {
				return current === saved ? checkpoint : current;
			});
		}
	}, [saved, checkpoint, save]);

	const after = checkpoint?.through ?? 0;
	const failed = failedAt === after;
	const catchUp = linked && missing && !failed;
	const history = useHeld(History, catchUp ? source : undefined, []);
	const read = history.kind === "ready" ? history.held.can.read : undefined;
	const { overlap } = useAction(read);
	useEffect(() => {
		if (!catchUp || !before || history.kind === "loading") {
			return;
		}
		if (!read) {
			setFailedAt(after);
			return;
		}
		const abort = new AbortController();
		void overlap((ctx) => {
			return read.scan({ after, through: before }, withAbortSignal(abort.signal, ctx));
		}).then((result) => {
			if (abort.signal.aborted) {
				return;
			}
			if (result.kind !== "done") {
				setFailedAt(after);
				return;
			}
			save((current) => {
				return appendPage(current, after, result.value);
			});
		});
		return () => {
			abort.abort();
		};
	}, [after, before, catchUp, history.kind, overlap, read, save]);

	const retry = () => {
		setFailedAt(undefined);
	};
	return { marks, missing, loading: catchUp, failed: linked && missing && failed, retry };
};
