import type { CompileResponse, Text as Label, ThemeOverrides } from "@d2lang/d2";
import color from "@kurkle/color";

type Paint = ReturnType<typeof color>;

// WCAG relative luminance in linear sRGB, with the contrast ratio's offset.
function weight({ rgb: { r, g, b } }: Paint) {
	function linear(channel: number) {
		const c = channel / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	}
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b) + 0.05;
}

// Work on D2's laid-out labels, not the source or SVG. The renderer owns the CSS
// classes, multiline tspans and arrow markers; only change a label's ink.
export function adjustContrast({ diagram, graph, renderOptions }: CompileResponse) {
	const palette = graph.theme?.colors;
	function paint(name: string | undefined, below?: Paint, opacity = 1): Paint | undefined {
		if (!name) return below;
		const key = name.toLowerCase() as keyof ThemeOverrides;
		const css: string = renderOptions.themeOverrides?.[key] ?? palette?.neutrals?.[key] ?? palette?.[key] ?? name;
		const ink = color(css);
		if (!ink.valid) return; // No single luminance for a gradient.
		if (!ink.rgb.a) return below;
		return opacity === 1 ? ink : below && ink.mix(below, opacity);
	}

	// D2 emits containers before their contents. Find the enclosing surface even
	// when a quoted ID or one end of a connection itself contains dots.
	const surfaces = new Map<string, Paint | undefined>();
	const lengths = new Set<number>();
	const paper = paint(diagram.root.fill);
	function behind(id: string) {
		for (let dot = id.lastIndexOf("."); dot > 0; dot = id.lastIndexOf(".", dot - 1)) {
			if (!lengths.has(dot)) continue; // Don't hash every prefix of a long dotted label.
			const parent = id.slice(0, dot);
			if (surfaces.has(parent)) return surfaces.get(parent);
		}
		return paper;
	}

	function adjust(label: Label, below: Paint | undefined, opacity: number, fill?: string, fillOpacity = 1) {
		if (!label.label) return;
		const alpha = opacity * (label.labelOpacity ?? 1);
		const background = paint(label.labelFill ?? fill, below, alpha * fillOpacity);
		if (!background || !paint(label.color)) return;
		const bg = weight(background);
		// Keep readable author colors first, then prefer the active theme's neutrals.
		for (const name of [label.color, "N1", "N7", "#000", "#fff"]) {
			const ink = paint(name, below, alpha);
			if (!ink) continue;
			const fg = weight(ink);
			if (Math.max(fg, bg) / Math.min(fg, bg) >= 4.5) {
				label.color = name;
				return;
			}
		}
	}

	for (const shape of diagram.shapes) {
		const below = behind(shape.id);
		lengths.add(shape.id.length);
		surfaces.set(shape.id, paint(shape.fill, below, shape.opacity));
		if (!("label" in shape) || ["code", "class", "sql-table"].includes(shape.type)) continue;
		const outside = shape.labelPosition?.startsWith("OUTSIDE") || (shape.type === "text" && !shape.language);
		adjust(shape, below, shape.opacity, outside ? undefined : shape.fill);
	}
	for (const edge of diagram.connections) {
		// The default label wash is translucent, independent of the line's stroke.
		if (edge.label) adjust(edge, behind(edge.id), edge.opacity, edge.fill, edge.fillOpacity);
		if (edge.srcLabel) adjust(edge.srcLabel, behind(edge.src), edge.opacity);
		if (edge.dstLabel) adjust(edge.dstLabel, behind(edge.dst), edge.opacity);
	}
}
