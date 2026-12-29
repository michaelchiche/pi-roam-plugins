import assert from "node:assert/strict";
import { beforeEach, it } from "node:test";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Dashboard } from "../dashboard.tsx";
import { draft } from "../editor.tsx";
import { groupOutput } from "../engine.ts";
import { Language, translator } from "../language.ts";
import { answered, apply, empty, type State } from "../state.ts";

let page: ComponentPage;
const projects = [
	{ id: "alpha", name: "Alpha" },
	{ id: "beta", name: "Bêta" },
];
beforeEach(async () => {
	page = await componentPage({ builtIns: ["things", "transcript", "mentions", "preferences"] });
});

// A fresh snapshot on each command, as on the real page; no scheduler or agent.
function show(state: State, openSession: (id: string) => void = () => {}) {
	function Harness() {
		const [data, setData] = useState(() => structuredClone(state));
		return (
			<div style={{ display: "flex", flexDirection: "column", width: 1200, height: 800 }}>
				<Dashboard
					data={data}
					projects={projects}
					openSession={openSession}
					act={async (command) => {
						apply(state, command, Date.now());
						setData(structuredClone(state));
					}}
				/>
			</div>
		);
	}
	page.render(<Harness />);
}
const click = async (name: string | RegExp) => {
	if (name === "List")
		await waitFor(() =>
			assert.equal(
				page.screen.getByRole("region", { name: "Interactive graph" }).getAttribute("aria-busy"),
				"false",
			),
		);
	await page.user.click(await page.screen.findByRole("button", { name }));
};
const input = (name: string) => page.screen.getByRole("textbox", { name }) as HTMLInputElement;
const append = async (field: HTMLInputElement, text: string) => {
	await page.user.click(field);
	field.setSelectionRange(field.value.length, field.value.length);
	await page.user.keyboard(text);
};
const toggle = async (name: string | RegExp) => {
	const target = await page.screen.findByRole("switch", { name });
	target.scrollIntoView({ block: "center" });
	await page.user.click(target);
};
const mastra = "Use Mastra";

const settings = () =>
	page.user.click(page.screen.getAllByText("Name, model and schedule").find((el) => !el.closest("[hidden]"))!);

it("runs the visual manual workflow directly, without setup or a separate save", async () => {
	const state = empty();
	show(state);
	await click("Run");
	assert.equal(state.flows.length, 1);
	assert.equal(state.runs.length, 1);
	assert.equal(state.runs[0].flow.id, state.flows[0].id);
	assert.equal(state.flows[0].steps.length, 2);
	assert.equal(state.flows[0].mastra, undefined);
	assert.equal(state.runs[0].branches, undefined);
	assert.equal(state.flows[0].enabled, false);
	assert.equal(state.flows[0].cron, "");
	page.screen.getByText("Queued");
});

it("lets the user switch to Routines and back even with approvals and unsaved edits", async () => {
	const state = empty();
	show(state);
	await click(/Step 2:/);
	await page.user.click(page.screen.getByRole("switch", { name: "Approval before step 2" }));
	await append(input("Instructions for step 2"), " IMPORTANT");
	await click("Routines");
	await page.user.clear(input("What should Pi do?"));
	await page.user.type(input("What should Pi do?"), "Mon bilan");
	await click("Workflows");
	assert.match(input("Instructions for step 2").value, /IMPORTANT$/);
	await click("Move step 2 up");
	await click("Save");
	assert.equal(state.flows[0].steps[0].approval, true);
	await click("Routines");
	assert.equal(input("What should Pi do?").value, "Mon bilan");
	await click("Run");
	assert.equal(state.runs[0].flow.name, "Mon bilan");
	assert.equal(state.runs[0].flow.steps.length, 1);
	assert.equal(state.flows[0].steps.length, 2);
});

it("creates a scheduled routine, pauses the schedule and still runs manually", async () => {
	const state = empty();
	show(state);
	await click("Routines");
	assert.equal(page.screen.queryByRole("switch", { name: mastra }), null);
	await page.user.click(page.screen.getByRole("combobox", { name: /Project/ }));
	await page.user.click(await page.screen.findByRole("option", { name: "Bêta" }));
	await settings();
	await page.user.type(input("Name"), "Bilan");
	await page.user.click(page.screen.getByRole("switch", { name: "Schedule" }));
	await click("Hourly");
	await click("Save");
	assert.equal(state.flows.length, 1);
	assert.equal(state.flows[0].project, "beta");
	assert.equal(state.flows[0].cron, "0 * * * *");
	assert.equal(state.flows[0].enabled, true);
	await page.user.click(page.screen.getByRole("switch", { name: "Schedule for Bilan" }));
	assert.equal(state.flows[0].enabled, false);
	await click("Run");
	assert.equal(state.runs[0].flow.name, "Bilan");
});

