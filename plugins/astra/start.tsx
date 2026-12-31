import {
	type Context,
	contribute,
	type FacetHost,
	type PiRoamPrincipal,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import type { ThinkingLevel } from "@earendil-works/pi-roam/v1/harness";
import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { ConversationChoice, ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import {
	Components,
	componentOf,
	plugin,
	slotOf,
	useAction,
	useHeld,
	useHost,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, type ModelPickerProps } from "@earendil-works/pi-roam/v1/web/providers";
import { Composer, type ComposerProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ComponentType, createContext, isValidElement } from "react";
import { switchTo, type WindowChoice } from "./context.ts";
import { messages } from "./messages.ts";
import { astra, Controls, isDefault, MODEL, type State } from "./own.ts";
import { forNewChat, Profiles, remember } from "./profiles.ts";

const mine = { key: Profiles.name };
// Read at write time, after any conversation save. Opening a chat or receiving
// another person's change to its shared profile must never update this preference.
export function useRemember() {
	const host = useHost();
	return (next: State, ctx: Context) =>
		host.root(async (root) => {
			const pref = await root.get(MyPreferences, mine);
			const profiles = readPreferenceValue(Profiles, pref.current.value);
			await pref.set({ version: Profiles.version, value: remember(profiles, next) }, root);
		}, ctx);
}

// A footer part receives only the workspace before creation. Give it the same
// provider-specific profile the native send will commit for the first message.
export type Selection = WindowChoice & { level: ThinkingLevel; onChange?: ModelPickerProps["onChange"] };
type StartProfile = Selection & {
	current: State;
	pending: boolean;
	save: (next: State, verify: (ctx: Context) => Promise<boolean>) => Promise<"failed" | "changed" | undefined>;
};
export const Start = createContext<StartProfile | undefined>(undefined);

// Only the handover status crosses screens. No settings, message or attachments are stored here.
const Opening = plugin(astra.name).pageSlot<"pending" | "failed" | undefined>("opening", { initial: undefined });

export function installStart(
	host: FacetHost<PiRoamPrincipal>,
	selection: (picker: ModelPickerProps) => Selection | undefined,
) {
	contribute(host, astra.id("start"), (self) => {
		const components = self.registry(Components);
		const wrapper = self.writable<ReturnType<typeof componentOf>[]>([]);
		self.contribute(Components, wrapper);
		// Capture the shipped implementation before publishing the decorator. Never replace
		// another plugin's override or embed a fork of the editor and its upload machinery.
		self.onLive(async () => {
			const entry = components.value.get(Composer.name)?.value;
			if (!entry || entry.replaces) return;
			const Native = entry.component as ComponentType<ComposerProps>;
			function WithStart(props: ComposerProps) {
				const { footer, where, draft } = props;
				const [opening, clear] = usePageSlot(Opening, where.session);
				const { t } = useMessages(messages);
				// Until handover Pi's own send queue cannot see the first message. Keep
				// a quick follow-up from overtaking it, even with a slow worker.
				if (where.session && where.conversation === ROOT_MAIN && opening) {
					if (opening === "pending") return <output>{t("startPending")}</output>;
					return <Native {...props} notice={{ text: t("startFailed"), onClose: () => clear(undefined) }} />;
				}
				if (
					where.session ||
					!draft.startsWith("start/") ||
					!isValidElement<ModelPickerProps>(footer) ||
					typeof footer.type === "string" ||
					footer.type.name !== ModelPicker.name
				)
					return <Native {...props} />;
				return (
					<NewChat native={Native} props={props} model={selection(footer.props)} loading={!footer.props.models} />
				);
			}
			wrapper.set([componentOf(Composer, WithStart, { replaces: true })]);
		});
	});
}
function NewChat({
	native: Native,
	props,
	model,
	loading,
}: {
	native: ComponentType<ComposerProps>;
	props: ComposerProps;
	model: Selection | undefined;
	loading: boolean;
}) {
	const host = useHost();
	const { t } = useMessages(messages);
	const pref = useHeld(MyPreferences, model ? mine : undefined, ["current"]);
	const action = useAction();
	const save = useRemember();
	const current =
		model && pref.kind === "ready"
			? forNewChat(readPreferenceValue(Profiles, pref.held.data.current), model.provider)
			: undefined;
	const start = model &&
		current && {
			...model,
			current,
			pending: action.pending,
			save: async (next: State, verify: (ctx: Context) => Promise<boolean>) => {
				const move = next.provider !== model.provider;
				const target = move ? switchTo(model, next.provider) : undefined;
				if (move && (!target || !model.onChange)) return "changed" as const;
				const result = await action.run(async (ctx) => {
					if (move && !(await verify(ctx))) return "changed" as const;
					await save(next, ctx);
					// Update the very picker that creates the session. No global default is written.
					if (target) model.onChange?.(target);
				});
				return result.kind === "done" ? result.value : ("failed" as const);
			},
		};
	const send: ComposerProps["send"] = async (parts, how, ctx, over) => {
		if (!over || (!model && !loading)) return props.send(parts, how, ctx, over);
		if (action.pending) throw new Error(t("saving"));
		if (current && isDefault(current.options)) return props.send(parts, how, ctx, over);
		// The host creates the session and opens it. Defer the real handover (including
		// attachments) until the worker has committed this exact session's settings.
		let created: SessionId | undefined;
		try {
			await props.send(parts, how, ctx, (session) => {
				created = session;
				slotOf(host, Opening, session).set("pending");
			});
			const session = created;
			if (!session) throw new Error(t("startFailed"));
			const ok = await host.root(async (root) => {
				const target = { session, conversation: ROOT_MAIN };
				let profile = current;
				// A quick Enter can precede both the picker and the preference. Coding
				// waits for its model; consult the actual choice before handing over.
				if (!profile) {
					const choice = (await root.get(ConversationChoice, target)).model.value;
					if (choice?.model !== MODEL) return true;
					const pref = await root.get(MyPreferences, mine);
					profile = forNewChat(readPreferenceValue(Profiles, pref.current.value), choice.provider);
					if (isDefault(profile.options)) return true;
				}
				const control = await root.get(Controls, target);
				return (await control.save?.(profile, root)) === "ok";
			}, ctx);
			if (!ok) throw new Error("Astra save refused");
			over(session);
			slotOf(host, Opening, session).set(undefined);
		} catch (error) {
			if (!created) throw error;
			// Reject before handover: Pi restores the original draft and files. Its own
			// notice lives on the start screen, so also inform the newly opened chat.
			slotOf(host, Opening, created).set("failed");
			throw new Error(t("startFailed"));
		}
	};
	return (
		<Start.Provider value={start}>
			<Native {...props} send={send} />
		</Start.Provider>
	);
}
