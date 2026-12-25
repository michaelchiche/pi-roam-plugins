import { codeDiffPlugin } from "./plugin.ts";

export const messages = codeDiffPlugin.messages({
	en: {
		added: "Added: ",
		removed: "Removed: ",
		unified: "Unified",
		split: "Side by side",
		source: "Source",
		before: "Before",
		after: "After",
		copyBefore: "Copy original version",
		copyAfter: "Copy updated version",
		copyCode: "Copy code",
		copyDiff: "Copy diff",
	},
	fr: {
		added: "Ajout : ",
		removed: "Retrait : ",
		unified: "Unifié",
		split: "Côte à côte",
		source: "Source",
		before: "Avant",
		after: "Après",
		copyBefore: "Copier la version avant",
		copyAfter: "Copier la version après",
		copyCode: "Copier le code",
		copyDiff: "Copier le diff",
	},
});
