import { visualizationsPlugin } from "./plugin.ts";

export const messages = visualizationsPlugin.messages({
	en: {
		pending: "Rendering…",
		retry: "Retry",
		hideCode: "Hide code",
		showCode: "Show code",
		error: (label: string, reason: string) => `${label}: ${reason}`,
	},
	fr: {
		pending: "Rendu…",
		retry: "Réessayer",
		hideCode: "Masquer le code",
		showCode: "Voir le code",
		error: (label: string, reason: string) => `${label} : ${reason}`,
	},
});
