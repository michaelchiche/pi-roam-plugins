import { anyOf, attention, type SelectionDefinition, unread } from "@earendil-works/pi-roam/v1";
import { ReadAt, SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { home } from "./plugin.ts";

// Keep these independent. The first page of the history can miss older requests and long-running sessions.
const sessions = {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
} satisfies SelectionDefinition;

export const FollowUp = home.selection("follow-up", {
	...sessions,
	where: anyOf(attention("needs-you", "failed"), unread(ReadAt, SessionSummary.field("answeredAt"))),
});
export const Working = home.selection("working", { ...sessions, where: attention("working") });
export const Recent = home.selection("recent", sessions);
