# Automations 0.3 — Mastra et Pi

Opt-in `workflow: true, mastra: true`. Les routines et les workflows sans cette option restent dans le moteur V1. La table `accounts` reste en version 1 (nouveaux champs JSON optionnels), `Store` et le tableau de bord passent à la version 4. La proposition conversationnelle reste une proposition V1 : pas de commande d’activation ou de lancement pour un agent.

## Configuration facultative du serveur Pi

Le service distant n’est pas inclus. Il doit implémenter le contrat ci-dessous : une installation standard de Mastra Studio ne suffit pas. Ne configurez rien pour utiliser les routines et le moteur séquentiel local. Pour les workflows Mastra, définir ces variables dans l’environnement du processus serveur Pi puis le redémarrer :

- `PI_AUTOMATIONS_MASTRA_URL` : URL HTTPS complète de la route POST dédiée, sans identifiants, paramètres ni fragment. Redirections interdites.
- `PI_AUTOMATIONS_MASTRA_KEY_FILE` : chemin absolu d’un fichier ordinaire privé (0600, propriétaire du processus Pi, pas de lien symbolique), contenant un jeton de service de 48 caractères alphanumériques, `_` ou `-`. Ne pas le versionner. Si la configuration est absente ou incorrecte, le lancement Mastra échoue sans basculer vers le moteur local.

## Contrat du service

- Requête JSON avec authentification Bearer : `{id,stages:[{size,approval}],op,index?}`. Les identifiants des projets, consignes et réponses ne sont pas transmis. `id` est l’UUIDv7 généré par Pi. `op` vaut `start`, `inspect`, `cancel`, `answer` ou `approve` ; seuls les deux derniers nécessitent un index absolu à partir de 0. Aucune autre clé acceptée. Réponse : `status`, `agents` attendus et éventuel index d’accord. La forme est contrôlée aux deux extrémités. Un événement répété n’exécute pas une seconde fois une étape déjà franchie.
- Le jeton de service, commun au serveur Pi, ne représente pas un utilisateur. Le contrôle par propriétaire se fait dans Pi : tableau de bord réservé, exécutions recherchées dans les données du demandeur, accord pour l’index en attente seulement. L’identité de service peut faire progresser les marqueurs Mastra mais ne peut pas fabriquer un accord humain dans Chord. Les droits système des agents ne sont pas cloisonnés par cette route.

## Progression, annulation et reprise

Le moteur Mastra choisit les étapes à réveiller. Pi refuse toute demande incohérente avec les réponses et validations déjà enregistrées. `parallel` joint l’étape au groupe précédent. Une approbation au début d’un groupe ne prend aucune session ; le formulaire n’autorise pas une seconde approbation au milieu. Les groupes se rejoignent avant le suivant. Maximum 20 étapes, 3 par groupe ; ce n’est pas une limite globale par machine. Pas de graphe arbitraire, de conditions, de relance automatique d’un tour ni de permissions MCP/skills personnalisées dans ce mode.

L’exécution fige le workflow. Pi enregistre les sessions puis réserve durablement chaque envoi par comparaison de l’état précédent. Une réponse est enregistrée dans Pi **avant** confirmation à Mastra. Seule une réponse unique attribuée au plugin et à l’étape est acceptée. Les réponses et le texte du groupe sont limités à 64 000 caractères, le cumul des réponses à 256 000 par exécution. Le plugin conserve ces données en clair dans l’historique personnel. Les modèles et outils appelés par Pi peuvent recevoir les consignes. Une session privée n’est ni un bac à sable ni un répertoire indépendant.