it("adds ready-made or custom steps, validates conditions and fills parameters inline", async () => {
	const state = empty();
	show(state);
	await click("Add a step");
	await click("Identify risks");
	await click("Add a step");
	await click("Custom prompt");
	await page.user.type(input("Instructions for step 4"), "Summary pour {{topic}}");
	await page.user.click(page.screen.getByText("Step options"));
	await page.user.type(input("Condition"), "OK");
	await page.user.click(
		within(page.screen.getByRole("group", { name: "Retries for step 4" })).getByRole("button", { name: "2" }),
	);
	await page.user.type(input("topic"), "Factures");
	await click("Run");
	assert.equal(state.flows[0].steps[3].retries, 2);
	assert.equal(state.flows[0].steps[3].condition, "OK");
	assert.deepEqual(state.runs[0].params, { topic: "Factures" });
});

it("previews an approval, opens its session, cancels after confirmation and relaunches with editable inputs", async () => {
	const state = empty();
	const proposal = draft("alpha", "workflow");
	proposal.steps[0].prompt = "Analyse {{topic}}";
	proposal.steps[1].prompt = "À partir de cette analyse : {{previous}}";
	proposal.steps[1].approval = true;
	apply(state, { kind: "save", flow: proposal }, 1);
	apply(state, { kind: "run", id: state.flows[0].id, params: { topic: "Factures" } }, 2);
	const run = state.runs[0];
	run.session = "session-A";
	answered(run, "Compte rendu", 3);
	let opened = "";
	show(state, (id) => {
		opened = id;
	});
	await click("View");
	page.screen.getByText(/À partir de cette analyse.*Compte rendu/);
	await click("Open session");
	assert.equal(opened, "session-A");
	await click("Approve step");
	assert.equal(run.status, "queued");
	await click("Cancel run");
	page.screen.getByText(/does not stop the active agent/);
	assert.equal(run.status, "queued");
	await click("Confirm cancellation");
	assert.equal(run.status, "cancelled");
	await click("Run again");
	assert.equal((input("topic") as HTMLInputElement).value, "Factures");
	await page.user.type(input("topic"), " 2026");
	await click("Run again");
	assert.equal(state.runs.length, 2);
	assert.equal(state.runs[0].params.topic, "Factures 2026");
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
	await click("Edit");
	await settings();
	await page.user.type(input("Name"), " A");
	await click("Save");
	assert.equal(state.flows.length, 1);
	await click("Duplicate");
	await click("Save");
	assert.equal(state.flows.length, 2);
	assert.equal(state.flows[1].enabled, false);
	await page.user.click(
		within(page.screen.getByRole("article", { name: /Copy/ })).getByRole("button", { name: "Delete" }),
	);
	assert.equal(state.flows.length, 2);
	await click("Confirm deletion");
	assert.deepEqual(
		state.flows.map((flow) => flow.name),
		["Point du matin A"],
	);
});

it("builds a manual sequence from zero and pauses only after the first step", async () => {
	const state = empty();
	show(state);
	await click("Start from scratch");
	await click("Daily recap");
	await click("Add a step");
	await click("Summarize");
	await page.user.click(page.screen.getByRole("switch", { name: "Step by step" }));
	await click("Run");
	const run = state.runs[0];
	assert.equal(run.status, "queued");
	answered(run, "Voici le bilan", Date.now());
	assert.equal(run.status, "waiting");
	assert.equal(run.index, 1);
	assert.equal(run.flow.name, "Daily recap");
});

it("keeps V1 conditions and retries until explicitly cleared, and can switch back without hidden settings", async () => {
	const state = empty();
	show(state);
	await click(/Step 2:/);
	await page.user.click(page.screen.getByText("Step options"));
	await page.user.type(input("Condition"), "OK");
	const retries = within(page.screen.getByRole("group", { name: /Retries/ }));
	await page.user.click(retries.getByRole("button", { name: "2" }));
	await toggle(mastra);
	page.screen.getByText(/before enabling Mastra/);
	page.screen.getByRole("switch", { name: mastra, checked: false });
	assert.equal((input("Condition") as HTMLInputElement).value, "OK");
	await page.user.clear(input("Condition"));
	await toggle(mastra);
	page.screen.getByRole("switch", { name: mastra, checked: false });
	await page.user.click(retries.getByRole("button", { name: "0" }));
	await toggle(mastra);
	await toggle(/in parallel/);
	await toggle(mastra);
	page.screen.getByText(/before disabling Mastra/);
	page.screen.getByRole("switch", { name: /in parallel/, checked: true });
	await toggle(/in parallel/);
	await toggle(mastra);
	await click("Save");
	assert.equal(state.flows[0].mastra, undefined);
	assert.deepEqual(state.flows[0].steps, draft("alpha", "workflow").steps);
});

