import { AutoAwesomeIcon, CallSplitIcon, CheckIcon, CloseIcon, EditIcon } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import { actions, preview, stepTitle } from "./editor-fields.tsx";
import { groupIndices } from "./engine.ts";
import { english, type Text, useText } from "./language.ts";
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
	const t = useText();
	return (
		<div className={s.panel}>
			<div className={s.header}>
				<strong>{title}</strong>
				<button className={s.icon} type="button" aria-label={t("Close panel", "Fermer le panneau")} onClick={close}>
					<CloseIcon />
				</button>
			</div>
			<div className={s.body}>{children}</div>
			{footer && <div className={s.actions}>{footer}</div>}
		</div>
	);
}
export function boundary(flow: Draft, index: number, t: Text = english) {
	if (index < 0) return t("Start", "Lancement");
	const slots = groupIndices(flow, index);
	if (slots.length > 1)
		return t(`Group ${slots.map((i) => i + 1).join(", ")}`, `Groupe ${slots.map((i) => i + 1).join(", ")}`);
	return `${index + 1}. ${stepTitle(flow.steps[index], t)}`;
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
	const t = useText();
	const [choices, choose] = useState<number[]>([]);
	const next = after < 0 ? 0 : groupIndices(flow, after).at(-1)! + 1;
	const following = groupIndices(flow, next);
	const [parallel, mode] = useState(!edge && following.length > 0 && following.length < 3);
	const limit = Math.min(20 - flow.steps.length, parallel ? 3 - following.length : 3);
	const kind = parallel ? "branch" : "insert";
	const caption =
		choices.length > 1
			? t(`Create ${choices.length} branches`, `Créer ${choices.length} branches`)
			: parallel
				? t("Create branch", "Créer la branche")
				: t("Add step", "Ajouter l’étape");
	const targets = flow.steps.map((item, index) => ({ item, index })).slice(next + following.length);
	return (
		<Panel
			title={edge ? t("Insert a step", "Insérer une étape") : t("Add or connect", "Ajouter ou relier")}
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
								const action = actions(t)[i];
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
				<p className={s.note}>{t("After", "Après")}</p>
				<strong>{boundary(flow, after, t)}</strong>
			</div>
			{following.length > 0 && (
				<div className={s.modes}>
					<button type="button" aria-pressed={!parallel} onClick={() => mode(false)}>
						{t("Insert", "Insérer")}
					</button>
					<button
						type="button"
						aria-pressed={parallel}
						disabled={following.length >= 3}
						onClick={() => mode(true)}
					>
						{t("In parallel", "En parallèle")}
					</button>
				</div>
			)}
			{following.length === 3 && (
				<p className={s.note}>
					{t(
						"The next group already has three agents. Insert another group before it.",
						"Le groupe suivant contient déjà trois agents. Insérez un autre groupe avant lui.",
					)}
				</p>
			)}
			{limit < 1 ? (
				<p className={s.note}>
					{t(
						"You’ve reached the 20-step limit. You can still rearrange existing steps.",
						"La limite de 20 étapes est atteinte. Vous pouvez encore réorganiser les étapes existantes.",
					)}
				</p>
			) : (
				<>
					<p className={s.note}>
						{parallel
							? t(
									`Alongside ${boundary(flow, next, t)}. Approval applies to the whole group.`,
									`En même temps que ${boundary(flow, next, t)}. L’accord porte sur tout le groupe.`,
								)
							: following.length
								? t(
										`Before ${boundary(flow, next, t)}. All preceding branches must reply first.`,
										`Avant ${boundary(flow, next, t)}. Toutes les branches précédentes doivent avoir répondu.`,
									)
								: t(
										"The new step waits for all replies from the previous group.",
										"La nouvelle étape attend toutes les réponses du groupe précédent.",
									)}
					</p>
					<button type="button" className={s.button} onClick={() => add(kind, [""])}>
						<EditIcon />
						{t("Write a prompt", "Écrire un prompt")}
					</button>
					<div>
						<strong>{t("Ready-made actions", "Actions prêtes à utiliser")}</strong>
						<p className={s.note}>
							{limit === 1
								? t("Only one slot available.", "Une seule place disponible.")
								: t(
										`Select up to ${limit} actions to run in parallel.`,
										`Sélectionnez jusqu’à ${limit} actions à exécuter en parallèle.`,
									)}
						</p>
						<div className={s.choices}>
							{actions(t).map((action, i) => {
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
							<p role="alert">
								{t("Remove", "Retirez")} {choices.length - limit}{" "}
								{t("selection(s) from this group.", "sélection(s) pour ce groupe.")}
							</p>
						)}
					</div>
				</>
			)}
			{targets.length > 0 && (
				<details className={s.targets}>
					<summary>{t("Connect an existing step", "Relier une étape existante")}</summary>
					<p className={s.note}>
						{t(
							"Choose a step to move directly after this group.",
							"Choisissez l’étape à déplacer juste après ce groupe.",
						)}
					</p>
					{targets.map(({ item, index }) => (
						<button type="button" className={s.choice} key={item.key} onClick={() => connect(index)}>
							<CallSplitIcon />
							{index + 1}. {stepTitle(item, t)}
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
	const t = useText();
	const ids = groupIndices(flow, index);
	const end = ids.at(-1)! + 1;
	const agreement = flow.steps[index].approval;
	const more = end < flow.steps.length;
	const d2 = planSource(
		flow,
		flow.steps.map((item) => stepTitle(item, t)),
		t,
	);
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
						{t("Back", "Retour")}
					</button>
					<button type="button" className={s.primary} onClick={() => (more ? show(end) : close())}>
						{more ? t("Next group", "Groupe suivant") : t("Finish", "Terminer")}
					</button>
				</>
			}
		>
			<p className={s.note}>
				{t(
					"Local example. Replies in brackets are fictional. No model, tool or Mastra server is contacted.",
					"Exemple local. Les réponses entre crochets sont fictives. Aucun modèle, outil ou serveur Mastra n’est appelé.",
				)}
			</p>
			{agreement && (
				<strong className={s.warning}>
					{t("Your approval will be needed before", "Votre accord sera nécessaire avant")}{" "}
					{ids.length > 1 ? t("this group", "ce groupe") : t("this step", "cette étape")}.
				</strong>
			)}
			<strong>
				{ids.length > 1
					? t(`${ids.length} agents in parallel`, `${ids.length} agents en parallèle`)
					: t(`Step ${index + 1} of ${flow.steps.length}`, `Étape ${index + 1} sur ${flow.steps.length}`)}
			</strong>
			{ids.map((i) => (
				<div key={flow.steps[i].key} className={s.example}>
					<strong>
						{i + 1}. {stepTitle(flow.steps[i], t)}
					</strong>
					<small>{flow.steps[i].model || flow.model || t("Project model", "Modèle du projet")}</small>
					<div>{preview(flow, i, values, t)}</div>
				</div>
			))}
			<p className={s.note}>
				{more
					? t(
							`After ${ids.length > 1 ? "all replies" : "the reply"}: ${boundary(flow, end, t)}.`,
							`Après ${ids.length > 1 ? "toutes les réponses" : "la réponse"} : ${boundary(flow, end, t)}.`,
						)
					: t(
							"End of workflow. The actual result will appear in History.",
							"Fin du workflow. Le résultat réel sera disponible dans Historique.",
						)}
			</p>
			<details className={s.targets}>
				<summary>{t("Workflow D2 source", "Source D2 du workflow")}</summary>
				<pre>{d2}</pre>
			</details>
		</Panel>
	);
}
