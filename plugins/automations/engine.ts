import type { Flow, Params, Run } from "./model.ts";
import { english, type Text } from "./text.ts";

const placeholder = /\{\{\s*([\p{L}_][\p{L}\p{M}\d_-]*)\s*\}\}/gu;

export function groupIndices(flow: Flow, index: number): number[] {
	if (!Number.isInteger(index) || index < 0 || index >= flow.steps.length) return [];
	let first = index;
	while (first > 0 && flow.steps[first].parallel) first--;
	const ids = [first];
	while (flow.steps[first + ids.length]?.parallel) ids.push(first + ids.length);
	return ids;
}

// The visual order is stable even if the second model answers first.
export function groupOutput(run: Run, index: number): string {
	const ids = groupIndices(run.flow, index);
	if (!ids.length) throw Error("Unknown group.");
	const merged = ids
		.map((i) => {
			const branch = run.branches?.[i];
			if (branch?.phase !== "done") throw Error("Incomplete result.");
			return ids.length === 1 ? branch.output : `Step ${i + 1}: ${branch.output}`;
		})
		.join("\n");
	if (merged.length > 64000) throw Error("Group result too long (64,000 characters maximum).");
	return merged;
}

export function parameters(flow: Flow): string[] {
	const names = new Set<string>();
	for (const step of flow.steps) {
		for (const [, name] of step.prompt.matchAll(placeholder)) {
			if (name !== "previous") names.add(name);
		}
	}
	return [...names];
}

function text(t: Text, value: string, label: string, max: number, optional = false): void {
	if (typeof value !== "string" || (!optional && !value.trim()))
		throw new Error(t(`${label}: text required.`, `${label} : texte obligatoire.`));
	if (value.length > max)
		throw new Error(t(`${label}: ${max} characters maximum.`, `${label} : ${max} caractères maximum.`));
}

export function validateParams(flow: Flow, params: Params, t: Text = english): void {
	if (!params || typeof params !== "object" || Array.isArray(params))
		throw new Error(t("Invalid parameters.", "Paramètres invalides."));
	const names = parameters(flow);
	for (const name of names) {
		if (!Object.hasOwn(params, name))
			throw new Error(t(`Missing parameter: ${name}.`, `Paramètre manquant : ${name}.`));
		text(t, params[name], t(`Parameter “${name}”`, `Paramètre « ${name} »`), 4000);
	}
	if (Object.keys(params).some((key) => !names.includes(key)))
		throw new Error(t("Unexpected parameter.", "Paramètre inattendu."));
}

export function render(flow: Flow, index: number, params: Params, previous: string): string {
	// Use a single pass so neither input values nor model output become templates.
	const prompt = flow.steps[index].prompt;
	const tooLong = "Generated prompt too long (64,000 characters maximum).";
	let remaining = 64000;
	const result = prompt.replace(placeholder, (_, name: string) => {
		const value = name === "previous" ? previous : params[name];
		// Bound repeated substitutions before allocating the full string.
		remaining -= value.length;
		if (remaining < 0) throw new Error(tooLong);
		return value;
	});
	if (result.length > 64000) throw new Error(tooLong);
	return result;
}

