import assert from "node:assert/strict";
import { it } from "node:test";
import { diagnostic } from "../diagnostics.ts";
import { due, parameters, render, validate, validateParams } from "../engine.ts";
import type { Flow, Step } from "../model.ts";
import { translator } from "../text.ts";

const step: Step = { prompt: "Résume le journal.", approval: false, condition: "", retries: 0 };
const manual: Flow = {
	id: "",
	name: "Rapport",
	project: "projet",
	model: "",
	cron: "",
	zone: "",
	enabled: true,
	steps: [step],
};
const scheduled = { ...manual, zone: "UTC", cron: "* * * * *" };

it("validates manual flows, project, model and step constraints", () => {
	validate(manual);
	validate({
		...manual,
		model: "openai/gpt-5",
		enabled: false,
		steps: [step, { ...step, condition: "OK", retries: 3 }],
	});
	validate({ ...manual, steps: Array(20).fill(step) });
	for (const patch of [
		{ name: "   " },
		{ project: "" },
		{ model: "gpt-5" },
		{ model: "provider/" },
		{ model: "/model" },
		{ steps: [] },
		{ steps: Array(21).fill(step) },
	])
		assert.throws(() => validate({ ...manual, ...patch }));
	for (const patch of [{ prompt: " " }, { condition: "OK" }, { retries: -1 }, { retries: 4 }, { retries: 1.5 }]) {
		assert.throws(() => validate({ ...manual, steps: [{ ...step, ...patch }] }), /step/i);
	}
});

it("bounds individual, total and expanded prompt sizes", () => {
	const long = { ...step, prompt: "a".repeat(16000) };
	validate({ ...manual, steps: [long, long, long] });
	assert.throws(() => validate({ ...manual, steps: [long, long, long, step] }), /total/);
	assert.throws(() => validate({ ...manual, steps: [{ ...step, prompt: `${long.prompt}!` }] }), /prompt/);
	const flow = { ...manual, steps: [step, { ...step, prompt: "{{previous}}".repeat(4) }] };
	assert.equal(render(flow, 1, {}, long.prompt).length, 64000);
	assert.throws(() => render(flow, 1, {}, `${long.prompt}!`), /too long/);
	const mixed = { ...manual, steps: [step, { ...step, prompt: "Lis {{previous}}" }] };
	assert.throws(() => render(mixed, 1, {}, "b".repeat(64000)), /too long/);
});

it("limits the number and length of distinct parameter names", () => {
	const names = Array.from({ length: 33 }, (_, i) => `{{nom_${i}}}`);
	for (const prompt of [names.join(" "), `{{${"a".repeat(65)}}}`]) {
		assert.throws(() => validate({ ...manual, steps: [{ ...step, prompt }] }), /parameters/);
	}
});

it("collects unique names in order and substitutes previous output and literal values just once", () => {
	const flow = {
		...manual,
		steps: [
			{ ...step, prompt: "Lis {{ticket}} pour {{ équipe_2 }}" },
			{ ...step, prompt: "{{previous}} / {{ticket}} / {{ticket}}" },
		],
	};
	const params = { ticket: "$& {{previous}}", équipe_2: "A" };
	validate(flow);
	assert.deepEqual(parameters(flow), ["ticket", "équipe_2"]);
	validateParams(flow, params);
	assert.equal(render(flow, 0, params, ""), "Lis $& {{previous}} pour A");
	assert.equal(render(flow, 1, params, "{{ticket}}"), "{{ticket}} / $& {{previous}} / $& {{previous}}");
	assert.throws(() => validateParams(flow, { ...params, previous: "faux" }), /Unexpected/);
	assert.throws(() => validateParams(flow, { ticket: "123" }), /équipe_2/);
	for (const ticket of [" ", "x".repeat(4001)])
		assert.throws(() => validateParams(flow, { ...params, ticket }), /ticket/);
	assert.throws(() => validateParams({ ...manual, steps: [{ ...step, prompt: "{{toString}}" }] }, {}), /Missing/);
});

