// Server-only installation settings. Never take a URL or credential path from a flow or browser.
import { isAbsolute } from "node:path";

export function connection(env: NodeJS.ProcessEnv = process.env) {
	const url = env.PI_AUTOMATIONS_MASTRA_URL;
	const credential = env.PI_AUTOMATIONS_MASTRA_KEY_FILE;
	if (!url || !credential || !isAbsolute(credential) || !URL.canParse(url)) return undefined;
	const endpoint = new URL(url);
	if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
		return undefined;
	return { endpoint: endpoint.href, credential };
}
