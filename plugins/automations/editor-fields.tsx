import { Dropdown, Field } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useComponent, usePopup } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { TextField } from "./dashboard-ui.tsx";
import { groupIndices, parameters, render } from "./engine.ts";
import type { Draft, Flow, Params, Project, Step } from "./model.ts";
export function stepByStep(items: Step[]) {
	const following = items.slice(1).filter((item) => !item.parallel);
	return following.length > 0 && following.every((item) => item.approval);
}

export function step(prompt = ""): Step {
	return { prompt, approval: false, condition: "", retries: 0 };
}

export const actions = [
	{
		title: "Analyser les changements",
		prompt:
			"Examine les changements Git locaux. S’il n’y en a pas, examine le dernier commit. Résume les fichiers et les comportements modifiés. Ne modifie rien.",
	},
	{
		title: "Repérer les risques",
		prompt:
			"À partir de l’analyse précédente ou des changements locaux, relève les risques de régression et classe-les par gravité. Ne modifie rien.",
	},
	{
		title: "Proposer des tests",
		prompt:
			"À partir des changements et du contexte de cette session, propose une courte liste de tests prioritaires avec les résultats attendus. Ne modifie rien et n’exécute pas de test.",
	},
	{
		title: "Faire une synthèse",
		prompt:
			"Résume les résultats des étapes précédentes en cinq points et indique la prochaine action utile. Ne modifie rien.",
	},
	{
		title: "Bilan du jour",
		prompt:
			"Résume les changements des dernières 24 heures dans ce projet et les points à vérifier, sans rien modifier.",
	},
];
export function stepTitle(item: Step) {
	return (
		item.title?.trim() ||
		actions.find((a) => a.prompt === item.prompt || `${a.prompt}\n{{previous}}` === item.prompt)?.title ||
		item.prompt.trim().split("\n")[0].slice(0, 65) ||
		"Consigne libre"
	);
}
export function draft(project: string, example?: "routine" | "workflow"): Flow {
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
	if (example === "routine") return { ...flow, steps: [step(actions[4].prompt)] };
	if (example === "workflow")
		return { ...flow, name: "Revue de code", steps: [step(actions[0].prompt), step(actions[2].prompt)] };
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
					<Dropdown.Value placeholder="Choisir un projet" />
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
	return (
		<Picker
			label="Projet"
			items={projects.map((p) => ({ label: p.name, value: p.id }))}
			value={value}
			change={change}
			hint={
				value
					? undefined
					: projects.length
						? "Choisissez un projet disponible."
						: "Créez un projet dans Coding pour continuer."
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
	const label = number ? `Modèle de l’étape ${number}` : "Modèle";
	const fallback = inherited ? `Du workflow · ${inherited}` : "Par défaut du projet";
	const available = useComponent(ModelPicker);
	const offered = useSessionModels(available && project ? (project as WorkspaceId) : undefined, "new");
	if (!available || offered.kind !== "ready")
		return (
			<TextField
				label={number ? label : "Modèle (facultatif)"}
				value={value}
				change={change}
				placeholder={fallback}
				max={256}
				hint="Identifiant fournisseur/modèle"
			/>
		);
	const items = offered.rows.flatMap((row) =>
		row.models.map((m) => ({ label: `${row.name} · ${m.name}`, value: `${row.provider}/${m.model}` })),
	);
	if (value && !items.some((item) => item.value === value)) items.unshift({ label: `Indisponible · ${value}`, value });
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

export const thinkingLevels = [
	{ value: "off", label: "Désactivée" },
	{ value: "minimal", label: "Minimale" },
	{ value: "low", label: "Faible" },
	{ value: "medium", label: "Moyenne" },
	{ value: "high", label: "Élevée" },
];

// Examples are visual only. Neither simulation nor the D2 export dispatches anything or mutates a run.
export function preview(flow: Draft, index: number, values: Params) {
	const inputs = Object.fromEntries(
		parameters(flow).map((name) => [
			name,
			Object.hasOwn(values, name) && values[name].trim() ? values[name] : `[${name}]`,
		]),
	);
	const previous = groupIndices(flow, index)[0] - 1;
	const ids = groupIndices(flow, previous);
	const text = ids
		.map((i) => `${ids.length > 1 ? `Étape ${i + 1} : ` : ""}[Réponse de ${stepTitle(flow.steps[i])}]`)
		.join("\n");
	try {
		return render(flow, index, inputs, text) || "Consigne à compléter.";
	} catch {
		return "Consigne trop longue pour l’aperçu.";
	}
}