- Une coupure à la création peut laisser une session vide. Entre réservation et livraison, le plugin préfère échouer plutôt que renvoyer une consigne incertaine. Pas de garantie d’exécution exactement une fois des effets extérieurs. Une reprise ne relance pas les branches déjà traitées.
- Un problème de transport ou de lecture est retenté jusqu’à trois erreurs consécutives, pas le prompt. Trente réponses `running` consécutives du moteur (transition bloquée) entraînent une mise en échec. Pas de délai pour un agent ou un humain attendu en `suspended`. Un arrêt provoque une tentative d’annulation distante et d’arrêt des sessions en cours ; consulter le journal si l’arrêt n’est pas confirmé.
- Monter une seule instance Mastra sur la base. Les transitions réseau pour un même identifiant sont sérialisées dans le processus Mastra, jamais les tours des agents. Pas de purge automatique des définitions et états Mastra lorsque l’historique Pi tourne. Ne pas modifier les définitions techniques depuis Studio.

## Édition et compatibilité

`editor.tsx` détient le même brouillon pour la liste et le canevas. `timeline.ts` conserve au plus 50 versions des étapes en mémoire et regroupe les frappes rapprochées. La `key` locale disparaît avant l’enregistrement. Deux champs facultatifs de `Step` restent dans le JSON privé Pi : `title` (80 caractères) et `offset` (deux entiers de −2 000 à +2 000). Ils ne sont ni rendus dans les prompts, ni transmis à Mastra. Les anciennes définitions n’ont pas à être réécrites. Pas de modification de la table, du format de proposition, du service, de l’identité de service ou des définitions dynamiques.

`canvas-actions.ts` transforme le brouillon en groupes de `Step` valides, sans moteur de graphe ou planificateur supplémentaire. Les liaisons proposées sont des réordonnancements à confirmer ; les cycles et liens déjà présents sont refusés. Une séparation ou duplication conserve l’accord du groupe initial. Un agent soumis à validation ne peut pas rejoindre un groupe non protégé. Le retrait du leader transfère l’accord au leader suivant. L’ordre visuel n’est jamais utilisé pour lancer un agent. `studio-panels.tsx` ne fait qu’afficher l’ordre et des entrées symboliques pendant une simulation.

`canvas-layout.ts` demande à D2 une disposition ELK à partir de la seule structure des groupes. Le worker D2 local est sérialisé et sa compilation réutilisée pour les déplacements. La géométrie des cartes est ajustée sur une copie de la définition puis **D2** trace les courbes. Le SVG reste une image ; des boutons HTML sont placés aux coordonnées D2. Environnements de moins de 640 px de largeur utile : disposition verticale, sans appliquer les décalages manuels. Le panneau se superpose si l’éditeur entier fait moins de 744 px. La liste conserve également son plan D2 compact avec les validations. Aucun service externe pour les diagrammes.

## Vérification

Le navigateur de test ouvre un Pi jetable et compile les diagrammes en local (`@d2lang/d2` 0.5.0, fichiers distribués dans `vendor/` avec licences, régénérables par `npm run assets`). Le scénario teste la manipulation des blocs, le refus des cycles, les jonctions, le retour en liste, la sauvegarde et la réouverture ainsi que les vues étroites. La suite de pages simule `saveRun` sans exécution réelle. `PI_ROAM_BROWSER_TESTS=1` et `CHROMIUM_BIN` permettent d’inclure Chromium dans `npm test`.

`test/mastra-integration.ts` utilise uniquement un conteneur **de test** exposé sur une boucle locale distincte du port réel, des identités factices et des modèles scriptés. Lancer depuis le dossier du plugin avec `MASTRA_LAB_URL=http://127.0.0.1:<port-isolé>` et `MASTRA_LAB_KEY=/tmp/<laboratoire>/fake/automations` :

```sh
node --import @earendil-works/pi-roam/v1/testing/register --test --test-timeout=185000 test/mastra-integration.ts
```

Avant tout retour au plugin 0.1, arrêter les planifications Mastra et terminer ou annuler les exécutions Mastra dans la version 0.2. Ne pas laisser le scheduler 0.1 traiter des exécutions Mastra actives. Les procédures de restauration du serveur sont séparées des données Chord.