export function validate(flow: Flow, t: Text = english): void {
	if (!flow || typeof flow.enabled !== "boolean")
		throw new Error(t("Invalid automation.", "Automatisation invalide."));
	text(t, flow.id, t("ID", "Identifiant"), 128, true);
	text(t, flow.name, t("Name", "Nom"), 120);
	text(t, flow.project, t("Project", "Projet"), 128);
	text(t, flow.model, t("Model", "Modèle"), 256, true);
	if (flow.model && !/^[^\s/]+(?:\/[^\s/]+)+$/.test(flow.model)) {
		throw new Error(
			t(
				"Model: enter provider/model or leave the field blank.",
				"Modèle : indiquez fournisseur/modèle ou laissez le champ vide.",
			),
		);
	}
	text(t, flow.cron, t("Cron expression", "Expression cron"), 256, true);
	text(t, flow.zone, t("Time zone", "Fuseau horaire"), 128, true);
	if (!Array.isArray(flow.steps) || flow.steps.length < 1 || flow.steps.length > 20) {
		throw new Error(t("Add between 1 and 20 steps.", "Ajoutez entre 1 et 20 étapes."));
	}
	if (flow.mastra !== undefined && typeof flow.mastra !== "boolean")
		throw Error(t("Invalid engine.", "Moteur invalide."));
	if (flow.mastra && flow.workflow !== true)
		throw Error(t("Mastra is only available for workflows.", "Mastra est réservé aux workflows."));
	let width = 0;
	let total = 0;
	for (const [index, step] of flow.steps.entries()) {
		const label = t(`Step ${index + 1}`, `Étape ${index + 1}`);
		if (!step || typeof step.approval !== "boolean")
			throw new Error(t(`${label}: invalid approval.`, `${label} : approbation invalide.`));
		if (step.title !== undefined) text(t, step.title, t(`${label}, name`, `${label}, nom`), 80, true);
		if (step.offset !== undefined) {
			const within = (v: number) => Number.isInteger(v) && Math.abs(v) <= 2000;
			if (!step.offset || !within(step.offset.x) || !within(step.offset.y))
				throw Error(t(`${label}: position outside the canvas.`, `${label} : position hors du canevas.`));
		}
		if ((step.title || step.offset) && flow.workflow !== true)
			throw Error(
				t(
					`${label}: these options are only available for workflows.`,
					`${label} : ces options sont réservées aux workflows.`,
				),
			);
		if (!flow.mastra && (step.parallel || step.model || step.thinking))
			throw Error(t(`${label}: these options require Mastra.`, `${label} : ces options nécessitent Mastra.`));
		if (flow.mastra) {
			if (step.parallel !== undefined && typeof step.parallel !== "boolean")
				throw Error(t(`${label}: invalid branch.`, `${label} : branche invalide.`));
			if (step.condition || step.retries !== 0)
				throw Error(
					t(
						`${label}: conditions and retries aren’t available with Mastra.`,
						`${label} : les conditions et les nouvelles tentatives ne sont pas disponibles avec Mastra.`,
					),
				);
			if (step.parallel && index === 0)
				throw Error(
					t(
						"The first step can’t join a previous step.",
						"La première étape ne peut pas rejoindre une étape précédente.",
					),
				);
			if (step.parallel && step.approval)
				throw Error(
					t(
						`${label}: request approval on the first step of the group.`,
						`${label} : demandez l’accord sur la première étape du groupe.`,
					),
				);
			width = step.parallel ? width + 1 : 1;
			if (width > 3)
				throw Error(t("At most three steps can run in parallel.", "Trois étapes en parallèle au maximum."));
			if (step.model !== undefined) text(t, step.model, t(`${label}, model`, `${label}, modèle`), 256, true);
			if (step.model && !/^[^\s/]+(?:\/[^\s/]+)+$/.test(step.model))
				throw Error(
					t(
						`${label}: use provider/model for the model.`,
						`${label} : modèle attendu au format fournisseur/modèle.`,
					),
				);
			if (step.thinking !== undefined && !["", "off", "minimal", "low", "medium", "high"].includes(step.thinking))
				throw Error(t(`${label}: invalid thinking level.`, `${label} : niveau de réflexion invalide.`));
			if (step.thinking && !(step.model || flow.model))
				throw Error(
					t(
						`${label}: choose a model to adjust thinking.`,
						`${label} : choisissez un modèle pour préciser la réflexion.`,
					),
				);
		}
		text(t, step.prompt, t(`${label}, prompt`, `${label}, consigne`), 16000);
		total += step.prompt.length;
		if (total > 48000)
			throw new Error(
				t(
					"Prompts cannot exceed 48,000 characters in total.",
					"Les consignes ne peuvent pas dépasser 48 000 caractères au total.",
				),
			);
		text(t, step.condition, `${label}, condition`, 1000, true);
		if (index === 0 && step.condition)
			throw new Error(
				t("The first step can’t have a condition.", "La première étape ne peut pas avoir de condition."),
			);
		if (!Number.isInteger(step.retries) || step.retries < 0 || step.retries > 3) {
			throw new Error(
				t(`${label}: enter between 0 and 3 retries.`, `${label} : indiquez entre 0 et 3 nouvelles tentatives.`),
			);
		}
	}
	const names = parameters(flow);
	if (names.length > 32 || names.some((name) => name.length > 64)) {
		throw new Error(
			t(
				"Use up to 32 parameters, with names of at most 64 characters.",
				"Utilisez au maximum 32 paramètres avec des noms de 64 caractères maximum.",
			),
		);
	}
	if (flow.cron) {
		if (names.length)
			throw new Error(
				t(
					"A scheduled automation cannot require parameters.",
					"Une automatisation planifiée ne peut pas demander de paramètres.",
				),
			);
		schedule(flow, t);
	}
}

