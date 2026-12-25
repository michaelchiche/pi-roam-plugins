import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { fireEvent, within } from "@testing-library/dom";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Dashboard } from "../dashboard.tsx";
import { draft } from "../editor.tsx";
import { groupOutput } from "../engine.ts";
import { answered, apply, empty, type State } from "../state.ts";

let page: PageStandIns;
const projects = [
	{ id: "alpha", name: "Alpha" },
	{ id: "beta", name: "Bêta" },
];
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things", "transcript", "mentions", "preferences"] }, context);
});
afterEach(() => page.close(context));

// A fresh snapshot on each command, as on the real page; no scheduler or agent.
function show(state: State, openSession: (id: string) => void = () => {}) {
	function Harness() {
		const [data, setData] = useState(() => structuredClone(state));
		return (
			<Dashboard
				data={data}
				projects={projects}
				openSession={openSession}
				act={async (command) => {
					apply(state, command, Date.now());
					setData(structuredClone(state));
				}}
			/>
		);
	}
	page.render(<Harness />);
}
const click = async (name: string | RegExp) => page.user.click(await page.screen.findByRole("button", { name }));
const input = (name: string) => page.screen.getByRole("textbox", { name });
const toggle = async (name: string | RegExp) => page.user.click(await page.screen.findByRole("switch", { name }));
const mastra = "Utiliser Mastra";

const settings = () =>
	page.user.click(page.screen.getAllByText("Nom, modèle et planification").find((el) => !el.closest("[hidden]"))!);

it("runs the visual manual workflow directly, without setup or a separate save", async () => {
	const state = empty();
	show(state);
	await click("Lancer");
	assert.equal(state.flows.length, 1);
	assert.equal(state.runs.length, 1);
	assert.equal(state.runs[0].flow.id, state.flows[0].id);
	assert.equal(state.flows[0].steps.length, 2);
	assert.equal(state.flows[0].mastra, undefined);
	assert.equal(state.runs[0].branches, undefined);
	assert.equal(state.flows[0].enabled, false);
	assert.equal(state.flows[0].cron, "");
	page.screen.getByText("En file");
});

it("lets the user switch to Routines and back even with approvals and unsaved edits", async () => {
	const state = empty();
	show(state);
	await click(/Étape 2 :/);
	await page.user.click(page.screen.getByRole("switch", { name: "Approbation avant l’étape 2" }));
	await page.user.type(input("Consigne de l’étape 2"), " IMPORTANT");
	await click("Routines");
	await page.user.clear(input("Que doit faire Pi ?"));
	await page.user.type(input("Que doit faire Pi ?"), "Mon bilan");
	await click("Workflows");
	assert.match((input("Consigne de l’étape 2") as HTMLTextAreaElement).value, /IMPORTANT$/);
	await click("Monter l’étape 2");
	await click("Enregistrer");
	assert.equal(state.flows[0].steps[0].approval, true);
	await click("Routines");
	assert.equal((input("Que doit faire Pi ?") as HTMLTextAreaElement).value, "Mon bilan");
	await click("Lancer");
	assert.equal(state.runs[0].flow.name, "Mon bilan");
	assert.equal(state.runs[0].flow.steps.length, 1);
	assert.equal(state.flows[0].steps.length, 2);
});

it("creates a scheduled routine, pauses the schedule and still runs manually", async () => {
	const state = empty();
	show(state);
	await click("Routines");
	assert.equal(page.screen.queryByRole("switch", { name: mastra }), null);
	await page.user.click(page.screen.getByRole("combobox", { name: /Projet/ }));
	await page.user.click(await page.screen.findByRole("option", { name: "Bêta" }));
	await settings();
	await page.user.type(input("Nom"), "Bilan");
	await page.user.click(page.screen.getByRole("switch", { name: "Planifier" }));
	await click("Toutes les heures");
	await click("Enregistrer");
	assert.equal(state.flows.length, 1);
	assert.equal(state.flows[0].project, "beta");
	assert.equal(state.flows[0].cron, "0 * * * *");
	assert.equal(state.flows[0].enabled, true);
	await page.user.click(page.screen.getByRole("switch", { name: "Planification de Bilan" }));
	assert.equal(state.flows[0].enabled, false);
	await click("Lancer");
	assert.equal(state.runs[0].flow.name, "Bilan");
});

