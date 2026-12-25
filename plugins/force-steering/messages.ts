import { steering } from "./plugin.ts";

const en = {
	group: "Steering",
	timing: "Force queued corrections",
	shortcut: "Send and force steering",
	manual: "Manual",
	immediate: "Immediately",
	after: (seconds: number) => `After ${seconds} s`,
	confirmation: "Commands and file changes require confirmation.",
	hotkey: (keys: string) => `Send and force: ${keys}.`,
	forced: "Forced steering",
	chatWarning: "Turn off chat mode to send a message to Pi.",
	forceGroup: (count: number) => `Force all ${count} messages`,
	forceNow: "Force now",
	toolWarning: (names: string) => `Running: ${names}. Any changes already made will not be undone.`,
	queueWarning: "The queue also includes a follow-up or a message from another participant.",
	changed: "The queue or tool has changed. Check before trying again.",
	paused: "Automatic steering paused. Click the lightning bolt to confirm.",
	interrupting: "Interrupting…",
	hint: "Interrupt the response and resume with the queued messages",
	confirmTitle: "Interrupt the current task?",
	permissions: "Forcing a correction requires Send and Stop permissions.",
};

const fr: typeof en = {
	group: "Steering",
	timing: "Forcer les corrections en attente",
	shortcut: "Envoyer et forcer le steering",
	manual: "Manuel",
	immediate: "Immédiat",
	after: (seconds) => `Après ${seconds} s`,
	confirmation: "Les commandes et les modifications de fichiers demandent confirmation.",
	hotkey: (keys) => `Envoyer et forcer : ${keys}.`,
	forced: "Steering forcé",
	chatWarning: "Désactive le mode chat pour envoyer à Pi.",
	forceGroup: (count) => `Forcer les ${count} messages`,
	forceNow: "Forcer maintenant",
	toolWarning: (names) => `Outil en cours : ${names}. Les effets déjà produits ne seront pas annulés.`,
	queueWarning: "La file contient aussi un suivi ou un message d’un autre participant.",
	changed: "La file ou l’outil a changé. Vérifie avant de réessayer.",
	paused: "Forçage automatique suspendu. Clique sur l’éclair pour confirmer.",
	interrupting: "Interruption…",
	hint: "Interrompre la réponse et reprendre avec les messages en attente",
	confirmTitle: "Interrompre la tâche en cours ?",
	permissions: "Forcer une correction nécessite les droits Envoyer et Arrêter.",
};

export const messages = steering.messages({ en, fr });
