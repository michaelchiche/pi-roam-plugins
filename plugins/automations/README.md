# Automations

Schedule recurring tasks or run a sequence of prompts in private Pi Roam sessions. Each instance owner has a separate library. The interface and starter prompts follow the Pi Roam language (French for `fr` and regional French locales, English otherwise). Your own prompts, titles, parameter names and replies are not translated.

## Try a code review

1. Open **Automations → Workflows** and select a Coding project. The **Code review** example asks Pi to analyze local changes and suggest tests. Review both prompts first: agents can use project tools, edit files and incur model charges.
2. Choose **Save** to keep the draft without running it, or **Run** to save and start a private session. Nothing is scheduled by default. **Step by step** asks for approval before each subsequent step. This does not replace tool permissions or approval inside a step.
3. Open **History** to inspect prompts, approve a step, open a session or cancel a run. Cancelling a sequential run prevents future steps; use **Stop** in the session to interrupt an active agent. **Run again** starts at the beginning using the current saved definition.

For a single prompt, select **Routines**. To build your own workflow, choose **Start from scratch** or **New workflow**. Add ready-made actions or a **Custom prompt**, then click a step to edit it. The two tabs keep separate drafts until you close the page. A draft proposed in chat does not run or schedule anything until an owner reviews and saves it.

## Inputs, schedules and parallel work

- **Inputs.** In a manual prompt, `{{topic}}` asks for a value at launch. `{{previous}}` inserts the last reply, or an empty string at the first step. Sequential steps share one conversation. Under **Step options**, a condition checks for an exact, case-sensitive substring in the last reply. Retries can repeat work; use them only when that is safe.
- **Schedules.** Open **Name, model and schedule**, enable **Schedule**, then choose a preset or enter a numeric five-field cron expression and IANA time zone. For example, `0 9 * * 1-5` in `Europe/Paris` runs at 9 AM on weekdays. Scheduled prompts cannot require launch parameters. The Pi server must stay running; the browser can close. Missed and overlapping runs are skipped. Pausing a schedule still allows manual runs.
- **Parallel steps.** **Enable Mastra canvas** switches the draft to one private session per step. Remove conditions and retries first. Click **+** and choose up to three actions in parallel. Each group waits for all replies; only `{{previous}}` passes those replies to the next group. **Simulate** uses fictional replies locally, without models, tools or a server. Real parallel runs require a [separately configured service](docs/mastra.md); routines and sequential workflows do not. Cancelling requests that active agents stop; check their sessions to confirm.
- **Data.** Agents share the project directory, not isolated copies. Parameters, prompts and results are stored in plain text. Do not include secrets. Each owner can keep 60 automations of up to 20 steps. History retains active runs and the latest 40 completed runs as of each launch. Deleting a definition does not delete sessions or history.

## Drafts from chat

Ask Pi to “prepare a weekly review of changes every Monday at 9 AM in Paris.” The `satochiche__automations__proposal__make` tool accepts a Coding project ID and a list of steps with `prompt` and optional `approval`, `condition` or `retries` fields. The agent can open the returned draft with `pi__things__workspace__open`. People with access to the session can see the proposal. Only the owner can save a copy and enable its schedule. The tool has no access to the owner’s run history.

## Setup and tests

