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
import type { Block, Draft, Flow, Params, Project, Step } from "./model.ts";
import { Plan } from "./plan.tsx";
import { planSource } from "./plan-source.ts";
import { Studio } from "./studio.tsx";
import { useTimeline } from "./timeline.ts";

export { draft, stepTitle } from "./editor-fields.tsx";

const presets = [
	{ cron: "0 9 * * 1-5", label: "Lun. au ven. à 9 h" },
	{ cron: "0 9 * * *", label: "Tous les jours à 9 h" },
	{ cron: "0 9 * * 1", label: "Le lundi à 9 h" },
	{ cron: "0 * * * *", label: "Toutes les heures" },
];

export function frequency(cron: string) {
	return presets.find((p) => p.cron === cron)?.label ?? cron;
}

export function agentSummary(flow: Flow, index: number) {
	if (!flow.mastra) return "";
	const item = flow.steps[index];
	const group = groupIndices(flow, index);
	const thinking = thinkingLevels.find((level) => level.value === item.thinking);
	return [
		group.length > 1 && `En parallèle · étapes ${group[0] + 1} à ${group.at(-1)! + 1}`,
		item.model,
		thinking && `Réflexion : ${thinking.label.toLowerCase()}`,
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
	return (
		<Field.Root>
			<Field.Label>{number ? `Consigne de l’étape ${number}` : "Que doit faire Pi ?"}</Field.Label>
			<TextArea
				value={item.prompt}
				onValueChange={(prompt) => change({ prompt })}
				rows={3}
				maxLength={16000}
				placeholder="Par exemple : résume les derniers changements de ce projet."
			/>
		</Field.Root>
	);
}
function Advanced({ flow, index, change }: { flow: Flow; index: number; change: (patch: Partial<Step>) => void }) {
	const item = flow.steps[index];
	if (flow.mastra) {
		const model = item.model?.trim() || flow.model.trim();
		return (
			<details className={s.disclosure}>
				<summary>Options de l’étape</summary>
				<div className={s.stack}>
					<Models
						project={flow.project}
						number={index + 1}
						value={item.model ?? ""}
						inherited={flow.model.trim()}
						change={(model) => change({ model })}
					/>
					<Picker
						label={`Réflexion de l’étape ${index + 1}`}
						items={[
							{ value: "default", label: model ? "Par défaut (moyenne)" : "Par défaut du projet" },
							...thinkingLevels,
						]}
						value={item.thinking || "default"}
						change={(value) => change({ thinking: value === "default" ? "" : value })}
						hint={model ? undefined : "Pour régler la réflexion, choisissez un modèle ici ou pour le workflow."}
					/>
				</div>
			</details>
		);
	}
	return (
		<details className={s.disclosure}>
			<summary>Options de l’étape</summary>
			<div className={s.stack}>
				{(index > 0 || item.condition) && (
					<TextField
						label="Condition"
						value={item.condition}
						change={(condition) => change({ condition })}
						max={1000}
						hint={
							index
								? "Exécuter si la réponse précédente contient ce texte."
								: "Déplacez cette étape ou effacez sa condition."
						}
					/>
				)}
				<div className={s.row}>
					Relances sur échec
					<SegmentedControl.Root
						aria-label={`Relances de l’étape ${index + 1}`}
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
					Les étapes partagent la même conversation. Pour citer la réponse précédente, insérez {"{{previous}}"}.
					Utilisez {"{{sujet}}"} pour demander un sujet au lancement.
				</div>
			</div>
		</details>
	);
}

function Sequence({ flow, update }: { flow: Draft; update: (items: Block[], merge?: string) => void }) {
	const items = flow.steps;
	const titles = items.map(stepTitle);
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
		const instruction = flow.mastra && !replace && prompt === actions[3].prompt ? `${prompt}\n{{previous}}` : prompt;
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
					text: `La première étape ne peut pas rejoindre un groupe précédent. Désactivez « En parallèle » à l’étape ${items.findIndex((item) => item.key === steps[0].key) + 1}.`,
				});
				return;
			}
			if (steps.some((item) => item.parallel && item.approval)) {
				setIssue({
					key,
					text: "Retirez d’abord la demande d’accord de cette étape. L’accord se règle sur la première étape du groupe.",
				});
				return;
			}
			if (steps.some((item, i) => item.parallel && groupIndices({ ...flow, steps }, i).length > 3)) {
				setIssue({ key, text: "Un groupe accepte trois agents au maximum. Dissociez d’abord une étape." });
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
					text: "Dissociez d’abord les branches pour déplacer une étape entre deux groupes. Le canevas permet aussi de les relier.",
				});
				return;
			}
			if (origin.length > 1 && (from === origin[0] || to === origin[0])) {
				setIssue({
					key: items[from].key,
					text:
						origin[0] === 0
							? "La première étape ne peut pas rejoindre une étape précédente. Dissociez d’abord cette branche."
							: "Dissociez d’abord la branche pour déplacer la première étape du groupe.",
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
					source={planSource(flow, titles)}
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
					Au clic sur « Lancer »
				</div>
				{items.map((item, index) => {
					const n = index + 1;
					const expanded = item.key === open;
					const group = flow.mastra ? groupIndices(flow, index) : [index];
					const summary = agentSummary(flow, index);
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
									aria-label={`Modifier l’étape ${n}`}
									onClick={() => setOpen(expanded ? undefined : item.key)}
									className={s.ordinal}
									title="Glisser pour déplacer"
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
									aria-label={`Étape ${n} : ${stepTitle(item)}${summary ? ` · ${summary}` : ""}`}
									onClick={() => setOpen(expanded ? undefined : item.key)}
								>
									<span>
										<strong>{stepTitle(item)}</strong>
										{item.prompt && <span className={s.excerpt}>{item.prompt}</span>}
										{summary && <span className={s.agentSummary}>{summary}</span>}
										{(item.approval || item.condition || !!item.retries) && (
											<span className={s.warning}>
												{[
													item.approval &&
														(group.length > 1 ? "Votre accord avant le groupe" : "Votre accord"),
													item.condition && "Condition",
													item.retries > 0 && `Relances : ${item.retries}`,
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
											label={`Nom de l’étape ${n}`}
											value={item.title ?? ""}
											placeholder={stepTitle(item)}
											max={80}
											change={(title) => change({ title })}
										/>
									)}
									<Instructions number={n} item={item} change={change} />
									{flow.mastra && index > 0 && (
										<div className={s.between}>
											<div className={s.row}>
												<Toggle
													label={`Étape ${n} en parallèle avec l’étape ${index}`}
													checked={!!item.parallel}
													change={(parallel) => change({ parallel })}
												/>
												En parallèle avec l’étape {index}
											</div>
											{group[0] > 0 && !/\{\{\s*previous\s*\}\}/u.test(item.prompt) && (
												<Button
													hierarchy="tertiary"
													density="compact"
													disabled={item.prompt.length + previous.length > 16000}
													onClick={() => change({ prompt: item.prompt + previous })}
												>
													Ajouter {"{{previous}}"}
												</Button>
											)}
										</div>
									)}
									<div className={s.between}>
										{item.parallel ? (
											<span className={s.muted}>
												L’accord pour ce groupe se règle à l’étape {group[0] + 1}.
											</span>
										) : (
											<div className={s.row}>
												<Toggle
													label={
														group.length > 1
															? `Approbation avant le groupe de l’étape ${n}`
															: `Approbation avant l’étape ${n}`
													}
													checked={item.approval}
													change={(approval) => change({ approval })}
												/>
												{group.length > 1 ? "Demander mon accord avant le groupe" : "Demander mon accord"}
											</div>
										)}
										{items.length > 1 && (
											<div className={s.row}>
												<IconButton
													aria-label={`Monter l’étape ${n}`}
													disabled={index === 0}
													onClick={() => move(index, index - 1)}
												>
													<ArrowUpwardIcon />
												</IconButton>
												<IconButton
													aria-label={`Descendre l’étape ${n}`}
													disabled={index === items.length - 1}
													onClick={() => move(index, index + 1)}
												>
													<ArrowDownwardIcon />
												</IconButton>
												<IconButton
													aria-label={`Supprimer l’étape ${n}`}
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
										Terminé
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
						{add ? "Fermer" : "Ajouter une étape"}
					</Button>
				</div>
				{add && (
					<div className={s.palette}>
						{actions.map((a) => (
							<Button hierarchy="secondary" density="compact" key={a.title} onClick={() => insert(a.prompt)}>
								{a.title}
							</Button>
						))}
						<Button density="compact" onClick={() => insert("")}>
							Consigne libre
						</Button>
					</div>
				)}
				<div className={s.finish}>
					<CheckIcon />
					{flow.mastra ? "Résultats dans l’historique" : "Résultat dans la session"}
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
				? "désactivez « En parallèle »"
				: "rétablissez le modèle et la réflexion par défaut dans « Options de l’étape »";
			setModeIssue(
				mastra
					? `Étape ${conflict + 1} : retirez les conditions et les relances dans « Options de l’étape » avant d’activer Mastra.`
					: `Étape ${conflict + 1} : ${reset} avant de désactiver Mastra.`,
			);
			return;
		}
		if (!!form.mastra !== mastra) history.reset();
		patch({ mastra });
		if (open) setBoard(true);
	}
	const project = projects.find((p) => p.id === form.project)?.id ?? "";
	const names = parameters(form);
	const autoName = form.steps[0].prompt.trim() ? stepTitle(form.steps[0]) : workflow ? "Mon workflow" : "Ma routine";
	const title = form.name.trim() || autoName;
	const [reset, setReset] = useState(false);
	const [planned, setPlanned] = useState(!!initial.cron);
	const starter =
		workflow &&
		!initial.id &&
		!suggested &&
		form.name === "Revue de code" &&
		form.steps.length === 2 &&
		form.steps.every(
			(item, i) =>
				item.prompt === actions[i * 2].prompt &&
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
		if (planned && !flow.cron) throw new Error("Choisissez une fréquence.");
		validate(flow);
		if (run) {
			const params = Object.fromEntries(
				names.map((name) => [name, Object.hasOwn(values, name) ? values[name] : ""]),
			);
			validateParams(flow, params);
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
					placeholder="À préciser pour lancer"
				/>
			))}
			<div className={s.muted}>Ces valeurs seront visibles dans votre historique.</div>
		</div>
	);
	const options = (
		<div className={s.stack}>
			<div className={s.columns}>
				<TextField
					label="Nom"
					value={form.name}
					change={(name) => patch({ name })}
					placeholder={autoName}
					max={120}
				/>
				<Models project={project} value={form.model} change={(model) => patch({ model })} />
			</div>
			<div className={s.row}>
				<Toggle
					label="Planifier"
					checked={planned}
					change={(checked) => {
						setPlanned(checked);
						patch({ cron: form.cron || presets[0].cron, enabled: checked });
					}}
				/>
				<CalendarMonthIcon />
				Planifier
			</div>
			{planned && (
				<>
					{names.length > 0 && (
						<span className={s.warning}>Retirez les paramètres pour activer la planification.</span>
					)}
					<div className={s.row}>
						{presets.map(({ cron, label }) => (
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
						<TextField label="Expression cron" value={form.cron} change={(cron) => patch({ cron })} max={256} />
						<TextField
							label="Fuseau horaire IANA"
							value={form.zone}
							change={(zone) => patch({ zone })}
							max={128}
						/>
					</div>
					<div className={s.row}>
						<Toggle
							label="Activer la planification"
							checked={form.enabled}
							change={(enabled) => patch({ enabled })}
						/>
						Planification active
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
							{suggested ? "Proposition de Pi · " : ""}
							{workflow ? `${form.steps.length} étape${form.steps.length > 1 ? "s" : ""} · ` : ""}
							{planned && form.enabled ? frequency(form.cron) : "Lancement manuel"}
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
								label="Avancer pas à pas"
								checked={stepByStep(form.steps)}
								change={(checked) =>
									patch({
										steps: form.steps.map((item, index) =>
											index && !item.parallel ? { ...item, approval: checked } : item,
										),
									})
								}
							/>
							Avancer pas à pas
						</div>
					)}
					<div className={s.row}>
						<Toggle label="Utiliser Mastra" checked={!!form.mastra} change={(on) => switchEngine(on)} />
						Utiliser Mastra
					</div>
					<Button
						hierarchy="secondary"
						iconStart={<CallSplitIcon />}
						density="compact"
						disabled={task.busy}
						onClick={() => switchEngine(true, true)}
					>
						{form.mastra ? "Canevas" : "Activer le canevas Mastra"}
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
							Partir de zéro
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
					Chaque étape ouvre sa propre session sur les mêmes fichiers. Jusqu’à trois agents peuvent travailler en
					parallèle. La suite attend toutes leurs réponses. Utilisez {"{{previous}}"} pour recevoir les réponses du
					groupe précédent et {"{{sujet}}"} pour demander un sujet au lancement.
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
						{[actions[4], actions[0], actions[1]].map((a) => (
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
				<summary>Nom, modèle et planification</summary>
				{options}
			</details>
			<div className={s.footer}>
				{missingModel >= 0 && (
					<div role="alert" className={s.warning}>
						Étape {missingModel + 1} : choisissez un modèle pour l’étape ou le workflow, ou rétablissez la
						réflexion par défaut.
					</div>
				)}
				<ErrorLine text={task.error} />
				<div className={s.between}>
					<span className={s.muted}>
						{planned && form.enabled
							? "Enregistre aussi la planification."
							: "Le lancement enregistre automatiquement."}
					</span>
					<div className={s.row}>
						{canClose && (
							<Button hierarchy="tertiary" density="compact" disabled={task.busy} onClick={() => close(false)}>
								Annuler
							</Button>
						)}
						<Button
							hierarchy="tertiary"
							disabled={!ready || task.busy}
							onClick={() => void task.perform(() => submit(false))}
						>
							Enregistrer
						</Button>
						<Button
							disabled={!ready}
							pending={task.busy}
							iconStart={<BoltIcon />}
							onClick={() => void task.perform(() => submit(true))}
						>
							Lancer
						</Button>
					</div>
				</div>
			</div>
		</section>
	);
}
