import { archive } from "./plugin.ts";

const en = {
	commands: "Session",
	commandLabel: "Archive this session",
	commandHint: "Sending archives this session for everyone. You can restore it later.",
	archiving: "Archiving…",
	directOnly: "Switch off chat mode, then send /archive again.",
	working: "Work is in progress. Send /archive again once it stops.",
	mainOnly: "Use /archive in the main conversation.",
	denied: "You can’t archive this session.",
	checking: "Checking access…",
	offline: "Reconnect before archiving.",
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
	commands: "Discussion",
	commandLabel: "Archiver cette discussion",
	commandHint: "L’envoi archive cette discussion pour tous. Tu pourras la restaurer.",
	archiving: "Archivage…",
	directOnly: "Désactive le mode chat puis renvoie /archive.",
	working: "Un traitement est en cours. Renvoie /archive une fois terminé.",
	mainOnly: "Utilise /archive dans la discussion principale.",
	denied: "Tu ne peux pas archiver cette discussion.",
	checking: "Vérification des droits…",
	offline: "Reconnecte-toi avant d’archiver.",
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
