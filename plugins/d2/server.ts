// A browser Worker cannot present a Roam bearer token. Serve only this fixed upstream JS file,
// like Roam's public page assets. No input, data, files or rendering requests from the user.
import { readFile } from "node:fs/promises";
import { pluginFile } from "@earendil-works/chord/plugins";
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { Http, type HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { D2_WORKER, d2Plugin } from "./plugin.ts";

async function serveWorker(): Promise<HttpResponse> {
	const bytes = await readFile(pluginFile("vendor/worker.js"));
	return {
		kind: "bytes",
		mime: "text/javascript; charset=utf-8",
		size: bytes.length,
		read: async (offset, length) => bytes.subarray(offset, offset + length),
		headers: {
			// The worker can run WASM but cannot reach the network. The page's policy is unchanged.
			"Content-Security-Policy":
				"default-src 'none'; script-src 'wasm-unsafe-eval'; worker-src 'none'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'",
			"Cross-Origin-Resource-Policy": "same-origin",
			"Cache-Control": "private, max-age=86400",
		},
	};
}
export default defineFacet((host) => {
	contribute(host, d2Plugin.id("assets"), (self) => {
		self.contribute(Http, { routes: { [`GET ${D2_WORKER}`]: { public: true, handler: serveWorker } } });
	});
});