it("only triggers enabled schedules; even paused schedules cannot ask for input", () => {
	const now = Date.parse("2026-01-01T12:13:59.999Z");
	assert.equal(due(manual, now), false);
	assert.equal(due({ ...scheduled, enabled: false }, now), false);
	assert.equal(due(scheduled, now), true);
	validate({ ...scheduled, steps: [step, { ...step, prompt: "Traduis {{previous}}" }] });
	for (const enabled of [true, false]) {
		assert.throws(
			() => validate({ ...scheduled, enabled, steps: [{ ...step, prompt: "{{ticket}}" }] }),
			/parameters/,
		);
	}
});

it("rejects malformed, out-of-range and non-numeric cron fields and invalid time zones", () => {
	for (const cron of [
		" ",
		"* * * *",
		"* * * * * *",
		"60 * * * *",
		"0 24 * * *",
		"0 0 0 * *",
		"0 0 * 13 *",
		"0 0 * * 8",
		"* * * * MON",
		"* * * * 6-1",
		"*/0 * * * *",
		"-1 * * * *",
		"1,,3 * * * *",
		"3.5 * * * *",
		"1-4/2/2 * * * *",
	])
		assert.throws(() => validate({ ...scheduled, cron }), /[Cc]ron/, cron);
	for (const zone of ["", "Europe/Inconnue", "+02:00"])
		assert.throws(() => validate({ ...scheduled, zone }), /time zone/);
});

it("matches numeric lists, ranges and steps in the local minute, including midnight", () => {
	const flow = { ...scheduled, cron: "0-30/15,50 0,9-17 * 1,3 1-5", zone: "Europe/Paris" };
	validate(flow);
	for (const instant of ["2026-01-04T23:00:59Z", "2026-01-05T08:15:00Z", "2026-03-30T15:50:00Z"]) {
		assert.equal(due(flow, Date.parse(instant)), true, instant);
	}
	for (const instant of [
		"2026-01-05T08:45:00Z",
		"2026-01-05T17:15:00Z",
		"2026-01-04T08:15:00Z",
		"2026-02-02T08:15:00Z",
	]) {
		assert.equal(due(flow, Date.parse(instant)), false, instant);
	}
});

it("uses cron day semantics and accepts both Sunday numbers", () => {
	const sunday = Date.parse("2026-01-04T00:00:00Z");
	for (const cron of ["*/15 * * * 0", "0 0 * * 7", "0 0 1 * 7", "0 0 4 * 1"])
		assert.ok(due({ ...scheduled, cron }, sunday));
	for (const cron of ["0 0 * * 1", "0 0 1 * *", "0 0 1 * 1", "0 0 */2 * 0"])
		assert.ok(!due({ ...scheduled, cron }, sunday));
});

it("matches both real occurrences of a repeated local minute and none in a DST gap", () => {
	const flow = { ...scheduled, cron: "30 2 * * *", zone: "Europe/Paris" };
	for (const hour of ["00", "01"]) {
		assert.equal(due(flow, Date.parse(`2026-03-29T${hour}:30:00Z`)), false);
		assert.equal(due(flow, Date.parse(`2026-10-25T${hour}:30:00Z`)), true);
	}
});

it("localizes stored diagnostics, preserving unrecognized replies and English fallback", () => {
	const fr = translator("fr-FR");
	const en = translator("it");
	assert.equal(diagnostic("Step 2 · Send attempt 3 reserved", fr), "Étape 2 · Envoi 3 réservé");
	assert.equal(diagnostic("Étape 2 · Réponse reçue", en), "Step 2 · Reply received");
	assert.equal(diagnostic("No pending approval.", fr), "Aucune validation en attente.");
	assert.equal(diagnostic("Custom: No pending approval.", fr), "Custom: No pending approval.");
	assert.throws(() => validate({ ...manual, steps: [] }, fr), /entre 1 et 20 étapes/);
});
