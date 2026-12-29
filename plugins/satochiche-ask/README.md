# Interactive choices

Let Pi ask a question in the conversation and Inbox. Pick one answer, combine several choices, type your own reply or ask for alternatives. The controls follow Pi Roam’s language (English or French, with English as the fallback). Questions, options and existing replies stay in their original language.

## Ask from Code Mode

```js
return await tools.satochiche__ask__tools__ask({
  question: "Which format would you prefer?",
  context: "For Friday’s project update.",
  options: [
    {
      label: "Memo",
      description: "One page to share",
      questions: [{ question: "Can we include details?", answer: "Yes, add links to the supporting documents." }],
      recommendation: "Anyone who misses the meeting can read it without a presenter."
    },
    { label: "Slides", description: "A presentation for the meeting" }
  ]
})
```

Write the card in the person’s language. For any nonempty list, mark exactly one option with `recommendation`, even in multiple-choice mode. Explain your preference in one short sentence (up to 180 characters). The **Recommended** badge and reason don’t change the order, select an answer or become part of the label. Older cards without a recommendation still work.

The call returns a receipt, **not an answer**. Don’t repeat the options or poll. Once the matching status message says `resolved`, call `tools.satochiche__ask__tools__read({request})` with the request ID to get `{text, kind?, selected?, note?, alternatives?}`.

## Reply to a card

- Select a card, then **Confirm**. Choose **Add a note** to qualify it or **Another option** for your own answer. Notes stay with their respective choices. Enter inserts a line break; Ctrl/Cmd+Enter submits the active editor. Reloading the whole page clears drafts; switching cards and rotating the device keep them in memory.
- With `multi: true`, check at least one choice. The summary shows exactly what will be sent. Unchecking the last choice keeps the note but disables confirmation. Use `options: []` for a text-only question.
- Read `kind` (`selection`, `custom`, or `alternatives`). For a selection, `selected` contains only the labels in display order. `note` is separate. Never infer choices by splitting `text`: older replies may have this field alone.
- Optionally include one or two `questions` on a choice (120 characters per question, 600 per answer). Use concrete questions and factual answers; don't repeat the description. Reading them does not select the option.
- **Suggest other options** opens an optional reason field. **Ask** sends a request for alternatives without sending checked choices. If `alternatives` is true in the result, no decision was made. Offer a fresh set of options based on the feedback if `ask` is available. **Decline** closes the request without asking for more options.
- **Cancel** or Escape in the reason field restores the original draft and selection. Escape closes an empty note.

## Show what one option changes

Use `comparison` **only when seeing the same example before and after helps the person decide**. Show the actual starting point, or identify an illustrative example as such. Independent alternatives, a new idea with no baseline and options that are already clear need no comparison. Don't make the two versions separate answers.

```js
// One option in options[]. For code, prefer selectable text over screenshots.
const option = {
  label: "Require braces around single statements",
  comparison: {
    kind: "code",
    before: "if (ready) save();",
    after: "if (ready) {\n  save();\n}"
  }
}
```

Use `kind: "code"` or `"text"` with two short, distinct strings (1–1,200 characters each, no Markdown fences). For a visual change use `kind: "image"` with two different `{src, alt}` previews under the same image limits as below. Use `comparison` **instead of** `image` on that option. Switch between highlighted **Differences** and **Before / after**. Selecting text or opening a pair doesn't vote. The examples aren't part of the reply. Existing cards keep their original content.

## Compare images

Each choice has its own row. A compact preview sits beside the answer. Before and after examples appear together under their answer and stack in narrow panes. Click either image of a pair to open that proposal in the same full-screen gallery as independent previews. Each illustrated option has one thumbnail (the result for a pair). Text and code examples stay on the card.

Choose **Side by side**, **Overlay** or **After only** to browse the results at full size. The gallery remembers the view between proposals but resets the zoom, pan and divider. Left/Right moves between options; Shift+Left/Right pans when zoomed. Sliders keep their own arrow keys. Swipe at fit size away from the divider to change options. Dragging the divider or panning never changes options.

Click an independent preview to enlarge it **without voting**. Use thumbnails, the arrows, Left/Right keys or a horizontal swipe at fit size to cycle through the illustrated options. Zoom up to 400% and drag to inspect details. With two or more independent previews, choose **Compare images** for side-by-side or **Overlay** views. Pick A and B if there are more than two images. Zoom (100–600%) and pan affect both images. Drag an image to pan, or focus a button and use the arrow keys. Drag the divider or use its slider to adjust the split. **Close** or Escape returns to the card with your draft intact.

```js
async function variant(path, label, alt) {
  const file = await tools.read({path})
  if (file.type !== "image") throw new Error("Expected an image")
  return {label, image: {src: `data:${file.mimeType};base64,${file.data}`, alt}}
}
return await tools.satochiche__ask__tools__ask({
  question: "Which icon should we use?",
  options: [
    {
      ...await variant("symbol.png", "Symbol", "Blue emblem on its own"),
      recommendation: "The symbol stays legible in a browser tab."
    },
    await variant("logo.png", "Full logo", "Blue emblem with the name on the right"),
    {label: "Keep the current icon"}
  ]
})
```

