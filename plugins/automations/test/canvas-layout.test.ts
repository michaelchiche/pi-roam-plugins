import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { type CompileRequest, D2, type Diagram, type RenderOptions } from "@d2lang/d2";
import { type Layout, layout } from "../canvas-layout.ts";
import { diagram } from "../diagram.ts";
import type { Flow } from "../model.ts";

// Only bridge the browser transport. The actual compile, layout and SVG rendering
// run in the SDK's Node worker, including the legacy renderSVG path.
type Request = { id: number } & (
	| { type: "init" }
	| { type: "compile" | "renderSVG"; data: CompileRequest }
	| { type: "render"; data: { diagram: Diagram; options: RenderOptions } }
);
function native(t: TestContext, onCompile?: () => void) {
	const d2 = new D2();
	const calls: string[] = [];
	let busy = false;
	class Bridge {
		onmessage!: (event: { data: unknown }) => void;
		async postMessage(request: Request) {
			const { type, id } = request;
			calls.push(type);
			if (type === "init") return this.onmessage({ data: { type: "ready" } });
			if (busy) throw Error("Concurrent D2 requests");
			busy = true;
			try {
				if (type === "compile") {
					assert.doesNotMatch(request.data.fs.index, /SECRET/);
					onCompile?.();
				}
				const data =
					type === "render"
						? await d2.render(request.data.diagram, request.data.options)
						: await d2[type](request.data);
				this.onmessage({ data: { type: "result", id, data } });
			} catch (error) {
				this.onmessage({ data: { type: "error", id, error } });
			} finally {
				busy = false;
			}
		}
		terminate() {}
	}
	t.mock.timers.enable({ apis: ["setTimeout"] });
	t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array()));
	const original = Object.getOwnPropertyDescriptor(globalThis, "Worker");
	Object.defineProperty(globalThis, "Worker", { value: Bridge, configurable: true });
	t.after(async () => {
		t.mock.timers.tick(45000);
		if (original) Object.defineProperty(globalThis, "Worker", original);
		else Reflect.deleteProperty(globalThis, "Worker");
		await d2.dispose();
	});
	return calls;
}

const signal = new AbortController().signal;
function flow(...groups: number[]): Flow {
	return {
		id: "test",
		name: "SECRET",
		project: "p",
		model: "",
		cron: "",
		zone: "UTC",
		enabled: true,
		mastra: true,
		workflow: true,
		steps: groups.flatMap((length) =>
			Array.from({ length }, (_, i) => ({
				prompt: "SECRET\na -> b",
				title: "SECRET",
				parallel: i > 0,
				approval: !i,
				condition: "",
				retries: 0,
			})),
		),
	};
}

function checkImage({ url, x, y, width, height, nodes, links }: Layout) {
	const prefix = "data:image/svg+xml;charset=utf-8,";
	assert.ok(url.startsWith(prefix));
	const svg = decodeURIComponent(url.slice(prefix.length));
	assert.ok(svg.includes(`viewBox="0 0 ${width} ${height}"`));
	assert.ok(svg.includes(`viewBox="${x} ${y} ${width} ${height}"`));
	assert.match(svg, /<rect [^>]+fill="transparent"/);
	assert.doesNotMatch(svg, /SECRET|<text|<marker|NaN|Infinity/);
	for (const n of nodes) {
		assert.ok(svg.includes(`<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}"`));
		assert.ok(n.x >= x && n.y >= y && n.x + n.width <= x + width && n.y + n.height <= y + height);
	}
	const paths = [...svg.matchAll(/<path d="M ([^"]+)"/g)];
	assert.equal(paths.length, links.length);
	for (const [i, path] of paths.entries()) {
		const coords = path[1]
			.replace(/ [LC] /, " ")
			.split(" ")
			.map(Number);
		const mid = (j: number) =>
			coords.length === 4
				? (coords[j] + coords[j + 2]) / 2
				: (coords[j] + 3 * coords[j + 2] + 3 * coords[j + 4] + coords[j + 6]) / 8;
		assert.ok(Math.hypot(links[i].x - mid(0), links[i].y - mid(1)) < 0.5);
	}
}

