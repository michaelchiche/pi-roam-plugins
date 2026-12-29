import assert from "node:assert/strict";
import { beforeEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { Dashboard } from "../dashboard.tsx";
import { draft, step } from "../editor-fields.tsx";
import type { Command, Flow } from "../model.ts";
import { apply, empty } from "../state.ts";
import { timeline } from "../timeline.ts";

let page: ComponentPage;
beforeEach(async () => {
	page = await componentPage({ builtIns: ["things", "transcript", "mentions", "preferences"] });
});
const button = (name: string | RegExp) => page.screen.getByRole("button", { name });
const click = async (name: string | RegExp) => {
	if (name === "List")
		await waitFor(() =>
			assert.equal(
				page.screen.getByRole("region", { name: "Interactive graph" }).getAttribute("aria-busy"),
				"false",
			),
		);
	const target = button(name);
	if (name === "Canvas") target.scrollIntoView({ block: "center" });
	await page.user.click(target);
};
const input = (name: string | RegExp) => page.screen.getByRole("textbox", { name }) as HTMLInputElement;
const append = async (field: HTMLInputElement, text: string) => {
	await page.user.click(field);
	field.setSelectionRange(field.value.length, field.value.length);
	await page.user.keyboard(text);
};
const toggle = (name: string | RegExp) => page.user.click(page.screen.getByRole("switch", { name }));
async function show(suggestion: Flow = { ...draft("alpha", "workflow"), mastra: true, workflow: true }, fail = false) {
	const state = empty();
	const commands: Command[] = [];
	page.render(
		<div style={{ display: "flex", flexDirection: "column", width: 1200, height: 800 }}>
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
			/>
		</div>,
	);
	await page.screen.findByRole("region", { name: "Mastra visual editor" });
	await waitFor(() =>
		assert.equal(page.screen.getByRole("region", { name: "Interactive graph" }).getAttribute("aria-busy"), "false"),
	);
	return { state, commands };
}

it("keeps prompts, names, options, positions, approvals, parameters and independent routine drafts through list, canvas and history", async () => {
	const { state, commands } = await show({
		...draft("alpha", "workflow"),
		mastra: true,
		workflow: true,
		steps: [
			{ ...step("Lire {{topic}}"), title: "Lecture", offset: { x: -20, y: 33 }, model: "a/one", thinking: "low" },
		],
	});
	await click("List");
	await page.user.type(input("topic"), "Contrats");
	await click(/Step 1:/);
	await append(input("Name of step 1"), " du jour");
	await append(input("Instructions for step 1"), " en lecture seule.");
	await click("Canvas");
	await click("Add a step");
	await click("Identify risks");
	await click("Suggest tests");
	await click("Create 2 branches");
	await click("Add a step");
	await click("Summarize");
	await click("Add step");
	await page.user.type(input("Step name"), "Résultat");
	await page.user.type(input("Model for step 4"), "b/second");
	await page.user.click(page.screen.getByRole("combobox", { name: "Thinking for step 4" }));
	await page.user.click(await page.screen.findByRole("option", { name: "High" }));
	await toggle("Approval before step 4");
	await click("Insert {{topic}}");
	const prompt = input("Prompt for step 4").value;
	await click("Routines");
	await page.user.type(input("What should Pi do?"), " Important");
	await click("History");
	await click("Workflows");
	assert.equal(input("Prompt for step 4").value, prompt);
	assert.equal(input("Step name").value, "Résultat");
	await click("List");
	assert.equal(input("topic").value, "Contrats");
	await click(/Step 4:/);
	assert.equal(input("Instructions for step 4").value, prompt);
	await append(input("Instructions for step 4"), " !");
	await click("Canvas");
	await click("Simulate");
	await click("Next group");
	page.screen.getByText("2 agents in parallel");
	await click("Next group");
	page.screen.getByText(/Step 2: \[Reply from Identify risks\]/);
	await click("Finish");
	await click("Routines");
	assert.match(input("What should Pi do?").value, /Important$/);
	await click("Workflows");
	await click("Run");
	assert.equal(commands.length, 0);
	assert.equal(input("topic").value, "Contrats");
	await click("Save and run");
	assert.deepEqual(
		commands.map((c) => c.kind),
		["saveRun"],
	);
	const run = state.runs[0];
	assert.equal(run.flow.steps.length, 4);
	assert.deepEqual(run.params, { topic: "Contrats" });
	assert.deepEqual(
		run.flow.steps.map((s) => !!s.parallel),
		[false, false, true, false],
	);
	assert.equal(
		run.flow.steps.some((s) => "key" in s),
		false,
	);
	assert.deepEqual(run.flow.steps[0], {
		...step("Lire {{topic}} en lecture seule."),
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
	await click("Save");
	page.screen.getByRole("alert");
	assert.equal(commands.length, 0);
	await page.user.type(input("Prompt for step 1"), "Lire le dossier.");
	await page.user.type(input("Step name"), "État des lieux");
	await click("Save");
	await page.screen.findByText("Connexion interrompue.");
	assert.equal(state.flows.length, 0);
	assert.equal(input("Prompt for step 1").value, "Lire le dossier.");
	await click("Dismiss message");
	assert.equal(page.screen.queryByRole("alert"), null);
	await click("List");
	await click("Canvas");
	await click("Save");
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
	await page.user.type(input("Prompt for step 1"), "Analyser");
	await click("Duplicate step");
	assert.equal(input("Prompt for step 2").value, "Analyser");
	await click("Delete step");
	await click("Cancel");
	await click("Delete step");
	await click("Delete");
	await click("Undo last change");
	await click("Redo");
	await click("Undo last change");
	await click("Save");
	page.screen.getByText(/Active schedule/);
	assert.equal(commands.length, 0);
	await click("Save and enable");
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
	await click("List");
	await click(/Step 3:/);
	await toggle(/in parallel/);
	await click(/Step 1:/);
	await click("Delete step 1");
	await click("Canvas");
	await click("Save");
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
