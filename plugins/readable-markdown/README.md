# Readable Markdown

Adds a page-wide stylesheet for Markdown in documents, replies and comments. Headings have distinct levels, quotes have a side rule, and table headers and alternating rows are easier to distinguish. Colors follow the light or dark theme.

No configuration, tools or extra runtime packages are needed. Install the folder as described in the [catalog](../../README.md). To customize the rules, edit `web.tsx`. Run `npm run check` and `npm test` against Pi Roam 1.10.0 to verify the selectors with real Markdown markup.

## Français · Markdown lisible

Une feuille de style posée pour toute la page (un `pageHold`) : dans tout le Markdown que Pi Roam rend — documents
Markdown, réponses du transcript, commentaires — les titres ont une hiérarchie visible (h1 souligné, h2 à barre
latérale, tailles décroissantes), les séparateurs sont pointillés, les citations à barre, les tableaux ont un en-tête
renforcé et des lignes zébrées. Les couleurs viennent des tokens sémantiques d'Elanor : le thème clair ou sombre reste
le vôtre.

Aucun réglage, aucun outil, aucun kind. Le style est dans `web.tsx` : c'est là qu'il s'ajuste.

Développement : avec le SDK Pi Roam 1.10.0, `npm run check` et `npm test`. Le test de page rend un vrai bloc Elanor : si le préfixe de classe du Markdown change à la mise à jour, les assertions sur les titres et les tableaux le signalent.
