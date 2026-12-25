import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { Dashboard } from "../dashboard.tsx";
import { draft, step } from "../editor-fields.tsx";
import type { Command, Flow } from "../model.ts";
import { apply, empty } from "../state.ts";
import { timeline } from "../timeline.ts";

let page: PageStandIns;
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things", "transcript", "mentions", "preferences"] }, context);
});
afterEach(() => page.close(context));
const button = (name: string | RegExp) => page.screen.getByRole("button", { name });
const click = (name: string | RegExp) => page.user.click(button(name));
const input = (name: string | RegExp) => page.screen.getByRole("textbox", { name }) as HTMLInputElement;
const toggle = (name: string | RegExp) => page.user.click(page.screen.getByRole("switch", { name }));
async function show(suggestion: Flow = { ...draft("alpha", "workflow"), mastra: true, workflow: true }, fail = false) {
	const state = empty();
	const commands: Command[] = [];
	page.render(
		<Dashboard
			data={structuredClone(state)}
			projects={[
				{ id: "alpha", name: "Alpha" },
				{ id: "beta", name: "Bêta" },
			]}
			suggestion={suggestion}
			openSession={() => {
				throw Error("No external sessions");
			}}
			act={async (command) => {
				commands.push(command);
				if (fail && commands.length === 1) throw Error("Connexion interrompue.");
				apply(state, command, 123);
			}}
		/>,
	);
	await page.screen.findByRole("region", { name: "Éditeur graphique Mastra" });
	return { state, commands };
}

it("keeps prompts, names, options, positions, approvals, parameters and independent routine drafts through list, canvas and history", async () => {
	const { state, commands } = await show({
		...draft("alpha", "workflow"),
		mastra: true,
		workflow: true,
		steps: [
			{ ...step("Lire {{sujet}}"), title: "Lecture", offset: { x: -20, y: 33 }, model: "a/one", thinking: "low" },
		],
	});
	await click("Liste");
	await page.user.type(input("sujet"), "Contrats");
	await click(/Étape 1 :/);
	await page.user.type(input("Nom de l’étape 1"), " du jour");
	await page.user.type(input("Consigne de l’étape 1"), " en lecture seule.");
	await click("Canevas");
	await click("Ajouter une étape");
	await click("Repérer les risques");
	await click("Proposer des tests");
	await click("Créer 2 branches");
	await click("Ajouter une étape");
	await click("Faire une synthèse");
	await click("Ajouter l’étape");
	await page.user.type(input("Nom de l’étape"), "Résultat");
	await page.user.type(input("Modèle de l’étape 4"), "b/second");
	await page.user.click(page.screen.getByRole("combobox", { name: "Réflexion de l’étape 4" }));
	await page.user.click(await page.screen.findByRole("option", { name: "Élevée" }));
	await toggle("Approbation avant l’étape 4");
	await click("Insérer {{sujet}}");
	const prompt = input("Prompt de l’étape 4").value;
	await click("Routines");
	await page.user.type(input("Que doit faire Pi ?"), " Important");
	await click("Historique");
	await click("Workflows");
	assert.equal(input("Prompt de l’étape 4").value, prompt);
	assert.equal(input("Nom de l’étape").value, "Résultat");
	await click("Liste");
	assert.equal(input("sujet").value, "Contrats");
	await click(/Étape 4 :/);
	assert.equal(input("Consigne de l’étape 4").value, prompt);
	await page.user.type(input("Consigne de l’étape 4"), " !");
	await click("Canevas");
	await click("Simuler");
	await click("Groupe suivant");
	page.screen.getByText("2 agents en parallèle");
	await click("Groupe suivant");
	page.screen.getByText(/Étape 2 : \[Réponse de Repérer les risques\]/);
	await click("Terminer");
	await click("Routines");
	assert.match(input("Que doit faire Pi ?").value, /Important$/);
	await click("Workflows");
	await click("Lancer");
	assert.equal(commands.length, 0);
	assert.equal(input("sujet").value, "Contrats");
	await click("Enregistrer et lancer");
	assert.deepEqual(
		commands.map((c) => c.kind),
		["saveRun"],
	);
	const run = state.runs[0];
	assert.equal(run.flow.steps.length, 4);
	assert.deepEqual(run.params, { sujet: "Contrats" });
	assert.deepEqual(
		run.flow.steps.map((s) => !!s.parallel),
		[false, false, true, false],
	);
	assert.equal(
		run.flow.steps.some((s) => "key" in s),
		false,
	);
	assert.deepEqual(run.flow.steps[0], {
		...step("Lire {{sujet}} en lecture seule."),
		offset: { x: -20, y: 33 },
		title: "Lecture du jour",
		model: "a/one",
		thinking: "low",
	});
	assert.deepEqual(run.flow.steps[3], {
		...step(`${prompt} !`),
		title: "Résultat",
		approval: true,
		model: "b/second",
		thinking: "high",
	});
	assert.ok(run.flow.steps.slice(1).every((s) => s.prompt.includes("{{previous}}")));
});

