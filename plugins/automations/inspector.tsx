import {
	Button,
	Field,
	IconButton,
	Input,
	SelectionControlAndLabel,
	Tabs,
	TextArea,
} from "@earendil-works/elanor-react";
import {
	AddIcon,
	AutoAwesomeIcon,
	ChevronRightIcon,
	CloseIcon,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	LayersIcon,
	MenuBookIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Toggle } from "./dashboard-ui.tsx";
import { Models, Picker, preview, stepTitle, thinkingLevels } from "./editor-fields.tsx";
import { groupIndices, parameters } from "./engine.ts";
import s from "./inspector.module.css";
import { useText } from "./language.ts";
import type { Draft, Params, Step } from "./model.ts";

type Props = {
	flow: Draft;
	index: number;
	values: Params;
	change: (index: number, patch: Partial<Step>, merge?: string) => void;
	jump: (index: number) => void;
	close: () => void;
	action: (kind: "add" | "duplicate" | "remove" | "split" | "parallel") => void;
};

const promptLimit = 16000;
const token = (name: string) => `{{${name}}}`;

function Prompt({ flow, index, change, previous }: Pick<Props, "flow" | "index" | "change"> & { previous: number[] }) {
	const t = useText();
	const area = useRef<HTMLTextAreaElement>(null);
	const [tooLong, setTooLong] = useState(false);
	const names = parameters(flow).slice(0, 32);
	if (!names.length) names.push(t("topic", "sujet"));
	if (previous.length) names.unshift("previous");
	const label = t(`Prompt for step ${index + 1}`, `Prompt de l’étape ${index + 1}`);
	useLayoutEffect(() => {
		const field = area.current;
		if (field) field.setSelectionRange(field.value.length, field.value.length);
	}, []);
	function update(prompt: string) {
		setTooLong(false);
		change(index, { prompt }, "prompt");
	}
	function insert(name: string) {
		const field = area.current;
		if (!field) return;
		const { selectionStart: start, selectionEnd: end, value } = field;
		const append = start === value.length && /\S$/u.test(value);
		const text = (append ? "\n" : "") + token(name);
		if (value.length - (end - start) + text.length > promptLimit) {
			setTooLong(true);
			return;
		}
		field.setRangeText(text, start, end, "end");
		update(field.value);
		field.focus();
	}
	return (
		<Field.Root>
			<Field.Label>{label}</Field.Label>
			<TextArea
				ref={area}
				aria-label={label}
				rows={5}
				maxLength={promptLimit}
				value={flow.steps[index].prompt}
				onValueChange={update}
				placeholder={t("What should this agent do?", "Que doit faire cet agent ?")}
			/>
			<div className={s.links}>
				{t("Insert", "Insérer")}
				{names.map((name) => (
					<Button
						key={name}
						hierarchy="secondary"
						density="compact"
						iconStart={<AddIcon />}
						aria-label={t(`Insert ${token(name)}`, `Insérer ${token(name)}`)}
						title={
							name === "previous"
								? t("Replies from the previous group", "Réponses du groupe précédent")
								: t(`Launch parameter: ${name}`, `Paramètre de lancement : ${name}`)
						}
						onClick={() => insert(name)}
					>
						<span>{token(name)}</span>
					</Button>
				))}
			</div>
			{tooLong && (
				<ErrorLine
					text={t(
						"Shorten the prompt before inserting this variable (16,000 characters maximum).",
						"Raccourcissez le prompt avant d’insérer la variable (16 000 caractères maximum).",
					)}
				/>
			)}
		</Field.Root>
	);
}

