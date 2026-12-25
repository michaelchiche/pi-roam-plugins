import assert from "node:assert/strict";
import { it } from "node:test";
import { D2 } from "@d2lang/d2";
import { adjustContrast } from "../contrast.ts";

// Exercise the real WASM renderer, including theme classes and multiline tspans.
async function render(d2: D2, themeID: number, source: string) {
	const result = await d2.compile(source, { themeID, pad: 18, scale: 1, noXMLTag: true, animateInterval: 0 });
	adjustContrast(result);
	const svg = await d2.render(result.diagram, result.renderOptions);
	const labels = Object.fromEntries(
		Array.from(svg.matchAll(/<text [^>]*fill="([^"]+)"[^>]*>(.*?)<\/text>/gs), ([, ink, label]) => [
			label.replace(/<\/?tspan[^>]*>/g, ""),
			ink,
		]),
	);
	return { svg, labels };
}

for (const theme of [0, 200]) {
	const dark = theme === 200;
	const onLight = dark ? "#1E1E2E" : "#0A0F25";
	const onDark = dark ? "#CDD6F4" : "#FFFFFF";
	it(`D2 theme ${theme}: uses the surface under each node, container and arrow label`, async (t) => {
		const d2 = new D2();
		t.after(() => d2.dispose());
		const { svg, labels } = await render(
			d2,
			theme,
			`batch: Group {
				style.fill: "#e9d5ff"
				test: "Shell\\nTests" {style.fill: "#dbeafe"}
				check: Verify {style.fill: "#142239"; shape: diamond}
				memo: Note {shape: text}
				test -> check: "Oui\\nNon" {
					style.fill: "#fef3c7"
					style.stroke: "#285590"
					source-arrowhead: Start {style.fill: navy}
					target-arrowhead: Stop {style.fill: LightBlue}
				}
			}
			inner: Inside {style.fill: "#d1fae5"; label.near: top-center; plain: Plain}
			batch -> inner: Next`,
		);
		assert.deepEqual(labels, {
			Group: dark ? onDark : onLight, // Default container title is outside its box.
			Inside: onLight,
			ShellTests: onLight,
			Verify: onDark,
			Note: onLight,
			Plain: dark ? onDark : onLight,
			OuiNon: dark ? onLight : "#676C7E",
			Start: onDark,
			Stop: onLight,
			Next: dark ? "#BAC2DE" : "#676C7E",
		});
		assert.match(svg, /<rect [^>]*fill="#dbeafe"/);
		assert.match(svg, /<polygon [^>]*fill="#285590"/);
	});

	it(`D2 theme ${theme}: preserves readable colors and uses the unrounded 4.5:1 threshold`, async (t) => {
		const d2 = new D2();
		t.after(() => d2.dispose());
		const { labels } = await render(
			d2,
			theme,
			`style.fill: "#151515"
			A: Keep {style.fill: white; style.font-color: "#767676"}
			B: Change {style.fill: "#fff"; style.font-color: "#777"}
			C: Middle {style.fill: "#777"; style.font-color: "#777"}
			D: Accent {style.fill: navy; style.font-color: gold}
			E: Gradient {style.fill: "linear-gradient(white, black)"; style.font-color: "#333"}
			F: Ghost {style.fill: transparent}
			A -> B: Named {style.fill: "#112"; style.font-color: pink}
			B -> C: Faint {style.fill: "#112"; style.font-color: "#222"}
			C -> F: Wash`,
		);
		assert.deepEqual(labels, {
			Keep: "#767676", // 4.54 on white
			Change: onLight, // #777 would be 4.48 on white
			Middle: "#000", // Neither theme neutral reaches 4.5.
			Accent: "gold",
			Gradient: "#333",
			Ghost: onDark,
			Named: "pink",
			Faint: onDark,
			Wash: dark ? "#BAC2DE" : onLight, // The 86% white wash lets dark paper through.
		});
	});
}
