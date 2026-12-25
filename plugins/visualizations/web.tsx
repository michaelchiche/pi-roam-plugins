import { collectedByKey, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { AnswerFoot } from "@earendil-works/pi-roam/v1/web/transcript";
import { type Renderer, Renderers } from "./contract.web.ts";
import { VisualAnswerFoot } from "./inline.tsx";
import { messages } from "./messages.ts";

export default defineFacet((host, self) => {
	self.contribute(Translations, messages.translations);
	host.serve(Renderers, {
		compose: (table, { report }) => collectedByKey<Renderer>(table, (entry) => entry.language, report),
	});
	self.contribute(Components, [componentOf(AnswerFoot, VisualAnswerFoot, { replaces: true })]);
});