it("groups three agents, requires a model for thinking, keeps per-step settings on drag and approves only leaders", async () => {
	const state = empty();
	show(state);
	await toggle(mastra);
	await click(/Step 2:/);
	await toggle("Approval before step 2");
	await toggle(/in parallel/);
	page.screen.getByText(/Remove the approval request/);
	page.screen.getByRole("switch", { name: /Approval/, checked: true });
	await toggle("Approval before step 2");
	await toggle(/in parallel/);
	assert.equal(page.screen.queryByRole("switch", { name: /Approval/ }), null);
	await click("Move step 2 up");
	page.screen.getByText(/The first step can’t/);
	await page.user.click(page.screen.getByText("Step options"));
	await page.user.click(page.screen.getByRole("combobox", { name: /Thinking for step 2/ }));
	await page.user.click(await page.screen.findByRole("option", { name: "High" }));
	page.screen.getByText(/Step 2: choose a model/);
	const invalidRun = page.screen.getByRole("button", { name: "Run" });
	assert.ok(invalidRun.matches(":disabled"));
	fireEvent.click(invalidRun);
	assert.equal(state.runs.length, 0);
	await page.user.type(input("Model for step 2"), " agent/pro ");
	await append(input("Instructions for step 2"), " IMPORTANT");
	await click("Add a step");
	await click("Identify risks");
	await click(/Step 3:/);
	await toggle(/in parallel/);
	await click("Add a step");
	await click("Custom prompt");
	await page.user.type(input("Instructions for step 4"), "Bilan pour {{topic}}");
	await click("Add {{previous}}");
	assert.equal(page.screen.queryByRole("button", { name: "Add {{previous}}" }), null);
	await page.user.type(input("topic"), "Contrats");
	await toggle(/in parallel/);
	page.screen.getByText(/up to three agents/);
	page.screen.getByRole("switch", { name: /in parallel/, checked: false });
	await toggle("Step by step");
	await click(/Step 1:/);
	await toggle(/Approval before the group/);
	await click(/Step 2:/);
	const handle = page.screen.getByRole("button", { name: "Edit step 2" });
	const target = page.screen.getByRole("button", { name: /Step 3:/ });
	const transfer = new DataTransfer();
	flushSync(() => fireEvent.dragStart(handle, { dataTransfer: transfer }));
	fireEvent.dragOver(target, { dataTransfer: transfer });
	flushSync(() => fireEvent.drop(target, { dataTransfer: transfer }));
	fireEvent.dragEnd(handle, { dataTransfer: transfer });
	assert.match(input("Instructions for step 3").value, /IMPORTANT$/);
	await click("History");
	await click("Workflows");
	await click("Run");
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
	assert.equal(run.flow.steps[3].prompt, "Bilan pour {{topic}}\n{{previous}}");
	assert.deepEqual(run.params, { topic: "Contrats" });
	page.screen.getByText(/Replies received: 0 of 4/);
	await click("Workflows");
	await click("Edit");
	await click("List");
	await click(/Step 3:/);
	await page.user.click(page.screen.getByText("Step options"));
	assert.equal((input("Model for step 3") as HTMLInputElement).value, "agent/pro");
});

it("inherits the workflow model for thinking and retains options on the initial blank step", async () => {
	const state = empty();
	show(state);
	await click("Start from scratch");
	await toggle(mastra);
	await settings();
	await page.user.type(input("Model (optional)"), "agent/base");
	await toggle("Schedule");
	await page.user.click(page.screen.getByText("Step options"));
	await page.user.click(page.screen.getByRole("combobox", { name: /Thinking for step 1/ }));
	await page.user.click(await page.screen.findByRole("option", { name: "Off" }));
	await click("Daily recap");
	await click("Save");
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
			{ ...base, prompt: "Risques : {{topic}}" },
			{ ...base, parallel: true, prompt: "Tests : {{topic}}" },
			{ ...base, approval: true, prompt: "Rapport {{topic}} : {{previous}}" },
			{ ...base, parallel: true, prompt: "Avis indépendant : {{previous}}" },
		],
	};
}

