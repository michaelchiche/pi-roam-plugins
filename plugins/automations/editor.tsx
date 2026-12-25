import { Button, Field, Heading, IconButton, SegmentedControl, TextArea } from "@earendil-works/elanor-react";
import {
	AddIcon,
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	BoltIcon,
	CalendarMonthIcon,
	CallSplitIcon,
	CheckIcon,
	DeleteIcon,
	ErrorLine,
	ExpandMoreIcon,
	StepsIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { editSteps } from "./canvas-actions.ts";
import s from "./dashboard.module.css";
import { type Act, TextField, Toggle, useTask } from "./dashboard-ui.tsx";
import {
	actions,
	Models,
	Picker,
	ProjectPicker,
	step,
	stepByStep,
	stepTitle,
	thinkingLevels,
} from "./editor-fields.tsx";
import { groupIndices, parameters, validate, validateParams } from "./engine.ts";
import { english, type Text, useText } from "./language.ts";
import type { Block, Draft, Flow, Params, Project, Step } from "./model.ts";
import { Plan } from "./plan.tsx";
import { planSource } from "./plan-source.ts";
import { Studio } from "./studio.tsx";
import { useTimeline } from "./timeline.ts";

export { draft, stepTitle } from "./editor-fields.tsx";

const presets = (t: Text) => [
	{ cron: "0 9 * * 1-5", label: t("Weekdays at 9 AM", "Lun. au ven. à 9 h") },
	{ cron: "0 9 * * *", label: t("Daily at 9 AM", "Tous les jours à 9 h") },
	{ cron: "0 9 * * 1", label: t("Mondays at 9 AM", "Le lundi à 9 h") },
	{ cron: "0 * * * *", label: t("Hourly", "Toutes les heures") },
];

export function frequency(cron: string, t: Text = english) {
	return presets(t).find((p) => p.cron === cron)?.label ?? cron;
}

export function agentSummary(flow: Flow, index: number, t: Text = english) {
	if (!flow.mastra) return "";
	const item = flow.steps[index];
	const group = groupIndices(flow, index);
	const thinking = thinkingLevels(t).find((level) => level.value === item.thinking);
	return [
		group.length > 1 &&
			t(
				`In parallel · steps ${group[0] + 1} to ${group.at(-1)! + 1}`,
				`En parallèle · étapes ${group[0] + 1} à ${group.at(-1)! + 1}`,
			),
		item.model,
		thinking && t(`Thinking: ${thinking.label.toLowerCase()}`, `Réflexion : ${thinking.label.toLowerCase()}`),
	]
		.filter(Boolean)
		.join(" · ");
}

function Instructions({
	item,
	number,
	change,
}: {
	item: Step;
	number?: number;
	change: (patch: Partial<Step>) => void;
}) {
	const t = useText();
	return (
		<Field.Root>
			<Field.Label>
				{number
					? t(`Instructions for step ${number}`, `Consigne de l’étape ${number}`)
					: t("What should Pi do?", "Que doit faire Pi ?")}
			</Field.Label>
			<TextArea
				value={item.prompt}
				onValueChange={(prompt) => change({ prompt })}
				rows={3}
				maxLength={16000}
				placeholder={t(
					"For example: Summarize the latest changes to this project.",
					"Par exemple : résume les derniers changements de ce projet.",
				)}
			/>
		</Field.Root>
	);
}
function Advanced({ flow, index, change }: { flow: Flow; index: number; change: (patch: Partial<Step>) => void }) {
	const t = useText();
	const item = flow.steps[index];
	if (flow.mastra) {
		const model = item.model?.trim() || flow.model.trim();
		return (
			<details className={s.disclosure}>
				<summary>{t("Step options", "Options de l’étape")}</summary>
				<div className={s.stack}>
					<Models
						project={flow.project}
						number={index + 1}
						value={item.model ?? ""}
						inherited={flow.model.trim()}
						change={(model) => change({ model })}
					/>
					<Picker
						label={t(`Thinking for step ${index + 1}`, `Réflexion de l’étape ${index + 1}`)}
						items={[
							{
								value: "default",
								label: model
									? t("Default (medium)", "Par défaut (moyenne)")
									: t("Project default", "Par défaut du projet"),
							},
							...thinkingLevels(t),
						]}
						value={item.thinking || "default"}
						change={(value) => change({ thinking: value === "default" ? "" : value })}
						hint={
							model
								? undefined
								: t(
										"To adjust thinking, choose a model here or for the workflow.",
										"Pour régler la réflexion, choisissez un modèle ici ou pour le workflow.",
									)
						}
					/>
				</div>
			</details>
		);
	}
	return (
		<details className={s.disclosure}>
			<summary>{t("Step options", "Options de l’étape")}</summary>
			<div className={s.stack}>
				{(index > 0 || item.condition) && (
					<TextField
						label="Condition"
						value={item.condition}
						change={(condition) => change({ condition })}
						max={1000}
						hint={
							index
								? t(
										"Run if the previous reply contains this text.",
										"Exécuter si la réponse précédente contient ce texte.",
									)
								: t("Move this step or clear its condition.", "Déplacez cette étape ou effacez sa condition.")
						}
					/>
				)}
				<div className={s.row}>
					{t("Retries on failure", "Relances sur échec")}
					<SegmentedControl.Root
						aria-label={t(`Retries for step ${index + 1}`, `Relances de l’étape ${index + 1}`)}
						density="compact"
						value={[String(item.retries)]}
						onValueChange={([next]) => {
							if (next) change({ retries: Number(next) });
						}}
					>
						{[0, 1, 2, 3].map((n) => (
							<SegmentedControl.Item value={String(n)} key={n}>
								{n}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
				</div>
				<div className={s.muted}>
					{t(
						"Steps share the same conversation. To include the previous reply, insert",
						"Les étapes partagent la même conversation. Pour citer la réponse précédente, insérez",
					)}{" "}
					{"{{previous}}"}
					{t(". Use", ". Utilisez")} {t("{{topic}}", "{{sujet}}")}{" "}
					{t("to ask for a topic at launch.", "pour demander un sujet au lancement.")}
				</div>
			</div>
		</details>
	);
}

function Sequence({ flow, update }: { flow: Draft; update: (items: Block[], merge?: string) => void }) {
	const t = useText();
	const items = flow.steps;
	const titles = items.map((item) => stepTitle(item, t));
	const canvas = useRef<HTMLDivElement>(null);
	const nextKey = useRef(Math.max(...items.map((item) => item.key)) + 1);
	const [open, setOpen] = useState<number | undefined>(() => items.find((i) => !i.prompt)?.key);
	const [add, setAdd] = useState(() => items.length === 1 && !items[0].prompt);
	const [drag, setDrag] = useState<number>();
	const [over, setOver] = useState<number>();
	const [issue, setIssue] = useState<{ key: number; text: string }>();
	function insert(prompt: string) {
		const replace = items.length === 1 && !items[0].prompt.trim();
		// This preset needs the group's actual answers: each new Mastra session starts with no chat history.
		const instruction =
			flow.mastra && !replace && prompt === actions(t)[3].prompt ? `${prompt}\n{{previous}}` : prompt;
		const block = replace
			? { ...items[0], prompt }
			: { ...step(instruction), key: nextKey.current++, approval: stepByStep(items) };
		update(replace ? [block] : [...items, block]);
		setAdd(false);
		setOpen(prompt ? undefined : block.key);
	}
	// Keep settings attached to the step, even on drag. Refuse an invalid placement instead of dropping options.
	function arrange(key: number, steps: Block[]) {
		if (flow.mastra) {
			if (steps[0].parallel) {
				setIssue({
					key,
					text: t(
						`The first step can’t join a previous group. Turn off “In parallel” for step ${items.findIndex((item) => item.key === steps[0].key) + 1}.`,
						`La première étape ne peut pas rejoindre un groupe précédent. Désactivez « En parallèle » à l’étape ${items.findIndex((item) => item.key === steps[0].key) + 1}.`,
					),
				});
				return;
			}
			if (steps.some((item) => item.parallel && item.approval)) {
				setIssue({
					key,
					text: t(
						"Remove the approval request from this step first. Set approval on the first step of the group.",
						"Retirez d’abord la demande d’accord de cette étape. L’accord se règle sur la première étape du groupe.",
					),
				});
				return;
			}
			if (steps.some((item, i) => item.parallel && groupIndices({ ...flow, steps }, i).length > 3)) {
				setIssue({
					key,
					text: t(
						"A group can have up to three agents. Separate a step first.",
						"Un groupe accepte trois agents au maximum. Dissociez d’abord une étape.",
					),
				});
				return;
			}
		}
		setIssue(undefined);
		update(steps);
	}
	function move(from: number, to: number) {
		if (from === to || from < 0 || to < 0 || to >= items.length) return;
		if (flow.mastra) {
			const origin = groupIndices(flow, from),
				target = groupIndices(flow, to);
			if (origin[0] !== target[0] && (origin.length > 1 || target.length > 1)) {
				setIssue({
					key: items[from].key,
					text: t(
						"Separate the branches before moving a step between groups. You can also connect them on the canvas.",
						"Dissociez d’abord les branches pour déplacer une étape entre deux groupes. Le canevas permet aussi de les relier.",
					),
				});
				return;
			}
			if (origin.length > 1 && (from === origin[0] || to === origin[0])) {
				setIssue({
					key: items[from].key,
					text:
						origin[0] === 0
							? t(
									"The first step can’t join a previous step. Separate this branch first.",
									"La première étape ne peut pas rejoindre une étape précédente. Dissociez d’abord cette branche.",
								)
							: t(
									"Separate the branch before moving the first step of the group.",
									"Dissociez d’abord la branche pour déplacer la première étape du groupe.",
								),
				});
				return;
			}
		}
		const list = [...items];
		list.splice(to, 0, ...list.splice(from, 1));
		arrange(items[from].key, list);
	}
	function clearDrag() {
		setOver(undefined);
		setDrag(undefined);
	}
	return (
		<>
			{flow.mastra && (
				<Plan
					source={planSource(flow, titles, t)}
					titles={titles}
					select={(index) => {
						const item = items[index];
						if (!item) return;
						setOpen(item.key);
						requestAnimationFrame(() => {
							const field = canvas.current?.querySelector<HTMLTextAreaElement>(
								`[data-step="${index}"] textarea`,
							);
							field?.focus({ preventScroll: true });
							field?.scrollIntoView({ block: "center" });
						});
					}}
				/>
			)}
			<div ref={canvas} className={s.canvas} data-grouped={flow.mastra || undefined}>
				<div className={s.endpoint}>
					<BoltIcon />
					{t("When you click Run", "Au clic sur « Lancer »")}
				</div>
				{items.map((item, index) => {
					const n = index + 1;
					const expanded = item.key === open;
					const group = flow.mastra ? groupIndices(flow, index) : [index];
					const summary = agentSummary(flow, index, t);
					const label = `${titles[index]}${summary ? ` · ${summary}` : ""}`;
					const previous = item.prompt ? "\n{{previous}}" : "{{previous}}";
					const change = (patch: Partial<Step>) => {
						const next = items.map((i) => (i.key === item.key ? { ...i, ...patch } : i));
						if (item.parallel && patch.parallel === false) next[index].approval = items[group[0]].approval;
						if ("parallel" in patch || "approval" in patch) arrange(item.key, next);
						else update(next, `${item.key}:${Object.keys(patch)[0]}`);
					};
					return (
						<div
							key={item.key}
							className={s.node}
							data-step={index}
							data-active={expanded || undefined}
							data-parallel={item.parallel || undefined}
							data-drop={(drag !== undefined && drag !== index && over === index) || undefined}
						>
							<div className={s.nodeTop}>
								<button
									type="button"
									aria-label={t(`Edit step ${n}`, `Modifier l’étape ${n}`)}
									onClick={() => setOpen(expanded ? undefined : item.key)}
									className={s.ordinal}
									title={t("Drag to move", "Glisser pour déplacer")}
									draggable
									onDragStart={(e) => {
										e.dataTransfer.effectAllowed = "move";
										e.dataTransfer.setData("text/plain", String(n));
										setDrag(index);
									}}
									onDragEnd={clearDrag}
								>
									{n}
								</button>
								<button
									className={s.nodeButton}
									onDragOver={(e) => {
										if (drag !== undefined) {
											e.preventDefault();
											setOver(index);
										}
									}}
									onDrop={(e) => {
										if (drag !== undefined) {
											e.preventDefault();
											move(drag, index);
											clearDrag();
										}
									}}
									type="button"
									aria-expanded={expanded}
									aria-label={t(`Step ${n}: ${label}`, `Étape ${n} : ${label}`)}
									onClick={() => setOpen(expanded ? undefined : item.key)}
								>
									<span>
										<strong>{titles[index]}</strong>
										{item.prompt && <span className={s.excerpt}>{item.prompt}</span>}
										{summary && <span className={s.agentSummary}>{summary}</span>}
										{(item.approval || item.condition || !!item.retries) && (
											<span className={s.warning}>
												{[
													item.approval &&
														(group.length > 1
															? t("Approval before the group", "Votre accord avant le groupe")
															: t("Your approval", "Votre accord")),
													item.condition && "Condition",
													item.retries > 0 && t(`Retries: ${item.retries}`, `Relances : ${item.retries}`),
												]
													.filter(Boolean)
													.join(" · ")}
											</span>
										)}
									</span>
									<ExpandMoreIcon />
								</button>
							</div>
							{flow.mastra && issue?.key === item.key && (
								<div role="alert" className={s.stepIssue}>
									{issue.text}
								</div>
							)}
							{expanded && (
								<div className={s.fields}>
									{(flow.mastra || item.title !== undefined) && (
										<TextField
											label={t(`Name of step ${n}`, `Nom de l’étape ${n}`)}
											value={item.title ?? ""}
											placeholder={titles[index]}
											max={80}
											change={(title) => change({ title })}
										/>
									)}
									<Instructions number={n} item={item} change={change} />
									{flow.mastra && index > 0 && (
										<div className={s.between}>
											<div className={s.row}>
												<Toggle
													label={t(
														`Step ${n} in parallel with step ${index}`,
														`Étape ${n} en parallèle avec l’étape ${index}`,
													)}
													checked={!!item.parallel}
													change={(parallel) => change({ parallel })}
												/>
												{t("In parallel with step", "En parallèle avec l’étape")} {index}
											</div>
											{group[0] > 0 && !/\{\{\s*previous\s*\}\}/u.test(item.prompt) && (
												<Button
													hierarchy="tertiary"
													density="compact"
													disabled={item.prompt.length + previous.length > 16000}
													onClick={() => change({ prompt: item.prompt + previous })}
												>
													{t("Add", "Ajouter")} {"{{previous}}"}
												</Button>
											)}
										</div>
									)}
									<div className={s.between}>
										{item.parallel ? (
											<span className={s.muted}>
												{t(
													"Set approval for this group at step",
													"L’accord pour ce groupe se règle à l’étape",
												)}{" "}
												{group[0] + 1}.
											</span>
										) : (
											<div className={s.row}>
												<Toggle
													label={
														group.length > 1
															? t(
																	`Approval before the group at step ${n}`,
																	`Approbation avant le groupe de l’étape ${n}`,
																)
															: t(`Approval before step ${n}`, `Approbation avant l’étape ${n}`)
													}
													checked={item.approval}
													change={(approval) => change({ approval })}
												/>
												{group.length > 1
													? t(
															"Ask for my approval before the group",
															"Demander mon accord avant le groupe",
														)
													: t("Ask for my approval", "Demander mon accord")}
											</div>
										)}
										{items.length > 1 && (
											<div className={s.row}>
												<IconButton
													aria-label={t(`Move step ${n} up`, `Monter l’étape ${n}`)}
													disabled={index === 0}
													onClick={() => move(index, index - 1)}
												>
													<ArrowUpwardIcon />
												</IconButton>
												<IconButton
													aria-label={t(`Move step ${n} down`, `Descendre l’étape ${n}`)}
													disabled={index === items.length - 1}
													onClick={() => move(index, index + 1)}
												>
													<ArrowDownwardIcon />
												</IconButton>
												<IconButton
													aria-label={t(`Delete step ${n}`, `Supprimer l’étape ${n}`)}
													semantic="negative"
													onClick={() =>
														arrange(
															item.key,
															flow.mastra
																? editSteps(items, { kind: "remove", index })
																: items.filter((i) => i.key !== item.key),
														)
													}
												>
													<DeleteIcon />
												</IconButton>
											</div>
										)}
									</div>
									<Advanced flow={flow} index={index} change={change} />
									<Button density="compact" hierarchy="secondary" onClick={() => setOpen(undefined)}>
										{t("Done", "Terminé")}
									</Button>
								</div>
							)}
						</div>
					);
				})}
				<div className={s.join}>
					<Button
						hierarchy="secondary"
						aria-expanded={add}
						iconStart={<AddIcon />}
						disabled={items.length >= 20}
						onClick={() => setAdd(!add)}
					>
						{add ? t("Close", "Fermer") : t("Add a step", "Ajouter une étape")}
					</Button>
				</div>
				{add && (
					<div className={s.palette}>
						{actions(t).map((a) => (
							<Button hierarchy="secondary" density="compact" key={a.title} onClick={() => insert(a.prompt)}>
								{a.title}
							</Button>
						))}
						<Button density="compact" onClick={() => insert("")}>
							{t("Custom prompt", "Consigne libre")}
						</Button>
					</div>
				)}
				<div className={s.finish}>
					<CheckIcon />
					{flow.mastra
						? t("Results in history", "Résultats dans l’historique")
						: t("Result in session", "Résultat dans la session")}
				</div>
			</div>
		</>
	);
}

export function Editor({
	initial,
	projects,
	act,
	mode,
	canClose,
	suggested,
	close,
}: {
	initial: Flow;
	projects: Project[];
	act: Act;
	mode: "workflow" | "routine";
	canClose: boolean;
	suggested: boolean;
	close: (ran: boolean) => void;
}) {
	const t = useText();
	const task = useTask();
	const workflow = mode === "workflow";
	const [meta, setMeta] = useState<Omit<Draft, "steps">>(() => {
		const { steps: _, ...info } = initial;
		return { ...info, workflow };
	});
	const history = useTimeline(initial.steps.map((item, key) => ({ ...item, key })));
	const form: Draft = { ...meta, steps: history.steps };
	const [board, setBoard] = useState(!!initial.mastra);
	const [values, setValues] = useState<Params>({});
	const [modeIssue, setModeIssue] = useState("");
	function patch(changes: Partial<Draft>) {
		setModeIssue("");
		const { steps, ...fields } = changes;
		if (steps) history.write(steps);
		if (Object.keys(fields).length) setMeta((old) => ({ ...old, ...fields }));
	}
	function switchEngine(mastra: boolean, open = false) {
		const conflict = form.steps.findIndex((item) =>
			mastra ? item.condition || item.retries : item.parallel || item.model?.trim() || item.thinking,
		);
		if (conflict >= 0) {
			const reset = form.steps[conflict].parallel
				? t("turn off “In parallel”", "désactivez « En parallèle »")
				: t(
						"restore the default model and thinking settings in “Step options”",
						"rétablissez le modèle et la réflexion par défaut dans « Options de l’étape »",
					);
			setModeIssue(
				mastra
					? t(
							`Step ${conflict + 1}: remove conditions and retries in “Step options” before enabling Mastra.`,
							`Étape ${conflict + 1} : retirez les conditions et les relances dans « Options de l’étape » avant d’activer Mastra.`,
						)
					: t(
							`Step ${conflict + 1}: ${reset} before disabling Mastra.`,
							`Étape ${conflict + 1} : ${reset} avant de désactiver Mastra.`,
						),
			);
			return;
		}
		if (!!form.mastra !== mastra) history.reset();
		patch({ mastra });
		if (open) setBoard(true);
	}
	const project = projects.find((p) => p.id === form.project)?.id ?? "";
	const names = parameters(form);
	const autoName = form.steps[0].prompt.trim()
		? stepTitle(form.steps[0], t)
		: workflow
			? t("My workflow", "Mon workflow")
			: t("My routine", "Ma routine");
	const title = form.name.trim() || autoName;
	const [reset, setReset] = useState(false);
	const [planned, setPlanned] = useState(!!initial.cron);
	const starter =
		workflow &&
		!initial.id &&
		!suggested &&
		form.name === t("Code review", "Revue de code") &&
		form.steps.length === 2 &&
		form.steps.every(
			(item, i) =>
				item.prompt === actions(t)[i * 2].prompt &&
				!item.approval &&
				!item.condition &&
				!item.retries &&
				!item.parallel &&
				!item.model &&
				!item.title &&
				!item.offset &&
				!item.thinking,
		);
	const missingModel =
		form.mastra && !form.model.trim() ? form.steps.findIndex((item) => item.thinking && !item.model?.trim()) : -1;
	const ready = !!project && missingModel < 0 && form.steps.every((item) => !!item.prompt.trim());
	async function submit(run: boolean) {
		const { mastra, ...base } = form;
		const flow: Flow = {
			...base,
			...(mastra ? { mastra: true } : {}),
			name: title,
			project,
			model: form.model.trim(),
			enabled: planned && form.enabled,
			cron: planned ? form.cron.trim() : "",
			zone: form.zone.trim(),
			steps: form.steps.map(({ key: _, parallel, model, thinking, title, offset, ...item }) => ({
				...item,
				...(title?.trim() ? { title: title.trim() } : {}),
				...(offset && (offset.x || offset.y) ? { offset } : {}),
				...(parallel ? { parallel: true } : {}),
				...(model?.trim() ? { model: model.trim() } : {}),
				...(thinking ? { thinking } : {}),
			})),
		};
		if (planned && !flow.cron) throw new Error(t("Choose a frequency.", "Choisissez une fréquence."));
		validate(flow, t);
		if (run) {
			const params = Object.fromEntries(
				names.map((name) => [name, Object.hasOwn(values, name) ? values[name] : ""]),
			);
			validateParams(flow, params, t);
			await act({ kind: "saveRun", flow, params });
		} else await act({ kind: "save", flow });
		close(run);
	}
	const projectControl = (
		<ProjectPicker
			projects={projects}
			value={project}
			change={(project) => patch({ project, model: form.mastra ? form.model : "" })}
		/>
	);
	const inputs = names.length > 0 && (
		<div className={s.panel}>
			{names.map((name) => (
				<TextField
					label={name}
					key={name}
					value={Object.hasOwn(values, name) ? values[name] : ""}
					change={(v) => setValues({ ...values, [name]: v })}
					max={4000}
					placeholder={t("Required to run", "À préciser pour lancer")}
				/>
			))}
			<div className={s.muted}>
				{t("These values will appear in your history.", "Ces valeurs seront visibles dans votre historique.")}
			</div>
		</div>
	);
	const options = (
		<div className={s.stack}>
			<div className={s.columns}>
				<TextField
					label={t("Name", "Nom")}
					value={form.name}
					change={(name) => patch({ name })}
					placeholder={autoName}
					max={120}
				/>
				<Models project={project} value={form.model} change={(model) => patch({ model })} />
			</div>
			<div className={s.row}>
				<Toggle
					label={t("Schedule", "Planifier")}
					checked={planned}
					change={(checked) => {
						setPlanned(checked);
						patch({ cron: form.cron || presets(t)[0].cron, enabled: checked });
					}}
				/>
				<CalendarMonthIcon />
				{t("Schedule", "Planifier")}
			</div>
			{planned && (
				<>
					{names.length > 0 && (
						<span className={s.warning}>
							{t(
								"Remove parameters to enable scheduling.",
								"Retirez les paramètres pour activer la planification.",
							)}
						</span>
					)}
					<div className={s.row}>
						{presets(t).map(({ cron, label }) => (
							<Button
								key={cron}
								density="compact"
								hierarchy={form.cron === cron ? "secondary" : "tertiary"}
								aria-pressed={form.cron === cron}
								onClick={() => patch({ cron })}
							>
								{label}
							</Button>
						))}
					</div>
					<div className={s.columns}>
						<TextField
							label={t("Cron expression", "Expression cron")}
							value={form.cron}
							change={(cron) => patch({ cron })}
							max={256}
						/>
						<TextField
							label={t("IANA time zone", "Fuseau horaire IANA")}
							value={form.zone}
							change={(zone) => patch({ zone })}
							max={128}
						/>
					</div>
					<div className={s.row}>
						<Toggle
							label={t("Enable schedule", "Activer la planification")}
							checked={form.enabled}
							change={(enabled) => patch({ enabled })}
						/>
						{t("Schedule active", "Planification active")}
					</div>
				</>
			)}
		</div>
	);
	if (board && form.mastra && workflow)
		return (
			<Studio
				flow={form}
				history={history}
				title={title}
				project={projects.find((p) => p.id === project)?.name ?? ""}
				planned={planned && form.enabled}
				values={values}
				projectControl={projectControl}
				inputs={inputs}
				options={options}
				busy={task.busy}
				error={task.error}
				clearError={task.clear}
				submit={(run) => void task.perform(() => submit(run))}
				list={() => setBoard(false)}
			/>
		);
	return (
		<section className={s.stack}>
			<div className={s.between}>
				<div className={s.row}>
					<span className={s.glyph} data-advanced={workflow || undefined}>
						{workflow ? <StepsIcon /> : <BoltIcon />}
					</span>
					<div>
						<Heading level={1} size={3}>
							{title}
						</Heading>
						<div className={s.muted}>
							{suggested ? t("Suggested by Pi · ", "Proposition de Pi · ") : ""}
							{workflow
								? t(
										`${form.steps.length} step${form.steps.length > 1 ? "s" : ""} · `,
										`${form.steps.length} étape${form.steps.length > 1 ? "s" : ""} · `,
									)
								: ""}
							{planned && form.enabled ? frequency(form.cron, t) : t("Manual start", "Lancement manuel")}
						</div>
					</div>
				</div>
				<div className={s.workspace}>{projectControl}</div>
			</div>
			{workflow && (
				<div className={s.between}>
					{form.steps.slice(1).some((item) => !item.parallel) && (
						<div className={s.row}>
							<Toggle
								label={t("Step by step", "Avancer pas à pas")}
								checked={stepByStep(form.steps)}
								change={(checked) =>
									patch({
										steps: form.steps.map((item, index) =>
											index && !item.parallel ? { ...item, approval: checked } : item,
										),
									})
								}
							/>
							{t("Step by step", "Avancer pas à pas")}
						</div>
					)}
					<div className={s.row}>
						<Toggle
							label={t("Use Mastra", "Utiliser Mastra")}
							checked={!!form.mastra}
							change={(on) => switchEngine(on)}
						/>
						{t("Use Mastra", "Utiliser Mastra")}
					</div>
					<Button
						hierarchy="secondary"
						iconStart={<CallSplitIcon />}
						density="compact"
						disabled={task.busy}
						onClick={() => switchEngine(true, true)}
					>
						{form.mastra ? t("Canvas", "Canevas") : t("Enable Mastra canvas", "Activer le canevas Mastra")}
					</Button>
					{starter && (
						<Button
							hierarchy="tertiary"
							density="compact"
							onClick={() => {
								setReset(true);
								patch({ name: "", steps: [{ ...step(), key: 0 }] });
							}}
						>
							{t("Start from scratch", "Partir de zéro")}
						</Button>
					)}
				</div>
			)}
			{modeIssue && (
				<div role="alert" className={s.warning}>
					{modeIssue}
				</div>
			)}
			{form.mastra && (
				<div className={s.muted}>
					{t(
						"Each step opens its own session on the same files. Up to three agents can work in parallel. The next group waits for all their replies. Use",
						"Chaque étape ouvre sa propre session sur les mêmes fichiers. Jusqu’à trois agents peuvent travailler en parallèle. La suite attend toutes leurs réponses. Utilisez",
					)}{" "}
					{"{{previous}}"}{" "}
					{t("for replies from the previous group and", "pour recevoir les réponses du groupe précédent et")}{" "}
					{t("{{topic}}", "{{sujet}}")}{" "}
					{t("to ask for a topic at launch.", "pour demander un sujet au lancement.")}
				</div>
			)}
			{workflow ? (
				<Sequence
					key={String(reset)}
					flow={form}
					update={(steps, merge) => {
						setModeIssue("");
						history.write(steps, merge);
					}}
				/>
			) : (
				<div className={s.panel}>
					<Instructions
						item={form.steps[0]}
						change={(updates) => patch({ steps: [{ ...form.steps[0], ...updates }] })}
					/>
					<div className={s.row}>
						{[actions(t)[4], actions(t)[0], actions(t)[1]].map((a) => (
							<Button
								key={a.title}
								hierarchy="secondary"
								density="compact"
								onClick={() => patch({ steps: [{ ...form.steps[0], prompt: a.prompt }] })}
							>
								{a.title}
							</Button>
						))}
					</div>
				</div>
			)}
			{inputs}
			<details className={s.disclosure}>
				<summary>{t("Name, model and schedule", "Nom, modèle et planification")}</summary>
				{options}
			</details>
			<div className={s.footer}>
				{missingModel >= 0 && (
					<div role="alert" className={s.warning}>
						{t(
							`Step ${missingModel + 1}: choose a model for the step or workflow, or restore the default thinking level.`,
							`Étape ${missingModel + 1} : choisissez un modèle pour l’étape ou le workflow, ou rétablissez la réflexion par défaut.`,
						)}
					</div>
				)}
				<ErrorLine text={task.error} />
				<div className={s.between}>
					<span className={s.muted}>
						{planned && form.enabled
							? t("Also saves the schedule.", "Enregistre aussi la planification.")
							: t("Running saves automatically.", "Le lancement enregistre automatiquement.")}
					</span>
					<div className={s.row}>
						{canClose && (
							<Button hierarchy="tertiary" density="compact" disabled={task.busy} onClick={() => close(false)}>
								{t("Cancel", "Annuler")}
							</Button>
						)}
						<Button
							hierarchy="tertiary"
							disabled={!ready || task.busy}
							onClick={() => void task.perform(() => submit(false))}
						>
							{t("Save", "Enregistrer")}
						</Button>
						<Button
							disabled={!ready}
							pending={task.busy}
							iconStart={<BoltIcon />}
							onClick={() => void task.perform(() => submit(true))}
						>
							{t("Run", "Lancer")}
						</Button>
					</div>
				</div>
			</div>
		</section>
	);
}