Use small inline PNG, JPEG or WebP data URLs (120,000 characters each, 450,000 total). Describe each image’s distinguishing features in `alt` (1–300 characters). Remote URLs, paths and SVG are rejected. Images are shared with the session, so leave out sensitive data.

## Access and testing

Both tools require Code Mode and are enabled by default in Global. The nearest **Interactive choices** settings apply. `ask` requires `read` so the agent can retrieve a reply. Enable `read` alone to allow reading earlier replies but not creating new cards. Re-enabling `read` leaves an explicitly disabled `ask` off.

The plugin checks access on each call, even in a running script. Disabling a tool doesn’t cancel an existing card. The first reply or decline by an eligible person (Editor or above) closes it. Agents with `read` in the originating session can read replies. Never ask for secrets. Pi Roam’s built-in question settings are independent.

On Pi Roam 1.12.0, run `npm run check`, `npm test` and `npm run test:page`. For browser coverage, set `PI_ROAM_BROWSER_TESTS=1`, `CHROMIUM_BIN` to a Chromium executable and `PI_ROAM_SHOTS` to a screenshot directory before running `npm test`. The test draws its own sample covers locally.

---

## Français · Choix interactifs

Choix simples ou multiples avec conseil motivé, réponse libre, précisions, nouvelles pistes et comparaison d’images.

### Utilisation

Dans Code Mode :

```js
return await tools.satochiche__ask__tools__ask({
  question: "Quel format préfères-tu ?",
  context: "Pour le compte rendu de vendredi.",
  options: [
    {
      label: "Note",
      description: "Une page à partager",
      recommendation: "Les absents pourront la lire sans avoir besoin du commentaire oral."
    },
    { label: "Diaporama", description: "Présentation en réunion" }
  ]
})
```

Dès que `options` contient un choix, renseigne `recommendation` sur **une seule** option, y compris en mode multiple. Explique en une courte phrase (180 caractères maximum), dans la langue de la personne, pourquoi tu préfères cette option pour son objectif. Le plugin affiche « Mon conseil » et la raison sans modifier l’ordre ni présélectionner de réponse. N’ajoute rien au libellé : il identifie le choix après validation. Les anciennes cartes restent lisibles sans conseil.

Le reçu est immédiat. Ne répète pas la question et n’attends pas en boucle. Après le message de statut « resolved » associé à ce reçu, appelle `tools.satochiche__ask__tools__read({request})` pour lire `{text, kind?, selected?, note?, alternatives?}`. Roam 1.10 n’inclut pas la réponse aux requêtes personnalisées dans le message de statut.

#### Préciser un choix ou relancer

- Clique sur une carte, puis sur « Valider ». « Préciser » ouvre un champ pour ce choix. « Autre réponse » permet une réponse libre. Entrée insère une ligne, Ctrl/Cmd+Entrée envoie la réponse. Chaque choix garde sa précision en mémoire lorsque tu changes de carte ou tournes le téléphone, pas après rechargement complet de la page.
- Si un point mérite une explication, ajoute `questions: [{ question: "Peut-on ajouter des détails ?", answer: "Oui, avec des liens vers les annexes." }]` à l’option. Une ou deux questions concrètes de 120 caractères maximum, réponses de 600 caractères maximum. Les déplier ne sélectionne rien.
- « Propose-moi autre chose » ouvre une demande avec motif facultatif. « Demander » répond à la carte avec `alternatives: true` et un texte explicite, sans envoyer les choix cochés. Ce n’est ni une approbation ni un refus. Si `ask` est disponible, propose une nouvelle carte avec des pistes différentes, en tenant compte du motif. « Décliner » clôt la demande sans relance.
- « Annuler » ou Échap dans le champ revient à la réponse initiale sans l’envoyer. Le brouillon libre et les cases cochées sont conservés.

Avec `multi: true`, coche au moins une option. Le récapitulatif est facultatif. Décocher la dernière case conserve la précision sans autoriser l’envoi. Le champ `kind` distingue `selection`, `custom` et `alternatives`. Lis `selected` (libellés dans l’ordre proposé) et `note` (précision ou motif) séparément. Ne déduis pas les choix des sauts de ligne de `text` : les anciennes réponses peuvent n’avoir que ce champ. Avec `options: []`, seule la saisie libre est proposée.

### Montrer ce que change une proposition

Ajoute `comparison` **uniquement si voir le même exemple avant et après aide à décider**. Pars de l’existant ou indique clairement qu’il s’agit d’un exemple fictif. N’invente pas d’état initial. Pour des idées indépendantes ou une proposition déjà claire, garde un choix simple.

```js
// Une seule réponse dans options[], pas un vote par version.
const option = {
  label: "Exiger des accolades pour une instruction isolée",
  comparison: {
    kind: "code",
    before: "if (ready) save();",
    after: "if (ready) {\n  save();\n}"
  }
}
```

