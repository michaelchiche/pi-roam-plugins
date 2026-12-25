import assert from "node:assert/strict";
import { it } from "node:test";
import { createLanguage } from "@earendil-works/pi-roam/v1";
import { chartFor, spec } from "../flint.ts";
import { messages } from "../messages.ts";

const fr = messages.in(createLanguage("fr", { catalogs: new Map(), own: new Map(), locales: [] }, () => assert.fail()));

const data = [
	{ étape: "Lecture", durée: 4 },
	{ étape: "Analyse", durée: 12 },
	{ étape: "Validation", durée: 7 },
];
const base = { type: "bar", title: "Durée en secondes", data, x: "étape", y: "durée" };
const compile = (raw: object) => chartFor(spec(JSON.stringify(raw)).input, false);

it("compiles shorthand and Flint chart inputs identically, preserving units and rows", () => {
	const chart = spec(JSON.stringify(base));
	const full = spec(
		JSON.stringify({
			data: { values: data },
			chart_spec: { title: base.title, chartType: "Bar Chart", encodings: { x: { field: "étape" }, y: "durée" } },
			semantic_types: { durée: "Quantity" },
		}),
	);
	assert.deepEqual(chart, full);
	const config = chartFor(full.input, true);
	assert.equal(config.type, "bar");
	assert.deepEqual(config.data.datasets[0].data, [4, 12, 7]);
	assert.deepEqual(config.data.labels, ["Lecture", "Analyse", "Validation"]);
});

it("selects the requested Flint templates for series, areas, pie, doughnut, scatter", () => {
	assert.equal(compile({ ...base, type: "line" }).type, "line");
	const area = compile({ ...base, type: "area" }).data.datasets[0];
	assert.ok("fill" in area && area.fill === "origin");
	assert.equal(compile({ ...base, type: "pie" }).type, "pie");
	assert.equal(compile({ ...base, type: "doughnut" }).type, "doughnut");
	assert.deepEqual(
		compile({
			...base,
			type: "scatter",
			data: [
				{ étape: 1, durée: 2 },
				{ étape: 3, durée: 4 },
			],
		}).data.datasets[0].data,
		[
			{ x: 1, y: 2 },
			{ x: 3, y: 4 },
		],
	);
	for (const type of ["stacked", "grouped"]) {
		const two = compile({
			...base,
			type,
			color: "série",
			data: ["A", "B"].flatMap((série) => data.map((row) => ({ ...row, série }))),
		});
		assert.deepEqual(
			two.data.datasets.map((d) => d.label),
			["A", "B"],
		);
	}
});

it("only accepts local bounded JSON input, no remote data, prototype keys, backend specs or callbacks", () => {
	for (const raw of [
		"mal formé",
		"[]",
		"null",
		'{"__proto__":{"polluted":true}}',
		JSON.stringify({ ...base, options: { plugins: { tooltip: { callbacks: "alert(1)" } } } }),
		JSON.stringify({ ...base, data: [] }),
		JSON.stringify({ ...base, x: "constructor" }),
		JSON.stringify({ ...base, x: "absent" }),
		JSON.stringify({ ...base, type: "javascript" }),
		JSON.stringify({ ...base, data: [{ étape: "a", durée: "NaN" }] }),
		JSON.stringify({ ...base, data: new Array(1001).fill(data[0]) }),
		JSON.stringify({ ...base, type: "pie", data: [{ étape: "a", durée: -3 }] }),
		JSON.stringify({
			chart_spec: { chartType: "Bar Chart", encodings: { x: "a", y: "b" } },
			data: { url: "https://example.org" },
		}),
		JSON.stringify({ ...base, title: "x".repeat(65000) }),
	])
		assert.throws(() => spec(raw));
});

it("does not sum distinct series for a plain bar chart with color", () => {
	const data = [
		{ mois: "janvier", série: "A", valeur: 4 },
		{ mois: "janvier", série: "B", valeur: 7 },
	];
	const fields = { x: "mois", y: "valeur", color: "série" };
	for (const chart of [
		{ type: "bar", ...fields, data },
		{ chart_spec: { chartType: "Bar Chart", encodings: fields }, data: { values: data } },
	]) {
		const result = compile(chart);
		assert.equal(result.notice, undefined);
		assert.deepEqual(
			result.data.datasets.map((item) => [item.label, item.data]),
			[
				["A", [4]],
				["B", [7]],
			],
		);
	}
});

it("reports category truncation without dropping rows from the table", () => {
	const data = Array.from({ length: 150 }, (_, i) => ({ étape: `Étape ${i}`, durée: i }));
	const chart = spec(JSON.stringify({ ...base, data }));
	const result = chartFor(chart.input, false);
	const shown = result.data.datasets[0].data.length;
	assert.ok(shown < 150);
	assert.ok(result.notice?.includes(`${shown} of 150 values`));
	assert.ok(chartFor(chart.input, false, fr).notice?.includes(`${shown} valeurs sur 150`));
	assert.deepEqual(chart.values, data);
});

it("localizes generated titles and validation without translating the user's columns or explicit title", () => {
	const raw = JSON.stringify({ ...base, title: undefined });
	assert.equal(spec(raw).title, "durée by étape");
	assert.equal(spec(raw, fr).title, "durée par étape");
	assert.equal(spec(JSON.stringify(base)).title, base.title);
	assert.throws(() => spec("{"), /Invalid JSON/);
	assert.throws(() => spec("{", fr), /JSON non valide/);
	const invalidRow = JSON.stringify({ ...base, data: [{}] });
	assert.throws(() => spec(invalidRow), /étape, row 1/);
	assert.throws(() => spec(invalidRow, fr), /étape, ligne 1/);
});
