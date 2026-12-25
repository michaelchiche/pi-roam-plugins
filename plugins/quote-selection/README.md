# Citer un extrait

Sélectionne un passage dans une réponse terminée de Pi.

- **Citer** ajoute l’extrait à la fin du brouillon actuel.
- **Nouvelle discussion** affiche l’extrait et la destination. Si tu veux aussi les derniers échanges, coche **Inclure le contexte** et vérifie l’aperçu. **Ouvrir le brouillon** crée une discussion privée dans le même espace, sans modifier le fil ni le brouillon d’origine. Retour te ramène au fil initial.

La nouvelle discussion garde le modèle et le niveau de réflexion du fil si le même fournisseur propose ce modèle aux nouvelles sessions. Sinon, Pi choisit le modèle par défaut de l’espace ou, s’il est indisponible, le premier modèle du fournisseur le plus proche qui en propose. Même sans modèle, tu peux ouvrir le brouillon et choisir un modèle plus tard.

Écris ton idée puis envoie le message normalement. Rien n’est envoyé automatiquement. L’extrait et le contexte éventuel sont deux citations que tu peux retirer séparément. Pi reçoit chacune sous forme de bloc de citation Markdown, distinct de ta demande.

Par défaut, seul l’extrait est repris, en texte intégral, sans pièce jointe. Le contexte facultatif reprend au maximum six messages affichés autour de l’extrait, jusqu’à la réponse citée incluse, jamais la suite. Chaque message de contexte est limité à 1 600 caractères de texte, avec `…` en cas de coupure. Ce n’est ni une copie de tout l’historique ni un lien permanent.

La sélection doit rester dans une seule réponse. Échap ferme les actions. Elles ne s’affichent pas sur les messages des personnes, en lecture seule ou en mode discussion entre personnes. La nouvelle discussion nécessite le droit de créer une session dans cet espace. L’action de citation intégrale de Pi reste disponible.

## Développement

Extension web `hermes.quote`, testée sur Pi Roam 1.10.0. Elle utilise `composerPart`, la zone `data-attach-drop`, les lignes affichées du transcript et le format natif de pastille `quote`. Le transfert est local à la page, limité à la conversation principale de la nouvelle session et consommé une seule fois. Pi gère ensuite le brouillon. Relancer le test navigateur en cas de changement du DOM ou du format des citations.

- `npm run check` et `npm test` pour les contrôles statiques et unitaires.
- `CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser` : sessions isolées et fournisseur factice local qui renvoie le dernier message reçu. Aucun appel à un LLM externe.
