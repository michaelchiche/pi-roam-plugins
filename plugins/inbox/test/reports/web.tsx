import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { InboxIcon, requestForm, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages, Report } from "./contract.ts";
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	requestForm(
		self,
		Report,
		function ReportForm({ input, canAnswer, answer }) {
			const { t } = useMessages(messages);
			return (
				<button type="button" data-read={input.runId} disabled={!canAnswer} onClick={() => void answer({})}>
					{t("markRead")}
				</button>
			);
		},
		{ title: messages.message("title"), icon: InboxIcon },
	);
});
