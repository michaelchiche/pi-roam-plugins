import { commands } from "./plugin.ts";

const en = {
	group: "Session",
	hint: "Remind me in Pi Roam · 30m, 2h, 1d",
	usage: "Use /later 30m, /later 2h, /later 1d or /later cancel (up to 30 days).",
	preview: (at: string) => `Send to set a reminder for ${at}.`,
	remove: "Send to cancel this session’s reminder.",
	saved: (at: string) => `Reminder set for ${at}.`,
	removed: "Reminder cancelled.",
	error: "Could not save your reminder. Check the connection and retry.",
	full: "Reminder limit reached (100). Cancel a reminder first.",
	direct: "Switch off chat mode first.",
	due: "Session reminder",
	unavailable: "Session unavailable",
	open: "Open",
	dismiss: "Dismiss",
	saving: "Saving…",
};
const fr: typeof en = {
	group: "Discussion",
	hint: "Me rappeler dans Pi Roam · 30m, 2h, 1j",
	usage: "Utilise /later 30m, /later 2h, /later 1j ou /later cancel (30 jours maximum).",
	preview: (at) => `Envoie pour programmer un rappel le ${at}.`,
	remove: "Envoie pour annuler le rappel de cette discussion.",
	saved: (at) => `Rappel programmé le ${at}.`,
	removed: "Rappel annulé.",
	error: "Rappel non enregistré. Vérifie la connexion et réessaie.",
	full: "Limite de 100 rappels atteinte. Annule un rappel avant de continuer.",
	direct: "Désactive d’abord le mode chat.",
	due: "Discussion à reprendre",
	unavailable: "Discussion indisponible",
	open: "Ouvrir",
	dismiss: "Fermer",
	saving: "Enregistrement…",
};
export const messages = commands.messages({ en, fr });
