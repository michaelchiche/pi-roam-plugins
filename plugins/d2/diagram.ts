import type { CompileResponse } from "@d2lang/d2";
import { adjustContrast } from "./contrast.ts";
import { messages } from "./messages.ts";
import { D2_WORKER } from "./plugin.ts";
import wasm from "./vendor/d2.wasm?url";

// Only our own diagnostics are translated. Preserve the compiler's line and column details.
export class DiagramError extends Error {
	readonly key: Parameters<typeof messages>[0];
	constructor(key: Parameters<typeof messages>[0]) {
		super(messages(key));
		this.key = key;
	}
}

// D2.js 0.5.0's browser protocol. Use its prebuilt module worker, not a blob: Roam allows
// only same-origin workers. Passing uncompressed bytes avoids shipping the engine in every page.
class Engine {
	#worker?: Worker;
	#id = 0;
	#ready = false;
	#dead = false;
	#abort = new AbortController();
	#reject?: (error: Error) => void;

	close() {
		this.#dead = true;
		this.#abort.abort();
		this.#worker?.terminate();
		this.#reject?.(new DiagramError("stopped"));
	}
	async draw(source: string, dark: boolean) {
		const timer = setTimeout(() => this.close(), this.#ready ? 10000 : 30000);
		try {
			if (!this.#ready) {
				const response = await fetch(wasm, { mode: "same-origin", signal: this.#abort.signal });
				if (!response.ok) throw new DiagramError("unavailable");
				const bytes = await response.arrayBuffer();
				await this.#request({ type: "init", data: { wasm: bytes } }, [bytes]);
				this.#ready = true;
			}
			const options = {
				noXMLTag: true,
				scale: 1,
				pad: 18,
				themeID: dark ? 200 : 0,
				ascii: false,
				animateInterval: 0,
			};
			const data = { fs: { index: source }, options };
			let svg: unknown;
			// Avoid transferring the compiled graph for diagrams without custom colors.
			if (/\b(fill|font-color|theme-overrides)\b/i.test(source)) {
				const result = (await this.#request({ id: ++this.#id, type: "compile", data })) as CompileResponse;
				adjustContrast(result);
				svg = await this.#request({
					id: ++this.#id,
					type: "render",
					data: { diagram: result.diagram, options: result.renderOptions },
				});
			} else {
				svg = await this.#request({ id: ++this.#id, type: "renderSVG", data });
			}
			if (typeof svg !== "string" || svg.length > 3_000_000 || !svg.startsWith("<svg "))
				throw new DiagramError("image");
			// Never mount untrusted SVG markup, not even for zoom. An image has no script, navigation or external resources.
			const size = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
			if (
				!size ||
				Number(size[1]) > 16000 ||
				Number(size[2]) > 16000 ||
				Number(size[1]) * Number(size[2]) > 32_000_000
			)
				throw new DiagramError("dimensions");
			return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
		} finally {
			clearTimeout(timer);
			this.#reject = undefined;
		}
	}

	#request(message: { type: string; id?: number; data: unknown }, transfer: Transferable[] = []) {
		return new Promise<unknown>((resolve, reject) => {
			if (this.#dead) {
				reject(new DiagramError("timeout"));
				return;
			}
			this.#reject = reject;
			this.#worker ??= new Worker(D2_WORKER, { type: "module", name: "Satochiche D2" });
			const worker = this.#worker;
			worker.onerror = (event) => {
				event.preventDefault();
				reject(new DiagramError("load"));
			};
			worker.onmessageerror = () => reject(new DiagramError("response"));
			worker.onmessage = ({ data }) => {
				if (!data || data.id !== message.id) return;
				if (data.type === "error") reject(Error(String(data.error).slice(0, 200)));
				else if (data.type === "ready" || data.type === "result") resolve(data.data);
			};
			worker.postMessage(message, transfer);
		});
	}
}

// A single worker per tab. Serialize compilation, recycle after errors and release WASM when idle.
let engine: Engine | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let tail: Promise<void> = Promise.resolve();
export function diagram(source: string, dark: boolean, signal: AbortSignal) {
	const task = tail.then(async () => {
		signal.throwIfAborted();
		if (source.length > 24000) throw new DiagramError("limit");
		clearTimeout(idle);
		engine ??= new Engine();
		const active = engine;
		const abort = () => active.close();
		signal.addEventListener("abort", abort, { once: true });
		try {
			return await active.draw(source, dark);
		} catch (error) {
			active.close();
			engine = undefined;
			throw error;
		} finally {
			signal.removeEventListener("abort", abort);
			idle = setTimeout(() => {
				engine?.close();
				engine = undefined;
			}, 45000);
		}
	});
	tail = task.then(
		() => {},
		() => {},
	);
	return task;
}
