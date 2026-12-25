# Visualisations en ligne

`hermes.visualizations` est le socle commun pour les **réponses terminées** de Pi Roam. Les aperçus apparaissent à l’emplacement des blocs Markdown, y compris dans les anciennes réponses. Le Markdown, les messages des personnes, les documents et les widgets ne sont pas modifiés.

## Migration depuis 0.2.0

Pour retrouver toutes les fonctions, mettre à jour le socle existant puis installer les trois plugins ci-dessous. **Le socle seul ne fournit plus de moteur ni d’annotations.** Ne pas installer une deuxième copie de `hermes.visualizations`. Terminer les annotations en cours avant de recharger la page.

- [Diagrammes D2](../d2/README.md) (`hermes.d2`) : blocs `d2`, contraste et zoom.
- [Graphiques Flint](../flint/README.md) (`hermes.flint`) : blocs `flint`, formats JSON court et natif, limites, infobulles et tableaux.
- [Annotations d’images](../annotations/README.md) (`hermes.annotations`) : action facultative sur les rendus et sur les images natives, utilisable même sans le socle pour ces dernières.

[Code et différences](../code-diff/README.md) continue d’utiliser `hermes.visualizations.code-blocks` sans dépendre des moteurs. Couper un moteur, par exemple `pi-roam plugin off hermes.d2`, laisse son code lisible sans affecter l’autre moteur. Le réactiver avec `pi-roam plugin on hermes.d2`.

## Installation locale

Depuis la racine du catalogue, avec Node ≥ 26.15.1 et le SDK de Pi Roam 1.10.0. Retirer de la boucle les plugins facultatifs non souhaités. Garder les dossiers frères dans le catalogue : `--install-links` installe une copie du contrat public du socle, pas un lien symbolique vers un autre plugin. Après une évolution du contrat, renouveler cette copie pour chaque consommateur.

```sh
for p in visualizations d2 flint annotations; do
  (cd "plugins/$p" && npm install --install-links --ignore-scripts && npm run --if-present assets) || exit 1
done
```

Si le SDK n’est pas publié sur npm, utiliser **à la place**, dans une copie propre sous Linux x64, la release installée contenant `node_modules/` et `node/bin/` :

```sh
for p in visualizations d2 flint annotations; do
  plugins/visualizations/scripts/dev-local.sh /chemin/absolu/vers/la/release "$p" || exit 1
done
```

Conserver les dépendances locales et les assets D2. Sur une **nouvelle** instance :

```sh
pi-roam plugin install "$PWD/plugins/visualizations"
pi-roam plugin install "$PWD/plugins/d2"
pi-roam plugin install "$PWD/plugins/flint"
pi-roam plugin install "$PWD/plugins/annotations"
```

## Fonctionnement

- Le plugin fournit `AnswerFoot` via le registre de composants Pi Roam et rappelle `BuiltIn`. Il ne remplace ni le transcript ni le moteur Markdown. Le pied n’est monté qu’à la fin de la réponse : le code peut apparaître pendant la rédaction.
- `blocks.ts` rapproche les blocs fermés d’Elanor et les extraits de la réponse par texte **et occurrence**, sans sélectionner les autres conversations. `inline.tsx` ajoute un portail React au bloc d’origine. La structure des attributs `data-…` de Roam et d’Elanor est un point à vérifier à chaque mise à jour. Pas de modification des fichiers internes ; si le rapprochement échoue, le code reste affiché. Une autre extension remplaçant `AnswerFoot` peut entrer en conflit (une seule gagne).
- `contract.web.ts` expose le registre `Renderers` et le composant optionnel `VisualAnnotation`. Chaque moteur contribue son langage en minuscules et son composant via `collect`. En cas de doublon, `collectedByKey` signale le conflit et retient la première contribution par nom de plugin.
- Le composant facultatif `hermes.visualizations.code-blocks` reçoit `markdown` et, si des moteurs sont actifs, `reservedLanguages?: ReadonlySet<string>`. Il doit laisser tous les langages de cet ensemble aux moteurs, pas seulement les aperçus réussis. Les deux déclarations du composant (`code-slot.ts` et `../code-diff/slot.ts`) doivent rester alignées. Un ancien consommateur peut ignorer la propriété ; mettre également [Code et différences](../code-diff/README.md) à jour pour éviter les doubles rendus des moteurs tiers.
- Seuls les langages actifs comptent dans la limite de 12 aperçus par réponse. Le code est masqué après un rendu réussi ; **Voir le code** le réaffiche. En cas d’erreur, le code reste visible avec un bouton **Réessayer**.

## Vérification

```sh
for p in visualizations d2 flint annotations; do
  (cd "plugins/$p" && npm run check && npm test) || exit 1
done
(cd plugins/annotations && npm run test:page) || exit 1
cd plugins/visualizations
npm run test:page
CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser
```

La suite navigateur demande les quatre dossiers préparés. Elle charge des plugins séparés dans des instances jetables avec un modèle simulé : D2 ou Flint seuls avec le socle, les deux sans annotations, tous ensemble, et la galerie avec les annotations seules. `test/gallery-worker.ts` fournit deux images fictives uniquement pour ce dernier test. Les tests ne touchent pas aux sessions de travail.