it("adds ready-made or custom steps, validates conditions and fills parameters inline", async () => {
	const state = empty();
	show(state);
	await click("Ajouter une étape");
	await click("Repérer les risques");
	await click("Ajouter une étape");
	await click("Consigne libre");
	await page.user.type(input("Consigne de l’étape 4"), "Synthèse pour {{{{sujet}}");
	await page.user.click(page.screen.getByText("Options de l’étape"));
	await page.user.type(input("Condition"), "OK");
	await page.user.click(
		within(page.screen.getByRole("group", { name: "Relances de l’étape 4" })).getByRole("button", { name: "2" }),
	);
	await page.user.type(input("sujet"), "Factures");
	await click("Lancer");
	assert.equal(state.flows[0].steps[3].retries, 2);
	assert.equal(state.flows[0].steps[3].condition, "OK");
	assert.deepEqual(state.runs[0].params, { sujet: "Factures" });
});

it("previews an approval, opens its session, cancels after confirmation and relaunches with editable inputs", async () => {
	const state = empty();
	const proposal = draft("alpha", "workflow");
	proposal.steps[0].prompt = "Analyse {{sujet}}";
	proposal.steps[1].prompt = "À partir de cette analyse : {{previous}}";
	proposal.steps[1].approval = true;
	apply(state, { kind: "save", flow: proposal }, 1);
	apply(state, { kind: "run", id: state.flows[0].id, params: { sujet: "Factures" } }, 2);
	const run = state.runs[0];
	run.session = "session-A";
	answered(run, "Compte rendu", 3);
	let opened = "";
	show(state, (id) => {
		opened = id;
	});
	await click("Voir");
	page.screen.getByText(/À partir de cette analyse.*Compte rendu/);
	await click("Ouvrir la session");
	assert.equal(opened, "session-A");
	await click("Approuver l’étape");
	assert.equal(run.status, "queued");
	await click("Annuler l’exécution");
	page.screen.getByText(/n’arrête pas l’agent/);
	assert.equal(run.status, "queued");
	await click("Confirmer l’annulation");
	assert.equal(run.status, "cancelled");
	await click("Relancer");
	assert.equal((input("sujet") as HTMLInputElement).value, "Factures");
	await page.user.type(input("sujet"), " 2026");
	await click("Relancer");
	assert.equal(state.runs.length, 2);
	assert.equal(state.runs[0].params.sujet, "Factures 2026");
});

it("edits in place, duplicates a paused draft and confirms deletion without touching the original", async () => {
	const state = empty();
	apply(
		state,
		{
			kind: "save",
			flow: { ...draft("alpha", "routine"), name: "Point du matin", cron: "0 9 * * *", enabled: true },
		},
		1,
	);
	show(state);
	await click("Modifier");
	await settings();
	await page.user.type(input("Nom"), " A");
	await click("Enregistrer");
	assert.equal(state.flows.length, 1);
	await click("Dupliquer");
	await click("Enregistrer");
	assert.equal(state.flows.length, 2);
	assert.equal(state.flows[1].enabled, false);
	await page.user.click(
		within(page.screen.getByRole("article", { name: /Copie/ })).getByRole("button", { name: "Supprimer" }),
	);
	assert.equal(state.flows.length, 2);
	await click("Confirmer la suppression");
	assert.deepEqual(
		state.flows.map((flow) => flow.name),
		["Point du matin A"],
	);
});

