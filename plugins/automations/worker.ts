// Workers can only suggest a new routine. They never hold the owner dashboard or its history.
import { arr, bool, defineFacet, int, obj, opt, str, ThingId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, makeAsAgents, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { Proposal } from "./contract.ts";
import { validate } from "./engine.ts";
export default defineFacet((_host, self) => {
	thingTools(self, Proposal, {
		description:
			"Automations: propose a routine or multi-step agent workflow in the current session for a person to review and save.",
		tools: ({ here }) => [
			defineTool({
				name: "make",
				description:
					"Creates a draft, never runs or schedules it. Show the returned thing with pi__things__workspace__open. project is a Coding project ID. One step for a routine, up to 20 for a workflow. Manual prompts accept {{param}}; {{previous}} is the last reply. approval pauses BEFORE a step, condition requires a case-sensitive substring in that reply. Optional numeric 5-field cron with IANA zone starts paused. Do not include secrets.",
				parameters: obj({
					name: str(),
					project: str(),
					model: opt(str()),
					zone: opt(str()),
					cron: opt(str()),
					steps: arr(
						obj({
							prompt: str(),
							approval: opt(bool()),
							condition: opt(str()),
							retries: opt(int({ min: 0, max: 3 })),
						}),
					),
				}),
				structuredOutputSchema: obj({ thing: ThingId }),
				execute: async ({ name, project, model = "", zone = "UTC", cron = "", steps }, _api, context) => {
					const flow = {
						id: "",
						name,
						project,
						model,
						zone,
						cron,
						enabled: false,
						steps: steps.map(({ prompt, approval = false, condition = "", retries = 0 }) => ({
							prompt,
							approval,
							condition,
							retries,
						})),
					};
					validate(flow);
					return answered({
						thing: await chord(
							(ctx) => makeAsAgents(here, undefined, Proposal, { name, input: { flow } }, ctx),
							context,
						),
					});
				},
			}),
		],
	});
});
