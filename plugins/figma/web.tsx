import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ShapesIcon } from "@earendil-works/pi-roam/v1/web";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { messages } from "./messages.ts";
import { FigmaSettingsSection } from "./settings.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	preferenceSection(self, {
		name: "figma",
		title: messages.message("sectionTitle"),
		icon: ShapesIcon,
		component: FigmaSettingsSection,
	});
});
