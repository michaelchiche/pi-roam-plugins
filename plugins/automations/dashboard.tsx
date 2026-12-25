import { Button, Chip, type ChipSemantic, Heading } from "@earendil-works/elanor-react";
import {
	AddIcon,
	BoltIcon,
	CallSplitIcon,
	ChatBubbleIcon,
	ErrorLine,
	HistoryIcon,
	RestartAltIcon,
	StepsIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import s from "./dashboard.module.css";
import { type Act, FormActions, isWorkflow, projectName, TextField, Toggle, useTask } from "./dashboard-ui.tsx";
import { diagnostic } from "./diagnostics.ts";
import { agentSummary, draft, Editor, frequency, stepTitle } from "./editor.tsx";
import { groupIndices, parameters, render, validateParams } from "./engine.ts";
import { type Text, useText } from "./language.ts";
import type { Data, Flow, Params, Project, Run } from "./model.ts";

interface Props {
	data: Data;
	projects: Project[];
	openSession: (id: string) => void;
	act: Act;
	suggestion?: Flow;
}
type Mode = "routine" | "workflow";
type Tab = Mode | "history";
const modes = ["routine", "workflow"] as const;
const modeOf = (f: Flow): Mode => (isWorkflow(f) ? "workflow" : "routine");
const status = (t: Text): Record<Run["status"], [string, ChipSemantic]> => ({
	queued: [t("Queued", "En file"), "neutral"],
	running: [t("Running", "En cours"), "neutral"],
	waiting: [t("Awaiting approval", "À approuver"), "warning"],
	done: [t("Succeeded", "Réussie"), "positive"],
	failed: [t("Failed", "Échec"), "negative"],
	cancelled: [t("Cancelled", "Annulée"), "neutral"],
});
const dateFormat = (locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" });
const dates = { en: dateFormat("en"), fr: dateFormat("fr") };

export function Dashboard({ data, projects, openSession, act, suggestion }: Props) {
	const t = useText();
	const [tab, setTab] = useState<Tab>(() =>
		suggestion ? modeOf(suggestion) : data.flows.length ? modeOf(data.flows[0]) : "workflow",
	);
	const [editing, setEditing] = useState<Partial<Record<Mode, Flow>>>(() =>
		suggestion ? { [modeOf(suggestion)]: suggestion } : {},
	);
	const [target, setTarget] = useState<{ id: string; previous?: Params }>();
	const [visited, setVisited] = useState<Set<Tab>>(() => new Set([tab]));
	const root = useRef<HTMLDivElement>(null);
	const active = data.runs.filter((r) => !r.end);
	const waiting = active.filter(needsApproval).length;
	function navigate(next: Tab) {
		if (root.current) root.current.scrollTop = 0;
		setVisited((old) => new Set([...old, next]));
		setTab(next);
		setTarget(undefined);
	}
	function change(mode: Mode, flow?: Flow) {
		if (root.current) root.current.scrollTop = 0;
		setEditing((old) => ({ ...old, [mode]: flow }));
	}
	const history = () => navigate("history");
	const flowToRun = data.flows.find((f) => f.id === target?.id);
	return (
		<div ref={root} className={s.root} lang={t("en", "fr")}>
			<div className={s.content}>
				<nav aria-label="Automations" className={s.tabs}>
					{(
						[
							{ id: "routine", label: "Routines", icon: BoltIcon },
							{ id: "workflow", label: "Workflows", icon: StepsIcon },
							{ id: "history", label: t("History", "Historique"), icon: HistoryIcon },
						] as const
					).map(({ id, label, icon: Icon }) => (
						<button key={id} type="button" aria-pressed={id === tab} onClick={() => navigate(id)}>
							<Icon />
							{label}
							{id === "history" && !!active.length && <span className={s.count}>{active.length}</span>}
						</button>
					))}
				</nav>
				{tab !== "history" && waiting > 0 && (
					<div className={s.between}>
						<span className={s.warning}>
							{t("Pending approvals (", "Validation en attente (")}
							{waiting})
						</span>
						<Button hierarchy="secondary" density="compact" onClick={history}>
							{t("View", "Voir")}
						</Button>
					</div>
				)}
				{target && flowToRun && (
					<Launch
						flow={flowToRun}
						project={projectName(projects, flowToRun.project, t)}
						previous={target.previous}
						act={act}
						back={() => setTarget(undefined)}
						started={history}
					/>
				)}
				{modes.map((mode) => {
					if (!visited.has(mode)) return null;
					const flows = data.flows.filter((f) => modeOf(f) === mode);
					const selected = editing[mode];
					const workflow = mode === "workflow";
					const project = projects[0]?.id ?? "";
					// Keep a separate mounted draft per tab. Browsing routines must never discard workflow steps.
					return (
						<div key={mode} hidden={tab !== mode || !!flowToRun}>
							{selected || !flows.length ? (
								<Editor
									key={selected?.id || "new"}
									initial={selected ?? draft(project, mode, t)}
									projects={projects}
									act={act}
									mode={mode}
									canClose={!!flows.length}
									suggested={selected === suggestion && !!suggestion}
									close={(ran) => {
										change(mode);
										if (ran) history();
									}}
								/>
							) : (
								<section
									aria-label={workflow ? t("My workflows", "Mes workflows") : t("My routines", "Mes routines")}
									className={s.stack}
								>
									<div className={s.between}>
										<Heading level={1} size={3}>
											{workflow ? t("My workflows", "Mes workflows") : t("My routines", "Mes routines")}
										</Heading>
										<div className={s.row}>
											{workflow && (
												<Button
													hierarchy="secondary"
													iconStart={<CallSplitIcon />}
													onClick={() => change(mode, { ...draft(project), workflow: true, mastra: true })}
												>
													{t("New Mastra canvas", "Nouveau canevas Mastra")}
												</Button>
											)}
											<Button iconStart={<AddIcon />} onClick={() => change(mode, draft(project))}>
												{workflow
													? t("New workflow", "Nouveau workflow")
													: t("New routine", "Nouvelle routine")}
											</Button>
										</div>
									</div>
									{flows.map((flow) => (
										<Automation
											key={flow.id}
											flow={flow}
											project={projectName(projects, flow.project, t)}
											busy={active.some((r) => r.flow.id === flow.id)}
											act={act}
											edit={(f) => change(mode, f)}
											start={() => setTarget({ id: flow.id })}
											started={history}
											history={history}
										/>
									))}
								</section>
							)}
						</div>
					);
				})}
				{tab === "history" && !flowToRun && (
					<section aria-label={t("History", "Historique")} className={s.stack}>
						{!data.runs.length && (
							<div className={s.empty}>
								<HistoryIcon />
								<Heading level={2} size={5}>
									{t("No runs yet", "Aucune exécution")}
								</Heading>
								<Button hierarchy="secondary" onClick={() => navigate("workflow")}>
									{t("Create a workflow", "Préparer un workflow")}
								</Button>
							</div>
						)}
						{data.runs
							.toSorted((a, b) => priority(a) - priority(b) || b.start - a.start)
							.map((run) => (
								<Execution
									key={run.id}
									run={run}
									project={projectName(projects, run.flow.project, t)}
									act={act}
									openSession={openSession}
									relaunch={
										data.flows.some((f) => f.id === run.flow.id) &&
										!active.some((r) => r.flow.id === run.flow.id)
											? () => setTarget({ id: run.flow.id, previous: run.params })
											: undefined
									}
								/>
							))}
					</section>
				)}
			</div>
		</div>
	);
}
function Automation({
	flow,
	project,
	busy,
	act,
	edit,
	start,
	started,
	history,
}: {
	flow: Flow;
	project: string;
	busy: boolean;
	act: Act;
	edit: (flow: Flow) => void;
	start: () => void;
	started: () => void;
	history: () => void;
}) {
	const t = useText();
	const task = useTask();
	const [deleting, setDeleting] = useState(false);
	const advanced = isWorkflow(flow);
	const names = parameters(flow);
	function run() {
		if (names.length) {
			start();
			return;
		}
		void task.perform(async () => {
			await act({ kind: "run", id: flow.id, params: {} });
			started();
		});
	}
	return (
		<article className={s.panel} aria-label={flow.name}>
			<div className={s.between}>
				<div className={s.identity}>
					<span className={s.glyph} data-advanced={advanced || undefined}>
						{advanced ? <StepsIcon /> : <BoltIcon />}
					</span>
					<div>
						<Heading level={2} size={5}>
							{flow.name}
						</Heading>
						<div className={s.muted}>
							{project} ·{" "}
							{advanced
								? t(
										`${flow.mastra ? "Mastra workflow" : "Workflow"} · ${flow.steps.length} step${flow.steps.length > 1 ? "s" : ""}`,
										`Workflow${flow.mastra ? " Mastra" : ""} · ${flow.steps.length} étape${flow.steps.length > 1 ? "s" : ""}`,
									)
								: "Routine"}
						</div>
					</div>
				</div>
				{busy ? (
					<Button hierarchy="secondary" onClick={history}>
						{t("View run", "Suivre l’exécution")}
					</Button>
				) : (
					<Button hierarchy="secondary" iconStart={<BoltIcon />} disabled={task.busy} onClick={run}>
						{t("Run", "Lancer")}
						{names.length ? "…" : ""}
					</Button>
				)}
			</div>
			<div className={s.excerpt}>
				{flow.steps.map((item) => stepTitle(item, t)).join(flow.mastra ? " · " : " → ")}
			</div>
			<div className={s.between}>
				{flow.cron ? (
					<div className={s.row}>
						<Toggle
							label={t(`Schedule for ${flow.name}`, `Planification de ${flow.name}`)}
							disabled={task.busy}
							checked={flow.enabled}
							change={(enabled) => void task.perform(() => act({ kind: "save", flow: { ...flow, enabled } }))}
						/>
						<span className={s.muted} title={flow.cron}>
							{!flow.enabled && t("Paused · ", "En pause · ")}
							{frequency(flow.cron, t)} · {flow.zone}
						</span>
					</div>
				) : (
					<span className={s.muted}>
						{t("Manual", "Manuel")}
						{names.length > 0 && ` · ${names.join(", ")}`}
					</span>
				)}
				<div className={s.row}>
					<Button hierarchy="tertiary" density="compact" disabled={task.busy} onClick={() => edit(flow)}>
						{t("Edit", "Modifier")}
					</Button>
					<Button
						hierarchy="tertiary"
						density="compact"
						disabled={task.busy}
						onClick={() =>
							edit({
								...flow,
								id: "",
								enabled: false,
								name: t(`Copy · ${flow.name}`, `Copie · ${flow.name}`).slice(0, 120),
							})
						}
					>
						{t("Duplicate", "Dupliquer")}
					</Button>
					<Button
						hierarchy="tertiary"
						density="compact"
						semantic="negative"
						disabled={busy || task.busy}
						aria-expanded={deleting}
						onClick={() => setDeleting(!deleting)}
					>
						{t("Delete", "Supprimer")}
					</Button>
				</div>
			</div>
			{deleting && !busy && (
				<div className={s.confirm}>
					<span>
						{t(
							`Delete “${flow.name}”? Sessions and history will be kept.`,
							`Supprimer « ${flow.name} » ? Les sessions et l’historique seront conservés.`,
						)}
					</span>
					<div className={s.row}>
						<Button hierarchy="tertiary" disabled={task.busy} onClick={() => setDeleting(false)}>
							{t("Keep", "Garder")}
						</Button>
						<Button
							semantic="negative"
							pending={task.busy}
							onClick={() => void task.perform(() => act({ kind: "delete", id: flow.id }))}
						>
							{t("Confirm deletion", "Confirmer la suppression")}
						</Button>
					</div>
				</div>
			)}
			<ErrorLine text={task.error} />
		</article>
	);
}

function Launch({
	flow,
	project,
	previous,
	act,
	back,
	started,
}: {
	flow: Flow;
	project: string;
	previous?: Params;
	act: Act;
	back: () => void;
	started: () => void;
}) {
	const t = useText();
	const task = useTask();
	const [values, setValues] = useState<Params>(previous ?? {});
	const names = parameters(flow);
	const get = (name: string) => (Object.hasOwn(values, name) ? values[name] : "");
	async function run() {
		const params = Object.fromEntries(names.map((name) => [name, get(name)]));
		validateParams(flow, params, t);
		await act({ kind: "run", id: flow.id, params });
		started();
	}
	return (
		<form
			className={s.stack}
			onSubmit={(event) => {
				event.preventDefault();
				void task.perform(run);
			}}
		>
			<div>
				<Heading level={1} size={2}>
					{flow.name}
				</Heading>
				<div className={s.muted}>
					{project} · {flow.mastra && t("Mastra · one session per step · ", "Mastra · une session par étape · ")}
					{flow.model || t("Project model", "Modèle du projet")}
				</div>
			</div>
			{previous && (
				<div className={s.warning}>
					{t(
						"Running again starts the current version from the first step",
						"La relance reprend la version actuelle depuis la première étape",
					)}{" "}
					{flow.mastra
						? t("with a new session for each step.", "avec une nouvelle session par étape.")
						: t("in a new session.", "dans une nouvelle session.")}
				</div>
			)}
			<section className={s.panel}>
				<Heading level={2} size={5}>
					{t("Instructions", "Consignes")}
				</Heading>
				<ol className={s.instructions}>
					{flow.steps.map((item, index) => (
						<li key={`${index}:${item.prompt.slice(0, 24)}`}>
							<div className={s.body}>{item.prompt}</div>
							{flow.mastra && <div className={s.muted}>{agentSummary(flow, index, t)}</div>}
							{item.approval && (
								<div className={s.muted}>
									{flow.steps[index + 1]?.parallel
										? t("Approval required before the group", "Approbation requise avant le groupe")
										: t("Approval required", "Approbation requise")}
								</div>
							)}
						</li>
					))}
				</ol>
			</section>
			{names.length > 0 && (
				<section className={s.panel}>
					<div>
						<Heading level={2} size={5}>
							{t("Parameters", "Paramètres")}
						</Heading>
						<div className={s.muted}>
							{t(
								"Values are saved in history. Don’t include secrets.",
								"Les valeurs sont conservées dans l’historique. N’indiquez pas de secret.",
							)}
						</div>
					</div>
					{names.map((name) => (
						<TextField
							key={name}
							label={name}
							max={4000}
							value={get(name)}
							change={(value) => setValues({ ...values, [name]: value })}
							required
						/>
					))}
				</section>
			)}
			<FormActions back={back} task={task} label={previous ? t("Run again", "Relancer") : t("Run", "Lancer")} />
		</form>
	);
}

function needsApproval(run: Run) {
	return run.status === "waiting" && !run.control?.cancelling && run.control?.approval !== run.index;
}

function priority(run: Run) {
	return run.end ? 2 : needsApproval(run) ? 0 : 1;
}

function pendingPrompts(run: Run) {
	try {
		const group = groupIndices(run.flow, run.index);
		if (group[0] !== run.index) return undefined;
		return group.map((index) => ({ index, prompt: render(run.flow, index, run.params, run.output) }));
	} catch {
		// An agreement covers the whole group. Don't offer it when only part can be previewed.
		return undefined;
	}
}

function Agents({ run, openSession }: { run: Run; openSession: Props["openSession"] }) {
	const t = useText();
	const waiting = needsApproval(run) ? groupIndices(run.flow, run.index) : [];
	return (
		<ol className={s.instructions} aria-label={t("Steps and sessions", "Étapes et sessions")}>
			{run.flow.steps.map((item, index) => {
				const branch = run.branches?.[index];
				const phase = {
					pending:
						run.end || run.control?.cancelling
							? t("Not started", "Non démarrée")
							: waiting.includes(index)
								? t("Awaiting approval", "À approuver")
								: t("Upcoming", "À venir"),
					bound: t("Session created", "Session créée"),
					sent:
						run.end || run.control?.cancelling
							? t("No confirmed reply", "Sans réponse confirmée")
							: t("Running", "En cours"),
					done: t("Reply received", "Réponse reçue"),
				}[branch?.phase ?? "pending"];
				return (
					<li key={`${run.id}:${index}`}>
						<div className={s.between}>
							<div className={s.agentName}>
								<strong>{stepTitle(item, t)}</strong>
								<div className={s.muted}>
									{[phase, agentSummary(run.flow, index, t)].filter(Boolean).join(" · ")}
								</div>
							</div>
							{branch?.session && (
								<Button
									hierarchy="secondary"
									density="compact"
									iconStart={<ChatBubbleIcon />}
									aria-label={t(
										`Open session for step ${index + 1}`,
										`Ouvrir la session de l’étape ${index + 1}`,
									)}
									onClick={() => openSession(branch.session)}
								>
									{t("Open session", "Ouvrir la session")}
								</Button>
							)}
						</div>
						{branch?.output && (
							<details>
								<summary>
									{t("Reply to step", "Réponse de l’étape")} {index + 1}
								</summary>
								<div className={s.body}>{branch.output}</div>
							</details>
						)}
					</li>
				);
			})}
		</ol>
	);
}

function Execution({
	run,
	project,
	openSession,
	act,
	relaunch,
}: {
	run: Run;
	project: string;
	openSession: Props["openSession"];
	act: Act;
	relaunch?: () => void;
}) {
	const t = useText();
	const task = useTask();
	const [cancelling, setCancelling] = useState(false);
	const stopping = !run.end && run.control?.cancelling;
	const [label, semantic] = status(t)[run.status];
	const waiting = needsApproval(run);
	const prompts = waiting ? pendingPrompts(run) : undefined;
	const approved = (run.status === "queued" || run.status === "waiting") && run.control?.approval === run.index;
	const params = Object.entries(run.params);
	const time = dates[t("en", "fr") as keyof typeof dates];
	const replies = run.branches?.filter((branch) => branch.phase === "done").length ?? 0;
	return (
		<article className={s.panel} aria-label={run.flow.name} data-waiting={waiting || undefined}>
			<div className={s.between}>
				<div>
					<Heading level={2} size={5}>
						{run.flow.name}
					</Heading>
					<div className={s.muted}>
						{project} · {run.flow.mastra && "Mastra · "}
						{run.source === "manual" ? t("Manual", "Manuel") : t("Scheduled", "Planifié")} ·{" "}
						{time.format(run.start)}
					</div>
				</div>
				<Chip.Root variant="soft" semantic={stopping || approved ? "neutral" : semantic}>
					<Chip.Label>
						{stopping ? t("Cancelling", "Annulation en cours") : approved ? t("Approved", "Accord reçu") : label}
					</Chip.Label>
				</Chip.Root>
			</div>
			<div className={s.muted}>
				{run.flow.mastra
					? t(
							`Replies received: ${replies} of ${run.flow.steps.length}`,
							`Réponses reçues : ${replies} sur ${run.flow.steps.length}`,
						)
					: t(
							`Step ${run.index + 1} of ${run.flow.steps.length} · Attempt ${run.attempt}`,
							`Étape ${run.index + 1} sur ${run.flow.steps.length} · Tentative ${run.attempt}`,
						)}
				{run.end > 0 && t(" · End: ", " · Fin : ") + time.format(run.end)}
			</div>
			{run.flow.mastra ? (
				<Agents run={run} openSession={openSession} />
			) : (
				!run.end &&
				run.flow.steps.length > 1 && (
					<ol className={s.progress}>
						{run.flow.steps.map((item, i) => (
							<li key={`${run.id}:${i}:${item.prompt.slice(0, 20)}`} data-current={i === run.index || undefined}>
								<b>{i + 1}</b>
								{stepTitle(item, t)}
							</li>
						))}
					</ol>
				)
			)}
			{waiting && (
				<div className={s.stack}>
					<Heading level={3} size={6}>
						{prompts && prompts.length > 1
							? t("Approve these prompts together", "Consignes à approuver ensemble")
							: t("Prompt to approve", "Consigne à approuver")}
					</Heading>
					{!prompts ? (
						<ErrorLine
							text={
								run.flow.mastra
									? t(
											"Some prompts could not be displayed. Cancel the run and review the automation.",
											"Impossible d’afficher toutes les consignes. Annulez puis vérifiez l’automatisation.",
										)
									: t(
											"This prompt could not be displayed. Cancel the run and review the automation.",
											"Impossible d’afficher cette consigne. Annulez puis vérifiez l’automatisation.",
										)
							}
						/>
					) : prompts.length === 1 ? (
						<div className={s.body}>{prompts[0].prompt}</div>
					) : (
						<ol className={s.instructions} start={run.index + 1}>
							{prompts.map(({ index, prompt }) => (
								<li key={index}>
									<div className={s.body}>{prompt}</div>
								</li>
							))}
						</ol>
					)}
				</div>
			)}
			{run.error && <div className={s.error}>{diagnostic(run.error, t)}</div>}
			{run.output && (
				<details open={waiting}>
					<summary>
						{run.flow.mastra
							? t("Last group result", "Résultat du dernier groupe")
							: t("Last reply", "Dernière réponse")}
					</summary>
					<div className={s.body}>{run.output}</div>
				</details>
			)}
			<details>
				<summary>{t("Run log", "Journal d’exécution")}</summary>
				<div className={s.body}>
					{run.flow.model || t("Project model", "Modèle du projet")}
					{params.map(([key, value]) => (
						<div key={key}>
							{key} : {value}
						</div>
					))}
					<div>{run.log.map((line) => diagnostic(line, t)).join("\n")}</div>
				</div>
			</details>
			<div className={s.row}>
				{prompts && (
					<Button
						key={run.index}
						pending={task.busy}
						onClick={() => void task.perform(() => act({ kind: "approve", id: run.id, index: run.index }))}
					>
						{prompts.length > 1
							? t(`Approve all ${prompts.length} steps`, `Approuver les ${prompts.length} étapes`)
							: t("Approve step", "Approuver l’étape")}
					</Button>
				)}
				{!run.flow.mastra && run.session && (
					<Button hierarchy="secondary" iconStart={<ChatBubbleIcon />} onClick={() => openSession(run.session)}>
						{t("Open session", "Ouvrir la session")}
					</Button>
				)}
				{relaunch && (
					<Button hierarchy="tertiary" iconStart={<RestartAltIcon />} onClick={relaunch}>
						{t("Run again", "Relancer")}
					</Button>
				)}
				{!run.end && !stopping && (
					<Button
						hierarchy="tertiary"
						semantic="negative"
						disabled={task.busy}
						aria-expanded={cancelling}
						onClick={() => setCancelling(!cancelling)}
					>
						{t("Cancel run", "Annuler l’exécution")}
					</Button>
				)}
			</div>
			{!run.end && !stopping && cancelling && (
				<div className={s.confirm}>
					<span>
						{run.flow.mastra
							? t(
									"Cancelling skips the remaining steps and asks active agents to stop. Check their sessions to confirm they have stopped.",
									"L’annulation empêche les étapes suivantes et demande l’arrêt des agents en cours. Vérifiez leurs sessions pour confirmer l’arrêt.",
								)
							: t(
									"Cancelling skips the remaining steps but does not stop the active agent. Open the session to stop it.",
									"L’annulation empêche la suite des étapes, mais n’arrête pas l’agent déjà au travail. Pour l’arrêter, ouvrez la session.",
								)}
					</span>
					<div className={s.row}>
						<Button hierarchy="tertiary" disabled={task.busy} onClick={() => setCancelling(false)}>
							{t("Back", "Retour")}
						</Button>
						<Button
							semantic="negative"
							pending={task.busy}
							onClick={() => void task.perform(() => act({ kind: "cancel", id: run.id }))}
						>
							{t("Confirm cancellation", "Confirmer l’annulation")}
						</Button>
					</div>
				</div>
			)}
			<ErrorLine text={task.error} />
		</article>
	);
}
