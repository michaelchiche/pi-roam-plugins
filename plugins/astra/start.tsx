import { contribute, type FacetHost, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ThinkingLevel } from "@earendil-works/pi-roam/v1/harness";
import { ROOT_MAIN } from "@earendil-works/pi-roam/v1/sessions";
import {
	Components,
	componentOf,
	plugin,
	slotOf,
	useHost,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, type ModelPickerProps } from "@earendil-works/pi-roam/v1/web/providers";
import { Composer, type ComposerProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ComponentType, createContext, isValidElement, useState } from "react";
import { messages } from "./messages.ts";
import { astra, Controls, defaults, isDefault, type State } from "./own.ts";

// A footer part receives only the workspace before creation. Keep the actual picker and
// draft in the same React tree as the native send, not a global "next session" preference.
type Selection = {
	provider: string;
	tokens: number;
	level: ThinkingLevel;
};
export const Start = createContext<(Selection & { current: State; apply: (next: State) => void }) | undefined>(
	undefined,
);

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
				return <NewChat native={Native} props={props} model={selection(footer.props)} />;
			}
			wrapper.set([componentOf(Composer, WithStart, { replaces: true })]);
		});
	});
}
function NewChat({
	native: Native,
	props,
	model,
}: {
	native: ComponentType<ComposerProps>;
	props: ComposerProps;
	model: Selection | undefined;
}) {
	const host = useHost();
	const { t } = useMessages(messages);
	const key = model && `${props.draft}/${props.where.workspace}/${model.provider}`;
	const [saved, set] = useState<{ key: string | undefined; current?: State }>({ key });
	if (saved.key !== key) set({ key });
	const current = saved.key === key ? saved.current : undefined;
	const start = model && {
		...model,
		current: current ?? { provider: model.provider, options: defaults, revision: 0 },
		apply: (next: State) => set({ key, current: next }),
	};
	const send: ComposerProps["send"] = async (parts, how, ctx, over) => {
		if (!current || !over || isDefault(current.options)) return props.send(parts, how, ctx, over);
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
				const control = await root.get(Controls, { session, conversation: ROOT_MAIN });
				return (await control.save?.(current, root)) === "ok";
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