it("lays out only real dependencies in model order and leaves room for insertion controls", async (t) => {
	native(t);
	const f = flow(2, 2, 1);
	for (const vertical of [false, true]) {
		const result = await layout(f, vertical, false, signal);
		checkImage(result);
		const { nodes, links } = result;
		assert.deepEqual(
			nodes.map((n) => n.index),
			[-1, 0, 1, 2, 3, 4],
		);
		assert.ok(nodes.every((n) => n.width === (vertical ? 166 : 192) && n.height === (vertical ? 100 : 98)));
		const axis = vertical ? "x" : "y";
		assert.ok(nodes[1][axis] < nodes[2][axis] && nodes[3][axis] < nodes[4][axis]);
		if (vertical) assert.equal(nodes[1].y - nodes[0].y - 100, 56);
		else assert.equal(nodes[1].x - nodes[0].x - 192, 90);
		assert.deepEqual(links.map((p) => `${p.from}:${p.to}`).sort(), [
			"-1:0",
			"-1:1",
			"0:2",
			"0:3",
			"1:2",
			"1:3",
			"2:4",
			"3:4",
		]);
		for (const p of links.filter((p) => p.from === -1 || p.to === 4)) {
			const a = nodes[p.from + 1];
			const b = nodes[p.to + 1];
			assert.equal(p.x, (a.x + b.x + a.width) / 2);
			assert.equal(p.y, (a.y + b.y + a.height) / 2);
		}
		const dense = await layout(flow(3, 3, 3, 3, 3, 3, 2), vertical, true, signal);
		checkImage(dense);
		assert.equal(dense.nodes.length, 21);
		assert.equal(dense.links.length, 54);
		for (const p of dense.links)
			for (const q of dense.links) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 32);
	}
});

it("keeps independent world positions through cached renders, ignores offsets on mobile and permits extreme moves", async (t) => {
	const calls = native(t);
	const f = flow(1, 2, 1);
	const initial = layout(f, false, false, signal);
	f.steps[0].offset = { x: -850, y: -320 };
	const updated = layout(f, false, true, signal);
	f.steps[2].offset = { x: -282, y: 80 };
	const [base, moved, next] = await Promise.all([initial, updated, layout(f, false, true, signal)]);
	checkImage(moved);
	assert.ok(moved.x < base.x && moved.y < base.y);
	const first = base.nodes[1];
	assert.deepEqual(moved.nodes[1], { ...first, x: first.x - 850, y: first.y - 320 });
	assert.deepEqual(moved.nodes.slice(2), base.nodes.slice(2));
	checkImage(next);
	assert.deepEqual(next.nodes[1], moved.nodes[1]);
	assert.equal(next.nodes[3].x, base.nodes[3].x - 282);
	f.steps[2].offset = { x: 2001, y: 0 };
	await assert.rejects(layout(f, false, false, signal), /Position/);
	assert.deepEqual(calls, ["init", "compile", "render", "render", "render"]);
	const vertical = await layout(f, true, false, signal);
	const plain = await layout(flow(1, 2, 1), true, false, signal);
	assert.deepEqual(vertical.nodes, plain.nodes);
	assert.deepEqual(vertical.links, plain.links);
	const longest = flow(...Array(20).fill(1));
	longest.steps[0].offset = { x: -2000, y: -2000 };
	longest.steps[19].offset = { x: 2000, y: 2000 };
	checkImage(await layout(longest, false, false, signal));
});

it("serializes callers, reuses a cancelled compile and recovers after a legacy diagram error", async (t) => {
	const abort = new AbortController();
	const calls = native(t, () => abort.abort());
	const f = flow(1);
	await assert.rejects(layout(f, false, false, AbortSignal.abort()), { name: "AbortError" });
	const [, a, b] = await Promise.all([
		assert.rejects(layout(f, false, false, abort.signal), { name: "AbortError" }),
		layout(f, false, false, signal),
		layout(f, false, true, signal),
	]);
	assert.deepEqual(calls, ["init", "compile", "render", "render"]);
	assert.deepEqual(a.nodes, b.nodes);
	assert.notEqual(a.url, b.url);
	await assert.rejects(diagram("x -> (", false, signal));
	assert.match(await diagram("x -> y", false, signal), /^<svg /);
	assert.deepEqual(calls.slice(-3), ["renderSVG", "init", "renderSVG"]);
	const empty = await layout(flow(), false, false, signal);
	assert.equal(empty.nodes[0].index, -1);
	assert.equal(empty.links.length, 0);
	checkImage(empty);
});
