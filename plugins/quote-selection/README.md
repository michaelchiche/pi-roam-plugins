# Quote a reply

Use **Continue in a new discussion** (the branch icon next to Quote) under a completed Pi reply. Review the displayed text of the reply and up to five preceding messages, then choose **Open draft**. Turn off **Include context** to take just the reply. The draft is private, in the same workspace. This copies text, not the session history, tools or attachments. Later messages are never included.

To use only a passage, select text within a completed Pi reply. The action bar follows Pi Roam’s language (English or French, with English as the fallback). Selected text stays in its original language.

- **Quote** appends the passage to your current draft. Add your question and send it as usual.
- **New discussion** previews the excerpt and destination. To add recent messages, check **Include context** and review the preview. **Open draft** creates a private discussion in the same workspace. Your original thread and draft stay intact; use Back to return.

Nothing is sent automatically. The excerpt and optional context appear as separate quote chips you can remove independently. When you send the message, Pi receives each as a Markdown blockquote, separate from your instructions.

## What carries over

For a selection, by default only the complete selected text is copied, without attachments. Optional context includes up to six displayed messages ending with the quoted reply, never later messages. Each context message is limited to 1,600 characters; `…` indicates a cut. This is a snapshot, not a live link to the conversation.

The new discussion keeps the model and thinking level when the same provider offers the model for new sessions. Otherwise Pi uses the workspace default, then the first model from the nearest available provider. You can open a draft even when no model is available and choose one later.

Keep the selection inside one reply. Escape hides the actions. They don’t appear on people’s messages, in read-only views or in people-only chat mode. Starting a new discussion requires permission to create sessions there. Pi’s built-in action for quoting the whole reply remains available.

## Development

This web plugin uses Pi Roam 1.12.0’s `composerPart`, the `data-attach-drop` area, rendered transcript rows, the action group containing `data-transcript-quote` and native `quote` chips. The one-time handoff stays in the page and targets the new session’s main conversation. Pi then manages the draft. Re-run the browser test when the transcript DOM or quote format changes.

- `npm run check` and `npm test` run static and unit checks.
- `CHROMIUM_BIN=/path/to/chrome npm run test:browser` uses isolated sessions and a local test provider that echoes the last model input. No external model is called. Set `PI_ROAM_SHOTS` to save desktop and phone screenshots.

---

## Français · Citer un extrait

Sous une réponse terminée de Pi, clique sur **Continuer dans une nouvelle discussion** (l’icône de branche à côté de Citer). Vérifie le texte affiché de la réponse et les cinq messages précédents au maximum, puis choisis **Ouvrir le brouillon**. Décoche **Inclure le contexte** pour ne garder que la réponse. Le brouillon est privé, dans le même espace. Seul le texte est repris, sans la suite du fil, les outils ni les pièces jointes.

Pour ne reprendre qu’un passage, sélectionne-le dans la réponse.

- **Citer** ajoute l’extrait à la fin du brouillon actuel.
- **Nouvelle discussion** affiche l’extrait et la destination. Si tu veux aussi les derniers échanges, coche **Inclure le contexte** et vérifie l’aperçu. **Ouvrir le brouillon** crée une discussion privée dans le même espace, sans modifier le fil ni le brouillon d’origine. Retour te ramène au fil initial.

La nouvelle discussion garde le modèle et le niveau de réflexion du fil si le même fournisseur propose ce modèle aux nouvelles sessions. Sinon, Pi choisit le modèle par défaut de l’espace ou, s’il est indisponible, le premier modèle du fournisseur le plus proche qui en propose. Même sans modèle, tu peux ouvrir le brouillon et choisir un modèle plus tard.

Écris ton idée puis envoie le message normalement. Rien n’est envoyé automatiquement. L’extrait et le contexte éventuel sont deux citations que tu peux retirer séparément. Pi reçoit chacune sous forme de bloc de citation Markdown, distinct de ta demande.

Pour une sélection, seul l’extrait est repris par défaut, en texte intégral, sans pièce jointe. Le contexte facultatif reprend au maximum six messages affichés autour de l’extrait, jusqu’à la réponse citée incluse, jamais la suite. Chaque message de contexte est limité à 1 600 caractères de texte, avec `…` en cas de coupure. Ce n’est ni une copie de tout l’historique ni un lien permanent.

La sélection doit rester dans une seule réponse. Échap ferme les actions. Elles ne s’affichent pas sur les messages des personnes, en lecture seule ou en mode discussion entre personnes. La nouvelle discussion nécessite le droit de créer une session dans cet espace. L’action de citation intégrale de Pi reste disponible.

### Développement

Extension web `satochiche.quote`, testée sur Pi Roam 1.12.0. Elle utilise `composerPart`, la zone `data-attach-drop`, les lignes affichées du transcript et le format natif de pastille `quote`. Le transfert est local à la page, limité à la conversation principale de la nouvelle session et consommé une seule fois. Pi gère ensuite le brouillon. Relancer le test navigateur en cas de changement du DOM ou du format des citations.

- `npm run check` et `npm test` pour les contrôles statiques et unitaires.
- `CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser` : sessions isolées et fournisseur factice local qui renvoie le dernier message reçu. Aucun appel à un LLM externe.