Follow the [catalog instructions](../../README.md#dependencies-and-generated-assets) to prepare the local D2 assets. Run `npm run check`, `npm test` and `npm run test:page` in this folder. To test the canvas and draft on desktop and mobile, set `CHROMIUM_BIN` to a Chromium executable and run `npm run test:browser`. These tests use disposable Pi instances, not your active server. Testing a real service transition requires a [separate test environment](docs/mastra.md).

---

## Guide français

Planifier des routines et piloter des workflows séquentiels ou parallèles dans des sessions Pi Roam. L’interface et les exemples suivent la langue de Pi Roam (français ou anglais par défaut). La bibliothèque personnelle est réservée aux propriétaires de l’instance.

## Démarrer

1. Dans **Automations**, choisir **Routines** pour une seule consigne ou **Workflows** pour un enchaînement. Les deux onglets restent accessibles et gardent leurs propres brouillons tant que l’écran reste ouvert.
2. Pour un premier essai, le workflow **Revue de code** est prêt à lancer. Vérifier le projet Coding puis cliquer sur **Lancer** : la définition est sauvegardée et une session privée démarre. Rien n’est planifié par défaut. **Enregistrer** seul ne lance pas l’agent.
3. Pour composer un workflow, cliquer sur **Partir de zéro** ou **Nouveau workflow**. Choisir un bloc prêt à l’emploi ou **Consigne libre**, puis **Ajouter une étape**. Cliquer sur une carte pour la modifier. Déplacer son numéro à la souris ou utiliser les flèches. **Avancer pas à pas** demande une validation avant chaque étape après la première.
4. **Historique** donne accès à la progression, aux validations, au journal et à la conversation. **Relancer** repart de la première étape dans une nouvelle session avec la définition actuelle.

Le panneau **Nom, modèle et planification** est facultatif. Le modèle par défaut est celui du projet. Les actions utilisent les outils et droits de la session et peuvent consommer des crédits ou modifier le projet.

## Canevas Mastra

Dans **Workflows**, choisir **Nouveau canevas Mastra** depuis la bibliothèque, ou **Activer le canevas Mastra** dans un workflow séquentiel. Cette dernière action change le moteur du **brouillon** : une session privée par étape, dans le même dossier. Elle ne modifie pas les prompts et ne lance rien. Retirer d’abord les conditions et les relances si nécessaire. Les workflows Mastra enregistrés s’ouvrent directement sur le canevas avec **Modifier**.

1. **Composer.** Cliquer sur une carte pour écrire sa consigne, lui donner un nom ou choisir un modèle et une réflexion. Un modèle explicite est requis pour fixer la réflexion. **Aperçu** montre les paramètres résolus et les réponses symboliques. Le titre du workflow ou la carte **Lancement** ouvre le projet, le modèle par défaut et la planification. Les skills et outils MCP disponibles dépendent des droits de la session Pi ; pas de sélection ni de restriction par étape.
2. **Ajouter.** Cliquer sur **+**. Cocher deux ou trois actions pour créer un groupe parallèle. S’il existe déjà une suite, choisir **Insérer** pour ajouter un groupe, ou **En parallèle** pour compléter le groupe suivant. Un chevron entre deux cartes ouvre directement l’insertion. Le maximum est de 20 étapes, avec trois agents par groupe au plus. Les étapes peuvent être dupliquées et supprimées. L’accord porte sur tout un groupe, avant le démarrage de ses agents.
3. **Réunir.** La suite attend toutes les branches du groupe précédent. Pour transmettre leurs réponses, inclure `{{previous}}` dans le prompt. Une réponse seule est insérée telle quelle, plusieurs sont numérotées par étape dans l’ordre du groupe, pas celui de l’arrivée. Sans cette variable, l’étape attend tout de même les réponses mais ne les voit pas. Le préréglage de synthèse propose cette entrée lorsqu’un groupe précède l’étape. `{{sujet}}` crée un paramètre de lancement.
4. **Déplacer ou relier.** Sur grand écran, faire glisser la carte pour déplacer sa position, sans effet sur les dépendances. Glisser **+** vers une étape ultérieure ou choisir **Relier une étape existante** pour proposer un déplacement dans l’ordre d’exécution. Il faut confirmer avant d’extraire l’étape et de la placer juste après le groupe source. Mastra ne permet ici ni cycle, ni raccourci entre branches, ni dépendance sur une seule réponse d’un groupe. Les cartes en mode vertical sont rangées automatiquement sans effacer les positions du bureau.
5. **Naviguer.** Déplacer le fond à la souris ou au doigt. Utiliser le zoom ou **Tout afficher** ; **Ranger** efface les positions personnalisées. **Liste** et **Canevas** partagent un même brouillon. La liste garde ses flèches de déplacement, la commande **Voir le graphe** et le réglage de moteur. Les boutons Annuler/Rétablir et Ctrl/Cmd+Z ou Maj+Ctrl/Cmd+Z dans le canevas portent sur les 50 dernières modifications des étapes, pas sur les réglages globaux. Les champs ont leur propre annulation de saisie. Changer de moteur réinitialise cet historique. Le brouillon local est conservé en changeant d’onglet dans Automations, pas en fermant la page.
6. **Vérifier.** **Simuler** parcourt les groupes avec des réponses fictives, sans appeler les modèles, les outils ni Mastra. La source D2 est disponible dans la simulation. **Enregistrer** conserve le workflow, avec confirmation si une planification est active sur le canevas. Les valeurs des paramètres sont réservées au lancement. **Lancer** sur le canevas affiche le projet et les accords, puis **Enregistrer et lancer** déclenche une vraie exécution. La liste et la bibliothèque conservent leurs commandes de lancement habituelles.
7. **Suivre.** Dans **Historique**, vérifier les consignes avant accord, suivre chaque branche, ouvrir les sessions ou annuler. L’arrêt des sessions actives est tenté, sans pouvoir annuler des effets déjà produits. Si le service ne répond pas, le plugin n’exécute pas silencieusement le workflow dans l’ancien moteur.

Le serveur Pi doit être configuré pour joindre un service compatible, non fourni. La route reçoit uniquement l’identifiant d’exécution, la structure des groupes et les événements de contrôle. Les routines et les workflows séquentiels locaux restent utilisables sans service distant. Voir [Configuration et contrat](docs/mastra.md).

## Étapes séquentielles (mode par défaut)

- Un lancement manuel demande les paramètres nommés, par exemple `{{sujet}}`. Dans une consigne, `{{previous}}` insère la dernière réponse, vide au départ. Les paramètres et résultats ne sont pas interprétés comme de nouveaux modèles de texte.
- Chaque étape correspond à un tour d’agent dans **la même conversation**. Une condition facultative exige une sous-chaîne exacte, sensible à la casse, de la dernière réponse. Sinon l’étape est ignorée. L’approbation humaine bloque **avant** l’envoi de l’étape, pas les outils utilisés à l’intérieur d’une étape. Garder les validations des outils sensibles dans Roam.
- La réussite indique qu’une réponse finale a été reçue, pas que l’agent a accompli sa mission. Les relances (0 à 3) concernent une session redevenue inactive sans réponse attribuable à l’étape. Elles peuvent répéter des actions : les réserver aux opérations sans risque de doublon. Éviter d’intervenir dans une session pendant le déroulement du workflow.
- Modifier le workflow n’altère pas une exécution déjà créée. Pour en empêcher la suite, utiliser **Annuler** dans l’historique.
- **Édition simultanée.** Enregistrer, mettre en pause ou lancer depuis un éditeur vérifie la révision du brouillon. Une modification depuis un autre onglet empêche la sauvegarde et le lancement de la version périmée. Copier les changements avant de rouvrir l’éditeur : il n’y a pas de fusion automatique. Les définitions existantes sans révision restent utilisables. Recharger les onglets après mise à jour du plugin (contrat du tableau de bord v5).

## Annulation et reprise

Pi enregistre la session avant de réserver l’envoi. La réservation vérifie et met à jour l’état de l’exécution dans une seule transaction. Elle porte sur **une tentative** en mode séquentiel (routines comprises) ou sur **tout le groupe** en mode Mastra.

- Si Pi enregistre l’annulation **avant la réservation**, aucune consigne de cette tentative ou de ce groupe ne part, même si le planificateur l’avait déjà préparée. Une session créée entre-temps peut rester vide.
- Si Pi enregistre la **réservation en premier**, l’envoi reste possible. L’annulation bloque la suite, sans effacer les effets déjà produits. En séquentiel, utiliser aussi **Stop** dans la session pour interrompre l’agent. Avec Mastra, Pi tente d’arrêter les sessions en cours ; vérifier leur état.

Une réservation ne prouve pas la livraison. Après une coupure, Pi cherche la réponse dans la session sans renvoyer la même tentative. Si la session est inactive sans réponse attribuable, l’étape échoue, sauf si une nouvelle tentative séquentielle a été configurée et reste disponible.

## Planification

Cron numérique à cinq champs : minute, heure, jour du mois, mois, jour de semaine (dimanche 0 ou 7). Listes, plages et pas, par exemple `0 9 * * 1-5` dans `Europe/Paris`. Une routine planifiée ne peut pas exiger de paramètre. Le bouton de pause ne bloque pas les lancements manuels.

Le serveur Pi doit tourner, pas le navigateur. Les minutes manquées et les déclenchements qui chevauchent la même automatisation sont ignorés. Une heure répétée au changement d’heure peut donc être exécutée deux fois, une heure sautée ne l’est pas. Les exécutions, les étapes à approuver et la dernière minute déclenchée sont persistées. Les envois utilisent un identifiant stable par tentative. Un arrêt brutal pendant la création d’une session peut laisser une session vide.

## Depuis le chat

Demander par exemple « Prépare une routine de bilan des changements chaque lundi à 9 h à Paris ». L’outil `satochiche__automations__proposal__make` crée un brouillon dans la session courante, à afficher avec `pi__things__workspace__open`. Fournir l’ID du projet Coding et un tableau `steps` d’objets avec `prompt` et éventuellement `approval`, `condition`, `retries`. Un brouillon est visible selon les droits de la session ; il n’est pas une tâche active. Le propriétaire vérifie la proposition, choisit d’activer ou non le planning et enregistre sa copie. L’outil ne donne ni l’historique ni les droits d’exécution du propriétaire à l’agent.

## Données et limites

60 définitions par propriétaire. Le journal conserve les exécutions actives et, au lancement, les 40 dernières terminées. Les paramètres, les consignes et les réponses des branches Mastra et la dernière réponse sont stockés en clair dans les données du plugin. Ne pas y copier de secrets. Les conversations restent dans Roam, y compris si une définition est supprimée. Les sessions commencent dans le dossier du projet, **pas** dans une copie isolée. Des workflows différents peuvent travailler en même temps sur ces fichiers.

## Développement

Dépôt indépendant du projet automatisé. Node 26.15.1 ou supérieur. SDK de test Pi Roam 1.10.0. Pour une installation depuis un autre emplacement, utiliser `pi-roam plugin install <dossier>` puis **Apply** pour les changements. Pas de dépendance d’exécution supplémentaire.

```sh
npm install --ignore-scripts
# Si la version exacte du SDK n’est pas sur le registre, à la place, sur Linux x64 dans une copie vierge :
# ./scripts/dev-local.sh ~/.local/share/pi/install/pi-roam/<version-installée>
npm run assets
npm run check
npm test
npm run test:page
CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser
```

Les tests utilisent un fournisseur fictif et un serveur temporaire, redémarré pendant l’attente d’une validation. `test/dispatch.test.ts` vérifie les courses entre annulation et envoi sur une base Chord locale, en simulant les sessions et le service Mastra. Ces tests ne sollicitent pas les projets ou modèles de l’instance active.