function Preview({ flow, index, values, previous }: Pick<Props, "flow" | "index" | "values"> & { previous: number[] }) {
	const t = useText();
	const item = flow.steps[index];
	const names = parameters({ ...flow, steps: [item] });
	const missing = names.filter((name) => !Object.hasOwn(values, name) || !values[name].trim());
	const usesPrevious = /\{\{\s*previous\s*\}\}/u.test(item.prompt);
	const model = item.model?.trim() || flow.model.trim();
	const thinking = thinkingLevels(t).find((level) => level.value === item.thinking);
	const group = groupIndices(flow, index);
	return (
		<>
			<div className={s.between}>
				<strong>{t("Simulated prompt", "Prompt simulé")}</strong>
				<span className={s.muted}>{t("No AI calls", "Sans appel à l’IA")}</span>
			</div>
			<pre className={s.preview}>{preview(flow, index, values, t)}</pre>
			{usesPrevious && (
				<p className={s.muted}>
					{previous.length
						? t(
								"Previous replies are placeholders. Pi will supply the actual replies at run time.",
								"Les réponses précédentes sont symboliques. Pi les fournira à l’exécution.",
							)
						: t("No previous step: {{previous}} is empty.", "Aucune étape précédente : {{previous}} est vide.")}
				</p>
			)}
			{missing.length > 0 && (
				<p className={s.muted}>
					{t("Required at launch:", "À préciser au lancement :")} {missing.map(token).join(", ")}.
				</p>
			)}
			<dl className={s.summary}>
				<dt>{t("Model", "Modèle")}</dt>
				<dd>
					{model ||
						(item.thinking
							? t("Choose a model to adjust thinking", "À choisir pour régler la réflexion")
							: t("Project default", "Par défaut du projet"))}
				</dd>
				<dt>{t("Thinking", "Réflexion")}</dt>
				<dd>
					{thinking?.label ?? (model ? t("Medium", "Moyenne") : t("Project default", "Par défaut du projet"))}
				</dd>
				<dt>{t("Approval", "Accord")}</dt>
				<dd>
					{flow.steps[group[0]].approval
						? group.length > 1
							? t("Before the group", "Avant le groupe")
							: t("Before this step", "Avant cette étape")
						: t("Not requested", "Non demandé")}
				</dd>
			</dl>
		</>
	);
}

