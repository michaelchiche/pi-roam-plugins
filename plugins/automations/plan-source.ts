import { groupIndices } from "./engine.ts";
import type { Flow } from "./model.ts";

// Do not interpolate arbitrary D2. Only numbers, fixed statements and bounded plain-text captions.
function caption(text: string) {
	const plain = text
		.normalize("NFC")
		.replace(/[^\p{L}\p{M}\p{N} ’,.-]+/gu, " ")
		.replace(/ +/g, " ")
		.trim();
	const letters = Array.from(plain);
	return letters.length > 21 ? `${letters.slice(0, 20).join("").trimEnd()}…` : plain || "Consigne libre";
}
export function planSource(flow: Flow, titles: string[]): string {
	const lines = ["direction: down", "style.fill: transparent"];
	let parents = ["start"];
	lines.push('start: "Départ" {shape: oval}');
	for (let i = 0; i < flow.steps.length; ) {
		const group = groupIndices(flow, i);
		if (flow.steps[i].approval) {
			lines.push(`gate${i}: "Votre accord" {shape: hexagon; style.stroke-dash: 3}`);
			for (const p of parents) lines.push(`${p} -> gate${i}`);
			parents = [`gate${i}`];
		} else if (parents.length > 1 && group.length > 1) {
			lines.push(`join${i}: "Réunir les réponses" {shape: oval}`);
			for (const p of parents) lines.push(`${p} -> join${i}`);
			parents = [`join${i}`];
		}
		// D2 0.12 (dagre) lays out parallel siblings right to left. Keep their visible numbering ascending.
		for (const n of group.toReversed()) {
			lines.push(`s${n}: "${n + 1}. ${caption(titles[n] ?? "")}" {style.border-radius: 10}`);
			for (const p of parents) lines.push(`${p} -> s${n}`);
		}
		parents = group.map((n) => `s${n}`);
		i += group.length;
	}
	lines.push('end: "Résultat" {shape: oval}');
	for (const p of parents) lines.push(`${p} -> end`);
	return lines.join("\n");
}
