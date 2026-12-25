import { quotePlugin } from "./plugin.ts";

export const messages = quotePlugin.messages({
	en: {
		quote: "Quote",
		newDiscussion: "New discussion",
		destination: (place: string) => `Private · ${place}`,
		include: "Include context",
		contextLimit: "Up to 6 messages, including the quoted reply",
		unavailable: "You can’t start a discussion here.",
		cancel: "Cancel",
		openDraft: "Open draft",
		excerpt: "Excerpt from the assistant’s reply (context only):",
		contextLabel: "Discussion context",
		context: "Conversation around the excerpt (context only):",
		marker: "[quoted excerpt]",
		pi: (text: string) => `Pi: ${text}`,
		me: (text: string) => `Me: ${text}`,
		participant: (text: string) => `Participant: ${text}`,
	},
	fr: {
		quote: "Citer",
		newDiscussion: "Nouvelle discussion",
		destination: (place: string) => `Privée · ${place}`,
		include: "Inclure le contexte",
		contextLimit: "Jusqu’à 6 messages, réponse citée comprise",
		unavailable: "Impossible de créer une discussion ici.",
		cancel: "Annuler",
		openDraft: "Ouvrir le brouillon",
		excerpt: "Extrait de la réponse de l’assistant (contexte uniquement) :",
		contextLabel: "Contexte de la discussion",
		context: "Échanges autour de l’extrait (contexte uniquement) :",
		marker: "[extrait cité]",
		pi: (text: string) => `Pi : ${text}`,
		me: (text: string) => `Moi : ${text}`,
		participant: (text: string) => `Participant : ${text}`,
	},
});

export type Translate = ReturnType<typeof messages.in>;