function field(t: Text, source: string, min: number, max: number): Set<number> {
	const values = new Set<number>();
	const error = t(
		`Cron expression: invalid field “${source}” (values from ${min} to ${max}).`,
		`Expression cron : champ « ${source} » invalide (valeurs de ${min} à ${max}).`,
	);
	for (const item of source.split(",")) {
		const match = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(item);
		if (!match) throw new Error(error);
		const [, base, first, last, stride] = match;
		const start = base === "*" ? min : Number(first);
		const end = last ? Number(last) : base === "*" || stride ? max : start;
		const step = Number(stride ?? 1);
		if (start < min || end > max || start > end || step < 1 || step > max - min + 1) throw new Error(error);
		for (let n = start; n <= end; n += step) values.add(n);
	}
	return values;
}

function schedule(flow: Flow, t: Text = english) {
	const parts = flow.cron.trim().split(/\s+/);
	if (parts.length !== 5)
		throw new Error(
			t(
				"Cron expression: enter minute, hour, day of month, month and day of week.",
				"Expression cron : indiquez minute, heure, jour du mois, mois et jour de la semaine.",
			),
		);
	const minute = field(t, parts[0], 0, 59);
	const hour = field(t, parts[1], 0, 23);
	const day = field(t, parts[2], 1, 31);
	const month = field(t, parts[3], 1, 12);
	const weekday = field(t, parts[4], 0, 7);
	if (weekday.has(7)) weekday.add(0);
	// Traditional cron uses OR when both day fields are restricted, AND for a wildcard (including */n).
	const eitherDay = !parts[2].startsWith("*") && !parts[4].startsWith("*");
	let clock: Intl.DateTimeFormat;
	try {
		// Intl also accepts fixed offsets; only allow named time zones here.
		if (/^[+-]/.test(flow.zone)) throw new RangeError();
		clock = new Intl.DateTimeFormat("en-US", {
			timeZone: flow.zone,
			hourCycle: "h23",
			minute: "numeric",
			hour: "numeric",
			day: "numeric",
			month: "numeric",
			weekday: "short",
		});
	} catch {
		throw new Error(
			t("Invalid IANA time zone (example: Europe/Paris).", "Fuseau horaire IANA invalide (exemple : Europe/Paris)."),
		);
	}
	return { minute, hour, day, month, weekday, eitherDay, clock };
}

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function due(flow: Flow, now: number): boolean {
	if (!flow.enabled || !flow.cron) return false;
	const { minute, hour, day, month, weekday, eitherDay, clock } = schedule(flow);
	const local = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, value]));
	if (!minute.has(Number(local.minute)) || !hour.has(Number(local.hour)) || !month.has(Number(local.month)))
		return false;
	const dom = day.has(Number(local.day));
	const dow = weekday.has(weekdays.indexOf(local.weekday));
	return eitherDay ? dom || dow : dom && dow;
}
