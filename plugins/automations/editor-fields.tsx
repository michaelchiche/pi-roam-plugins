import { Dropdown, Field } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useComponent, usePopup } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { TextField } from "./dashboard-ui.tsx";
import { groupIndices, parameters, render } from "./engine.ts";
import { english, type Text, useText } from "./language.ts";
import type { Draft, Flow, Params, Project, Step } from "./model.ts";
export function stepByStep(items: Step[]) {
	const following = items.slice(1).filter((item) => !item.parallel);
	return following.length > 0 && following.every((item) => item.approval);
}

export function step(prompt = ""): Step {
	return { prompt, approval: false, condition: "", retries: 0 };
}

export const actions = (t: Text) => [
	{
		title: t("Analyze changes", "Analyser les changements"),
		prompt: t(
			"Review local Git changes. If there are none, review the latest commit. Summarize the files and behaviors that changed. Do not edit anything.",
			"Examine les changements Git locaux. S’il n’y en a pas, examine le dernier commit. Résume les fichiers et les comportements modifiés. Ne modifie rien.",
		),
	},
	{
		title: t("Identify risks", "Repérer les risques"),
		prompt: t(
			"Use the previous analysis or local changes to identify regression risks and rank them by severity. Do not edit anything.",
			"À partir de l’analyse précédente ou des changements locaux, relève les risques de régression et classe-les par gravité. Ne modifie rien.",
		),
	},
	{
		title: t("Suggest tests", "Proposer des tests"),
		prompt: t(
			"Use the changes and the context of this session to suggest a short list of priority tests and expected results. Do not edit anything or run tests.",
			"À partir des changements et du contexte de cette session, propose une courte liste de tests prioritaires avec les résultats attendus. Ne modifie rien et n’exécute pas de test.",
		),
	},
	{
		title: t("Summarize", "Faire une synthèse"),
		prompt: t(
			"Summarize the results of the previous steps in five points and suggest what to do next. Do not edit anything.",
			"Résume les résultats des étapes précédentes en cinq points et indique la prochaine action utile. Ne modifie rien.",
		),
	},
	{
		title: t("Daily recap", "Bilan du jour"),
		prompt: t(
			"Summarize the changes to this project over the past 24 hours and list what needs checking. Do not edit anything.",
			"Résume les changements des dernières 24 heures dans ce projet et les points à vérifier, sans rien modifier.",
		),
	},
];
export function stepTitle(item: Step, t: Text = english) {
	return (
		item.title?.trim() ||
		actions(t).find((a) => a.prompt === item.prompt || `${a.prompt}\n{{previous}}` === item.prompt)?.title ||
		item.prompt.trim().split("\n")[0].slice(0, 65) ||
		t("Custom prompt", "Consigne libre")
	);
}
export function draft(project: string, example?: "routine" | "workflow", t: Text = english): Flow {
	const flow: Flow = {
		id: "",
		project,
		model: "",
		zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
		cron: "",
		enabled: false,
		steps: [step()],
		name: "",
	};
	if (example === "routine") return { ...flow, steps: [step(actions(t)[4].prompt)] };
	if (example === "workflow")
		return {
			...flow,
			name: t("Code review", "Revue de code"),
			steps: [step(actions(t)[0].prompt), step(actions(t)[2].prompt)],
		};
	return flow;
}

