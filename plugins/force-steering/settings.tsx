import { type FacetSelf, Translations } from "@earendil-works/pi-roam/v1";
import { type Command, command, useCommandKeys } from "@earendil-works/pi-roam/v1/web";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { steering } from "./plugin.ts";
import { delays, Timing } from "./preference.ts";

const messages = steering.messages({
	en: {
		group: "Steering",
		timing: "Forcer les corrections en attente",
		shortcut: "Envoyer et forcer le steering",
	},
});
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
const options = delays.map((value) => ({
	value,
	label: value === -1 ? "Manuel" : value === 0 ? "Immédiat" : `Après ${value} s`,
}));
function TimingPicker({ label }: PreferenceControlProps) {
	const [value, set] = usePreference(Timing);
	const keys = useCommandKeys(SendForce);
	return (
		<PreferenceChoice
			data={{ "data-preference-choice": Timing.name }}
			label={label}
			description={`Les commandes et les modifications de fichiers demandent confirmation.${keys ? ` Envoyer et forcer : ${keys}.` : ""}`}
			options={options}
			value={value}
			onPick={set}
		/>
	);
}
