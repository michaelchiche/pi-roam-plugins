import { readFile } from "node:fs/promises";
import { pluginFile } from "@earendil-works/chord/plugins";
import type { HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { D2_WASM, D2_WORKER } from "./plugin.ts";

// Like page assets, only two immutable public files. No API inputs, generated SVG or data on the server.
async function asset(worker: boolean): Promise<HttpResponse> {
	const bytes = await readFile(pluginFile(worker ? "vendor/worker.js" : "vendor/d2.wasm"));
	return {
		kind: "bytes",
		mime: worker ? "text/javascript; charset=utf-8" : "application/wasm",
		size: bytes.length,
		read: async (offset, length) => bytes.subarray(offset, offset + length),
		headers: {
			"Content-Security-Policy":
				"default-src 'none'; script-src 'wasm-unsafe-eval'; worker-src 'none'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'",
			"Cross-Origin-Resource-Policy": "same-origin",
			"Cache-Control": "private, max-age=86400",
		},
	};
}
export const planAssets = {
	[`GET ${D2_WORKER}`]: { public: true as const, handler: () => asset(true) },
	[`GET ${D2_WASM}`]: { public: true as const, handler: () => asset(false) },
};