it("builds a manual sequence from zero and pauses only after the first step", async () => {
	const state = empty();
	show(state);
	await click("Partir de zéro");
	await click("Bilan du jour");
	await click("Ajouter une étape");
	await click("Faire une synthèse");
	await page.user.click(page.screen.getByRole("switch", { name: "Avancer pas à pas" }));
	await click("Lancer");
	const run = state.runs[0];
	assert.equal(run.status, "queued");
	answered(run, "Voici le bilan", Date.now());
	assert.equal(run.status, "waiting");
	assert.equal(run.index, 1);
	assert.equal(run.flow.name, "Bilan du jour");
});

it("keeps V1 conditions and retries until explicitly cleared, and can switch back without hidden settings", async () => {
	const state = empty();
	show(state);
	await click(/Étape 2 :/);
	await page.user.click(page.screen.getByText("Options de l’étape"));
	await page.user.type(input("Condition"), "OK");
	const retries = within(page.screen.getByRole("group", { name: /Relances/ }));
	await page.user.click(retries.getByRole("button", { name: "2" }));
	await toggle(mastra);
	page.screen.getByText(/avant d’activer Mastra/);
	page.screen.getByRole("switch", { name: mastra, checked: false });
	assert.equal((input("Condition") as HTMLInputElement).value, "OK");
	await page.user.clear(input("Condition"));
	await toggle(mastra);
	page.screen.getByRole("switch", { name: mastra, checked: false });
	await page.user.click(retries.getByRole("button", { name: "0" }));
	await toggle(mastra);
	await toggle(/en parallèle/);
	await toggle(mastra);
	page.screen.getByText(/avant de désactiver Mastra/);
	page.screen.getByRole("switch", { name: /en parallèle/, checked: true });
	await toggle(/en parallèle/);
	await toggle(mastra);
	await click("Enregistrer");
	assert.equal(state.flows[0].mastra, undefined);
	assert.deepEqual(state.flows[0].steps, draft("alpha", "workflow").steps);
});

it("groups three agents, requires a model for thinking, keeps per-step settings on drag and approves only leaders", async () => {
	const state = empty();
	show(state);
	await toggle(mastra);
	await click(/Étape 2 :/);
	await toggle("Approbation avant l’étape 2");
	await toggle(/en parallèle/);
	page.screen.getByText(/Retirez d’abord la demande d’accord/);
	page.screen.getByRole("switch", { name: /Approbation/, checked: true });
	await toggle("Approbation avant l’étape 2");
	await toggle(/en parallèle/);
	assert.equal(page.screen.queryByRole("switch", { name: /Approbation/ }), null);
	await click("Monter l’étape 2");
	page.screen.getByText(/La première étape ne peut pas/);
	await page.user.click(page.screen.getByText("Options de l’étape"));
	await page.user.click(page.screen.getByRole("combobox", { name: /Réflexion de l’étape 2/ }));
	await page.user.click(await page.screen.findByRole("option", { name: "Élevée" }));
	page.screen.getByText(/Étape 2 : choisissez un modèle/);
	await click("Lancer");
	assert.equal(state.runs.length, 0);
	await page.user.type(input("Modèle de l’étape 2"), " agent/pro ");
	await page.user.type(input("Consigne de l’étape 2"), " IMPORTANT");
	await click("Ajouter une étape");
	await click("Repérer les risques");
	await click(/Étape 3 :/);
	await toggle(/en parallèle/);
	await click("Ajouter une étape");
	await click("Consigne libre");
	await page.user.type(input("Consigne de l’étape 4"), "Bilan pour {{{{sujet}}");
	await click("Ajouter {{previous}}");
	assert.equal(page.screen.queryByRole("button", { name: "Ajouter {{previous}}" }), null);
	await page.user.type(input("sujet"), "Contrats");
	await toggle(/en parallèle/);
	page.screen.getByText(/trois agents au maximum/);
	page.screen.getByRole("switch", { name: /en parallèle/, checked: false });
	await toggle("Avancer pas à pas");
	await click(/Étape 1 :/);
	await toggle(/Approbation avant le groupe/);
	await click(/Étape 2 :/);
	const handle = page.screen.getByRole("button", { name: "Modifier l’étape 2" });
	const target = page.screen.getByRole("button", { name: /Étape 3 :/ });
	flushSync(() => fireEvent.dragStart(handle, { dataTransfer: { setData() {} } }));
	fireEvent.dragOver(target);
	flushSync(() => fireEvent.drop(target));
	fireEvent.dragEnd(handle);
	assert.match((input("Consigne de l’étape 3") as HTMLTextAreaElement).value, /IMPORTANT$/);
	await click("Historique");
	await click("Workflows");
	await click("Lancer");
	const run = state.runs[0];
	assert.equal(run.flow.workflow, true);
	assert.equal(run.flow.mastra, true);
	assert.equal(run.branches?.length, 4);
	assert.deepEqual(
		run.flow.steps.map((item) => item.approval),
		[true, false, false, true],
	);
	assert.deepEqual(
		run.flow.steps.map((item) => !!item.parallel),
		[false, true, true, false],
	);
	assert.equal(run.flow.steps[2].model, "agent/pro");
	assert.equal(run.flow.steps[2].thinking, "high");
	assert.equal(run.flow.steps[3].prompt, "Bilan pour {{sujet}}\n{{previous}}");
	assert.deepEqual(run.params, { sujet: "Contrats" });
	page.screen.getByText(/Réponses reçues : 0 sur 4/);
	await click("Workflows");
	await click("Modifier");
	await click("Liste");
	await click(/Étape 3 :/);
	await page.user.click(page.screen.getByText("Options de l’étape"));
	assert.equal((input("Modèle de l’étape 3") as HTMLInputElement).value, "agent/pro");
});

