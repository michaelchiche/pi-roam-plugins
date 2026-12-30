import { Button } from "@earendil-works/elanor-react";
import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import type { ConversationKey, ThinkingLevel } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import {
	BoltIcon,
	ChevronRightIcon,
	Popover,
	useAction,
	useHeld,
	useMessages,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { type ModelPickerProps, shownChoice, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useContext, useId, useState } from "react";
import s from "./astra.module.css";
import { messages } from "./messages.ts";
import { astra, Controls, defaults, effortOverride, MODEL, type Options, type State, sameOptions } from "./own.ts";
import { installStart, Start, useRemember } from "./start.tsx";

export default defineFacet((host, self) => {
	installStart(host, selection);
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "footer", part: astra.id("picker"), component: Picker });
});
type Params = { session: SessionId; conversation: ConversationKey };
function Picker({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	const start = useContext(Start);
	if (!session || !conversation)
		return start ? (
			<ButtonView key={`${where.workspace}/${start.provider}`} {...start} locked={false} starting={true} />
		) : null;
	return <Choice session={session} conversation={conversation} />;
}
function Choice(params: Params) {
	const hold = useHeld(ConversationChoice, params, ["model", "archived"] as const);
	const models = useSessionModels(params.session, "own");
	if (hold.kind !== "ready" || hold.held.data.archived || models.kind !== "ready") return null;
	const selected = selection({ value: hold.held.data.model, models: models.rows });
	return selected ? (
		<PickerButton
			key={`${params.session}/${params.conversation}/${selected.provider}`}
			params={params}
			{...selected}
		/>
	) : null;
}
function selection({ value: model, models }: ModelPickerProps) {
	if (!models || model?.model !== MODEL) return;
	const row = models.find((entry) => entry.provider === model.provider);
	if (!row || !["OpenAI", "OpenAI Codex"].includes(row.providerName)) return;
	const offered = row.models.find((entry) => entry.model === MODEL);
	if (offered)
		return { provider: row.provider, tokens: offered.contextWindow, level: shownChoice(models, model).thinking };
}
function effortLabel(level: ThinkingLevel) {
	return level === "xhigh" ? "Extra High" : level.charAt(0).toUpperCase() + level.slice(1);
}
type ModelSettings = { tokens: number; level: ThinkingLevel };
function PickerButton({ params, provider, ...model }: { params: Params; provider: string } & ModelSettings) {
	const hold = useHeld(Controls, params, ["current"] as const);
	const access = hold.kind === "ready" ? hold.held.can.configure : undefined;
	const action = useAction(access);
	const remember = useRemember();

	if (hold.kind !== "ready") return null;
	const current = hold.held.data.current;
	const options = current.provider === provider ? current.options : defaults;
	async function save(next: State) {
		if (!access || action.pending) return "failed" as const;
		const result = await action.run(async (ctx) => {
			if ((await access.save(next, ctx)) !== "ok") return "changed" as const;
			try {
				await remember(next, ctx);
			} catch {
				return "notRemembered" as const;
			}
			return undefined;
		});
		return result.kind === "done" ? result.value : ("failed" as const);
	}
	return (
		<ButtonView
			{...model}
			current={{ ...current, provider, options }}
			locked={!access}
			pending={action.pending}
			save={save}
		/>
	);
}
function ButtonView({ current, save, ...model }: SettingsProps) {
	const popup = usePopup();
	const { t } = useMessages(messages);
	const { options } = current;
	// Only the saved, provider-matched profile owns the footer. Never use the popup draft here.
	const override = effortOverride(options.mode);
	const parts: string[] = [];
	if (options.speed === "fast") parts.push(t("fast"));
	if (override) parts.push(t("ultraLabel", effortLabel(override)));
	else if (options.mode !== "normal") parts.push(t(options.mode));
	const label = parts.join(" · ");
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				data-astra=""
				className={s.trigger}
				data-astra-override={override}
				aria-label={`${t("controls")} · ${label || t("standard")}`}
				render={<Button hierarchy="tertiary" density="compact" />}
			>
				<BoltIcon aria-hidden="true" />
				<span>{label || "Astra"}</span>
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner side="top">
					<Popover.Popup data-astra-popup="" className={s.popup} aria-label={t("controls")}>
						{popup.open && (
							<Settings
								current={current}
								{...model}
								save={async (next) => {
									const error = await save(next);
									if (!error) popup.onOpenChange(false);
									return error;
								}}
							/>
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
const choices = {
	speed: ["standard", "fast"],
	mode: ["normal", "ultra", "persistent"],
	detail: ["default", "low", "medium", "high"],
	summary: ["default", "auto", "concise", "detailed", "none"],
} as const satisfies { [K in keyof Options]: readonly Options[K][] };

// A native radio group keeps arrow navigation, tab order and screen-reader state in sync.
function Segments({
	field,
	options,
	disabled,
	change,
}: {
	field: "speed" | "mode";
	options: Options;
	disabled: boolean;
	change: (patch: Partial<Options>) => void;
}) {
	const { t } = useMessages(messages);
	const id = useId();
	return (
		<div className={s.group} data-setting={field}>
			<strong id={id}>{t(field)}</strong>
			<div className={s.segments} role="radiogroup" aria-labelledby={id}>
				{choices[field].map((value) => (
					<label key={value}>
						<input
							type="radio"
							name={id}
							data-astra-field={field}
							disabled={disabled}
							checked={value === options[field]}
							value={value}
							onMouseDown={(event) => event.stopPropagation()}
							onChange={() => change({ [field]: value })}
						/>
						<span>
							{value === "fast" && <BoltIcon aria-hidden="true" />}
							{t(value)}
						</span>
					</label>
				))}
			</div>
		</div>
	);
}

type SaveError = "failed" | "changed" | "notRemembered";
type SettingsProps = ModelSettings & {
	starting?: boolean;
	current: State;
	locked: boolean;
	pending: boolean;
	save: (next: State) => Promise<SaveError | undefined>;
};
function Settings({ current, tokens, level, locked, pending, save, starting = false }: SettingsProps) {
	const { t } = useMessages(messages);
	const [opened] = useState(current);
	const [draft, set] = useState(opened);
	const [expanded, expand] = useState(false);
	const formatId = useId();
	const [problem, report] = useState<SaveError>();
	const stale = current.revision !== opened.revision || (starting && !sameOptions(current.options, opened.options));
	const disabled = locked || pending || stale;
	const { options } = draft;
	const override = effortOverride(options.mode);
	const effort =
		override && override !== level
			? t("override", effortLabel(override), effortLabel(level))
			: t("effort", effortLabel(level));
	const modeHelp = {
		normal: effortOverride(current.options.mode) ? "restoreHint" : "normalHint",
		ultra: "parallel",
		persistent: "ongoing",
	} as const;
	function change(patch: Partial<Options>) {
		set((previous) => ({ ...previous, options: { ...previous.options, ...patch } }));
	}
	return (
		<div className={s.panel} data-astra-options="">
			<div className={s.header}>
				<strong>{t("title")}</strong>
				<span>{t("window", tokens)}</span>
			</div>
			<div className={s.body}>
				<Segments field="speed" options={options} disabled={disabled} change={change} />
				<p aria-live="polite">{t(options.speed === "fast" ? "priority" : "standardHint")}</p>
				<Segments field="mode" options={options} disabled={disabled} change={change} />
				<p data-astra-effort="" aria-live="polite">
					<strong>{effort}</strong> {t(modeHelp[options.mode])}
				</p>
				<div className={s.format}>
					<button
						type="button"
						data-astra-format=""
						className={s.toggle}
						aria-expanded={expanded}
						aria-controls={formatId}
						onClick={() => expand(!expanded)}
					>
						<span>
							<strong>{t("format")}</strong>
							{!expanded && (
								<span className={s.description}>{t("preview", options.detail, options.summary)}</span>
							)}
						</span>
						<ChevronRightIcon aria-hidden="true" />
					</button>
					<div hidden={!expanded} id={formatId}>
						{(["detail", "summary"] as const).map((field) => (
							<label key={field} className={s.row}>
								{t(field)}
								<select
									data-astra-field={field}
									// React bubbles through the portal to the composer’s keepFocus, which otherwise
									// cancels the native select popup. Keep the browser’s default mouse action.
									onMouseDown={(event) => event.stopPropagation()}
									disabled={disabled}
									value={options[field]}
									onChange={(event) => change({ [field]: event.target.value })}
								>
									{choices[field].map((value) => (
										<option key={value} value={value}>
											{t(value)}
										</option>
									))}
								</select>
							</label>
						))}
					</div>
				</div>
			</div>
			<div className={s.footer}>
				<p>{t(locked ? "locked" : starting ? "startInfo" : "info")}</p>
				{!pending && (problem || stale) ? <p role="alert">{t(problem ?? "changed")}</p> : null}
				{!locked && (
					<div className={s.actions}>
						<Button
							type="button"
							data-astra-reset=""
							hierarchy="tertiary"
							disabled={disabled}
							onClick={() => change(defaults)}
						>
							{t("reset")}
						</Button>
						<Button
							type="button"
							data-astra-apply=""
							disabled={disabled}
							onClick={async () => report(await save(draft))}
						>
							{t("apply")}
						</Button>
					</div>
				)}
			</div>
		</div>
	);
}
