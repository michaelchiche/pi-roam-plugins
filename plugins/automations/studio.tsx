import {
	AddIcon,
	BoltIcon,
	CheckIcon,
	CloseIcon,
	EditIcon,
	RedoIcon,
	UndoIcon,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Canvas, useSize } from "./canvas.tsx";
import { type Edit, editSteps } from "./canvas-actions.ts";
import { diagnostic } from "./diagnostics.ts";
import { step, stepByStep, stepTitle } from "./editor-fields.tsx";
import { groupIndices, parameters } from "./engine.ts";
import { Inspector } from "./inspector.tsx";
import { useText } from "./language.ts";
import type { Block, Draft, Params, Step } from "./model.ts";
import s from "./studio.module.css";
import { AddPanel, boundary, Panel, Simulation } from "./studio-panels.tsx";
import type { Timeline } from "./timeline.ts";

type View =
	| { kind: "edit" | "delete" | "simulate"; index: number }
	| { kind: "settings" | "launch" | "schedule" }
	| { kind: "add"; after: number; edge: boolean }
	| { kind: "connect"; from: number; to: number };
interface Props {
	flow: Draft;
	history: Timeline;
	title: string;
	project: string;
	planned: boolean;
	values: Params;
	options: ReactNode;
	inputs: ReactNode;
	projectControl: ReactNode;
	busy: boolean;
	error?: string;
	clearError: () => void;
	submit: (run: boolean) => void;
	list: () => void;
}
export function Studio({
	flow,
	history,
	title,
	project,
	planned,
	values,
	options,
	inputs,
	projectControl,
	busy,
	error,
	clearError,
	submit,
	list,
}: Props) {
	const t = useText();
	const { ref, w } = useSize();
	const steps = flow.steps;
	const [view, setView] = useState<View | undefined>(() =>
		!steps[0].prompt.trim() ? { kind: "edit", index: 0 } : undefined,
	);
	const [problem, setProblem] = useState("");
	const panel = useRef<HTMLDivElement>(null);
	const home = useRef<HTMLButtonElement>(null);
	const restore = useRef<HTMLElement | undefined>(undefined);
	function newKey() {
		return Math.max(...steps.map((b) => b.key)) + 1;
	}
	function show(next?: View) {
		if (busy) return;
		if (!view && document.activeElement instanceof HTMLElement) restore.current = document.activeElement;
		clearError();
		setProblem("");
		setView(next);
	}
	function close() {
		show();
	}
	function inspect(index: number) {
		show(index < 0 ? { kind: "settings" } : { kind: "edit", index });
	}
	function insert(after: number, edge = false) {
		show({ kind: "add", after, edge });
	}
	const id = view && JSON.stringify(view);
	useLayoutEffect(() => {
		if (id) {
			const el = panel.current?.querySelector<HTMLElement>("button:not(:disabled)");
			el?.focus({ preventScroll: true });
		} else {
			const prev = restore.current;
			(prev?.isConnected && !prev.matches(":disabled") ? prev : home.current)?.focus({ preventScroll: true });
			restore.current = undefined;
		}
	}, [id]);
	function change(index: number, patch: Partial<Step>, merge?: string) {
		if (busy) return;
		clearError();
		setProblem("");
		history.write(
			steps.map((b, i) => (index === i ? { ...b, ...patch } : b)),
			merge && `${steps[index].key}:${merge}`,
		);
	}
	function apply(edit: Edit, focus?: number) {
		if (busy) return;
		try {
			const updated = editSteps(steps, edit);
			history.write(updated);
			const index = updated.findIndex((b) => b.key === focus);
			if (index >= 0) inspect(index);
			else close();
		} catch (e) {
			setProblem(e instanceof Error ? e.message : t("Could not apply the change.", "Modification impossible."));
		}
	}
	function connect(from: number, to: number) {
		try {
			if (to < 0)
				throw Error(t("You can’t connect a step to the start.", "Le lancement ne peut pas être une destination."));
			editSteps(steps, { kind: "connect", from, to });
			show({ kind: "connect", from, to });
		} catch (e) {
			setProblem(e instanceof Error ? e.message : t("Could not connect these steps.", "Connexion impossible."));
		}
	}
	function travel(undo: boolean) {
		if (busy) return;
		close();
		if (undo) history.undo();
		else history.redo();
	}
	function keyDown(e: KeyboardEvent<HTMLDivElement>) {
		if (e.defaultPrevented || e.nativeEvent.isComposing) return;
		if (
			e.key === "Escape" &&
			view &&
			!(e.target as HTMLElement).closest('[aria-expanded="true"][role="combobox"], [role="listbox"]')
		) {
			e.preventDefault();
			close();
			return;
		}
		if ((e.target as HTMLElement).closest("textarea,input,select,[contenteditable=true]")) return;
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
			e.preventDefault();
			travel(!e.shiftKey);
		}
	}
	function verify() {
		if (!project) {
			show({ kind: "settings" });
			setProblem(t("Choose a project to continue.", "Choisissez un projet pour continuer."));
			return false;
		}
		const i = steps.findIndex((b) => !b.prompt.trim() || (!!b.thinking && !b.model?.trim() && !flow.model.trim()));
		if (i >= 0) {
			inspect(i);
			const reason = !steps[i].prompt.trim()
				? t("add a prompt.", "ajoutez une consigne.")
				: t(
						"choose a model or restore the default thinking level.",
						"choisissez un modèle ou rétablissez la réflexion par défaut.",
					);
			setProblem(t(`Step ${i + 1}: ${reason}`, `Étape ${i + 1} : ${reason}`));
			return false;
		}
		setProblem("");
		return true;
	}
	function save() {
		if (!verify()) return;
		if (planned) show({ kind: "schedule" });
		else submit(false);
	}
	const selected =
		view?.kind === "edit" || view?.kind === "delete"
			? view.index
			: view?.kind === "add"
				? view.after
				: view?.kind === "settings"
					? -1
					: view?.kind === "connect"
						? view.to
						: undefined;
	const narrow = !!view && w > 0 && w < 744;
	const issue = problem ? diagnostic(problem, t) : error;
	function drawer() {
		if (!view) return null;
		switch (view.kind) {
			case "edit": {
				const i = view.index;
				return (
					<Inspector
						key={steps[i].key}
						flow={flow}
						index={i}
						values={values}
						change={change}
						close={close}
						jump={inspect}
						action={(kind) => {
							switch (kind) {
								case "add":
									insert(i);
									break;
								case "duplicate": {
									const key = newKey();
									apply({ kind, index: i, key }, key);
									break;
								}
								case "remove":
									show({ kind: "delete", index: i });
									break;
								case "split":
									apply({ kind, index: i }, steps[i].key);
									break;
								case "parallel":
									apply({ kind, index: i, target: groupIndices(flow, i)[0] - 1 }, steps[i].key);
									break;
							}
						}}
					/>
				);
			}
			case "add": {
				const { after, edge } = view;
				return (
					<AddPanel
						key={id}
						flow={flow}
						after={after}
						edge={edge}
						close={close}
						connect={(to) => connect(after, to)}
						add={(kind, prompts) => {
							const approval = kind === "insert" && after !== -1 && stepByStep(steps);
							const blocks: Block[] = prompts.map((prompt, i) => ({
								...step(prompt),
								approval: i === 0 && approval,
								key: newKey() + i,
							}));
							apply({ kind, after, blocks }, blocks.length === 1 ? blocks[0].key : undefined);
						}}
					/>
				);
			}
			case "settings":
				return (
					<Panel
						title={t("Workflow settings", "Réglages du workflow")}
						close={close}
						footer={
							<button className={s.primary} type="button" onClick={close}>
								{t("Done", "Terminé")}
							</button>
						}
					>
						{projectControl}
						{options}
						{inputs}
						<p className={s.note}>
							{t(
								"The canvas uses Mastra. Switch to the list to return to the sequential engine.",
								"Le canevas utilise Mastra. La liste permet aussi de revenir au moteur séquentiel.",
							)}
						</p>
					</Panel>
				);
			case "simulate":
				return (
					<Simulation
						flow={flow}
						values={values}
						index={view.index}
						show={(index) => show({ kind: "simulate", index })}
						close={close}
					/>
				);
			case "connect": {
				const { from, to } = view;
				return (
					<Panel
						title={t("Connect this step?", "Relier cette étape ?")}
						close={close}
						footer={
							<>
								<button type="button" className={s.button} onClick={close}>
									{t("Cancel", "Annuler")}
								</button>
								<button
									type="button"
									className={s.primary}
									onClick={() => apply({ kind: "connect", from, to }, steps[to].key)}
								>
									{t("Move and connect", "Déplacer et relier")}
								</button>
							</>
						}
					>
						<p className={s.note}>
							{t(
								"Mastra can’t skip a group. You can move the step instead.",
								"Mastra ne permet pas de sauter un groupe. Vous pouvez plutôt déplacer l’étape.",
							)}
						</p>
						<p>
							{t("Place", "Placer")} <strong>{stepTitle(steps[to], t)}</strong>{" "}
							{t("directly after", "juste après")} <strong>{boundary(flow, from, t)}</strong>.
						</p>
						<p className={s.note}>
							{t(
								"The remaining steps will follow in order. The content of",
								"Les autres étapes suivront dans l’ordre. Le contenu de",
							)}{" "}
							{"{{previous}}"} {t("will change accordingly.", "changera en conséquence.")}
						</p>
						{groupIndices(flow, to).length > 1 && (
							<p className={s.warning}>
								{t("This step will leave its parallel group.", "Cette étape quittera son groupe parallèle.")}
							</p>
						)}
					</Panel>
				);
			}
			case "delete": {
				const { index } = view;
				return (
					<Panel
						title={t("Delete this step?", "Supprimer cette étape ?")}
						close={close}
						footer={
							<>
								<button type="button" className={s.button} onClick={() => inspect(index)}>
									{t("Cancel", "Annuler")}
								</button>
								<button type="button" className={s.danger} onClick={() => apply({ kind: "remove", index })}>
									{t("Delete", "Supprimer")}
								</button>
							</>
						}
					>
						<strong>{stepTitle(steps[index], t)}</strong>
						<p>
							{t(
								"The remaining steps will reconnect automatically. You can undo this change on the canvas.",
								"Les étapes restantes seront reliées automatiquement. Vous pourrez annuler cette modification dans le canevas.",
							)}
						</p>
					</Panel>
				);
			}
			case "launch":
			case "schedule": {
				const launch = view.kind === "launch";
				const missing = parameters(flow).some((key) => !Object.hasOwn(values, key) || !values[key].trim());
				return (
					<Panel
						title={
							launch
								? t("Run workflow", "Lancer le workflow")
								: t("Save schedule", "Enregistrer la planification")
						}
						close={close}
						footer={
							<button
								type="button"
								className={s.primary}
								disabled={busy || (launch && missing)}
								onClick={() => {
									if (verify()) submit(launch);
								}}
							>
								{launch
									? t("Save and run", "Enregistrer et lancer")
									: t("Save and enable", "Enregistrer et activer")}
							</button>
						}
					>
						<strong>{title}</strong>
						{projectControl}
						{planned && (
							<p className={s.warning}>
								{t("Active schedule:", "Planification active :")} {flow.cron} · {flow.zone}.
							</p>
						)}
						<p>
							{steps.length} {t("step", "étape")}
							{steps.length > 1 ? "s" : ""}{" "}
							{t(
								"in private Pi sessions. Mastra waits for all replies in each group. Only",
								"dans des sessions Pi privées. Mastra attend toutes les réponses du groupe. Seul",
							)}{" "}
							{"{{previous}}"}{" "}
							{t(
								"passes them to the next step. Agents share the same files and may use paid models.",
								"les transmet à l’étape suivante. Les agents partagent les mêmes fichiers et peuvent utiliser des modèles payants.",
							)}
						</p>
						<ol className={s.groups}>
							{steps.map((item, index) =>
								item.parallel ? null : (
									<li key={item.key}>
										{item.approval && <b>{t("Your approval ·", "Votre accord ·")} </b>}
										{groupIndices(flow, index)
											.map((i) => stepTitle(steps[i], t))
											.join(" + ")}
									</li>
								),
							)}
						</ol>
						{inputs}
						{missing && launch && (
							<p className={s.note}>
								{t(
									"Fill in the parameters to run the workflow.",
									"Renseignez les paramètres pour lancer le workflow.",
								)}
							</p>
						)}
					</Panel>
				);
			}
		}
	}
	return (
		<section
			aria-label={t("Mastra visual editor", "Éditeur graphique Mastra")}
			className={s.studio}
			ref={ref}
			data-studio=""
			data-side={!!view || undefined}
			onKeyDown={keyDown}
		>
			<div className={s.main} inert={narrow || busy}>
				<div className={s.toolbar}>
					<button
						ref={home}
						className={s.title}
						type="button"
						aria-label={t("Workflow settings", "Réglages du workflow")}
						title={`${project} · ${title}`}
						onClick={() => show({ kind: "settings" })}
					>
						<span className={s.project}>{project || t("Project", "Projet")} /</span>
						<strong>{title}</strong>
						<EditIcon />
					</button>
					<div className={s.tools}>
						<button
							type="button"
							className={s.icon}
							title={t("Undo the last change to the steps", "Annuler la dernière modification des étapes")}
							aria-label={t("Undo last change", "Annuler la dernière modification")}
							disabled={!history.canUndo}
							onClick={() => travel(true)}
						>
							<UndoIcon />
						</button>
						<button
							type="button"
							className={s.icon}
							title={t("Redo", "Rétablir")}
							aria-label={t("Redo", "Rétablir")}
							disabled={!history.canRedo}
							onClick={() => travel(false)}
						>
							<RedoIcon />
						</button>
						<button
							type="button"
							className={s.button}
							aria-label={t("Add a step", "Ajouter une étape")}
							title={t("Add a step", "Ajouter une étape")}
							onClick={() => insert(steps.length - 1)}
							disabled={steps.length >= 20}
						>
							<AddIcon />
							<span>{t("Step", "Étape")}</span>
						</button>
						<button
							type="button"
							className={s.button}
							aria-label={t("Simulate", "Simuler")}
							title={t("Simulate without calling a model", "Simuler sans appeler de modèle")}
							onClick={() => show({ kind: "simulate", index: 0 })}
						>
							<VisibilityIcon />
							<span>{t("Simulate", "Simuler")}</span>
						</button>
						<button
							type="button"
							className={s.button}
							aria-label={t("Save", "Enregistrer")}
							title={t("Save workflow", "Enregistrer le workflow")}
							onClick={save}
						>
							<CheckIcon />
							<span>{t("Save", "Enregistrer")}</span>
						</button>
						<button
							type="button"
							className={s.primary}
							aria-label={t("Run", "Lancer")}
							title={t("Review and run", "Vérifier et lancer")}
							onClick={() => {
								if (verify()) show({ kind: "launch" });
							}}
						>
							<BoltIcon />
							<span>{t("Run", "Lancer")}</span>
						</button>
					</div>
				</div>
				<Canvas
					flow={flow}
					planned={planned}
					selected={selected}
					highlighted={view?.kind === "simulate" ? groupIndices(flow, view.index) : undefined}
					disabled={busy || narrow}
					select={inspect}
					insert={insert}
					connect={connect}
					move={(i, offset) => change(i, { offset })}
					tidy={() => {
						if (steps.some((b) => b.offset)) history.write(steps.map(({ offset: _, ...item }) => item));
					}}
					list={list}
				/>
			</div>
			{view && (
				<div className={s.side} ref={panel} inert={busy}>
					{drawer()}
				</div>
			)}
			{issue && (
				<div role="alert" className={s.issue}>
					{issue}
					<button
						type="button"
						className={s.icon}
						aria-label={t("Dismiss message", "Masquer le message")}
						onClick={() => {
							setProblem("");
							clearError();
						}}
					>
						<CloseIcon />
					</button>
				</div>
			)}
			{busy && <output className={s.issue}>{t("Saving…", "Enregistrement…")}</output>}
		</section>
	);
}