it("inherits the workflow model for thinking and retains options on the initial blank step", async () => {
	const state = empty();
	show(state);
	await click("Partir de zéro");
	await toggle(mastra);
	await settings();
	await page.user.type(input("Modèle (facultatif)"), "agent/base");
	await toggle("Planifier");
	await page.user.click(page.screen.getByText("Options de l’étape"));
	await page.user.click(page.screen.getByRole("combobox", { name: /Réflexion de l’étape 1/ }));
	await page.user.click(await page.screen.findByRole("option", { name: "Désactivée" }));
	await click("Bilan du jour");
	await click("Enregistrer");
	const flow = state.flows[0];
	assert.equal(flow.mastra, true);
	assert.equal(flow.model, "agent/base");
	assert.equal(flow.steps[0].model, undefined);
	assert.equal(flow.steps[0].thinking, "off");
	assert.equal(flow.enabled, true);
	assert.equal(flow.cron, "0 9 * * 1-5");
});

function parallelReview() {
	const flow = draft("alpha", "workflow");
	const base = flow.steps[0];
	return {
		...flow,
		workflow: true,
		mastra: true,
		steps: [
			{ ...base, prompt: "Risques : {{sujet}}" },
			{ ...base, parallel: true, prompt: "Tests : {{sujet}}" },
			{ ...base, approval: true, prompt: "Rapport {{sujet}} : {{previous}}" },
			{ ...base, parallel: true, prompt: "Avis indépendant : {{previous}}" },
		],
	};
}

