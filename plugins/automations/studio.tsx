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
import { step, stepByStep, stepTitle } from "./editor-fields.tsx";
import { groupIndices, parameters } from "./engine.ts";
import { Inspector } from "./inspector.tsx";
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
			setProblem(e instanceof Error ? e.message : "Modification impossible.");
		}
	}
	function connect(from: number, to: number) {
		try {
			if (to < 0) throw Error("Le lancement ne peut pas être une destination.");
			editSteps(steps, { kind: "connect", from, to });
			show({ kind: "connect", from, to });
		} catch (e) {
			setProblem(e instanceof Error ? e.message : "Connexion impossible.");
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
			setProblem("Choisissez un projet pour continuer.");
			return false;
		}
		const i = steps.findIndex((b) => !b.prompt.trim() || (!!b.thinking && !b.model?.trim() && !flow.model.trim()));
		if (i >= 0) {
			inspect(i);
			setProblem(
				`Étape ${i + 1} : ${!steps[i].prompt.trim() ? "ajoutez une consigne." : "choisissez un modèle ou rétablissez la réflexion par défaut."}`,
			);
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
	const issue = problem || error;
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
						title="Réglages du workflow"
						close={close}
						footer={
							<button className={s.primary} type="button" onClick={close}>
								Terminé
							</button>
						}
					>
						{projectControl}
						{options}
						{inputs}
						<p className={s.note}>
							Le canevas utilise Mastra. La liste permet aussi de revenir au moteur séquentiel.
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
						title="Relier cette étape ?"
						close={close}
						footer={
							<>
								<button type="button" className={s.button} onClick={close}>
									Annuler
								</button>
								<button
									type="button"
									className={s.primary}
									onClick={() => apply({ kind: "connect", from, to }, steps[to].key)}
								>
									Déplacer et relier
								</button>
							</>
						}
					>
						<p className={s.note}>
							Mastra ne permet pas de sauter un groupe. Vous pouvez plutôt déplacer l’étape.
						</p>
						<p>
							Placer <strong>{stepTitle(steps[to])}</strong> juste après <strong>{boundary(flow, from)}</strong>.
						</p>
						<p className={s.note}>
							Les autres étapes suivront dans l’ordre. Le contenu de {"{{previous}}"} changera en conséquence.
						</p>
						{groupIndices(flow, to).length > 1 && (
							<p className={s.warning}>Cette étape quittera son groupe parallèle.</p>
						)}
					</Panel>
				);
			}
			case "delete": {
				const { index } = view;
				return (
					<Panel
						title="Supprimer cette étape ?"
						close={close}
						footer={
							<>
								<button type="button" className={s.button} onClick={() => inspect(index)}>
									Annuler
								</button>
								<button type="button" className={s.danger} onClick={() => apply({ kind: "remove", index })}>
									Supprimer
								</button>
							</>
						}
					>
						<strong>{stepTitle(steps[index])}</strong>
						<p>
							Les étapes restantes seront reliées automatiquement. Vous pourrez annuler cette modification dans
							le canevas.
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
						title={launch ? "Lancer le workflow" : "Enregistrer la planification"}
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
								{launch ? "Enregistrer et lancer" : "Enregistrer et activer"}
							</button>
						}
					>
						<strong>{title}</strong>
						{projectControl}
						{planned && (
							<p className={s.warning}>
								Planification active : {flow.cron} · {flow.zone}.
							</p>
						)}
						<p>
							{steps.length} étape{steps.length > 1 ? "s" : ""} dans des sessions Pi privées. Mastra attend
							toutes les réponses du groupe. Seul {"{{previous}}"} les transmet à l’étape suivante. Les agents
							partagent les mêmes fichiers et peuvent utiliser des modèles payants.
						</p>
						<ol className={s.groups}>
							{steps.map((item, index) =>
								item.parallel ? null : (
									<li key={item.key}>
										{item.approval && <b>Votre accord · </b>}
										{groupIndices(flow, index)
											.map((i) => stepTitle(steps[i]))
											.join(" + ")}
									</li>
								),
							)}
						</ol>
						{inputs}
						{missing && launch && <p className={s.note}>Renseignez les paramètres pour lancer le workflow.</p>}
					</Panel>
				);
			}
		}
	}
	return (
		<section
			aria-label="Éditeur graphique Mastra"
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
						aria-label="Réglages du workflow"
						title={`${project} · ${title}`}
						onClick={() => show({ kind: "settings" })}
					>
						<span className={s.project}>{project || "Projet"} /</span>
						<strong>{title}</strong>
						<EditIcon />
					</button>
					<div className={s.tools}>
						<button
							type="button"
							className={s.icon}
							title="Annuler la dernière modification des étapes"
							aria-label="Annuler la dernière modification"
							disabled={!history.canUndo}
							onClick={() => travel(true)}
						>
							<UndoIcon />
						</button>
						<button
							type="button"
							className={s.icon}
							title="Rétablir"
							aria-label="Rétablir"
							disabled={!history.canRedo}
							onClick={() => travel(false)}
						>
							<RedoIcon />
						</button>
						<button
							type="button"
							className={s.button}
							aria-label="Ajouter une étape"
							title="Ajouter une étape"
							onClick={() => insert(steps.length - 1)}
							disabled={steps.length >= 20}
						>
							<AddIcon />
							<span>Étape</span>
						</button>
						<button
							type="button"
							className={s.button}
							aria-label="Simuler"
							title="Simuler sans appeler de modèle"
							onClick={() => show({ kind: "simulate", index: 0 })}
						>
							<VisibilityIcon />
							<span>Simuler</span>
						</button>
						<button
							type="button"
							className={s.button}
							aria-label="Enregistrer"
							title="Enregistrer le workflow"
							onClick={save}
						>
							<CheckIcon />
							<span>Enregistrer</span>
						</button>
						<button
							type="button"
							className={s.primary}
							aria-label="Lancer"
							title="Vérifier et lancer"
							onClick={() => {
								if (verify()) show({ kind: "launch" });
							}}
						>
							<BoltIcon />
							<span>Lancer</span>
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
						aria-label="Masquer le message"
						onClick={() => {
							setProblem("");
							clearError();
						}}
					>
						<CloseIcon />
					</button>
				</div>
			)}
			{busy && <output className={s.issue}>Enregistrement…</output>}
		</section>
	);
}
