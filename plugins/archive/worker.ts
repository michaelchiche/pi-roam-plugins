import { defineFacet, obj } from "@earendil-works/pi-roam/v1";
import { defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { archive, COMPLETION_MARK, COMPLETION_TOOL } from "./plugin.ts";

// The result in this conversation's transcript is the entire signal. No session argument,
// persistent flag, archive permission or side effect, even when a call is replayed.
const complete = defineTool({
	name: COMPLETION_TOOL,
	direct: true,
	callers: ["model"],
	scope: "main",
	description:
		"Call alone as your last tool before your final reply when you have finished and verified all work requested by a person, including any requested deployment. " +
		"Do not call for questions, acknowledgments, plans, failures or work awaiting review, approval or further steps. " +
		"This lets the page suggest archiving. It never archives or grants permission. Do not ask separately.",
	parameters: obj({}),
	replay: "safe",
	execute: async () => ({
		details: COMPLETION_MARK,
		output: [{ type: "text", text: "Completion noted. Give your final reply normally." }],
	}),
});

export default defineFacet((_host, self) => {
	self.contribute(HarnessPlugins, [defineExtension({ name: archive.id("completion"), tools: [complete] })]);
});
