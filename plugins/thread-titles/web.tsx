import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { TitleIcon } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions } from "@earendil-works/pi-roam/v1/web/coding";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { messages } from "./messages.ts";
import { railActions } from "./rail.ts";
import { GlobalTitleSettingsSection } from "./settings.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(CodingRailActions, railActions);
	preferenceSection(self, {
		name: "thread-titles",
		title: messages.message("sectionTitle"),
		icon: TitleIcon,
		component: GlobalTitleSettingsSection,
	});
});
