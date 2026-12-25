# Session titles

Generate and update session titles across Global and all projects while preserving custom names.

## Usage

- Go to **Your settings → Your preferences → Session titles**. The mode, model, reasoning effort and length limit apply to everyone on this Pi. The interface follows Pi Roam’s language (English by default, French also available). Titles follow the language of the conversation, not the interface.
- **Auto** replaces the name Pi Roam took from the first message after a completed exchange in the main conversation. It can refine the title or update it when the subject changes. It never renames sessions in bulk or silently replaces a custom name.
- To request a title even when automatic renaming is **Off**, right-click a session in the sidebar and choose **Rename automatically**. This can replace a custom title. If the worker has just restarted and no models are ready, send a message first.
- Set the maximum length to **10–200 characters** (default 30). If neither the primary nor the shorter suggestion fits as a complete title, the plugin asks for one rewrite, then keeps the existing name.

Only one check runs per session. If exchanges finish while a check runs, the latest one is checked next, using the current settings. Explicit requests stay separate. If you edit a name while a request waits or runs, the plugin keeps your edit when it detects the change. It checks again just before writing, but SDK 1.10.0 does not provide an atomic compare-and-set operation.

## Models and data

The picker lists models in Global. The worker can use only models available to that session, and SDK 1.10.0 loads chat definitions based on models used in the session. The plugin does not change the conversation model.

- **Specific model:** only that model and provider receive excerpts. If unavailable, the title stays unchanged and a manual request reports the problem. Try again once it loads or select a model already used in this session.
- **Default:** Kimi K3.2 Flash with low reasoning effort. If Kimi is not loaded, the plugin checks the session catalog. It switches to Auto only if the catalog is complete and does not offer Kimi.
- **Auto:** prefers the session provider, then other accessible providers. It favors context windows of at least 16,000 tokens and the lowest combined input and output cost.

The selected model receives the current title and conversation excerpts (opening requests, sampled follow-ups and recent exchanges, excluding tool results). The plugin does not save the excerpts. It stores preferences and per-session title state on the server. Renaming requires the session’s `Rename` permission.

## Development

Pi Roam SDK 1.10.0, Node ≥ 26.15.1. Run `npm run check`, `npm test` and `npm run test:page`. For browser tests, set `PI_ROAM_BROWSER_TESTS=1` and `CHROMIUM_BIN` to a Chromium executable. Set `PI_ROAM_SHOTS` to a directory to capture the English settings screen.

## Français — Titres des sessions

Génère et actualise les titres des sessions dans Global et tous les projets, en respectant les titres personnalisés.

### Utilisation

- Dans **Vos paramètres → Vos préférences → Titres des sessions**, règle le mode Auto ou Désactivé, le modèle, l’effort et la longueur maximale (10 à 200 caractères, 30 par défaut). Ces préférences sont communes à toute l’installation. Le sélecteur propose les modèles de Global. La génération n’utilise que les modèles accessibles à la session concernée.
- En mode Auto, à la fin d’un échange complet de la conversation principale, le plugin remplace le nom natif tiré du premier message par un titre court dans la langue des demandes de la conversation, indépendamment de la langue de l’interface (anglais par défaut, français disponible). Il peut ensuite le préciser ou l’actualiser si le sujet évolue. L’installation ne déclenche aucun renommage en masse.
- La limite est un plafond, pas une longueur à remplir. Le modèle propose aussi une variante courte. Si les deux titres dépassent la limite ou semblent coupés, le plugin demande une reformulation une seule fois, puis conserve le titre actuel si nécessaire.
- Pour demander un titre même en mode Désactivé, fais un clic droit sur une session dans la barre latérale et choisis **Renommer automatiquement**. Si les modèles ne sont pas encore prêts après un redémarrage du worker, envoie d’abord un message dans cette session.
- Lors de la première prise en charge, un titre différent du nom natif est considéré comme personnalisé. La commande explicite permet de le remplacer. Si tu modifies le titre pendant la génération ou l’attente de cette commande, le plugin conserve ta modification dès qu’il la voit. Il vérifie encore le nom juste avant l’écriture ; le SDK 1.10.0 ne propose pas de comparaison atomique côté serveur.
- Un seul contrôle s’exécute à la fois par session. Si plusieurs échanges se terminent pendant un contrôle, seul le plus récent est repris ensuite, avec les préférences à jour. La commande explicite reste distincte des contrôles automatiques.

### Modèles et données

Le sélecteur de Global peut afficher plus de modèles que le worker n’en a chargés. Avec le SDK 1.10.0, les définitions de chat sont chargées à partir des modèles utilisés dans la session. Le plugin ne change pas le modèle de la conversation.

- **Modèle choisi explicitement** : seul ce modèle chez ce fournisseur reçoit les extraits. S’il n’est pas chargé ou accessible, le titre est conservé et la commande explicite signale le problème. Réessaie après le chargement ou choisis un modèle déjà utilisé dans cette session.
- **Par défaut** : Kimi K3.2 Flash, effort faible. Si Kimi n’est pas chargé, le plugin vérifie le catalogue de la session. Il ne passe en sélection Auto que si ce catalogue est complet et ne propose pas Kimi.
- **Sélection Auto** : le plugin privilégie un modèle disponible chez le fournisseur de la session, puis chez les autres fournisseurs accessibles. Il privilégie les fenêtres de contexte d’au moins 16 000 jetons et le coût cumulé entrée/sortie le plus bas.

Le modèle reçoit le titre actuel et des extraits de la conversation (ouverture, suite des demandes et échanges récents, sans les résultats d’outils). Le plugin ne conserve pas ces extraits. Il stocke ses préférences et l’état des titres par session sur le serveur. Les préférences sont propres à `satochiche.titles`. Le renommage requiert le droit `Rename` de la session.

### Développement

SDK Pi Roam 1.10.0, Node ≥ 26.15.1. Contrôles : `npm run check`, `npm test` et `npm run test:page`. Rechargement : `pi-roam apply`.
