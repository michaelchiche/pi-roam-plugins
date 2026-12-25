// One snapshot per owner. The run carries the definition as it was when launched.
import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { due, validate, validateParams } from "./engine.ts";
import type { Command, Data, Flow, Params, Run } from "./model.ts";

export interface State extends Data {
	minute: number;
}
export function empty(): State {
	return { minute: 0, flows: [], runs: [] };
}
const busy = (state: State, id: string) => state.runs.some((run) => run.flow.id === id && !run.end);
function note(run: Run, text: string) {
	run.log.push(`Étape ${run.index + 1} · ${text}`);
}
function enter(run: Run, now: number) {
	while (run.index < run.flow.steps.length) {
		const step = run.flow.steps[run.index];
		run.attempt = 1;
		if (!step.condition || run.output.includes(step.condition)) {
			run.status = step.approval ? "waiting" : "queued";
			if (step.approval) note(run, "Validation requise");
			return;
		}
		note(run, "Ignorée : condition non remplie");
		run.index++;
	}
	run.index--;
	run.status = "done";
	run.end = now;
}
function launch(state: State, flow: Flow, source: Run["source"], params: Params, now: number) {
	validateParams(flow, params);
	if (busy(state, flow.id)) throw new Error("Une exécution de cette automatisation est déjà en cours.");
	const run: Run = {
		flow,
		id: uuidv7(),
		params,
		session: "",
		status: "queued",
		source,
		start: now,
		end: 0,
		index: 0,
		attempt: 1,
		output: "",
		error: "",
		log: [],
	};
	if (flow.mastra) {
		// Even a first-step approval is a suspension of the remote workflow, not a local V1 pause.
		run.branches = flow.steps.map(() => ({ phase: "pending", session: "", output: "" }));
		run.control = {};
	} else enter(run, now);
	state.runs.unshift(run);
	let finished = 0;
	state.runs = state.runs.filter((r) => !r.end || ++finished <= 40);
}
export function apply(state: State, cmd: Command, now: number) {
	if (cmd.kind === "save" || cmd.kind === "saveRun") {
		validate(cmd.flow);
		const i = state.flows.findIndex((f) => f.id === cmd.flow.id);
		if (cmd.flow.id && i < 0) throw new Error("Automatisation introuvable.");
		if (i < 0 && state.flows.length >= 60) throw new Error("Limite de 60 automatisations atteinte.");
		// Existing snapshots predate revisions. A duplicate starts a new sequence even when copied from a draft.
		const revision = state.flows[i]?.revision ?? 0;
		if (i >= 0 && (cmd.flow.revision ?? 0) !== revision)
			throw new Error(
				"Automatisation modifiée ailleurs. Copiez vos changements, puis rouvrez-la avant d’enregistrer.",
			);
		const flow = { ...cmd.flow, id: cmd.flow.id || uuidv7(), revision: revision + 1 };
		// One commit: a failed launch must not save an edit or leave a duplicate behind.
		if (cmd.kind === "saveRun") launch(state, flow, "manual", cmd.params, now);
		if (i < 0) state.flows.push(flow);
		else state.flows[i] = flow;
		return;
	}
	if (cmd.kind === "approve" || cmd.kind === "cancel") {
		const run = state.runs.find((r) => r.id === cmd.id);
		if (!run || run.end) throw new Error("Exécution introuvable ou terminée.");
		if (run.control?.cancelling) throw new Error("Arrêt en cours.");
		if (cmd.kind === "cancel") {
			if (run.control) {
				// Invalidate outstanding scheduler writes and wake it even if the run was paused.
				run.control.cancelling = true;
				run.status = "running";
				note(run, "Annulation demandée");
				return;
			}
			run.end = now;
			run.status = "cancelled";
			note(run, "Orchestration annulée");
			return;
		}
		if (cmd.kind !== "approve" || run.status !== "waiting" || cmd.index !== run.index)
			throw new Error("Aucune validation en attente.");
		if (run.control) run.control.approval = cmd.index;
		run.status = "queued";
		note(run, "Validée");
		return;
	}
	const flow = state.flows.find((f) => f.id === cmd.id);
	if (!flow) throw new Error("Automatisation introuvable.");
	if (cmd.kind === "delete") {
		if (busy(state, cmd.id)) throw new Error("Annulez d’abord l’exécution en cours.");
		state.flows = state.flows.filter((f) => f.id !== cmd.id);
		return;
	}
	if (cmd.kind === "run") launch(state, flow, "manual", cmd.params, now);
}
// Skip overlapping ticks and never backfill a missed interval. Persist the minute with its launches.
export function schedule(state: State, now: number): boolean {
	const minute = Math.floor(now / 60000);
	if (state.minute >= minute) return false;
	const matches = state.flows.filter((f) => due(f, now));
	if (!matches.length) return false;
	state.minute = minute;
	for (const flow of matches) if (!busy(state, flow.id)) launch(state, flow, "cron", {}, now);
	return true;
}
export function answered(run: Run, output: string, now: number) {
	if (output.length > 64000) {
		fail(run, "Réponse trop longue pour la transmission (64 000 caractères). Consultez la session.", now, false);
		return;
	}
	run.output = output;
	note(run, "Réponse reçue");
	run.index++;
	enter(run, now);
}
export function fail(run: Run, error: string, now: number, retry: boolean) {
	note(run, error);
	if (retry && run.attempt <= run.flow.steps[run.index].retries) {
		run.attempt++;
		run.status = "queued";
		return;
	}
	run.error = error;
	run.status = "failed";
	run.end = now;
}
