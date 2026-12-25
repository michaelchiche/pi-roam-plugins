# Modèles favoris

Cliquer sur l’étoile d’un modèle pour le placer en tête du sélecteur, sans changer de modèle. Un second clic le remet dans son groupe. Au clavier, surligner une ligne avec les flèches puis utiliser **Alt + Entrée**. Entrée seule sélectionne le modèle. Pendant la recherche, les étoiles restent accessibles et l’ordre de pertinence est conservé.

Les favoris sont enregistrés dans le navigateur par Pi Roam, par personne et par appareil. L’identifiant du fournisseur distingue deux modèles homonymes. Un modèle indisponible ne s’affiche pas. Aucune requête réseau ni modification des fournisseurs. Le menu de commandes « Change model… » est indépendant.

## Installation

Pi Roam 1.10.0, Node ≥ 26.15.1 et `patch` requis. Depuis ce dossier :

```sh
npm install --ignore-scripts
npm run assets
npm run check
npm test
CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser
pi-roam plugin install "$PWD"
```

Le plugin remplace le composant `ModelPicker` via le registre web. Le SDK ne propose pas de point d’extension par ligne : `npm run assets` prépare dans `vendor/` une copie locale du sélecteur fourni par le SDK et y applique `scripts/picker.patch`. La copie précédente est conservée si la lecture du SDK ou l’application du patch échoue. Le script ne modifie ni l’installation de Pi Roam ni `node_modules`. À chaque changement de version, revoir le patch et régénérer les fichiers avant de réactiver le plugin. Désactiver `hermes.favorites` rétablit le sélecteur natif.
