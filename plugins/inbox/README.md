# Inbox · Décisions et rapports

`hermes.inbox` ajoute dans Coding une entrée **Inbox** sous **Rechercher** (`Search` dans le shell anglais). Le raccourci et la commande « Ouvrir l’Inbox des décisions et rapports » mènent à la même vue. L’icône native en bas de la barre, la commande native et les adresses `~inbox` restent disponibles, avec le décompte de Pi.

## Utilisation

- **À décider** : questions, demandes d’accès et validations. Le badge du raccourci indique uniquement le nombre de décisions en attente, sans tenir compte des filtres. Il disparaît à zéro.
- **À lire** : seuls `hermes.reports.report` et `hermes.reports.alert` sont informatifs. Les autres types restent dans les décisions. Le producteur des rapports fournit son propre formulaire ; afficher un résumé ne valide rien. Aucun producteur n’est requis. Voir `test/reports/` pour un exemple de contrat et `model.ts` pour la liste des types reconnus.
- **Historique** : demandes clôturées, par pages de 30. La recherche porte sur les messages chargés (source, description, motif et résumé de veille), sans distinction de casse ni d’accents. Les compteurs de groupe reflètent le filtre. Échap dans la recherche réinitialise les filtres.

Exemple fictif : trois décisions et deux rapports donnent **Inbox 3**, **À décider 3**, **À lire 2**. À partir de 44 rem de largeur disponible, la première décision est sélectionnée à l’ouverture. Une nouvelle arrivée ne remplace pas la sélection. Après une réponse, la vue passe à la décision suivante encore présente ou à la plus proche restante, jamais à un rapport. Les flèches restent dans le groupe courant. Sur écran étroit, la liste s’ouvre d’abord ; « Retour à la liste » ou le retour du navigateur referme le détail ouvert depuis la liste.

## Raccourcis clavier

L’icône clavier à côté de la loupe affiche les raccourcis en vigueur. **Personnaliser les raccourcis** ouvre directement l’éditeur de Pi (*Settings → Your preferences → Keyboard shortcuts*). Chercher `Inbox` pour retrouver les dix commandes du plugin. Les changements s’appliquent en direct, sans rechargement. Si le navigateur ou le système réserve une combinaison, la remplacer dans cet éditeur.

| Mac | Windows / Linux | Action |
| --- | --- | --- |
| `⌥ ⌘ B` | `Ctrl Alt B` | Replier ou déplier la barre latérale de Coding sur ordinateur. |
| `⌥ ⌘ I` | `Ctrl Alt I` | Ouvrir cette Inbox, même avec la barre repliée. |
| `J` / `K` | `J` / `K` | Dans la liste, déplacer le focus sans ouvrir. Dans le détail, parcourir le groupe courant, sans boucler. |
| `Entrée` | `Entrée` | Ouvrir la ligne ciblée. Dans un formulaire, laisser le contrôle natif agir. |
| `Échap` | `Échap` | Revenir à la liste. Si les filtres sont affichés, les fermer et les réinitialiser d’abord. |
| `/` | `/` | Afficher la recherche et placer le curseur dans le champ. |
| `1`, `2`, `3` | `1`, `2`, `3` | Cibler ou cocher l’une des trois premières options, sans envoi. |

Avec `hermes.ask`, un chiffre donne le focus au bouton de réponse simple (**Entrée** pour confirmer) ou coche/décoche la case d’un choix multiple (**Valider** pour envoyer). Avec une question à choix de Pi, il sélectionne le bouton radio ; utiliser le bouton d’envoi du formulaire. Aucune action chiffrée sur les permissions, les approbations, les rapports ou un formulaire inconnu. Le plugin ne soumet jamais une demande à la place du formulaire.

Les touches de saisie restent disponibles dans les champs, notamment les commentaires et la recherche. Si le champ de message intercepte un raccourci, même à vide, placer le focus dans la barre latérale avant de le réessayer. Les raccourcis sont inactifs dans un brouillon non vide. Sur un clavier AZERTY, les chiffres avec Maj et la combinaison Maj + touche physique `Period` pour `/` sont également déclarés. La vue étroite conserve le tiroir natif de Coding.

## Données, droits et limites

La Thing fixe globale `hermes.inbox.inbox` est uniquement une cible de navigation : aucun message, historique, droit ou statut de lecture n’y est stocké. Le plugin n’ajoute ni route HTTP ni outil d’agent. Il lit `RequestInbox` pour la personne connectée et laisse `useRequest` et `RequestSheet` vérifier les accès et rendre les formulaires fournis par Pi et les plugins sources. Les textes natifs gardent leur langue. Le lien vers une session exige une conversation renvoyée par Pi sur une lecture fraîche ; il cible l’entrée exacte si elle est publiée, sinon la session accessible. Aucun lien n’est déduit du nom ou du projet.

Le compteur standard mélange actions et lectures. Pour les distinguer, à chaque révision, le raccourci parcourt les pages de 50 demandes en attente et ne conserve pas les contenus. La vue ouverte fait sa propre lecture. Le coût augmente avec la taille de l’Inbox ; il n’y a ni interrogation périodique ni cache persistant. En cas de perte de connexion, la liste est retirée et rechargée à la reconnexion. La sélection, le défilement et les filtres sont locaux à la vue, pas synchronisés entre appareils.

Le raccourci utilise `CodingRailSections`. Coding ajoutant aussi une ligne pour toute Thing munie d’une vue, `CodingRailRows` identifie uniquement le doublon de cette Thing fixe. Une règle CSS le masque en présence du raccourci. Revérifier les attributs `data-coding-rail` et `data-coding-item` après une mise à jour de Pi. Le plugin ne remplace aucun composant hôte.

Les raccourcis utilisent les commandes, les portées de focus et les préférences natives de Pi. La bascule appelle la commande de Coding disponible (`pi.coding.show-sidebar` ou `pi.coding.hide-sidebar`), sans stocker un deuxième état. Après une évolution du SDK ou de `hermes.ask`, revérifier ces identifiants, les marqueurs du champ vide et les sélecteurs des contrôles dans `shortcuts.tsx`. En cas de divergence entre les choix attendus et les contrôles présents, les chiffres n’agissent pas.

## Vérification locale sans activation

Node.js ≥ 26.15.1 et SDK Pi Roam 1.10.0. Dans ce dossier, avec les dépendances de développement du catalogue disponibles :

```sh
npm run check
npm test
CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser
```

`check` vérifie TypeScript, Biome et le plugin. Les tests utilisent des serveurs temporaires, un modèle simulé, des demandes fictives et une copie locale de `plugins/hermes-ask` et un producteur de rapports fictif. Sans Chromium, les quatre scénarios navigateur sont ignorés. Les tests de raccourcis incluent une plateforme Mac émulée et une réaffectation dans les préférences du compte de test éphémère. Avec Chromium, les captures sont enregistrées dans `PI_ROAM_SHOTS` ou, par défaut, `/tmp/pi-roam-shots/`. Ces commandes n’installent et ne rechargent rien sur le Pi actif.