type Selection = { value: string; change: (id: string) => void };
export function Picker({
	items,
	value,
	change,
	label,
	hint,
}: { items: { label: string; value: string }[]; label: string; hint?: string } & Selection) {
	const t = useText();
	const popup = usePopup();
	return (
		<Field.Root>
			<Field.Label>{label}</Field.Label>
			<Dropdown.Root<string>
				items={items}
				value={value || null}
				open={popup.open}
				onOpenChange={popup.onOpenChange}
				onValueChange={(id) => {
					if (id) change(id);
				}}
			>
				<Dropdown.Trigger disabled={!items.length}>
					<Dropdown.Value placeholder={t("Choose a project", "Choisir un projet")} />
					<Dropdown.Icon />
				</Dropdown.Trigger>
				<Dropdown.Portal>
					<Dropdown.Positioner>
						<Dropdown.Popup>
							<Dropdown.List>
								{items.map((item) => (
									<Dropdown.Item key={item.value} value={item.value}>
										<Dropdown.ItemText>{item.label}</Dropdown.ItemText>
										<Dropdown.ItemIndicator />
									</Dropdown.Item>
								))}
							</Dropdown.List>
						</Dropdown.Popup>
					</Dropdown.Positioner>
				</Dropdown.Portal>
			</Dropdown.Root>
			{hint && <Field.Description>{hint}</Field.Description>}
		</Field.Root>
	);
}
export function ProjectPicker({ projects, value, change }: { projects: Project[] } & Selection) {
	const t = useText();
	return (
		<Picker
			label={t("Project", "Projet")}
			items={projects.map((p) => ({ label: p.name, value: p.id }))}
			value={value}
			change={change}
			hint={
				value
					? undefined
					: projects.length
						? t("Choose an available project.", "Choisissez un projet disponible.")
						: t("Create a project in Coding to continue.", "Créez un projet dans Coding pour continuer.")
			}
		/>
	);
}
export function Models({
	project,
	value,
	change,
	number,
	inherited,
}: { project: string; number?: number; inherited?: string } & Selection) {
	const t = useText();
	const label = number ? t(`Model for step ${number}`, `Modèle de l’étape ${number}`) : t("Model", "Modèle");
	const fallback = inherited
		? t(`From workflow · ${inherited}`, `Du workflow · ${inherited}`)
		: t("Project default", "Par défaut du projet");
	const available = useComponent(ModelPicker);
	const offered = useSessionModels(available && project ? (project as WorkspaceId) : undefined, "new");
	if (!available || offered.kind !== "ready")
		return (
			<TextField
				label={number ? label : t("Model (optional)", "Modèle (facultatif)")}
				value={value}
				change={change}
				placeholder={fallback}
				max={256}
				hint={t("Provider/model ID", "Identifiant fournisseur/modèle")}
			/>
		);
	const items = offered.rows.flatMap((row) =>
		row.models.map((m) => ({ label: `${row.name} · ${m.name}`, value: `${row.provider}/${m.model}` })),
	);
	if (value && !items.some((item) => item.value === value))
		items.unshift({ label: t(`Unavailable · ${value}`, `Indisponible · ${value}`), value });
	items.unshift({ label: fallback, value: "default" });
	return (
		<Picker
			label={label}
			items={items}
			value={value || "default"}
			change={(id) => change(id === "default" ? "" : id)}
		/>
	);
}

export const thinkingLevels = (t: Text) => [
	{ value: "off", label: t("Off", "Désactivée") },
	{ value: "minimal", label: t("Minimal", "Minimale") },
	{ value: "low", label: t("Low", "Faible") },
	{ value: "medium", label: t("Medium", "Moyenne") },
	{ value: "high", label: t("High", "Élevée") },
];

// Examples are visual only. Neither simulation nor the D2 export dispatches anything or mutates a run.
export function preview(flow: Draft, index: number, values: Params, t: Text = english) {
	const inputs = Object.fromEntries(
		parameters(flow).map((name) => [
			name,
			Object.hasOwn(values, name) && values[name].trim() ? values[name] : `[${name}]`,
		]),
	);
	const previous = groupIndices(flow, index)[0] - 1;
	const ids = groupIndices(flow, previous);
	const text = ids
		.map((i) => {
			const label = stepTitle(flow.steps[i], t);
			const prefix = ids.length > 1 ? t(`Step ${i + 1}: `, `Étape ${i + 1} : `) : "";
			return prefix + t(`[Reply from ${label}]`, `[Réponse de ${label}]`);
		})
		.join("\n");
	try {
		return render(flow, index, inputs, text) || t("Enter a prompt.", "Consigne à compléter.");
	} catch {
		return t("Prompt too long to preview.", "Consigne trop longue pour l’aperçu.");
	}
}
