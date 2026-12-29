import { allow, constant, defineFacet, deny, invalid, SessionRequests, type Static } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { RequestOutcomeOf, serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { type ChoiceAnswer, ChoiceRequest, SWITCHES, Tools } from "./contract.ts";
import { Answers } from "./own.ts";
import { askPlugin } from "./plugin.ts";

const Switches = askPlugin.thingValue(Tools, "switches", switchesValue(SWITCHES));

export default defineFacet((host, self) => {
	serveRequestTypes(self, [ChoiceRequest]);
	serveToolSwitches(host, Tools, SWITCHES, Switches);

	host.serve(
		Answers,
		(_params, _principal, { session }) => ({
			read: async ({ request }, ctx) => {
				// Read as the authenticated caller first. Never look up an arbitrary
				// request's outcome, or return names, votes or other plugins' data.
				const own = await ctx.get(SessionRequests, { session });
				const row = await own.read({ request }, ctx);
				if (row.type !== ChoiceRequest.name || row.status !== "resolved")
					throw invalid("args", "Expected a resolved satochiche.ask choice from this session.");
				const outcome = (await ctx.get(RequestOutcomeOf, { request })).outcome.value;
				if (outcome.kind !== "resolved") throw invalid("args", "Choice no longer available.");
				const result = ChoiceRequest.answerAt(outcome.result) as Static<typeof ChoiceAnswer>;
				if (!result || typeof result !== "object" || Array.isArray(result) || typeof result.text !== "string")
					throw invalid("args", "Invalid choice result.");
				// No identity, tally or browser-only draft is exposed.
				const { text, kind, selected, note, alternatives } = result;
				return {
					text,
					...(kind && { kind }),
					...(selected && { selected }),
					...(note && { note }),
					...(alternatives && { alternatives }),
				};
			},
		}),
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "worker" ? allow({ session: principal.session }) : deny("Session workers only"),
				),
		},
	);
});
