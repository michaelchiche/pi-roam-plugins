import type { Text } from "./text.ts";

// Stored diagnostics use English. Also recognize French logs from older snapshots.
const labels: Record<string, string> = {
	"This connection already exists. Insert a step between the two.":
		"Cette connexion existe déjà. Insérez une étape entre les deux.",
	"This connection would create a cycle. Choose a later group.":
		"Cette connexion créerait un cycle. Choisissez un groupe plus loin.",
	"This step needs approval. Enable approval for the target group first.":
		"Cette étape nécessite votre accord. Activez d’abord la demande d’accord sur le groupe cible.",
	"These steps are already in the same group.": "Ces étapes font déjà partie du même groupe.",
	"This step is already alone in its group.": "Cette étape est déjà seule dans son groupe.",
	"Add one to three steps at a time.": "Ajoutez entre 1 et 3 étapes à la fois.",
	"Step not found.": "Étape introuvable.",
	"Set approval on the first step of the group.": "L’accord se règle sur la première étape du groupe.",
	"The first step can’t join a previous group.": "La première étape ne peut pas rejoindre un groupe précédent.",
	"A workflow can have at most 20 steps.": "Un workflow peut contenir 20 étapes au maximum.",
	"Keep at least one step.": "Conservez au moins une étape.",
	"Each step must have a unique key.": "Chaque étape doit avoir une clé unique.",
	"At most three steps can run in parallel.": "Trois étapes en parallèle au maximum.",
	"Generated prompt too long (64,000 characters maximum).":
		"Consigne générée trop longue (64 000 caractères maximum).",
	"Group result too long (64,000 characters maximum).": "Résultat du groupe trop long (64 000 caractères maximum).",
	"Incomplete result.": "Résultat incomplet.",
	"Unknown group.": "Groupe inconnu.",
	"Mastra unavailable. Check the server connection.": "Mastra indisponible. Vérifiez la connexion au serveur.",
	"Mastra Automations credentials unavailable on the Pi server.":
		"Identifiant Mastra Automations indisponible sur le serveur Pi.",
	"Configure the Mastra HTTPS URL and key file on the Pi server.":
		"Configurez l’URL HTTPS et le fichier de clé Mastra sur le serveur Pi.",
	"Inconsistent Mastra state. No new session started.": "État Mastra incohérent. Aucune nouvelle session lancée.",
	"Could not process the workflow.": "Traitement du workflow impossible.",
	"Send not confirmed. No resend.": "Envoi non confirmé, aucun renvoi.",
	Sending: "Envoi",
	"Opening a private session": "Ouverture d’une session privée",
	"Approval required before the group": "Validation requise avant le groupe",
	"Mastra reported a workflow failure.": "Mastra a signalé un échec du workflow.",
	"Run not found in Mastra. No automatic restart.":
		"Exécution introuvable dans Mastra. Aucun redémarrage automatique.",
	"Mastra is still in transition after 30 checks. Check the service.":
		"Mastra reste en cours de transition après 30 vérifications. Vérifiez le service.",
	"Owner or Coding project unavailable.": "Propriétaire ou projet Coding indisponible.",
	"Group result too long (64,000 characters maximum). Check the sessions.":
		"Résultat du groupe trop long (64 000 caractères maximum). Consultez les sessions.",
	"Could not read replies. No automatic resend.": "Lecture des réponses impossible. Aucun renvoi automatique.",
	"Reply received": "Réponse reçue",
	"Replies too long (256,000 characters in total). Check the sessions.":
		"Réponses trop longues (256 000 caractères cumulés). Consultez les sessions.",
	"Reply too long (64,000 characters maximum).": "Réponse trop longue (64 000 caractères maximum).",
	"Could not verify the source of the reply. No automatic resend.":
		"Aucune réponse attribuable avec certitude. Aucun renvoi automatique.",
	"Could not create private sessions for this group. Check the project and models.":
		"Impossible de créer les sessions privées du groupe. Vérifiez le projet et les modèles.",
	"Mastra unavailable. Check the service and its configuration.":
		"Mastra indisponible. Vérifiez le service et sa configuration.",
	"Orchestration cancelled": "Orchestration annulée",
	"At least one session has not confirmed it stopped. Check the sessions and use Stop if necessary.":
		"Arrêt d’au moins une session non confirmé. Vérifiez les sessions et utilisez Stop si nécessaire.",
	"Mastra has not confirmed it stopped. No further prompts will be sent.":
		"Arrêt de Mastra non confirmé. Aucune nouvelle consigne ne sera envoyée.",
	"Mastra state does not match the Pi run. No new session started.":
		"État Mastra incohérent avec l’exécution Pi. Aucune nouvelle session lancée.",
	"Session inactive with no reply attributable to this step.":
		"Session inactive sans réponse attribuable à cette étape.",
	"Session unavailable.": "Session indisponible.",
	"Coding project not found.": "Projet Coding introuvable.",
	"Owner unavailable.": "Propriétaire indisponible.",
	"Reply too long to pass on (64,000 characters). Check the session.":
		"Réponse trop longue pour la transmission (64 000 caractères). Consultez la session.",
	"Cancel the active run first.": "Annulez d’abord l’exécution en cours.",
	"Automation not found.": "Automatisation introuvable.",
	Approved: "Validée",
	"No pending approval.": "Aucune validation en attente.",
	"Cancellation requested": "Annulation demandée",
	"Stopping.": "Arrêt en cours.",
	"Run not found or already finished.": "Exécution introuvable ou terminée.",
	"This automation was edited elsewhere. Copy your changes and reopen it before saving.":
		"Automatisation modifiée ailleurs. Copiez vos changements, puis rouvrez-la avant d’enregistrer.",
	"Limit of 60 automations reached.": "Limite de 60 automatisations atteinte.",
	"This automation is already running.": "Une exécution de cette automatisation est déjà en cours.",
	"Skipped: condition not met": "Ignorée : condition non remplie",
	"Approval required": "Validation requise",
	"A person is required.": "Une personne est requise.",
	"Invalid action.": "Action invalide.",
};
const legacy = new Map(Object.entries(labels).map(([en, fr]) => [fr, en]));

// Only translate plugin-generated diagnostics, never prompts, parameters or model replies.
export function diagnostic(message: string, t: Text) {
	const match = /^(?:Step|Étape) (\d+) · ([\s\S]*)$/.exec(message);
	const prefix = match ? `${t("Step", "Étape")} ${match[1]} · ` : "";
	const body = match?.[2] ?? message;
	const attempt = /^(?:Send attempt|Envoi) (\d+) (?:reserved|réservé)$/.exec(body);
	if (attempt) return prefix + t(`Send attempt ${attempt[1]} reserved`, `Envoi ${attempt[1]} réservé`);
	const http = /^Mastra (?:rejected the transition|a refusé la transition) \(HTTP (\d+)\)\.$/.exec(body);
	if (http)
		return (
			prefix +
			t(`Mastra rejected the transition (HTTP ${http[1]}).`, `Mastra a refusé la transition (HTTP ${http[1]}).`)
		);
	const en = legacy.get(body) ?? body;
	return prefix + (Object.hasOwn(labels, en) ? t(en, labels[en]) : body);
}
