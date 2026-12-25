import { agentTool, contribute, defineFacet, obj } from "@earendil-works/pi-roam/v1";
import { chord, defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { FigmaStatus, StatusResultSchema } from "./contract.ts";
import { figmaPlugin } from "./plugin.ts";

const statusTool = () =>
	defineTool({
		name: agentTool(figmaPlugin.id("auth"), "status"),
		description:
			"Indique si le serveur MCP de Figma est connecté via hermes.figma. Seul un propriétaire peut gérer le compte dans Préférences → Figma MCP. Ne demande jamais de code ni d’adresse de retour dans le chat.",
		parameters: obj({}),
		structuredOutputSchema: StatusResultSchema,
		execute: async (_args, _api, context) =>
			answered(await chord(async (ctx) => (await ctx.get(FigmaStatus, {})).statusNow({}, ctx), context)),
	});

export default defineFacet((host) => {
	contribute(host, figmaPlugin.id("agent-tools"), (part) => {
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: figmaPlugin.id("auth-tools"),
				tools: [statusTool()],
			}),
		]);
	});
});