export function Inspector({ flow, index, values, change, jump, close, action }: Props) {
	const t = useText();
	const nameId = useId();
	const item = flow.steps[index];
	const group = groupIndices(flow, index);
	const leader = group[0];
	const grouped = group.length > 1;
	const previous = groupIndices(flow, leader - 1);
	const next = groupIndices(flow, leader + group.length);
	const target =
		previous.length > 1
			? t(`steps ${previous[0] + 1} to ${leader}`, `les étapes ${previous[0] + 1} à ${leader}`)
			: t(`step ${leader}`, `l’étape ${leader}`);
	const blocked =
		previous.length >= 3
			? t("The previous group already has three steps.", "Le groupe précédent compte déjà trois étapes.")
			: item.approval && !flow.steps[previous[0]]?.approval
				? t(
						"To join the previous group, enable approval for that group too.",
						"Pour rejoindre le groupe précédent, activez aussi sa demande d’accord.",
					)
				: "";
	const model = item.model?.trim() || flow.model.trim();
	const full = flow.steps.length >= 20;
	return (
		<Tabs.Root key={item.key} data-step={index} className={s.inspector} defaultValue="prompt">
			<div className={s.header}>
				<span className={s.glyph} aria-hidden="true">
					<AutoAwesomeIcon />
				</span>
				<Input
					id={nameId}
					className={s.name}
					aria-label={t("Step name", "Nom de l’étape")}
					placeholder={stepTitle(item, t)}
					value={item.title ?? ""}
					maxLength={80}
					onValueChange={(title) => change(index, { title }, "title")}
				/>
				<label
					className={s.edit}
					htmlFor={nameId}
					aria-label={t("Step name", "Nom de l’étape")}
					title={t("Edit step name", "Modifier le nom de l’étape")}
				>
					<EditIcon aria-hidden="true" />
				</label>
				<IconButton
					density="default"
					aria-label={t("Close inspector", "Fermer l’inspecteur")}
					title={t("Close inspector", "Fermer l’inspecteur")}
					onClick={close}
				>
					<CloseIcon />
				</IconButton>
			</div>
			<Tabs.List className={s.tabs} aria-label={t(`Step ${index + 1}`, `Étape ${index + 1}`)} activateOnFocus>
				<Tabs.Tab value="prompt">Prompt</Tabs.Tab>
				<Tabs.Tab value="preview">{t("Preview", "Aperçu")}</Tabs.Tab>
				<Tabs.Indicator className={s.indicator} />
			</Tabs.List>
			<Tabs.Panel value="prompt" keepMounted className={s.body}>
				<Prompt flow={flow} index={index} change={change} previous={previous} />
				<Models
					project={flow.project}
					number={index + 1}
					value={item.model ?? ""}
					inherited={flow.model.trim()}
					change={(model) => change(index, { model })}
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
					change={(value) => change(index, { thinking: value === "default" ? "" : value })}
					hint={
						model
							? undefined
							: t("Choose a model to adjust thinking.", "Choisissez un modèle pour régler la réflexion.")
					}
				/>
				<p className={s.inheritance}>
					<MenuBookIcon aria-hidden="true" />{" "}
					{t(
						"Skills and MCP tools follow the Pi session permissions. They can’t be selected per step.",
						"Skills et outils MCP : selon les droits de la session Pi, sans sélection par étape.",
					)}
				</p>
				<div className={s.settings}>
					<SelectionControlAndLabel
						control={
							<Toggle
								label={
									grouped
										? t(
												`Approval before the group at step ${leader + 1}`,
												`Approbation avant le groupe de l’étape ${leader + 1}`,
											)
										: t(`Approval before step ${index + 1}`, `Approbation avant l’étape ${index + 1}`)
								}
								checked={flow.steps[leader].approval}
								change={(approval) => change(leader, { approval })}
							/>
						}
					>
						{t("Wait for my approval before", "Attendre mon accord avant")}{" "}
						{grouped ? t("this group", "ce groupe") : t("this step", "cette étape")}
					</SelectionControlAndLabel>
					{grouped ? (
						<div className={s.between}>
							<span className={s.muted}>
								{t("In parallel: steps", "En parallèle : étapes")} {leader + 1} {t("to", "à")}{" "}
								{leader + group.length}
							</span>
							<Button hierarchy="secondary" density="compact" onClick={() => action("split")}>
								{t("Separate this step", "Séparer cette étape")}
							</Button>
						</div>
					) : (
						leader > 0 && (
							<>
								<SelectionControlAndLabel
									control={
										<Toggle
											label={t(
												`Step ${index + 1} in parallel with ${target}`,
												`Étape ${index + 1} en parallèle avec ${target}`,
											)}
											checked={false}
											disabled={!!blocked}
											change={() => action("parallel")}
										/>
									}
								>
									{t("In parallel with", "En parallèle avec")} {target}
								</SelectionControlAndLabel>
								{blocked && <p className={s.muted}>{blocked}</p>}
							</>
						)
					)}
				</div>
				{next.length > 0 && (
					<div className={s.links}>
						{t("Next", "Suite")}
						{next.map((i) => (
							<Button
								key={flow.steps[i].key}
								hierarchy="secondary"
								density="compact"
								iconStart={<ChevronRightIcon />}
								title={stepTitle(flow.steps[i], t)}
								onClick={() => jump(i)}
							>
								<span>{stepTitle(flow.steps[i], t)}</span>
							</Button>
						))}
					</div>
				)}
			</Tabs.Panel>
			<Tabs.Panel value="preview" className={s.body}>
				<Preview flow={flow} index={index} values={values} previous={previous} />
			</Tabs.Panel>
			<div className={s.footer}>
				<IconButton
					density="default"
					aria-label={t("Add a step after this one", "Ajouter une étape après")}
					title={t("Add a step after this one", "Ajouter une étape après")}
					disabled={full}
					onClick={() => action("add")}
				>
					<AddIcon />
				</IconButton>
				<IconButton
					density="default"
					aria-label={t("Duplicate step", "Dupliquer l’étape")}
					title={t("Duplicate step", "Dupliquer l’étape")}
					disabled={full}
					onClick={() => action("duplicate")}
				>
					<LayersIcon />
				</IconButton>
				<IconButton
					density="default"
					aria-label={t("Delete step", "Supprimer l’étape")}
					title={t("Delete step", "Supprimer l’étape")}
					semantic="negative"
					disabled={flow.steps.length === 1}
					onClick={() => action("remove")}
				>
					<DeleteIcon />
				</IconButton>
				<Button className={s.close} onClick={close}>
					{t("Close", "Fermer")}
				</Button>
			</div>
		</Tabs.Root>
	);
}
