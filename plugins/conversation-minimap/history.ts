import { arr, int, method, obj, Session, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type Id, PREVIEW_LENGTH } from "./entries.ts";
import { minimap } from "./plugin.ts";

export type Source = { session: SessionId; conversation: ConversationKey };
const entry = int<Id>({ min: 1 });

// A contiguous prefix, including entries that produced no mark. Never cache transcript records.
export const Checkpoint = obj({
	through: entry,
	marks: arr(obj({ id: entry, text: str({ max: PREVIEW_LENGTH }) })),
});
export type Checkpoint = Static<typeof Checkpoint>;

export const History = minimap.remote("history", {
	version: 1,
	params: { session: SessionId, conversation: ConversationKey },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: { scan: method(obj({ after: int({ min: 0 }), through: entry }), Checkpoint) },
	ticks: { read: { gives: ["scan"] } },
});
