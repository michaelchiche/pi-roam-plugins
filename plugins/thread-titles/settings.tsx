import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import {
	DEFAULT_MAX_TITLE_LENGTH,
	DEFAULT_TITLE_MODEL,
	GlobalTitleSettings,
	type ModelOption,
	type TitleConfig,
	type TitleEffort,
} from "./contract.ts";
import styles from "./settings.module.css";

const PARAMS = {} as const;
const READS = ["config"] as const;

const EFFORT_OPTIONS: readonly { value: TitleEffort; label: string }[] = [
	{ value: "off", label: "Off (sans raisonnement)" },
	{ value: "minimal", label: "Minimal" },
	{ value: "low", label: "Faible (low)" },
	{ value: "medium", label: "Moyen (medium)" },
	{ value: "high", label: "Élevé (high)" },
	{ value: "xhigh", label: "Très élevé (xhigh)" },
	{ value: "max", label: "Maximum (max)" },
];

export function GlobalTitleSettingsSection() {
	const hold = useHeld(GlobalTitleSettings, PARAMS, READS);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const { overlap } = action;
	const config = held?.data.config;
	const [models, setModels] = useState<readonly ModelOption[]>([]);
	const [savedNote, setSavedNote] = useState(false);

	const loadModels = () => {
		if (!held) return;
		void overlap((ctx) => held.plain.listModels({}, ctx)).then((result) => {
			if (result.kind === "done") setModels(result.value);
		});
	};

	useEffect(() => {
		if (!held) return;
		let live = true;
		void overlap((ctx) => held.plain.listModels({}, ctx)).then((result) => {
			if (live && result.kind === "done") setModels(result.value);
		});
		return () => {
			live = false;
		};
	}, [held, overlap]);

	const save = (next: TitleConfig) => {
		if (!held) return;
		setSavedNote(false);
		void action
			.run((ctx) => held.plain.save({ config: next }, ctx))
			.then((result) => {
				if (result.kind === "done") {
					setSavedNote(true);
					setTimeout(() => setSavedNote(false), 2000);
				}
			});
	};

	const modelValue = !config
		? ""
		: config.modelId === "auto"
			? "auto"
			: config.modelProvider && config.modelId
				? `${config.modelProvider}/${config.modelId}`
				: "";
	const knownModel = models.some((m) => `${m.provider}/${m.model}` === modelValue);

	return (
		<div className={styles.section} data-testid="global-title-settings">
			<p className={styles.intro}>
				Ces réglages s’appliquent aux sessions de <strong>Global</strong> et de tous les projets. Pour renommer une
				session à la demande, fais un clic droit sur son nom dans la barre latérale et choisis{" "}
				<strong>Renommer automatiquement</strong>.
			</p>

			<div className={styles.fieldLabel}>Renommage automatique en arrière-plan</div>
			<div className={styles.modes}>
				<button
					type="button"
					className={styles.modeButton}
					data-active={(config?.mode ?? "auto") === "auto"}
					disabled={!config || action.pending}
					onClick={() => config && save({ ...config, mode: "auto" })}
				>
					Auto (nomme et met à jour)
				</button>
				<button
					type="button"
					className={styles.modeButton}
					data-active={config?.mode === "off"}
					disabled={!config || action.pending}
					onClick={() => config && save({ ...config, mode: "off" })}
				>
					Désactivé
				</button>
			</div>
			<p className={styles.help}>
				En mode Auto, un titre généré par le plugin est mis à jour quand le sujet change ; un titre renommé à la
				main n’est pas écrasé en silence.
			</p>

			<div className={styles.group}>
				<label className={styles.fieldLabel} htmlFor="global-title-model">
					Modèle de génération
				</label>
				<select
					id="global-title-model"
					className={styles.select}
					value={modelValue}
					disabled={!config || action.pending}
					onChange={(event) => {
						if (!config) return;
						const value = event.target.value;
						if (value === "") save({ ...config, modelProvider: "", modelId: "" });
						else if (value === "auto") save({ ...config, modelProvider: "", modelId: "auto" });
						else {
							const slash = value.indexOf("/");
							if (slash > 0) {
								save({ ...config, modelProvider: value.slice(0, slash), modelId: value.slice(slash + 1) });
							}
						}
					}}
				>
					<option value="">{DEFAULT_TITLE_MODEL.label} (par défaut)</option>
					<option value="auto">Auto (modèle le moins cher)</option>
					{!knownModel && modelValue !== "" && modelValue !== "auto" && (
						<option value={modelValue}>{modelValue}</option>
					)}
					{models.map((m) => (
						<option key={`${m.provider}/${m.model}`} value={`${m.provider}/${m.model}`}>
							{m.label}
						</option>
					))}
				</select>
				<div className={styles.status}>
					{models.length === 0
						? "Liste des modèles chargée à l’ouverture… "
						: `${models.length} modèles disponibles. `}
					<button
						type="button"
						className={styles.modeButton}
						style={{ padding: "2px 6px", fontSize: 11 }}
						onClick={loadModels}
					>
						Recharger
					</button>
				</div>
			</div>

			<div className={styles.group}>
				<label className={styles.fieldLabel} htmlFor="global-title-effort">
					Effort de raisonnement
				</label>
				<select
					id="global-title-effort"
					className={styles.select}
					value={config?.effort ?? "low"}
					disabled={!config || action.pending}
					onChange={(event) => {
						if (config) save({ ...config, effort: event.target.value as TitleEffort });
					}}
				>
					{EFFORT_OPTIONS.map((option) => (
						<option key={option.value} value={option.value}>
							{option.label}
						</option>
					))}
				</select>
			</div>

			<div className={styles.group}>
				<label className={styles.fieldLabel} htmlFor="global-title-maxlength">
					Longueur maximale du titre (caractères)
				</label>
				{config && (
					<input
						key={config.maxLength}
						id="global-title-maxlength"
						className={styles.numberInput}
						type="number"
						min={10}
						max={200}
						step={1}
						defaultValue={config.maxLength}
						disabled={action.pending}
						onBlur={(event) => {
							const value = Number(event.target.value);
							if (Number.isInteger(value) && value >= 10 && value <= 200) {
								if (value !== config.maxLength) save({ ...config, maxLength: value });
							} else {
								event.target.value = String(config.maxLength);
							}
						}}
						onKeyDown={(event) => {
							if (event.key === "Enter") (event.target as HTMLInputElement).blur();
						}}
					/>
				)}
				<p className={styles.help}>
					Entre 10 et 200 caractères (défaut : {DEFAULT_MAX_TITLE_LENGTH}). Enregistré quand le champ perd le
					focus.
				</p>
			</div>

			<output className={styles.status}>
				{action.pending ? "Enregistrement…" : savedNote ? "Réglages enregistrés." : ""}
			</output>
			{action.error && <p className={styles.error}>{action.error}</p>}
		</div>
	);
}