it("previews every resolved group prompt, approves its leader only and disables repeated cancellation", async () => {
	const state = empty();
	apply(state, { kind: "saveRun", flow: parallelReview(), params: { sujet: "Contrats" } }, 1);
	const run = state.runs[0];
	run.branches![0] = { phase: "done", session: "session-A", output: "Dates" };
	run.branches![1] = { phase: "done", session: "session-B", output: "Délais" };
	run.output = groupOutput(run, 0);
	run.index = 2;
	run.status = "waiting";
	const opened: string[] = [];
	show(state, (id) => opened.push(id));
	await click("Voir");
	page.screen.getByText("Réponses reçues : 2 sur 4");
	page.screen.getByText("Rapport Contrats : Étape 1 : Dates Étape 2 : Délais");
	page.screen.getByText("Avis indépendant : Étape 1 : Dates Étape 2 : Délais");
	await click("Ouvrir la session de l’étape 2");
	await click("Ouvrir la session de l’étape 1");
	assert.deepEqual(opened, ["session-B", "session-A"]);
	assert.equal(page.screen.queryByRole("button", { name: /session de l’étape 3/ }), null);
	await click("Approuver les 2 étapes");
	assert.equal(run.control?.approval, 2);
	assert.equal(page.screen.queryByRole("button", { name: /Approuver/ }), null);
	page.screen.getByText("Accord reçu");
	await click("Annuler l’exécution");
	await click("Confirmer l’annulation");
	assert.equal(run.control?.cancelling, true);
	page.screen.getByText("Annulation en cours");
	assert.equal(page.screen.queryByRole("button", { name: /Annuler l’exécution/ }), null);
});

it("does not offer a partial approval when a later parallel prompt cannot be rendered", async () => {
	const state = empty();
	const flow = parallelReview();
	flow.steps[0].approval = true;
	flow.steps[1].prompt = "{{sujet}}".repeat(17);
	apply(state, { kind: "saveRun", flow, params: { sujet: "A".repeat(4000) } }, 1);
	state.runs[0].status = "waiting";
	show(state);
	await click("Voir");
	page.screen.getByText(/Impossible d’afficher toutes les consignes/);
	assert.equal(page.screen.queryByRole("button", { name: /Approuver/ }), null);
});

it("distinguishes created, running and pending agents and keeps access to finished sessions and results", async () => {
	const state = empty();
	apply(state, { kind: "saveRun", flow: parallelReview(), params: { sujet: "Archives" } }, 1);
	const done = state.runs[0];
	done.branches = done.flow.steps.map((_, i) => ({ phase: "done", session: `archive-${i}`, output: `Texte ${i}` }));
	done.end = 2;
	done.index = 3;
	done.output = groupOutput(done, 3);
	done.status = "done";
	apply(state, { kind: "run", id: done.flow.id, params: { sujet: "Aujourd’hui" } }, 3);
	const run = state.runs[0];
	run.status = "running";
	run.branches![0] = { phase: "sent", session: "actif", output: "" };
	run.branches![1] = { phase: "bound", session: "créé", output: "" };
	const opened: string[] = [];
	show(state, (id) => opened.push(id));
	await click("Suivre l’exécution");
	const [active, archived] = page.screen.getAllByRole("list", { name: "Étapes et sessions" });
	within(active).getByText(/^En cours/);
	within(active).getByText(/^Session créée/);
	assert.equal(within(active).getAllByText(/^À venir/).length, 2);
	await page.user.click(within(active).getByRole("button", { name: /session de l’étape 2/ }));
	await page.user.click(within(archived).getByRole("button", { name: /session de l’étape 4/ }));
	assert.deepEqual(opened, ["créé", "archive-3"]);
	await page.user.click(within(archived).getByText("Réponse de l’étape 4"));
	within(archived).getByText("Texte 3");
});

it("prepares the Mastra summary preset with the preceding group as input, but never edits an existing prompt", async () => {
	const state = empty();
	show(state);
	await toggle(mastra);
	await click(/Étape 2 :/);
	await toggle(/en parallèle/);
	await click("Ajouter une étape");
	await click("Faire une synthèse");
	await click("Enregistrer");
	assert.ok(state.flows[0].steps[2].prompt.endsWith("\n{{previous}}"));
	assert.equal(state.flows[0].steps[1].prompt, draft("alpha", "workflow").steps[1].prompt);
});
