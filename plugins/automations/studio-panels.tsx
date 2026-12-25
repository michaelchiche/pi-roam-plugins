import { AutoAwesomeIcon, CallSplitIcon, CheckIcon, CloseIcon, EditIcon } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import { actions, preview, stepTitle } from "./editor-fields.tsx";
import { groupIndices } from "./engine.ts";
import type { Draft, Params } from "./model.ts";
import { planSource } from "./plan-source.ts";
import s from "./studio.module.css";

export function Panel({
	title,
	close,
	children,
	footer,
}: {
	title: string;
	close: () => void;
	children: ReactNode;
	footer?: ReactNode;
}) {
	return (
		<div className={s.panel}>
			<div className={s.header}>
				<strong>{title}</strong>
				<button className={s.icon} type="button" aria-label="Fermer le panneau" onClick={close}>
					<CloseIcon />
				</button>
			</div>
			<div className={s.body}>{children}</div>
			{footer && <div className={s.actions}>{footer}</div>}
		</div>
	);
}
export function boundary(flow: Draft, index: number) {
	if (index < 0) return "Lancement";
	const slots = groupIndices(flow, index);
	if (slots.length > 1) return `Groupe ${slots.map((i) => i + 1).join(", ")}`;
	return `${index + 1}. ${stepTitle(flow.steps[index])}`;
}
export function AddPanel({
	flow,
	after,
	edge,
	add,
	close,
	connect,
}: {
	flow: Draft;
	after: number;
	edge: boolean;
	add: (kind: "insert" | "branch", prompts: string[]) => void;
	close: () => void;
	connect: (to: number) => void;
}) {
	const [choices, choose] = useState<number[]>([]);
	const next = after < 0 ? 0 : groupIndices(flow, after).at(-1)! + 1;
	const following = groupIndices(flow, next);
	const [parallel, mode] = useState(!edge && following.length > 0 && following.length < 3);
	const limit = Math.min(20 - flow.steps.length, parallel ? 3 - following.length : 3);
	const kind = parallel ? "branch" : "insert";
	const caption =
		choices.length > 1 ? `Créer ${choices.length} branches` : parallel ? "Créer la branche" : "Ajouter l’étape";
	const targets = flow.steps.map((item, index) => ({ item, index })).slice(next + following.length);
	return (
		<Panel
			title={edge ? "Insérer une étape" : "Ajouter ou relier"}
			close={close}
			footer={
				<button
					type="button"
					className={s.primary}
					disabled={!choices.length || choices.length > limit}
					onClick={() =>
						add(
							kind,
							choices.map((i) => {
								const action = actions[i];
								return next > 0 && [1, 2, 3].includes(i) ? `${action.prompt}\n{{previous}}` : action.prompt;
							}),
						)
					}
				>
					{caption}
				</button>
			}
		>
			<div>
				<p className={s.note}>Après</p>
				<strong>{boundary(flow, after)}</strong>
			</div>
			{following.length > 0 && (
				<div className={s.modes}>
					<button type="button" aria-pressed={!parallel} onClick={() => mode(false)}>
						Insérer
					</button>
					<button
						type="button"
						aria-pressed={parallel}
						disabled={following.length >= 3}
						onClick={() => mode(true)}
					>
						En parallèle
					</button>
				</div>
			)}
			{following.length === 3 && (
				<p className={s.note}>Le groupe suivant contient déjà trois agents. Insérez un autre groupe avant lui.</p>
			)}
			{limit < 1 ? (
				<p className={s.note}>
					La limite de 20 étapes est atteinte. Vous pouvez encore réorganiser les étapes existantes.
				</p>
			) : (
				<>
					<p className={s.note}>
						{parallel
							? `En même temps que ${boundary(flow, next)}. L’accord porte sur tout le groupe.`
							: following.length
								? `Avant ${boundary(flow, next)}. Toutes les branches précédentes doivent avoir répondu.`
								: "La nouvelle étape attend toutes les réponses du groupe précédent."}
					</p>
					<button type="button" className={s.button} onClick={() => add(kind, [""])}>
						<EditIcon />
						Écrire un prompt
					</button>
					<div>
						<strong>Actions prêtes à utiliser</strong>
						<p className={s.note}>
							{limit === 1
								? "Une seule place disponible."
								: `Sélectionnez jusqu’à ${limit} actions à exécuter en parallèle.`}
						</p>
						<div className={s.choices}>
							{actions.map((action, i) => {
								const checked = choices.includes(i);
								return (
									<button
										type="button"
										aria-pressed={checked}
										className={s.choice}
										key={action.title}
										disabled={!checked && choices.length >= limit}
										onClick={() => choose(checked ? choices.filter((n) => n !== i) : [...choices, i])}
									>
										<AutoAwesomeIcon />
										<span>{action.title}</span>
										{checked && <CheckIcon />}
									</button>
								);
							})}
						</div>
						{choices.length > limit && (
							<p role="alert">Retirez {choices.length - limit} sélection(s) pour ce groupe.</p>
						)}
					</div>
				</>
			)}
			{targets.length > 0 && (
				<details className={s.targets}>
					<summary>Relier une étape existante</summary>
					<p className={s.note}>Choisissez l’étape à déplacer juste après ce groupe.</p>
					{targets.map(({ item, index }) => (
						<button type="button" className={s.choice} key={item.key} onClick={() => connect(index)}>
							<CallSplitIcon />
							{index + 1}. {stepTitle(item)}
						</button>
					))}
				</details>
			)}
		</Panel>
	);
}
export function Simulation({
	flow,
	values,
	index,
	show,
	close,
}: {
	flow: Draft;
	values: Params;
	index: number;
	show: (next: number) => void;
	close: () => void;
}) {
	const ids = groupIndices(flow, index);
	const end = ids.at(-1)! + 1;
	const agreement = flow.steps[index].approval;
	const more = end < flow.steps.length;
	const d2 = planSource(flow, flow.steps.map(stepTitle));
	return (
		<Panel
			title="Simulation"
			close={close}
			footer={
				<>
					<button
						type="button"
						className={s.button}
						disabled={index === 0}
						onClick={() => show(groupIndices(flow, index - 1)[0])}
					>
						Retour
					</button>
					<button type="button" className={s.primary} onClick={() => (more ? show(end) : close())}>
						{more ? "Groupe suivant" : "Terminer"}
					</button>
				</>
			}
		>
			<p className={s.note}>
				Exemple local. Les réponses entre crochets sont fictives. Aucun modèle, outil ou serveur Mastra n’est
				appelé.
			</p>
			{agreement && (
				<strong className={s.warning}>
					Votre accord sera nécessaire avant {ids.length > 1 ? "ce groupe" : "cette étape"}.
				</strong>
			)}
			<strong>
				{ids.length > 1 ? `${ids.length} agents en parallèle` : `Étape ${index + 1} sur ${flow.steps.length}`}
			</strong>
			{ids.map((i) => (
				<div key={flow.steps[i].key} className={s.example}>
					<strong>
						{i + 1}. {stepTitle(flow.steps[i])}
					</strong>
					<small>{flow.steps[i].model || flow.model || "Modèle du projet"}</small>
					<div>{preview(flow, i, values)}</div>
				</div>
			))}
			<p className={s.note}>
				{more
					? `Après ${ids.length > 1 ? "toutes les réponses" : "la réponse"} : ${boundary(flow, end)}.`
					: "Fin du workflow. Le résultat réel sera disponible dans Historique."}
			</p>
			<details className={s.targets}>
				<summary>Source D2 du workflow</summary>
				<pre>{d2}</pre>
			</details>
		</Panel>
	);
}
