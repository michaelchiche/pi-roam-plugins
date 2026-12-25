# Steering

Send a correction with **Enter** while Pi is working. If the message stays in the queue, click the lightning bolt (**Force now**) next to Edit and Cancel. Pi interrupts the current response and resumes with the queued messages. Your draft stays in the composer.

## When to interrupt

- **Manual** (default): Pi keeps working until it picks up the message or you click the bolt.
- **After 10, 15, 30 or 60 seconds** or **Immediately**: choose **Preferences → Steering → Force queued corrections**. The preference follows you across devices. The timer starts over with your latest correction, only runs on a visible page and does not restart for old messages when you reload.
- **Ctrl + Alt + Enter** (Mac: **⌘ + Option + Enter**): send and force the new correction without waiting for the timer. Turn off participant chat mode first. You can rebind **Send and force steering** in keyboard shortcuts. The shortcut preserves mentions. If an upload delays queuing by more than five seconds, click the bolt instead.

**Alt + Enter** adds a follow-up, which never triggers an interruption by itself. Only your most recent correction has a bolt. Its badge counts all queued messages that would be delivered, including follow-ups and messages from other people.

## What happens to work in progress

**Interrupting Pi does not undo changes already made.** You must confirm if any tool other than `read` is running, including unknown or nested tools, or if the queue includes a follow-up or another participant’s message. In those cases automatic steering pauses until you click the bolt and confirm. Cancel leaves Pi working and the queue intact. The worker checks the task, queue and tool calls again before interrupting.

If Pi finishes just before the interruption, the completed answer stays in the conversation. A manual stop takes priority. The plugin does not restart failed tasks or withdrawn messages. When Pi displays a stop marker, **Forced steering** distinguishes an interrupted answer from a manual **Stopped** even after reload. Only the affected answer IDs are stored, not messages in the model context.

## Installation and tests

From the catalogue root: `pi-roam plugin install "$PWD/plugins/force-steering"`. You need **Send** and **Stop** permissions in the session. The interface follows Pi Roam’s language setting (English by default, French available).

From the plugin directory: `npm install --ignore-scripts`, `npm run check`, `npm test`. Run `CHROMIUM_BIN=/path/to/chrome npm run test:browser` for isolated desktop and mobile tests with a simulated model. Pi Roam 1.10 has no extension slot in queued message actions, so the button uses a React portal. If the toolbar disappears, a text button appears below the composer instead. The browser tests cover this fallback.

---

## Français · Forcer le steering

Pendant que Pi travaille, envoie une correction avec **Entrée**. Si elle reste en attente, clique sur l’éclair **Forcer maintenant**, sous ton message, à gauche du crayon et de la croix. Un indicateur remplace l’éclair pendant l’interruption. Sans intervention, le mode manuel laisse Pi poursuivre normalement.

### Raccourci et modes

- **Ctrl + Alt + Entrée** (Mac : **⌘ + Option + Entrée**) dans le champ de saisie pendant le travail de Pi : envoie et demande le forçage de cette correction, sans attendre le délai. Modifiable dans les raccourcis clavier sous **Envoyer et forcer le steering**. Le mode chat destiné aux participants doit être désactivé. Le raccourci conserve l’envoi natif, y compris les mentions. Si l’arrivée dans la file dépasse cinq secondes (ex. téléversement), utilise l’éclair.
- **Compte → Préférences → Steering → Forcer les corrections en attente** : **Manuel** (défaut), **Après 10, 15, 30 ou 60 s**, ou **Immédiat**. Ce réglage personnel est commun à tes appareils. Le délai repart à la dernière correction. Il se déclenche dans la page ouverte et visible, pas en tâche de fond sur le serveur. Le rechargement de la page ne réarme pas les anciens messages. Si Pi a déjà pris la correction, il ne se passe rien.
- **Alt + Entrée** ajoute un suivi : à lui seul, il ne déclenche jamais le forçage. Un seul éclair s’affiche sur ta dernière correction. Le nombre qui l’accompagne quand plusieurs messages attendent indique combien seront repris, suivis et messages des autres participants compris. Le brouillon n’est pas envoyé par le bouton.

### Protection et reprise

Le forçage interrompt la tâche puis reprend avec la file d’attente. **Les effets déjà produits ne sont pas annulés.** Un outil en cours autre que `read` (commande shell, écriture, déploiement, outil imbriqué ou inconnu), un suivi ou un message d’un autre participant demandent confirmation. Le mode automatique se suspend alors : clique sur l’éclair pour vérifier et confirmer. Annuler laisse Pi travailler et les messages en attente. Le worker revérifie la tâche, la file et les appels avant de demander l’interruption. Il ne tente pas de déduire la dangerosité d’une commande à partir de son texte.

Si Pi termine sa réponse entre le clic et l’interruption (`afterRun`), la réponse reste dans la conversation et la file encore en attente est reprise une seule fois. Un **arrêt manuel** reste prioritaire : Pi peut retirer les messages pour les rendre à leurs auteurs. Le bouton ne relance pas une correction retirée ni une tâche en erreur.

Si Pi affichait un arrêt pour la réponse interrompue, le libellé devient **Steering forcé** lors de la reprise. Un arrêt manuel reste **Stopped**. Le plugin conserve dans la conversation les identifiants des réponses concernées, sans ajouter de message au contexte du modèle. La distinction persiste après rechargement. Les anciens arrêts ne sont pas reclassés. Si une interruption (par exemple pendant un outil) ne produit pas de marqueur d’arrêt, le plugin n’en ajoute pas.

### Installation et tests

Depuis le catalogue : `pi-roam plugin install "$PWD/plugins/force-steering"`. Nécessite les droits Envoyer et Arrêter dans la session. Pas de dépendance supplémentaire à l’exécution.

Développement sur Pi Roam 1.10.0 : `npm install --ignore-scripts`, `npm run check`, `npm test`. Après une mise à jour de Pi Roam, lancer aussi `CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser`. Les tests du worker utilisent Durable en mémoire et un modèle factice pour contrôler l’ordre de la réponse, de l’interruption et de l’arrêt manuel. Les tests Chromium utilisent un modèle factice sur une instance isolée et vérifient les modes, la confirmation et son annulation, le raccourci, les marqueurs, la conservation du brouillon et les actions sur ordinateur et mobile.

Pi Roam 1.10 ne propose pas de point d’extension dans les actions du message. Le plugin utilise un portail React dans la zone de la conversation, sur la ligne de la correction. Si la barre d’actions disparaît, le bouton texte reste disponible sous la zone de saisie. Le test navigateur simule la disparition puis le retour de la barre pour vérifier ce repli, sans créer de doublon.
