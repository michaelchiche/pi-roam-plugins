import type { CompileResponse, Diagram } from "@d2lang/d2";
import { D2_WASM, D2_WORKER } from "./plugin.ts";

type Prepare = (graph: Diagram) => void;

// D2.js 0.5.0's browser protocol. Use its prebuilt module worker, not a blob: Roam allows
// only same-origin workers. Passing uncompressed bytes avoids shipping the engine in every page.
class Engine {
	#worker?: Worker;
	#id = 0;
	#ready = false;
	#dead = false;
	#base?: { source: string; diagram: Diagram };
	#abort = new AbortController();
	#reject?: (error: Error) => void;

	close() {
		this.#dead = true;
		this.#abort.abort();
		this.#worker?.terminate();
		this.#reject?.(new Error("Moteur D2 arrêté."));
	}
	async draw(source: string, dark: boolean, signal: AbortSignal, prepare?: Prepare) {
		const timer = setTimeout(() => this.close(), this.#ready ? 10000 : 30000);
		try {
			if (!this.#ready) {
				const response = await fetch(D2_WASM, { mode: "same-origin", signal: this.#abort.signal });
				if (!response.ok) throw Error("Moteur D2 indisponible.");
				const bytes = await response.arrayBuffer();
				await this.#request({ type: "init", data: { wasm: bytes } }, [bytes]);
				this.#ready = true;
			}
			signal.throwIfAborted();
			const options = {
				noXMLTag: true,
				scale: 1,
				pad: 18,
				themeID: dark ? 200 : 0,
				ascii: false,
				animateInterval: 0,
			};
			let svg: unknown;
			if (prepare) {
				// The canvas source only describes topology and card sizes. Never mutate the base
				// when applying positions or a new colour scheme; discard it along with the worker.
				if (this.#base?.source !== source) {
					const result = (await this.#request({
						id: ++this.#id,
						type: "compile",
						data: { fs: { index: source } },
					})) as CompileResponse;
					this.#base = { source, diagram: result.diagram };
				}
				signal.throwIfAborted();
				const graph = structuredClone(this.#base.diagram);
				prepare(graph);
				svg = await this.#request({ id: ++this.#id, type: "render", data: { diagram: graph, options } });
			} else {
				svg = await this.#request({
					id: ++this.#id,
					type: "renderSVG",
					data: { fs: { index: source }, options },
				});
			}
			signal.throwIfAborted();
			if (typeof svg !== "string" || svg.length > 3_000_000 || !svg.startsWith("<svg "))
				throw Error("Image D2 invalide ou trop grande.");
			// Never mount untrusted SVG markup, not even for zoom. An image has no script, navigation or external resources.
			const size = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
			if (
				!size ||
				Number(size[1]) > 16000 ||
				Number(size[2]) > 16000 ||
				// Twenty cards with opposite ±2000px desktop offsets can exceed 32 MP.
				Number(size[1]) * Number(size[2]) > (prepare ? 48_000_000 : 32_000_000)
			)
				throw Error("Dimensions du diagramme hors limites.");
			return svg;
		} finally {
			clearTimeout(timer);
			this.#reject = undefined;
		}
	}

	#request(message: { type: string; id?: number; data: unknown }, transfer: Transferable[] = []) {
		return new Promise<unknown>((resolve, reject) => {
			if (this.#dead) {
				reject(Error("Délai D2 dépassé."));
				return;
			}
			this.#reject = reject;
			this.#worker ??= new Worker(D2_WORKER, { type: "module", name: "Hermes D2" });
			const worker = this.#worker;
			worker.onerror = (event) => {
				event.preventDefault();
				reject(Error("Chargement du moteur D2 impossible."));
			};
			worker.onmessageerror = () => reject(Error("Réponse D2 illisible."));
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
	return renderDiagram(source, dark, signal);
}

export function renderDiagram(source: string, dark: boolean, signal: AbortSignal, prepare?: Prepare) {
	const task = tail.then(async () => {
		signal.throwIfAborted();
		if (source.length > 24000) throw Error("Diagramme limité à 24 000 caractères.");
		clearTimeout(idle);
		engine ??= new Engine();
		const active = engine;
		try {
			return await active.draw(source, dark, signal, prepare);
		} catch (error) {
			// Drain in-flight requests on cancellation. Dragging must not reload the WASM.
			if (!signal.aborted || error !== signal.reason) {
				active.close();
				engine = undefined;
			}
			throw error;
		} finally {
			if (engine)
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