Pour le code ou la rédaction, fournis deux chaînes distinctes de 1 à 1 200 caractères, sans balises Markdown (`kind: "code"` ou `"text"`). Le texte est copiable. Bascule entre « Différences » (lignes et fragments surlignés) et « Avant / après ». Pour une évolution visuelle, utilise `kind: "image"` avec deux aperçus `{src, alt}` différents, soumis aux mêmes limites que ci-dessous. Renseigne `comparison` **à la place de** `image` pour cette option. Les exemples ne sont jamais envoyés dans la réponse. Les anciennes cartes gardent leur contenu.

### Comparer des images

Chaque réponse occupe sa propre ligne. La miniature se place à côté du choix. Les exemples « Avant » et « Après » apparaissent sous leur choix et s’empilent dans un panneau étroit. Clique sur « Avant » ou « Après » pour ouvrir cette proposition dans la même galerie que les images simples. Chaque option illustrée a une seule miniature, celle du résultat pour une paire. Les exemples de texte ou de code restent dans la carte.

Passe de « Côte à côte » à « Superposer » ou à « Résultat seul » pour parcourir les maquettes en grand. La galerie conserve ce mode entre propositions et réinitialise le zoom, la position et la séparation. Les flèches ← et → changent de proposition ; avec Maj, elles déplacent les images agrandies. Quand un curseur a le focus, les flèches règlent sa valeur. À taille ajustée, balaie hors de la séparation pour changer de proposition. Déplacer la séparation ou explorer un détail agrandi ne change pas de proposition.

Pour des variantes indépendantes, montre chaque variante dans `options[].image` au lieu de la décrire uniquement. Dans l’Inbox comme dans la conversation, clique sur une image pour l’ouvrir en plein écran sans valider de choix. Les boutons, les touches ← et → ou un balayage horizontal permettent de parcourir en boucle les images de cette question, dans l’ordre des options. « Fermer » ou Échap revient à la carte en conservant le brouillon et les cases cochées.

Dans la galerie, les miniatures changent d’image. Zoome jusqu’à 400 % et fais glisser l’image pour l’explorer. À taille ajustée, le balayage change d’image. On peut mêler images et options textuelles.

À partir de deux aperçus indépendants, « Comparer les images » ouvre une vue plein écran. Avec trois images ou plus, les menus A et B permettent de choisir la paire. Le zoom (100 à 600 %) et les déplacements sont synchronisés : fais glisser une image ou utilise les flèches depuis un bouton. En mode « Superposer », déplace la séparation directement sur l’image ou utilise le curseur. « Fermer » ou Échap revient à la carte sans envoyer de réponse.

```js
async function variant(path, label, alt) {
  const file = await tools.read({path})
  if (file.type !== "image") throw new Error("Image attendue")
  return {label, image: {src: `data:${file.mimeType};base64,${file.data}`, alt}}
}
return await tools.satochiche__ask__tools__ask({
  question: "Quelle version de l’icône préfères-tu ?",
  options: [
    {
      ...await variant("symbole.png", "Symbole", "Emblème bleu seul"),
      recommendation: "Le symbole seul reste lisible dans un onglet de navigateur."
    },
    await variant("complet.png", "Logo complet", "Emblème bleu et nom sur la droite"),
    {label: "Conserver l’icône actuelle"}
  ]
})
```

Prépare des vignettes PNG, JPEG ou WebP : 120 000 caractères maximum par URL de données et 450 000 au total. Le texte alternatif (1 à 300 caractères) décrit la différence visuelle et sert de repli. Les images font partie de la demande partagée avec la session. N’inclus aucune donnée sensible. Les URL distantes, chemins et SVG ne sont pas acceptés ; le navigateur ne contacte pas de serveur d’images.

### Portée

Les deux outils passent par Code Mode. Ils sont activés par défaut dans Global. Le réglage « Choix interactifs » le plus proche de la session s’applique.

- Pour poser une question, active `ask` **et** `read`. Sans `read`, l’agent ne peut pas récupérer la réponse : il n’a donc pas accès à `ask`, même si la case reste cochée.
- Pour lire les réponses aux cartes déjà envoyées sans pouvoir en créer de nouvelles, active seulement `read`. Réactiver la lecture ne réactive pas un `ask` décoché.
- Sans Code Mode, aucun de ces deux outils n’est accessible. Le plugin ne modifie ni les réglages ni les permissions.

Le plugin vérifie `ask` et `read` à chaque appel concerné, y compris dans un script déjà lancé. Désactiver un outil n’annule pas une carte déjà envoyée. La première réponse ou le premier refus d’une personne éligible (rôle Éditeur ou supérieur) clôt la demande. Les réponses sont accessibles aux agents de la session d’origine qui disposent de `read`. Ne demande pas de secrets. Les réglages de la question native de Roam sont indépendants.

### Vérification

Sur Pi Roam 1.12.0 avec ses dépendances installées : `npm run format`, `npm run check`, `npm test`, `npm run test:page`.
