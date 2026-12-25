import type { ChartConfiguration } from "chart.js";
import { assembleChartjs } from "flint-chart/chartjs";
import type { ChartAssemblyInput, ChartWarning } from "flint-chart/core";

// Only the semantic layer of Flint, never an executable backend spec. Keep the shorthand and
// the standard ChartAssemblyInput on the same path, with a closed set of supported channels.
const kinds = new Map([
	["bar", "Bar Chart"],
	["line", "Line Chart"],
	["area", "Area Chart"],
	["scatter", "Scatter Plot"],
	["pie", "Pie Chart"],
	["doughnut", "Doughnut Chart"],
	["stacked", "Stacked Bar Chart"],
	["grouped", "Grouped Bar Chart"],
]);
function object(value: unknown, keys?: readonly string[]): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Objet JSON attendu.");
	for (const key of Object.keys(value)) {
		if (key in Object.prototype || key === "prototype" || (keys && !keys.includes(key)))
			throw Error(`Clé non prise en charge : ${key.slice(0, 40)}.`);
	}
	return value as Record<string, unknown>;
}
function word(value: unknown) {
	if (typeof value !== "string" || !value.trim() || value.length > 160) throw Error("Texte absent ou trop long.");
	return value;
}
function field(value: unknown) {
	const name = word(typeof value === "string" ? value : object(value, ["field"]).field);
	if (name in Object.prototype || name === "prototype") throw Error("Nom de champ réservé.");
	return name;
}
export function spec(source: string) {
	if (source.length > 64000) throw Error("Graphique limité à 64 000 caractères.");
	let parsed: unknown;
	try {
		parsed = JSON.parse(source);
	} catch {
		throw Error("JSON non valide. Vérifie les guillemets et les virgules.");
	}
	const full = object(parsed).chart_spec !== undefined;
	const raw = object(
		parsed,
		full ? ["chart_spec", "semantic_types", "data"] : ["type", "x", "y", "color", "data", "title", "semantic_types"],
	);
	const config = full ? object(raw.chart_spec, ["chartType", "title", "encodings"]) : raw;
	const requested = full ? word(config.chartType) : kinds.get(word(config.type));
	if (!requested || !Array.from(kinds.values()).includes(requested))
		throw Error("Type de graphique non pris en charge.");
	const circular = requested === "Pie Chart" || requested === "Doughnut Chart";
	const grouping = requested === "Grouped Bar Chart" ? "group" : "color";
	const channels = full ? object(config.encodings, circular ? ["color", "size"] : ["x", "y", grouping]) : raw;
	const x = field(full && circular ? channels.color : channels.x);
	const y = field(full && circular ? channels.size : channels.y);
	const series = full ? channels[grouping] : channels.color;
	const color = !circular && series !== undefined ? field(series) : undefined;
	// Flint's plain bar template sums values for the same category, ignoring the color channel.
	const type = requested === "Bar Chart" && color ? "Grouped Bar Chart" : requested;
	if (!color && ["Grouped Bar Chart", "Stacked Bar Chart"].includes(type)) throw Error("Champ de série manquant.");
	const fields = color ? [x, y, color] : [x, y];
	if (new Set(fields).size !== fields.length) throw Error("Champs identiques.");
	const rows = full ? object(raw.data, ["values"]).values : raw.data;
	if (!Array.isArray(rows) || !rows.length || rows.length > 1000)
		throw Error("Fournis entre 1 et 1 000 lignes dans data.");
	const values = rows.map((entry, i) => {
		const row = object(entry);
		const result: Record<string, string | number> = {};
		for (const key of fields) {
			const val = row[key];
			const numeric = key === y || (key === x && type === "Scatter Plot");
			if (typeof val === "number" && Number.isFinite(val) && Math.abs(val) < 1e100) {
				result[key] = val;
			} else if (
				!numeric &&
				typeof val === "string" &&
				val.trim() &&
				val.length <= 120 &&
				!(val in Object.prototype) &&
				val !== "prototype"
			) {
				result[key] = val;
			} else throw Error(`Valeur manquante ou invalide : ${key}, ligne ${i + 1}.`);
		}
		if (circular && Number(result[y]) < 0) throw Error("Les secteurs demandent des valeurs positives.");
		return result;
	});
	if (color && new Set(values.map((row) => row[color])).size > 16) throw Error("Affiche au plus 16 séries.");
	if (circular && (rows.length > 32 || values.every((row) => !row[y])))
		throw Error("Fournis au plus 32 secteurs et un total positif.");
	const annotations = raw.semantic_types === undefined ? {} : object(raw.semantic_types);
	const semantic_types: Record<string, string> = {};
	for (const name of fields) {
		const fallback = name === y || (name === x && type === "Scatter Plot") ? "Quantity" : "Category";
		semantic_types[name] = annotations[name] === undefined ? fallback : word(annotations[name]);
	}
	const encodings: Record<string, { field: string }> = circular
		? { color: { field: x }, size: { field: y } }
		: { x: { field: x }, y: { field: y } };
	if (color) encodings[type === "Grouped Bar Chart" ? "group" : "color"] = { field: color };
	const input: ChartAssemblyInput = { data: { values }, semantic_types, chart_spec: { chartType: type, encodings } };
	return { input, title: config.title === undefined ? `${y} par ${x}` : word(config.title), fields, values };
}

export function chartFor(input: ChartAssemblyInput, dark: boolean) {
	const compiled = assembleChartjs(input) as ChartConfiguration & { _warnings?: ChartWarning[] };
	if (!compiled?.data?.datasets?.length) throw Error("Flint n’a produit aucune série.");
	const { type, data } = compiled;
	const ink = dark ? "#e4e6ed" : "#333943";
	const grid = dark ? "#ffffff22" : "#0000001a";
	// Preserve Flint's colors for categories and series. Give a single measure enough
	// contrast against Roam's muted code background, including the light theme.
	const measure = data.datasets[0];
	if (data.datasets.length === 1 && type === "bar" && typeof measure.backgroundColor === "string") {
		const color = dark ? "#74b9ed" : "#2369a1";
		measure.backgroundColor = color;
		measure.borderColor = color;
	}
	const options = compiled.options ?? {};
	options.animation = false;
	options.responsive = true;
	options.maintainAspectRatio = false;
	options.color = ink;
	if (options.plugins?.legend) options.plugins.legend.labels = { ...options.plugins.legend.labels, color: ink };
	for (const [axis, s] of Object.entries(options.scales ?? {})) {
		if (!s) continue;
		s.ticks = { ...s.ticks, color: ink, autoSkip: true, maxTicksLimit: axis === "x" ? 7 : 9 };
		if ("title" in s && s.title) s.title.color = ink;
		s.grid = { ...s.grid, color: grid };
	}
	// The axes may skip the native truncation label; keep the warning outside the canvas.
	const overflow = compiled._warnings?.find((w) => w.code === "overflow" && w.shown != null && w.total != null);
	const notice = overflow
		? `Graphique partiel : ${overflow.shown} valeurs sur ${overflow.total}${overflow.field ? ` pour « ${overflow.field} »` : ""}. Le tableau contient toutes les lignes.`
		: undefined;
	return { type, data, options, notice };
}
