import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { InboxIcon, requestForm } from "@earendil-works/pi-roam/v1/web";
import { messages, Report } from "./contract.ts";
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	requestForm(
		self,
		Report,
		({ input, canAnswer, answer }) => (
			<button type="button" data-read={input.runId} disabled={!canAnswer} onClick={() => void answer({})}>
				Marquer comme lu
			</button>
		),
		{ title: messages.message("title"), icon: InboxIcon },
	);
});
