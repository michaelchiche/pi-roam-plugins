import type { Options } from "./own.ts";
import { astraPlugin } from "./plugin.ts";

// Keep the full value for providers that don't advertise an exact number of thousands.
function contextSize(tokens: number, locale: string) {
	if (tokens >= 1000 && tokens % 1000 === 0) return `${(tokens / 1000).toLocaleString(locale)}\u00a0k`;
	return tokens.toLocaleString(locale);
}

const en = {
	title: "GPT-6.3 Astra",
	controls: "Astra settings",
	window: (n: number) => `Context: ${contextSize(n, "en-US")} tokens`,
	speed: "Speed",
	standard: "Standard",
	fast: "Fast",
	priority: "Priority if available. Codex typically counts twice the usage.",
	standardHint: "No priority requested. Fast typically doubles usage in Codex.",
	mode: "Work mode",
	normal: "Normal",
	ultra: "Ultra · Pi",
	persistent: "Persistent · Pi",
	effort: (level: string) => `Effort: ${level}.`,
	override: (level: string, saved: string) => `${level} replaces ${saved}.`,
	ultraLabel: (level: string) => `Ultra (${level})`,
	restoreHint: "Apply to show Pi’s effort picker again.",
	normalHint: "Change the effort beside the model name.",
	parallel: "Pi can delegate in parallel. Leaving Ultra restores your effort.",
	ongoing: "Up to two automatic continuations per run. Use Stop to interrupt.",
	format: "Response format",
	detail: "Response detail",
	summary: "Reasoning summary",
	default: "Default",
	low: "Brief",
	medium: "Balanced",
	high: "Thorough",
	auto: "Automatic",
	concise: "Concise",
	detailed: "Detailed",
	none: "Off",
	preview: (detail: Options["detail"], summary: Options["summary"]) => {
		if (detail === "default" && summary === "default") return "Default response and summary";
		const response = {
			default: "Default response",
			low: "Brief response",
			medium: "Balanced response",
			high: "Thorough response",
		};
		const reasoning = {
			default: "Default summary",
			auto: "Automatic summary",
			concise: "Concise summary",
			detailed: "Detailed summary",
			none: "No summary",
		};
		return `${response[detail]} · ${reasoning[summary]}`;
	},
	startPending: "Applying Astra settings before sending…",
	startInfo: "From the first message and in your future chats with this provider.",
	saving: "Astra is still saving. Send again when it finishes.",
	startFailed: "Astra settings could not be saved. Message not sent. Return to the new chat screen to retry.",
	info: "For everyone here from the next request, and for your future chats with this provider.",
	notRemembered: "Saved here but not for new chats. Reopen Astra and apply again.",
	reset: "Reset",
	apply: "Apply",
	failed: "Could not save. Reopen Astra settings and try again.",
	changed: "Settings changed. Reopen to review them.",
	locked: "Only people with Configure access can edit these settings.",
};
const fr: typeof en = {
	title: "GPT-6.3 Astra",
	controls: "Réglages Astra",
	window: (n: number) => `Contexte : ${contextSize(n, "fr-FR")} jetons`,
	speed: "Vitesse",
	standard: "Standard",
	fast: "Fast",
	priority: "Priorité si disponible. Consommation généralement doublée dans Codex.",
	standardHint: "Sans demande de priorité. Fast double généralement la consommation dans Codex.",
	mode: "Mode de travail",
	normal: "Normal",
	ultra: "Ultra · Pi",
	persistent: "Persistent · Pi",
	effort: (level: string) => `Effort : ${level}.`,
	override: (level, saved) => `${level} remplace ${saved}.`,
	ultraLabel: (level) => `Ultra (${level})`,
	restoreHint: "Le sélecteur d’effort reviendra après validation.",
	normalHint: "Tu peux changer ce niveau à côté du nom du modèle.",
	parallel: "Pi peut déléguer en parallèle. Quitter Ultra rétablit ton niveau.",
	ongoing: "Jusqu’à deux reprises automatiques par tour. Clique sur Arrêter pour interrompre.",
	format: "Format de réponse",
	detail: "Détail de la réponse",
	summary: "Résumé du raisonnement",
	default: "Par défaut",
	low: "Bref",
	medium: "Équilibré",
	high: "Approfondi",
	auto: "Automatique",
	concise: "Concis",
	detailed: "Détaillé",
	none: "Désactivé",
	preview: (detail, summary) => {
		if (detail === "default" && summary === "default") return "Réponse et résumé par défaut";
		const response = {
			default: "Réponse par défaut",
			low: "Réponse brève",
			medium: "Réponse équilibrée",
			high: "Réponse approfondie",
		};
		const reasoning = {
			default: "Résumé par défaut",
			auto: "Résumé automatique",
			concise: "Résumé concis",
			detailed: "Résumé détaillé",
			none: "Sans résumé",
		};
		return `${response[detail]} · ${reasoning[summary]}`;
	},
	startPending: "Application des réglages Astra avant l’envoi…",
	startInfo: "Dès le premier message et pour tes prochaines discussions avec ce fournisseur.",
	saving: "Astra enregistre tes réglages. Renvoie ton message une fois l’enregistrement terminé.",
	startFailed:
		"Échec de l’enregistrement Astra. Message non envoyé. Reviens à l’écran de nouvelle discussion pour réessayer.",
	info: "Pour tous ici dès la prochaine requête, et pour tes prochaines discussions avec ce fournisseur.",
	notRemembered: "Appliqué ici, mais pas mémorisé. Rouvre Astra et clique à nouveau sur Appliquer.",
	reset: "Réinitialiser",
	apply: "Appliquer",
	failed: "Échec de l’enregistrement. Rouvre les réglages Astra et réessaie.",
	changed: "Les réglages ont changé. Rouvre le menu pour les vérifier.",
	locked: "Le droit de configuration est nécessaire pour modifier ces réglages.",
};
export const messages = astraPlugin.messages({ en, fr });
