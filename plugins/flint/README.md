# Flint charts

Enable [Inline visualizations](../visualizations/README.md) and `satochiche.flint`. D2 is not required. Ask for a fenced `flint` block in a completed answer with one JSON object and no JavaScript. For example, using fictional data:

```flint
{"type":"bar","x":"Stage","y":"Seconds","data":[{"Stage":"Read","Seconds":4},{"Stage":"Analyze","Seconds":12},{"Stage":"Validate","Seconds":7}]}
```

- Choose `bar`, `line`, `area`, `scatter`, `pie`, `doughnut`, `grouped` or `stacked`. Set `x` and `y` to column names. Use numbers for `y` and for both axes of `scatter`. Set `color` to a series column for grouped or stacked bars. A `bar` with `color` groups the series rather than summing them.
- `title` and `semantic_types` are optional. The plugin also accepts a subset of [Microsoft Flint](https://microsoft.github.io/flint-chart/) input using `data.values`, `chart_spec.chartType`, `chart_spec.encodings` and optional `chart_spec.title`.
- **Show data** opens all rows, even when the preview shows only some categories. **Show code** reveals the original JSON. Controls, generated titles and validation errors follow Pi Roam’s language setting, with English as the fallback. Field names, values and supplied titles are preserved.

Rendering stays in the browser. No remote data, callbacks or raw Chart.js options. Limits: 64,000 characters, 1,000 rows, 16 series, 32 slices.

## Français

`satochiche.flint` affiche les graphiques de données dans les réponses terminées. Il nécessite le socle `satochiche.visualizations` 0.3.0, pas D2. Le bouton Annoter apparaît avec `satochiche.annotations` et un compositeur disponible.

Pour un graphique, insérer un bloc `flint` contenant un seul objet JSON, sans JavaScript. Exemple avec données fictives :

```flint
{
  "type": "bar", "title": "Durée par étape", "x": "Étape", "y": "Secondes",
  "data": [{"Étape":"Lecture","Secondes":4},{"Étape":"Analyse","Secondes":12},{"Étape":"Validation","Secondes":7}]
}
```

- Types courts : `bar`, `line`, `area`, `scatter` (deux champs numériques), `pie`, `doughnut`, `grouped`, `stacked`. `x` désigne la catégorie ou l’abscisse, `y` la valeur numérique. `color` désigne la série (obligatoire pour `grouped` et `stacked`). Une barre simple (`bar` ou `Bar Chart`) avec `color` devient un graphique à barres groupées pour ne pas additionner des séries différentes. Les champs pointent vers des colonnes de `data`, qui contient les lignes. `title` et `semantic_types` sont facultatifs.
- Variante native : sous-ensemble de `ChartAssemblyInput` : `data.values`, `semantic_types` (chaînes), `chart_spec.chartType`, `chart_spec.title` et `chart_spec.encodings` (`x` et `y`, avec `color` facultatif, `group` pour les barres groupées ; `color` et `size` pour les secteurs). Chaque champ est une chaîne ou `{ "field": "nom" }`. Exemples de `chartType` : `Bar Chart`, `Line Chart`, `Scatter Plot`, `Pie Chart`.
- [Flint de Microsoft](https://microsoft.github.io/flint-chart/) compile la spécification avec `assembleChartjs`. Son moteur Chart.js dessine le graphique et ses infobulles. Si Flint limite le nombre de catégories visibles, la mention « Graphique partiel » précise combien sont affichées. **Voir les données** ouvre le tableau accessible complet, y compris les lignes absentes du dessin.

Limites : 64 000 caractères, 1 000 lignes, 16 séries, 32 secteurs. Pas de données distantes, de fonction, de configuration brute du moteur graphique ou de code exécutable. Les données restent dans le navigateur.

Voir les [instructions communes](../visualizations/README.md) pour préparer les dépendances, installer le plugin et lancer les tests.
