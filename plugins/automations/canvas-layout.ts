import type { Connection } from "@d2lang/d2";
import { renderDiagram } from "./diagram.ts";
import { groupIndices } from "./engine.ts";
import type { Flow } from "./model.ts";

export type Point = { x: number; y: number };
export interface Layout {
	url: string;
	x: number;
	y: number;
	width: number;
	height: number;
	nodes: { index: number; x: number; y: number; width: number; height: number }[];
	links: { from: number; to: number; x: number; y: number }[];
}

type Card = Layout["nodes"][number];
type Placement = Point & { branch?: number };

// Only fixed statements and absolute indices reach D2, never prompts, labels or offsets.
// ELK keeps the order of parallel branches even between two fully connected groups.
function definition(flow: Flow, vertical: boolean) {
	if (flow.steps.length > 20) throw Error("Vingt étapes au maximum.");
	const lines = [
		`direction: ${vertical ? "down" : "right"}`,
		"style.fill: transparent",
		"vars.d2-config.layout-engine: elk",
		"vars.d2-config.data: {",
		"  elk-forceNodeModelOrder: true",
		`  elk-nodeNode: ${vertical ? 14 : 36}`,
		`  elk-nodeNodeBetweenLayers: ${vertical ? 56 : 90}`,
		`  elk-edgeNodeBetweenLayers: ${vertical ? 20 : 24}`,
		"  elk-edgeEdgeBetweenLayers: 12",
		"}",
		`classes.card: {width: ${vertical ? 166 : 192}; height: ${vertical ? 100 : 98}; style: {opacity: 0; stroke-width: 0; border-radius: 0; fill: transparent}}`,
		'n0: "" {class: card}',
	];
	// Snapshot the placements as we build the source: the caller may edit the draft
	// while this render is still queued. Branch numbers are relative to the group centre.
	const placements: Placement[] = [{ x: 0, y: 0 }];
	let previous = [-1];
	for (let i = 0; i < flow.steps.length; ) {
		const group = groupIndices(flow, i);
		if (group.length > 3) throw Error("Trois étapes en parallèle au maximum.");
		for (const index of group) {
			const offset = vertical ? undefined : flow.steps[index].offset;
			const x = offset?.x ?? 0;
			const y = offset?.y ?? 0;
			if (![x, y].every((v) => Number.isInteger(v) && Math.abs(v) <= 2000))
				throw Error("Position de carte invalide.");
			placements.push({ x, y, branch: group.length > 1 ? index - i - (group.length - 1) / 2 : undefined });
			lines.push(`n${index + 1}: "" {class: card}`);
			for (const parent of previous) lines.push(`n${parent + 1} -- n${index + 1}`);
		}
		i += group.length;
		previous = group;
	}
	return { source: lines.join("\n"), placements };
}

function move(point: Point, offset: Point): Point {
	return { x: point.x + offset.x, y: point.y + offset.y };
}

// Fan-outs and joins share the centred + port. Keep ELK's separate ports for
// many-to-many edges, smoothing the elbows with D2's cubic renderer.
function curve(edge: Connection, start: Card, end: Card, placements: Placement[], vertical: boolean): Point {
	const from = placements[start.index + 1];
	const to = placements[end.index + 1];
	const a = move(edge.route[0], from);
	const b = move(edge.route.at(-1), to);
	let shift = 0;
	if (from.branch !== undefined && to.branch !== undefined) {
		// Spread coincident insertion points on crossing edges. A 22px control-point shift
		// moves the centre of a cubic by 16.5px (33px between the two opposing directions).
		const delta = to.branch - from.branch;
		shift = Math.sign(delta) * (Math.abs(delta) === 2 ? 44 : 22);
	} else if (from.branch !== to.branch) {
		if (vertical) {
			a.x = start.x + start.width / 2;
			b.x = end.x + end.width / 2;
		} else {
			a.y = start.y + start.height / 2;
			b.y = end.y + end.height / 2;
		}
	}
	// Switch faces if a manual move puts the next card behind the first one.
	let outside = false;
	if (!vertical && b.x <= a.x) {
		if (end.x + end.width < start.x) {
			a.x = start.x;
			b.x = end.x + end.width;
		} else if (Math.abs(start.y - end.y) > start.height) {
			vertical = true;
			a.x = start.x + start.width / 2;
			b.x = end.x + end.width / 2;
			a.y = start.y < end.y ? start.y + start.height : start.y;
			b.y = start.y < end.y ? end.y : end.y + end.height;
		} else {
			// Even touching/overlapping cards must not give D2 a zero-length tangent.
			outside = true;
			b.x = end.x + end.width;
			if (a.y === b.y) {
				a.y -= 10;
				b.y += 10;
			}
		}
	}
	const axis = vertical ? "y" : "x";
	const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
	if (vertical ? a.x === b.x : a.y === b.y) {
		edge.route = [a, b];
		return middle;
	}
	const room = Math.max(0, Math.abs(b[axis] - a[axis]) / 2 - 1);
	const elbow = outside ? Math.max(a.x, b.x) + 72 : middle[axis] + Math.max(-room, Math.min(shift, room));
	edge.isCurve = true;
	edge.route = [a, { ...a, [axis]: elbow }, { ...b, [axis]: elbow }, b];
	middle[axis] = (middle[axis] + 3 * elbow) / 4;
	return middle;
}

export async function layout(flow: Flow, vertical: boolean, dark: boolean, signal: AbortSignal): Promise<Layout> {
	const nodes: Layout["nodes"] = [];
	const links: Layout["links"] = [];
	const indexOf = (id: string) => Number(id.slice(1)) - 1;
	const { source, placements } = definition(flow, vertical);
	const svg = await renderDiagram(source, dark, signal, (graph) => {
		for (const shape of graph.shapes) {
			const index = indexOf(shape.id);
			shape.pos = move(shape.pos, placements[index + 1]);
			nodes[index + 1] = { index, ...shape.pos, width: shape.width, height: shape.height };
		}
		for (const edge of graph.connections) {
			const from = indexOf(edge.src);
			const to = indexOf(edge.dst);
			edge.stroke = dark ? "#a29bb7" : "#89839d";
			edge.strokeWidth = 1.6;
			const point = curve(edge, nodes[from + 1], nodes[to + 1], placements, vertical);
			links.push({ from, to, ...point });
		}
	});
	// The outer SVG starts at (0,0); the nested D2 viewBox is in the same world as
	// the shapes. Moving a card past the origin changes the image, not its neighbours.
	const view = /<svg [^>]*>\s*<svg [^>]*viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/.exec(svg);
	if (!view) throw Error("Dimensions du canevas D2 absentes.");
	const [, x, y, width, height] = view.map(Number);
	return { url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, x, y, width, height, nodes, links };
}
