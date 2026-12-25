import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { Sentence, slot, useAction, useHeld, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useMemo, useState } from "react";
import {
	DEFAULT_MAX_TITLE_LENGTH,
	DEFAULT_TITLE_MODEL,
	GlobalTitleSettings,
	type TitleConfig,
	type TitleEffort,
} from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./settings.module.css";

const PARAMS = {} as const;
const READS = ["config"] as const;

const EFFORT_OPTIONS: readonly TitleEffort[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

export function GlobalTitleSettingsSection() {
	const { t } = useMessages(messages);
	const hold = useHeld(GlobalTitleSettings, PARAMS, READS);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const config = held?.data.config;
	const [savedNote, setSavedNote] = useState(false);
	const [modelLoad, setModelLoad] = useState(0);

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

	return (
		<div className={styles.section} data-testid="global-title-settings">
			<p className={styles.intro}>
				<Sentence
					text={t("intro", slot(0), slot(1))}
					slots={[<strong key="global">Global</strong>, <strong key="command">{t("railRename")}</strong>]}
				/>
			</p>

			<div className={styles.fieldLabel}>{t("background")}</div>
			<div className={styles.modes}>
				<button
					type="button"
					className={styles.modeButton}
					aria-pressed={(config?.mode ?? "auto") === "auto"}
					disabled={!config || action.pending}
					onClick={() => config && save({ ...config, mode: "auto" })}
				>
					{t("auto")}
				</button>
				<button
					type="button"
					className={styles.modeButton}
					aria-pressed={config?.mode === "off"}
					disabled={!config || action.pending}
					onClick={() => config && save({ ...config, mode: "off" })}
				>
					{t("off")}
				</button>
			</div>
			<p className={styles.help}>{t("autoHelp")}</p>

			<ModelField
				key={modelLoad}
				config={config}
				save={save}
				pending={action.pending}
				reload={() => setModelLoad((value) => value + 1)}
			/>
			<div className={styles.group}>
				<label className={styles.fieldLabel} htmlFor="global-title-effort">
					{t("effort")}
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
						<option key={option} value={option}>
							{t(option === "off" ? "effortOff" : option)}
						</option>
					))}
				</select>
			</div>

			<div className={styles.group}>
				<label className={styles.fieldLabel} htmlFor="global-title-maxlength">
					{t("maxLength")}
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
				<p className={styles.help}>{t("lengthHelp", DEFAULT_MAX_TITLE_LENGTH)}</p>
			</div>

			<output className={styles.status}>{action.pending ? t("saving") : savedNote ? t("saved") : ""}</output>
			{hold.kind === "unavailable" && (
				<p role="alert" className={styles.error}>
					{hold.why ?? t("settingsDenied")}
				</p>
			)}
			{hold.kind === "failed" && (
				<p role="alert" className={styles.error}>
					{hold.error}
				</p>
			)}
			{action.error && (
				<p role="alert" className={styles.error}>
					{action.error}
				</p>
			)}
		</div>
	);
}

/** The SDK's live picker reads the caller's offers. SessionModels.list is worker-only. */
function ModelField({
	config,
	pending,
	save,
	reload,
}: {
	config: TitleConfig | undefined;
	pending: boolean;
	save: (next: TitleConfig) => void;
	reload: () => void;
}) {
	const { t } = useMessages(messages);
	const root = useWorkspace(PI_WORKSPACE, ["info"]);
	const offered = useSessionModels(root.kind === "ready" ? root.held.data.info.workspace : undefined, "new");
	const models = useMemo(
		() =>
			root.kind === "ready" && offered.kind === "ready"
				? offered.rows
						.flatMap((row) =>
							row.models.map((m) => ({
								provider: row.provider,
								model: m.model,
								label: `${m.name || m.model} — ${row.name}`,
							})),
						)
						.sort((a, b) => a.label.localeCompare(b.label))
				: undefined,
		[offered, root.kind],
	);
	const error =
		root.kind === "failed"
			? root.error
			: root.kind === "unavailable"
				? (root.why ?? t("listDenied"))
				: offered.kind === "failed"
					? offered.error
					: offered.kind === "unavailable"
						? offered.why
						: undefined;
	const modelValue = !config
		? ""
		: config.modelId === "auto"
			? "auto"
			: config.modelProvider && config.modelId
				? `${config.modelProvider}/${config.modelId}`
				: "";
	const knownModel = models?.some((m) => `${m.provider}/${m.model}` === modelValue);

	return (
		<div className={styles.group}>
			<label className={styles.fieldLabel} htmlFor="global-title-model">
				{t("model")}
			</label>
			<select
				id="global-title-model"
				className={styles.select}
				value={modelValue}
				disabled={!config || pending}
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
				<option value="">{t("defaultModel", DEFAULT_TITLE_MODEL.label)}</option>
				<option value="auto">{t("autoModel")}</option>
				{!knownModel && modelValue !== "" && modelValue !== "auto" && (
					<option value={modelValue}>{modelValue}</option>
				)}
				{models?.map((m) => (
					<option key={`${m.provider}/${m.model}`} value={`${m.provider}/${m.model}`}>
						{m.label}
					</option>
				))}
			</select>
			<div className={styles.status}>
				{error ? (
					<span className={styles.error} role="alert">
						{error}
					</span>
				) : models ? (
					t("modelCount", models.length)
				) : (
					t("loadingModels")
				)}{" "}
				<button
					type="button"
					className={styles.modeButton}
					style={{ padding: "2px 6px", fontSize: 11 }}
					onClick={reload}
				>
					{t("reload")}
				</button>
			</div>
		</div>
	);
}
