import { type FacetSelf, Translations } from "@earendil-works/pi-roam/v1";
import { type Command, command, useCommandKeys, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { messages } from "./messages.ts";
import { steering } from "./plugin.ts";
import { delays, Timing } from "./preference.ts";

export const SendForce: Command = {
	id: steering.id("send-force"),
	title: messages.message("shortcut"),
	// Mod+Shift+Enter is Pi's chat toggle.
	keys: ["mod+alt+enter"],
};

export function settings(self: FacetSelf) {
	self.contribute(Translations, messages.translations);
	command(self, SendForce);
	preferenceView(self, {
		preference: Timing,
		group: messages.message("group"),
		title: messages.message("timing"),
		component: TimingPicker,
	});
}
function TimingPicker({ label }: PreferenceControlProps) {
	const [value, set] = usePreference(Timing);
	const keys = useCommandKeys(SendForce);
	const { t } = useMessages(messages);
	const options = delays.map((value) => ({
		value,
		label: value === -1 ? t("manual") : value === 0 ? t("immediate") : t("after", value),
	}));
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": Timing.name }}
			label={label}
			description={keys ? `${t("confirmation")} ${t("hotkey", keys)}` : t("confirmation")}
			options={options}
			value={value}
			onPick={set}
		/>
	);
}
