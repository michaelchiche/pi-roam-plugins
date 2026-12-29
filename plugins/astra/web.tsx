import { Button } from "@earendil-works/elanor-react";
import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { BoltIcon, Popover, useAction, useHeld, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import s from "./astra.module.css";
import { messages } from "./messages.ts";
import { astra, Controls, defaults, MODEL, type Options, type State } from "./own.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "footer", part: astra.id("picker"), component: Picker });
});
type Params = { session: SessionId; conversation: ConversationKey };
function Picker({ where: { session, conversation } }: ComposerButtonProps) {
	if (!session || !conversation) return null;
	return <Choice session={session} conversation={conversation} />;
}
function Choice(params: Params) {
	const hold = useHeld(ConversationChoice, params, ["model", "archived"] as const);
	const models = useSessionModels(params.session, "own");
	if (hold.kind !== "ready" || hold.held.data.archived || models.kind !== "ready") return null;
	const model = hold.held.data.model;
	if (model?.model !== MODEL) return null;
	const row = models.rows.find((entry) => entry.provider === model.provider);
	if (!row || !["OpenAI", "OpenAI Codex"].includes(row.providerName)) return null;
	const offered = row.models.find((entry) => entry.model === MODEL);
	if (!offered) return null;
	return (
		<PickerButton
			key={`${params.session}/${params.conversation}/${row.provider}`}
			params={params}
			provider={row.provider}
			tokens={offered.contextWindow}
		/>
	);
}
function PickerButton({ params, provider, tokens }: { params: Params; provider: string; tokens: number }) {
	const hold = useHeld(Controls, params, ["current"] as const);
	const access = hold.kind === "ready" ? hold.held.can.configure : undefined;
	const action = useAction(access);
	const popup = usePopup();
	const { t } = useMessages(messages);
	if (hold.kind !== "ready") return null;
	const current = hold.held.data.current;
	const options = current.provider === provider ? current.options : defaults;
	const label = [options.speed === "fast" ? t("fast") : "", options.mode !== "normal" ? t(options.mode) : ""]
		.filter(Boolean)
		.join(" · ");
	async function save(next: State) {
		if (!access || action.pending) return "failed" as const;
		const result = await action.run((ctx) => access.save(next, ctx));
		if (result.kind !== "done") return "failed" as const;
		if (result.value !== "ok") return "changed" as const;
		popup.onOpenChange(false);
		return undefined;
	}
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				data-astra=""
				aria-label={`${t("controls")} · ${label || t("standard")}`}
				render={<Button hierarchy="tertiary" />}
			>
				<BoltIcon />
				{label || "Astra"}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner side="top">
					<Popover.Popup data-astra-popup="" className={s.popup} aria-label={t("controls")}>
						{popup.open && (
							<Settings
								current={{ ...current, provider, options }}
								tokens={tokens}
								locked={!access}
								pending={action.pending}
								save={save}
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
function Settings({
	current,
	tokens,
	locked,
	pending,
	save,
}: {
	current: State;
	tokens: number;
	locked: boolean;
	pending: boolean;
	save: (next: State) => Promise<"failed" | "changed" | undefined>;
}) {
	const { t } = useMessages(messages);
	const [draft, set] = useState(current);
	const [problem, report] = useState<"failed" | "changed">();
	const stale = current.revision !== draft.revision;
	const disabled = locked || pending || stale;
	const { options } = draft;
	return (
		<div data-astra-options="" className={s.panel}>
			<strong>{t("title")}</strong>
			<p>{t("window", tokens)}</p>
			{(["speed", "mode", "detail", "summary"] as const).map((field) => (
				<label key={field} className={s.row}>
					{t(field)}
					<select
						data-astra-field={field}
						// React bubbles through the portal to the composer’s keepFocus, which otherwise
						// cancels the native select popup. Keep the browser’s default mouse action.
						onMouseDown={(event) => event.stopPropagation()}
						value={options[field]}
						disabled={disabled}
						onChange={(event) => set({ ...draft, options: { ...options, [field]: event.target.value } })}
					>
						{choices[field].map((value) => (
							<option key={value} value={value}>
								{t(value)}
							</option>
						))}
					</select>
				</label>
			))}
			<div className={s.notes} aria-live="polite">
				{options.speed === "fast" && <p>{t("priority")}</p>}
				{options.mode === "ultra" && <p>{t("parallel")}</p>}
				{options.mode === "persistent" && <p>{t("ongoing")}</p>}
				<p>{t(locked ? "locked" : "info")}</p>
			</div>
			{problem || stale ? <p role="alert">{t(problem ?? "changed")}</p> : null}
			{!locked && (
				<div className={s.actions}>
					<Button
						type="button"
						data-astra-reset=""
						hierarchy="tertiary"
						disabled={disabled}
						onClick={() => set({ ...draft, options: defaults })}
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
	);
}
