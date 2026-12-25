# Choix interactifs

Choix simples ou multiples avec conseil motivé, réponse libre, précisions, nouvelles pistes et comparaison d’images.

## Utilisation

Dans Code Mode :

```js
return await tools.hermes__ask__tools__ask({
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

Dès que `options` contient un choix, renseigne `recommendation` sur **une seule** option, y compris en mode multiple. Explique en une courte phrase (180 caractères maximum), dans la langue de la personne, pourquoi tu préfères cette option pour son objectif. Le plugin affiche « Mon conseil » et la raison sans modifier l’ordre ni présélectionner de réponse. N’ajoute rien au libellé : seul celui-ci est envoyé quand la personne clique. Les anciennes cartes restent lisibles sans conseil.

Le reçu est immédiat. Ne répète pas la question et n’attends pas en boucle. Après le message de statut « resolved » associé à ce reçu, appelle `tools.hermes__ask__tools__read({request})` pour lire `{text, alternatives?}`. Roam 1.10 n’inclut pas la réponse aux requêtes personnalisées dans le message de statut.

### Préciser un choix ou relancer

- Un clic sur le libellé envoie le choix immédiatement. La bulle à côté d’un choix simple ouvre plutôt un champ de précision. « Envoyer » ou Entrée transmet le libellé et la précision ensemble. Respecte cette nuance dans la suite.
- « Propose-moi autre chose » ouvre une demande avec motif facultatif. « Demander » répond à la carte avec `alternatives: true` et un texte explicite, sans envoyer les choix cochés. Ce n’est ni une approbation ni un refus. Si `ask` est disponible, propose une nouvelle carte avec des pistes différentes, en tenant compte du motif. « Décliner » clôt la demande sans relance.
- « Annuler » ou Échap dans le champ revient à la réponse initiale sans l’envoyer. Le brouillon libre et les cases cochées sont conservés.

Avec `multi: true`, la personne peut combiner ses choix et une réponse libre. Les libellés, dans l’ordre proposé, puis le texte libre sont séparés par des sauts de ligne. Avec `options: []`, seule la saisie libre est proposée.

## Comparer des images

Pour un choix visuel, montre chaque variante dans `options[].image` au lieu de la décrire uniquement. Dans l’Inbox comme dans la conversation, clique sur une image pour l’ouvrir en plein écran sans valider de choix. Les boutons, les touches ← et → ou un balayage horizontal permettent de parcourir en boucle les images de cette question, dans l’ordre des options. « Fermer » ou Échap revient à la carte en conservant le brouillon et les cases cochées.

Le bouton sous l’image envoie le libellé. En mode multiple, coche les choix puis valide. On peut mêler images et options textuelles.

À partir de deux images, « Comparer les images » ouvre une vue plein écran. Avec trois images ou plus, les menus A et B permettent de choisir la paire. Le zoom (100 à 600 %) et les déplacements sont synchronisés : fais glisser une image ou utilise les flèches depuis un bouton. En mode « Avant / après », déplace la séparation directement sur l’image ou utilise le curseur. « Fermer » ou Échap revient à la carte sans envoyer de réponse.

```js
async function variant(path, label, alt) {
  const file = await tools.read({path})
  if (file.type !== "image") throw new Error("Image attendue")
  return {label, image: {src: `data:${file.mimeType};base64,${file.data}`, alt}}
}
return await tools.hermes__ask__tools__ask({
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

## Portée

Les deux outils passent par Code Mode. Ils sont activés par défaut dans Global. Le réglage « Choix interactifs » le plus proche de la session s’applique.

- Pour poser une question, active `ask` **et** `read`. Sans `read`, l’agent ne peut pas récupérer la réponse : il n’a donc pas accès à `ask`, même si la case reste cochée.
- Pour lire les réponses aux cartes déjà envoyées sans pouvoir en créer de nouvelles, active seulement `read`. Réactiver la lecture ne réactive pas un `ask` décoché.
- Sans Code Mode, aucun de ces deux outils n’est accessible. Le plugin ne modifie ni les réglages ni les permissions.

Le plugin vérifie `ask` et `read` à chaque appel concerné, y compris dans un script déjà lancé. Désactiver un outil n’annule pas une carte déjà envoyée. La première réponse ou le premier refus d’une personne éligible (rôle Éditeur ou supérieur) clôt la demande. Les réponses sont accessibles aux agents de la session d’origine qui disposent de `read`. Ne demande pas de secrets. Les réglages de la question native de Roam sont indépendants.

## Vérification

Sur Pi Roam 1.10.0 avec ses dépendances installées : `npm run format`, `npm run check`, `npm test`, `npm run test:page`.
