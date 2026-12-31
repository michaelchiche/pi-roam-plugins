import { Button } from "@earendil-works/elanor-react";
import { type Context, defineFacet, type SessionId, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey, ThinkingLevel } from "@earendil-works/pi-roam/v1/harness";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import {
	BoltIcon,
	ChevronRightIcon,
	Popover,
	useAction,
	useHeld,
	useHost,
	useMessages,
	usePopup,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type ModelPickerProps, shownChoice, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useContext, useId, useState } from "react";
import s from "./astra.module.css";
import { contextChoice, LONG, SHORT, sameDestination, sharedMethod, switchTo, type WindowChoice } from "./context.ts";
import { messages } from "./messages.ts";
import {
	astra,
	CheckWindow,
	Controls,
	defaults,
	effortOverride,
	MODEL,
	type Options,
	type State,
	sameOptions,
} from "./own.ts";
import { isolateOpenAiRows, LongSetup } from "./setup.tsx";
import { installStart, type Selection, Start, useRemember } from "./start.tsx";

export default defineFacet((host, self) => {
	installStart(host, selection);
	isolateOpenAiRows(host);
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "footer", part: astra.id("picker"), component: Picker });
});
type Params = { session: SessionId; conversation: ConversationKey };
function Picker({ where }: ComposerButtonProps) {
	const { session, conversation } = where;
	const start = useContext(Start);
	if (!session || !conversation)
		return start ? (
			<ButtonView
				key={`${where.workspace}/${start.provider}`}
				{...start}
				workspace={where.workspace}
				locked={false}
				starting={true}
			/>
		) : null;
	return <Choice session={session} conversation={conversation} />;
}
function Choice(params: Params) {
	const hold = useHeld(ConversationChoice, params, ["model", "archived"] as const);
	const models = useSessionModels(params.session, "own");
	if (hold.kind !== "ready" || hold.held.data.archived || models.kind !== "ready") return null;
	const selected = selection({ value: hold.held.data.model, models: models.rows });
	return selected ? (
		<PickerButton key={`${params.session}/${params.conversation}`} params={params} {...selected} />
	) : null;
}
function selection({ value, models, onChange }: ModelPickerProps): Selection | undefined {
	if (!models || !value) return;
	const window = contextChoice(models, value);
	if (window) return { ...window, level: shownChoice(models, value).thinking, onChange };
}
function effortLabel(level: ThinkingLevel) {
	return level === "xhigh" ? "Extra High" : level.charAt(0).toUpperCase() + level.slice(1);
}
function PickerButton({ params, ...model }: { params: Params } & Selection) {
	const { provider } = model;
	const host = useHost();
	const agent = useSessionAgent(params.session, []);
	const configure = agent.kind === "ready" ? agent.held.can.configure : undefined;
	const hold = useHeld(Controls, params, ["current"] as const);
	const access = hold.kind === "ready" ? hold.held.can.configure : undefined;
	const action = useAction(access);
	const remember = useRemember();

	if (hold.kind !== "ready") return null;
	const current = hold.held.data.current;
	const options = current.provider === provider ? current.options : defaults;
	async function save(next: State, verify: (ctx: Context) => Promise<boolean>) {
		if (!access || action.pending) return "failed" as const;
		const result = await action.run(async (ctx) => {
			const moving = next.provider !== provider;
			if (moving) {
				const target = switchTo(model, next.provider);
				const tokens = model.alternative?.tokens;
				if (!configure || !target || !tokens) return "changed" as const;
				const checked = await host.root(async (root) => {
					const guard = await root.get(CheckWindow, params);
					const outcome = await guard.check?.({ provider, revision: next.revision, tokens }, root);
					if (outcome !== "ok") return outcome ?? "changed";
					const current = (await root.get(ConversationChoice, params)).model.value;
					return current?.provider === provider && current.model === MODEL && current.thinking === target.thinking
						? ("ok" as const)
						: ("changed" as const);
				}, ctx);
				if (checked !== "ok") return checked;
				// The worker may have had to load a large history. Re-check the approved login method.
				if (!(await verify(ctx))) return "changed" as const;
				// Use Pi's own conversation setter: the worker, compactor and native meter all see this provider.
				await configure.setModel({ conversation: params.conversation, model: target }, ctx);
			}
			try {
				if ((await access.save(next, ctx)) !== "ok") return moving ? ("switched" as const) : ("changed" as const);
			} catch {
				return moving ? ("switched" as const) : ("failed" as const);
			}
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
			workspace={params.session}
			canSwitch={!!configure}
			current={{ ...current, provider, options }}
			locked={!access}
			pending={action.pending}
			save={save}
		/>
	);
}
function ButtonView({ current, save, ...model }: SettingsProps) {
	const popup = usePopup();
	const sheet = useSheet();
	const { t } = useMessages(messages);
	const { options } = current;
	// Only the saved, provider-matched profile owns the footer. Never use the popup draft here.
	const override = effortOverride(options.mode);
	const parts: string[] = [];
	if (options.speed === "fast") parts.push(t("fast"));
	if (override) parts.push(t("ultraLabel", effortLabel(override)));
	else if (options.mode !== "normal") parts.push(t(options.mode));
	if (model.tokens === LONG) {
		if (!parts.length) parts.push("Astra");
		parts.push(t("size", LONG));
	}
	const label = parts.join(" · ");
	return (
		<>
			<Popover.Root popup={popup}>
				<Popover.Trigger
					data-astra=""
					className={s.trigger}
					data-astra-override={override}
					aria-label={`${t("controls")} · ${label || t("standard")} · ${t("window", model.tokens)}`}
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
									setup={() => {
										popup.onOpenChange(false);
										sheet.open("long");
									}}
									save={async (next, verify) => {
										const error = await save(next, verify);
										if (!error) popup.onOpenChange(false);
										return error;
									}}
								/>
							)}
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
			{sheet.isOpen("long") && <LongSetup window={model} workspace={model.workspace} close={sheet.close} />}
		</>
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

type SaveError = "failed" | "changed" | "notRemembered" | "switched" | "tooLong";
type SettingsProps = Selection & {
	workspace: WorkspaceId;
	canSwitch?: boolean;
	starting?: boolean;
	current: State;
	locked: boolean;
	pending: boolean;
	save: (next: State, verify: (ctx: Context) => Promise<boolean>) => Promise<SaveError | undefined>;
};
function Settings({
	current,
	locked,
	pending,
	save,
	starting = false,
	setup,
	canSwitch,
	...model
}: SettingsProps & { setup: () => void }) {
	const { tokens, level, alternative } = model;
	const host = useHost();
	const { t } = useMessages(messages);
	const [opened] = useState(current);
	const [source] = useState(model);
	const [draft, set] = useState(opened);
	const [expanded, expand] = useState(false);
	const formatId = useId();
	const [problem, report] = useState<SaveError>();
	const moving = draft.provider !== opened.provider;
	// Never equate two connection names with one account, or cross from ChatGPT to API billing.
	const kind = builtInKindOf(model.type)!;
	const from = useHeld(
		kind.contract,
		alternative ? { workspace: model.workspace, thing: model.provider } : undefined,
		["info"],
	);
	const to = useHeld(
		kind.contract,
		alternative ? { workspace: model.workspace, thing: alternative.provider } : undefined,
		["info"],
	);
	const checking = from.kind === "loading" || to.kind === "loading";
	const method =
		from.kind === "ready" && to.kind === "ready" ? sharedMethod(from.held.data.info, to.held.data.info) : undefined;
	const [approved, approve] = useState<typeof method>();
	const verify = (ctx: Context) =>
		host.root(async (root) => {
			if (!alternative || !approved) return false;
			const workspace = model.workspace;
			const [left, right] = await Promise.all([
				root.get(kind.contract, { workspace, thing: model.provider }),
				root.get(kind.contract, { workspace, thing: alternative.provider }),
			]);
			return sharedMethod(left.info.value, right.info.value) === approved;
		}, ctx);
	const stale =
		(moving && approved !== method) ||
		!sameDestination(source, model) ||
		!sameDestination(source.alternative, alternative) ||
		current.revision !== opened.revision ||
		(starting && !sameOptions(current.options, opened.options));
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
				<span>{alternative ? (moving ? alternative.name : model.name) : t("window", tokens)}</span>
			</div>
			<div className={s.body}>
				{(tokens === SHORT || tokens === LONG) && (
					<ContextRow
						window={model}
						method={method}
						selected={draft.provider}
						starting={starting}
						locked={locked}
						disabled={disabled || !(canSwitch ?? !!model.onChange) || (!!alternative && !method)}
						dirty={!sameOptions(options, opened.options)}
						setup={setup}
						select={(provider) => {
							report(undefined);
							approve(method);
							set({ ...draft, provider });
						}}
					/>
				)}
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
				{alternative && !method && !checking && <p role="alert">{t("mismatch")}</p>}
				{!pending && (problem || stale) ? <p role="alert">{t(problem ?? "changed")}</p> : null}
				{!locked && (
					<div className={s.actions}>
						<Button
							type="button"
							data-astra-reset=""
							hierarchy="tertiary"
							disabled={disabled}
							onClick={() => {
								report(undefined);
								set({ ...opened, options: defaults });
							}}
						>
							{t("reset")}
						</Button>
						<Button
							type="button"
							data-astra-apply=""
							disabled={disabled || (moving && (!method || !(canSwitch ?? !!model.onChange)))}
							onClick={async () => report(await save(draft, verify))}
						>
							{moving && alternative ? t("applyWindow", alternative.tokens) : t("apply")}
						</Button>
					</div>
				)}
			</div>
		</div>
	);
}

function ContextRow({
	window,
	method,
	selected,
	disabled,
	locked,
	starting,
	dirty,
	setup,
	select,
}: {
	window: WindowChoice;
	method: "oauth" | "api_key" | undefined;
	selected: string;
	disabled: boolean;
	locked: boolean;
	starting: boolean;
	dirty: boolean;
	setup: () => void;
	select: (provider: string) => void;
}) {
	const { t } = useMessages(messages);
	const id = useId();
	const { alternative, tokens } = window;
	if (!alternative) {
		if (locked) return null;
		if (window.ambiguous) return <p className={s.context}>{t("ambiguous")}</p>;
		if (tokens !== SHORT) return null;
		return (
			<div className={s.context}>
				<div className={s.group}>
					<strong>{t("longContext")}</strong>
					<Button
						type="button"
						data-astra-setup=""
						hierarchy="secondary"
						density="compact"
						disabled={disabled || dirty}
						onClick={setup}
					>
						{t("setup")}
					</Button>
				</div>
				{dirty && <p>{t("applyFirst")}</p>}
			</div>
		);
	}
	const moving = selected !== window.provider;
	const target = moving ? alternative : window;
	return (
		<div className={s.context}>
			<div className={s.group} data-setting="context">
				<strong id={id}>{t("context")}</strong>
				<div className={s.segments} role="radiogroup" aria-labelledby={id}>
					{(tokens === SHORT ? [window, alternative] : [alternative, window]).map((dest) => (
						<label key={dest.provider}>
							<input
								type="radio"
								name={id}
								value={dest.tokens}
								checked={dest.provider === selected}
								disabled={disabled}
								data-astra-field="context"
								aria-label={`${t("window", dest.tokens)} · ${dest.name}`}
								onMouseDown={(event) => event.stopPropagation()}
								onChange={() => select(dest.provider)}
							/>
							<span>{t("size", dest.tokens)}</span>
						</label>
					))}
				</div>
			</div>
			<p aria-live="polite" data-astra-context-note="">
				{moving && <strong>{t(starting ? "useLogin" : "shareHistory", target.name)} </strong>}
				{t(
					target.tokens === LONG
						? method === "api_key"
							? "apiHint"
							: "longHint"
						: moving && !starting
							? "shortenHint"
							: "shortHint",
				)}
			</p>
		</div>
	);
}
