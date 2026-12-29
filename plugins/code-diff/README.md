# Code and diffs

Install [Inline visualizations](../visualizations/README.md) first, then enable `satochiche.diffs`. It adds line numbers and syntax highlighting to fenced code in completed Pi Roam answers. Comparisons run locally and leave the original Markdown intact.

- Use a `diff` or `patch` fence for a Git patch or a signed excerpt. Hunk headers (`@@`) set the line numbers. Put a path such as `src/instrumentation.ts:34` in inline code immediately above the block if the patch has no file header.
- To compare two snippets, put **Before:** on its own line, then a fenced block with a language, **After:** and a second block with the same language. **Avant :** and **Après :** also work, regardless of the interface language. Put any file path before the first label.
- Choose **Unified**, **Side by side** or **Source**. The default switches to two columns at 670 px. Copy takes the patch or the updated version; open **Source** to copy the original version.

Open, ambiguous and oversized blocks keep the native rendering. Limits: 600 lines or 60,000 characters per block, 20 previews per answer. Registered visualization languages remain available to their own renderers. Controls follow the Pi Roam language setting, with English as the fallback.

## Français

`satochiche.diffs` enrichit les blocs de code des réponses terminées dans Pi Roam sans modifier le Markdown. Il utilise l’emplacement `satochiche.visualizations.code-blocks` de l’extension locale de visualisation (à installer en premier avec le fichier `code-slot.ts`). Il n’envoie pas le code à un service externe.

- Le chemin affiché vient des en-têtes Git, sinon d’un chemin unique en code en ligne dans le paragraphe ou titre précédent (par exemple `src/instrumentation.ts:34`). Pour une comparaison, le placer avant le libellé Avant. Un clic ouvre le fichier si la session fournit un lien. Sans chemin explicite, aucun nom n’est inventé.
- Utiliser une clôture Markdown `diff` ou `patch` pour un extrait signé ou un patch Git. Les en-têtes `@@` donnent les vrais numéros. Sans en-tête, les numéros sont relatifs à l’extrait.
- Pour comparer deux versions, écrire un paragraphe **Avant :**, un bloc avec langage, **Après :**, puis un bloc du même langage. Les libellés anglais Before / After conviennent aussi. Pas de rapprochement de deux blocs sans ces libellés.
- La vue passe à deux colonnes dès 670 px utiles. Les boutons Unifié, Côte à côte et Source priment sur la largeur. La copie de la barre prend le patch original ou la version après ; Source permet de copier la version avant. Le bouton de copie de la réponse garde le Markdown original.
- Les extraits de code ordinaires indiquent leur langage et leurs numéros de ligne. Les blocs sans langage, le texte brut et les langages `d2`, `flint` et `mermaid` restent réservés au rendu natif ou à leur moteur.

Avec le [socle de visualisation](../visualizations/README.md) à jour, la propriété facultative `reservedLanguages` de `code-blocks` exclut aussi **tous les langages enregistrés** par les moteurs, avant même la recherche de paires Avant / Après. Cela vaut aussi en cas d’erreur de rendu ou de dépassement de la limite d’aperçus. Avec un ancien socle, le plugin conserve ses exclusions historiques ; mettre les deux plugins à jour pour les moteurs tiers.

Calcul local par `@pierre/patches` (WebAssembly, lignes et mots), coloration Shiki partagée par Pi Roam. Activation à proximité de l’écran. Repli sur le rendu natif en cas d’ambiguïté, de bloc ouvert ou de taille excessive (600 lignes ou 60 000 caractères par bloc, 20 rendus par réponse). Les extraits diff sans nom de fichier utilisent une heuristique pour TypeScript. Les documents et les outils ne sont pas modifiés.

Développement : avec les dépendances Pi Roam 1.12.0, `npm run check`, `npm test`, `npm run test:page` (ajout et retrait des réservations dans Chromium sur un serveur de test réel) puis `npm run test:browser` (Chromium et les dossiers frères `visualizations` et `d2` préparés, y compris les assets D2, nécessaires pour ce test uniquement). Pour désactiver, couper `satochiche.diffs` dans les plugins, sans enlever le socle de visualisation.
