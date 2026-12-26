import { archive } from "./plugin.ts";

const en = {
	title: "Archive this conversation?",
	hint: "It leaves the sidebar. You can restore it from Archive.",
	keep: "Keep open",
	archive: "Archive",
	failure: "Could not archive. Check the conversation and try again.",
};
const fr: typeof en = {
	title: "Archiver cette discussion ?",
	hint: "Elle quittera la barre latérale. Tu pourras la restaurer depuis les archives.",
	keep: "Garder ouverte",
	archive: "Archiver",
	failure: "Archivage impossible. Vérifie la discussion et réessaie.",
};
export const messages = archive.messages({ en, fr });
