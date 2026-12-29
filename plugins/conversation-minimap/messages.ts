import { minimap } from "./plugin.ts";

export const messages = minimap.messages({
	en: {
		title: "Your messages",
		message: (n: number, text: string) => `Message ${n}: ${text}`,
		attachment: "Attachment",
		retry: "Could not index earlier messages. Try again.",
	},
	fr: {
		title: "Tes messages",
		message: (n: number, text: string) => `Message ${n} : ${text}`,
		attachment: "Pièce jointe",
		retry: "Indexation des anciens messages impossible. Réessayer.",
	},
});
