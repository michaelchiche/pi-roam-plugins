import { archive } from "./plugin.ts";

const en = {
	report: "Task completion report",
	reports: (count: number, place: "first" | "later") => {
		const label = count === 1 ? "Task completion report" : `${count} task completion reports`;
		return place === "first" ? label : label.toLowerCase();
	},
	title: "Archive this conversation?",
	hint: "It leaves the sidebar. You can restore it from Archive.",
	keep: "Keep open",
	archive: "Archive",
	failure: "Could not archive. Check the conversation and try again.",
};
const fr: typeof en = {
	report: "Signal de fin de tâche",
	reports: (count, place) => {
		const label = count === 1 ? "Signal de fin de tâche" : `${count} signaux de fin de tâche`;
		return place === "first" ? label : label.toLowerCase();
	},
	title: "Archiver cette discussion ?",
	hint: "Elle quittera la barre latérale. Tu pourras la restaurer depuis les archives.",
	keep: "Garder ouverte",
	archive: "Archiver",
	failure: "Archivage impossible. Vérifie la discussion et réessaie.",
};
export const messages = archive.messages({ en, fr });