it("previews every resolved group prompt, approves its leader only and disables repeated cancellation", async () => {
	const state = empty();
	apply(state, { kind: "saveRun", flow: parallelReview(), params: { topic: "Contrats" } }, 1);
	const run = state.runs[0];
	run.branches![0] = { phase: "done", session: "session-A", output: "Dates" };
	run.branches![1] = { phase: "done", session: "session-B", output: "Délais" };
	run.output = groupOutput(run, 0);
	run.index = 2;
	run.status = "waiting";
	const opened: string[] = [];
	show(state, (id) => opened.push(id));
	await click("View");
	page.screen.getByText("Replies received: 2 of 4");
	page.screen.getByText("Rapport Contrats : Step 1: Dates Step 2: Délais");
	page.screen.getByText("Avis indépendant : Step 1: Dates Step 2: Délais");
	await click("Open session for step 2");
	await click("Open session for step 1");
	assert.deepEqual(opened, ["session-B", "session-A"]);
	assert.equal(page.screen.queryByRole("button", { name: /session for step 3/ }), null);
	await click("Approve all 2 steps");
	assert.equal(run.control?.approval, 2);
	assert.equal(page.screen.queryByRole("button", { name: /Approve/ }), null);
	page.screen.getByText("Approved");
	await click("Cancel run");
	await click("Confirm cancellation");
	assert.equal(run.control?.cancelling, true);
	page.screen.getByText("Cancelling");
	assert.equal(page.screen.queryByRole("button", { name: /Cancel run/ }), null);
});

it("does not offer a partial approval when a later parallel prompt cannot be rendered", async () => {
	const state = empty();
	const flow = parallelReview();
	flow.steps[0].approval = true;
	flow.steps[1].prompt = "{{topic}}".repeat(17);
	apply(state, { kind: "saveRun", flow, params: { topic: "A".repeat(4000) } }, 1);
	state.runs[0].status = "waiting";
	show(state);
	await click("View");
	page.screen.getByText(/Some prompts could not be displayed/);
	assert.equal(page.screen.queryByRole("button", { name: /Approve/ }), null);
});

it("distinguishes created, running and pending agents and keeps access to finished sessions and results", async () => {
	const state = empty();
	apply(state, { kind: "saveRun", flow: parallelReview(), params: { topic: "Archives" } }, 1);
	const done = state.runs[0];
	done.branches = done.flow.steps.map((_, i) => ({ phase: "done", session: `archive-${i}`, output: `Texte ${i}` }));
	done.end = 2;
	done.index = 3;
	done.output = groupOutput(done, 3);
	done.status = "done";
	apply(state, { kind: "run", id: done.flow.id, params: { topic: "Aujourd’hui" } }, 3);
	const run = state.runs[0];
	run.status = "running";
	run.branches![0] = { phase: "sent", session: "actif", output: "" };
	run.branches![1] = { phase: "bound", session: "créé", output: "" };
	const opened: string[] = [];
	show(state, (id) => opened.push(id));
	await click("View run");
	const [active, archived] = page.screen.getAllByRole("list", { name: "Steps and sessions" });
	within(active).getByText(/^Running/);
	within(active).getByText(/^Session created/);
	assert.equal(within(active).getAllByText(/^Upcoming/).length, 2);
	await page.user.click(within(active).getByRole("button", { name: /session for step 2/ }));
	await page.user.click(within(archived).getByRole("button", { name: /session for step 4/ }));
	assert.deepEqual(opened, ["créé", "archive-3"]);
	await page.user.click(within(archived).getByText("Reply to step 4"));
	within(archived).getByText("Texte 3");
});

it("prepares the Mastra summary preset with the preceding group as input, but never edits an existing prompt", async () => {
	const state = empty();
	show(state);
	await toggle(mastra);
	await click(/Step 2:/);
	await toggle(/in parallel/);
	await click("Add a step");
	await click("Summarize");
	await click("Save");
	assert.ok(state.flows[0].steps[2].prompt.endsWith("\n{{previous}}"));
	assert.equal(state.flows[0].steps[1].prompt, draft("alpha", "workflow").steps[1].prompt);
});

it("uses French labels, starter prompts and step validation in a French locale", async () => {
	page.render(
		<Language.Provider value={translator("fr-CA")}>
			<Dashboard data={empty()} projects={projects} openSession={() => {}} act={async () => {}} />
		</Language.Provider>,
	);
	await click(/Étape 1 : Analyser les changements/);
	assert.match(input("Consigne de l’étape 1").value, /^Examine les changements Git/);
	await page.user.click(page.screen.getByText("Nom, modèle et planification"));
	await page.user.type(input("Modèle (facultatif)"), "incorrect");
	await click("Enregistrer");
	await page.screen.findByText(/indiquez fournisseur\/modèle/);
	await click("Activer le canevas Mastra");
	page.screen.getByRole("region", { name: "Graphe interactif" });
	await click("Simuler");
	page.screen.getByText("Étape 1 sur 2");
});