it("recovers after a failed save without dropping a single edit, and never starts a simulation or a run on save", async () => {
	const { state, commands } = await show({ ...draft("alpha"), workflow: true, mastra: true }, true);
	await click("Enregistrer");
	page.screen.getByRole("alert");
	assert.equal(commands.length, 0);
	await page.user.type(input("Prompt de l’étape 1"), "Lire le dossier.");
	await page.user.type(input("Nom de l’étape"), "État des lieux");
	await click("Enregistrer");
	await page.screen.findByText("Connexion interrompue.");
	assert.equal(state.flows.length, 0);
	assert.equal(input("Prompt de l’étape 1").value, "Lire le dossier.");
	await click("Masquer le message");
	assert.equal(page.screen.queryByRole("alert"), null);
	await click("Liste");
	await click("Canevas");
	await click("Enregistrer");
	assert.deepEqual(
		commands.map((c) => c.kind),
		["save", "save"],
	);
	assert.deepEqual(commands[0], commands[1]);
	assert.equal(state.runs.length, 0);
	assert.equal(state.flows[0].steps[0].title, "État des lieux");
});

it("confirms deletion, undoes and redoes a duplication without losing a gate, then asks before enabling a calendar", async () => {
	const { state, commands } = await show({
		...draft("alpha"),
		workflow: true,
		mastra: true,
		steps: [{ ...step(), approval: true }],
		enabled: true,
		cron: "0 9 * * 1-5",
		zone: "Europe/Paris",
	});
	await page.user.type(input("Prompt de l’étape 1"), "Analyser");
	await click("Dupliquer l’étape");
	assert.equal(input("Prompt de l’étape 2").value, "Analyser");
	await click("Supprimer l’étape");
	await click("Annuler");
	await click("Supprimer l’étape");
	await click("Supprimer");
	await click("Annuler la dernière modification");
	await click("Rétablir");
	await click("Annuler la dernière modification");
	await click("Enregistrer");
	page.screen.getByText(/Planification active/);
	assert.equal(commands.length, 0);
	await click("Enregistrer et activer");
	const saved = state.flows[0];
	assert.equal(saved.enabled, true);
	assert.equal(saved.zone, "Europe/Paris");
	assert.equal(saved.cron, "0 9 * * 1-5");
	assert.deepEqual(
		saved.steps.map((s) => s.approval),
		[true, true],
	);
	assert.equal(state.runs.length, 0);
});

it("preserves the approval of a group on split or removal of its leader in the list too", async () => {
	const { state } = await show({
		...draft("alpha"),
		workflow: true,
		mastra: true,
		steps: [
			{ ...step("A"), approval: true },
			{ ...step("B"), parallel: true },
			{ ...step("C"), parallel: true },
		],
	});
	await click("Liste");
	await click(/Étape 3 :/);
	await toggle(/en parallèle/);
	await click(/Étape 1 :/);
	await click("Supprimer l’étape 1");
	await click("Canevas");
	await click("Enregistrer");
	assert.deepEqual(state.flows[0].steps, [
		{ ...step("B"), approval: true },
		{ ...step("C"), approval: true },
	]);
});

it("bounds history, coalesces typing by field and clears the redo branch after a fresh edit", () => {
	const block = { ...step("A"), key: 7 };
	let state: Parameters<typeof timeline>[0] = { past: [], future: [], steps: [block], at: 0 };
	const write = (text: string, at: number) => {
		state = timeline(state, { kind: "edit", steps: [{ ...block, prompt: text }], at, merge: "7:prompt" });
	};
	write("AB", 1);
	write("ABC", 201);
	write("ABCD", 801);
	assert.equal(state.past.length, 1);
	state = timeline(state, { kind: "undo" });
	assert.equal(state.steps[0].prompt, "A");
	state = timeline(state, { kind: "redo" });
	assert.equal(state.steps[0].prompt, "ABCD");
	state = timeline(state, { kind: "undo" });
	write("E", 810);
	assert.equal(state.future.length, 0);
	for (let i = 1; i <= 53; i++) write(`N${i}`, i * 3000);
	assert.equal(state.past.length, 50);
	assert.equal(timeline(state, { kind: "reset" }).past.length, 0);
});
