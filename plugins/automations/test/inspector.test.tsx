import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useState } from "react";
import { draft, step } from "../editor-fields.tsx";
import { Inspector } from "../inspector.tsx";
import type { Draft, Params, Step } from "../model.ts";

let page: PageStandIns;
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things", "transcript", "mentions", "preferences"] }, context);
});
afterEach(() => page.close(context));

async function show(steps: Step[], initial: number, values: Params = {}) {
	const changes: { index: number; patch: Partial<Step>; merge?: string }[] = [];
	const actions: string[] = [];
	function Harness() {
		const [index, jump] = useState(initial);
		const [flow, update] = useState<Draft>(() => ({
			...draft("alpha"),
			workflow: true,
			mastra: true,
			steps: steps.map((item, key) => ({ ...item, key })),
		}));
		return (
			<Inspector
				flow={flow}
				index={index}
				values={values}
				change={(index, patch, merge) => {
					changes.push({ index, patch, merge });
					update({ ...flow, steps: flow.steps.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
				}}
				jump={jump}
				action={(kind) => actions.push(kind)}
				close={() => actions.push("close")}
			/>
		);
	}
	page.render(<Harness />);
	await page.screen.findByRole("tab", { name: "Prompt" });
	return { changes, actions };
}
const click = (name: string, role = "button") => page.user.click(page.screen.getByRole(role, { name }));
const prompt = () => page.screen.getByRole("textbox", { name: /Prompt de l’étape/ }) as HTMLTextAreaElement;

it("merges typing into the draft and inserts a variable at the selection, returning focus to the caret", async () => {
	const { changes } = await show([step("Lire {{ticket}}"), step("A XXX B")], 1);
	await page.user.click(page.screen.getByTitle("Modifier le nom de l’étape"));
	await page.user.keyboard("Test");
	assert.deepEqual(changes.at(-1), { index: 1, patch: { title: "Test" }, merge: "title" });
	const field = prompt();
	field.focus();
	field.setSelectionRange(2, 5);
	await click("Insérer {{ticket}}");
	assert.equal(field.ownerDocument.activeElement, field);
	assert.equal(field.selectionStart, 2 + "{{ticket}}".length);
	await page.user.keyboard("!");
	assert.equal(field.value, "A {{ticket}}! B");
	field.setSelectionRange(field.value.length, field.value.length);
	await click("Insérer {{previous}}");
	assert.deepEqual(changes.at(-1), { index: 1, patch: { prompt: "A {{ticket}}! B\n{{previous}}" }, merge: "prompt" });
});

it("checks the length after replacement and never offers a preceding sibling as input", async () => {
	const { changes } = await show([step("A"), { ...step("x".repeat(16000)), parallel: true }], 1);
	assert.equal(page.screen.queryByRole("button", { name: "Insérer {{previous}}" }), null);
	await click("Insérer {{sujet}}");
	page.screen.getByText(/16 000 caractères maximum/);
	assert.equal(changes.length, 0);
	prompt().setSelectionRange(0, 9);
	await click("Insérer {{sujet}}");
	assert.equal(prompt().value.length, 16000);
	assert.ok(prompt().value.startsWith("{{sujet}}"));
});

it("previews only the preceding group with symbolic replies and expands launch values once", async () => {
	const { changes } = await show(
		[
			step("A"),
			{ ...step("B"), parallel: true },
			{ ...step("C"), approval: true },
			{ ...step("{{ticket}} pour {{équipe}} : {{ previous }}"), parallel: true },
		],
		3,
		{ ticket: "Lire {{previous}}" },
	);
	await click("Aperçu", "tab");
	page.screen.getByText("Lire {{previous}} pour [équipe] : Étape 1 : [Réponse de A] Étape 2 : [Réponse de B]");
	page.screen.getByText(/réponses précédentes sont symboliques/);
	page.screen.getByText("Avant le groupe");
	page.screen.getByText("À préciser au lancement : {{équipe}}.");
	assert.equal(changes.length, 0);
});

it("edits the selected model and thinking, gates the leader and navigates to the next group", async () => {
	const { changes, actions } = await show(
		[step("A"), { ...step("B"), parallel: true }, step("Rapport"), { ...step("Tests"), parallel: true }],
		1,
	);
	await page.user.type(page.screen.getByRole("textbox", { name: "Modèle de l’étape 2" }), "agent/pro");
	assert.deepEqual(changes.at(-1)?.patch, { model: "agent/pro" });
	await click("Réflexion de l’étape 2", "combobox");
	await page.user.click(await page.screen.findByRole("option", { name: "Élevée" }));
	assert.deepEqual(changes.at(-1)?.patch, { thinking: "high" });
	await click("Approbation avant le groupe de l’étape 1", "switch");
	assert.deepEqual(changes.at(-1), { index: 0, patch: { approval: true }, merge: undefined });
	await click("Séparer cette étape");
	await click("Tests");
	assert.equal(prompt().value, "Tests");
	await click("Ajouter une étape après");
	await click("Dupliquer l’étape");
	await click("Supprimer l’étape");
	await click("Fermer");
	await click("Fermer l’inspecteur");
	assert.deepEqual(actions, ["split", "add", "duplicate", "remove", "close", "close"]);
});

it("allows a protected step to join another protected group", async () => {
	const { actions } = await show(
		[
			{ ...step("A"), approval: true },
			{ ...step("B"), parallel: true },
			{ ...step("C"), approval: true },
		],
		2,
	);
	await click("Étape 3 en parallèle avec les étapes 1 à 2", "switch");
	assert.deepEqual(actions, ["parallel"]);
});

it("does not offer to bypass an approval by joining an unprotected step", async () => {
	const { actions } = await show([step("A"), { ...step("B"), approval: true }], 1);
	const join = () => page.screen.getByRole("switch", { name: /en parallèle/ });
	assert.equal(join().getAttribute("aria-disabled"), "true");
	await click("Approbation avant l’étape 2", "switch");
	await page.user.click(join());
	assert.deepEqual(actions, ["parallel"]);
});

it("keeps the first group's previous result empty, with no request or local save", async () => {
	const { changes, actions } = await show([step("Début {{previous}} fin")], 0);
	assert.ok(page.screen.getByRole("button", { name: "Supprimer l’étape" }).hasAttribute("disabled"));
	await click("Aperçu", "tab");
	page.screen.getByText("Début fin");
	page.screen.getByText("Aucune étape précédente : {{previous}} est vide.");
	await click("Prompt", "tab");
	assert.equal(prompt().value, "Début {{previous}} fin");
	assert.equal(changes.length + actions.length, 0);
});
