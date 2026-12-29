import { astraPlugin } from "./plugin.ts";

const en = {
	title: "GPT-6.3 Astra",
	controls: "Astra settings",
	speed: "Speed",
	standard: "Standard",
	fast: "Fast",
	mode: "Work mode",
	normal: "Selected effort",
	ultra: "Ultra · Pi",
	persistent: "Persistent · Pi",
	detail: "Response detail",
	summary: "Reasoning summary",
	default: "Provider default",
	low: "Brief",
	medium: "Balanced",
	high: "Thorough",
	auto: "Automatic",
	concise: "Concise",
	detailed: "Detailed",
	none: "Off",
	priority: "Fast requests priority. Codex typically charges twice the usage. Availability depends on your plan.",
	parallel:
		"Overrides effort with Max. Pi may delegate independent work to subagents if available. This can increase usage.",
	ongoing:
		"Keeps your effort level. Pi can resume at most twice per run, not for 24 hours. This can increase usage. Use Stop to interrupt.",
	info: "Applies to everyone in this conversation from the next model request.",
	window: (n: number) => `Context: ${n.toLocaleString("en-US")} tokens (provider setting)`,
	reset: "Reset",
	apply: "Apply",

	failed: "Could not save. Reopen Astra settings and try again.",
	changed: "Settings changed. Reopen to review them.",
	locked: "Only people with Configure access can edit these settings.",
};
const fr: typeof en = {
	title: "GPT-6.3 Astra",
	controls: "Réglages Astra",
	speed: "Vitesse",
	standard: "Standard",
	fast: "Fast",
	mode: "Mode de travail",
	normal: "Effort choisi",
	ultra: "Ultra · Pi",
	persistent: "Persistent · Pi",
	detail: "Détail des réponses",
	summary: "Résumé du raisonnement",
	default: "Par défaut",
	low: "Bref",
	medium: "Équilibré",
	high: "Approfondi",
	auto: "Automatique",
	concise: "Concis",
	detailed: "Détaillé",
	none: "Désactivé",
	priority:
		"Fast demande la priorité. La consommation est généralement doublée dans Codex. L’accès dépend de ton forfait.",
	parallel:
		"Passe l’effort à Max. Pi peut déléguer des tâches indépendantes aux sous-agents disponibles. La consommation peut augmenter.",
	ongoing:
		"Pi conserve l’effort choisi et peut reprendre deux fois par tour. Cette option consomme davantage et ne lance pas un travail de 24 h. Pour interrompre, clique sur Arrêter.",
	info: "S’applique à tous dans cette conversation dès la prochaine requête au modèle.",
	window: (n: number) => `Contexte : ${n.toLocaleString("fr-FR")} jetons (réglage du fournisseur)`,
	reset: "Réinitialiser",
	apply: "Appliquer",

	failed: "Échec de l’enregistrement. Rouvre les réglages Astra et réessaie.",
	changed: "Les réglages ont changé. Rouvre le menu pour les vérifier.",
	locked: "Le droit de configuration est nécessaire pour modifier ces réglages.",
};
export const messages = astraPlugin.messages({ en, fr });
