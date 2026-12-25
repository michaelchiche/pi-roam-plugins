# Model favorites

Select the star next to a model to pin it without changing your active model. Select the star again to unpin it. With the keyboard, highlight a row and press **Alt+Enter**. Enter alone still selects the model. Search keeps its usual relevance order.

Favorites are stored per user and device in the browser. Provider IDs distinguish models with the same name. The plugin does not contact providers or change the **Change model…** command.

Requires Pi Roam 1.10.0, Node.js ≥ 26.15.1 and `patch`. Run `npm install --ignore-scripts` and `npm run assets` in this folder before installing it with `pi-roam plugin install "$PWD"`.

The SDK has no per-row extension point. The build prepares a local copy of its picker and applies `scripts/picker.patch` without changing Pi Roam or `node_modules`. Check this patch and regenerate the assets after each SDK upgrade. Disable the plugin to restore the native picker.

## Français · Modèles favoris

Cliquer sur l’étoile d’un modèle pour le placer en tête du sélecteur, sans changer de modèle. Un second clic le remet dans son groupe. Au clavier, surligner une ligne avec les flèches puis utiliser **Alt + Entrée**. Entrée seule sélectionne le modèle. Pendant la recherche, les étoiles restent accessibles et l’ordre de pertinence est conservé.

Les favoris sont enregistrés dans le navigateur par Pi Roam, par personne et par appareil. L’identifiant du fournisseur distingue deux modèles homonymes. Un modèle indisponible ne s’affiche pas. Aucune requête réseau ni modification des fournisseurs. Le menu de commandes « Change model… » est indépendant.

### Installation

Pi Roam 1.10.0, Node ≥ 26.15.1 et `patch` requis. Depuis ce dossier :

```sh
npm install --ignore-scripts
npm run assets
npm run check
npm test
CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser
pi-roam plugin install "$PWD"
```

Le plugin remplace le composant `ModelPicker` via le registre web. Le SDK ne propose pas de point d’extension par ligne : `npm run assets` prépare dans `vendor/` une copie locale du sélecteur fourni par le SDK et y applique `scripts/picker.patch`. La copie précédente est conservée si la lecture du SDK ou l’application du patch échoue. Le script ne modifie ni l’installation de Pi Roam ni `node_modules`. À chaque changement de version, revoir le patch et régénérer les fichiers avant de réactiver le plugin. Désactiver `satochiche.favorites` rétablit le sélecteur natif.
