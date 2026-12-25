import { askPlugin } from "./plugin.ts";

export const messages = askPlugin.messages({
	en: {
		title: "Choix interactifs",
		question: "Question",
		note: "Les agents peuvent proposer des choix et lire les réponses dans la session d’origine.",
		hidden: "Les agents de cet espace et de ses sous-espaces n’ont pas accès aux choix interactifs.",
		ask: "Poser une question à boutons",
		read: "Lire les réponses aux choix interactifs",
	},
});
