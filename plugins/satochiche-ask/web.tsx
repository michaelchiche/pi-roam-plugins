import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, CheckRow, requestForm } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { AskForm } from "./ask-form.tsx";
import { ChoiceRequest, SWITCHES, Tools } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	requestForm(self, ChoiceRequest, AskForm, {
		title: messages.message("question"),
		icon: ChatBubbleIcon,
		description: ({ input }) => input.question,
		keepDraft: true,
	});
	switchesPage(self, Tools, {
		makeRow: CheckRow,
		title: messages.message("title"),
		icon: ChatBubbleIcon,
		switches: SWITCHES,
		note: messages.message("note"),
		hiddenLine: messages.message("hidden"),
		labels: { ask: { label: messages.message("ask") }, read: { label: messages.message("read") } },
	});
});
