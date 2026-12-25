import { viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";

// A stable view target for Coding. Never store anyone's requests, read status or replies here.
export const Inbox = inboxPlugin.thing("inbox", {
	version: 1,
	state: {},
	methods: {},
	ticks: { read: { label: messages.message("read"), atLeast: viewer, for: "people", gives: [] } },
	seed: { name: "Inbox", input: {} },
});
export const InboxView = inboxPlugin.view("inbox");
