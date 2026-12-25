# Annotations d’images

`hermes.annotations` fonctionne seul sur les images natives de Pi Roam. Avec le socle `hermes.visualizations` 0.3.0 et un moteur actif, il propose aussi l’annotation des aperçus dans les réponses.

## Annoter une image

1. Clique sur **Annoter** au-dessus d’un diagramme D2 ou d’un graphique Flint. Pour une image jointe ou issue d’un outil, ouvre-la dans la visionneuse de Pi et choisis **Annoter** à côté du téléchargement. Dans une galerie, c’est l’image affichée qui compte.
2. Écris un commentaire général, ou clique dans l’image pour placer un repère numéroté. Une fois son commentaire écrit, un autre clic crée le suivant. Avant cela, un autre clic déplace le repère vide. Tu peux aussi faire glisser un numéro, le supprimer ou utiliser **Voir le repère** puis les flèches (Maj pour un grand pas). Au clavier, Entrée sur l’image place le repère au centre. Jusqu’à huit repères, 2 000 caractères par remarque.
3. Choisis la destination et prépare le brouillon :
   - **Nouveau fil privé** (par défaut) crée une session privée à côté de la session d’origine, avec les réglages de son parent. Elle reprend la copie PNG, les remarques et, pour D2 ou Flint, le fichier source. Elle **ne duplique pas l’historique**. Le brouillon initial reste en place. Si tu n’as pas le droit de créer une session, le plugin ne bascule pas de lui-même vers le fil d’origine.
   - **Ce fil** ajoute la copie PNG et les remarques à la fin du brouillon de cette conversation, sans remplacer le texte sélectionné.
4. Relis le message et vérifie les pièces jointes. **Le plugin ne l’envoie pas.** La préparation charge les fichiers dans la destination via le mécanisme de pièces jointes de Pi ; son état, ses permissions et ses éventuelles erreurs restent visibles dans le brouillon. Seule ta commande d’envoi lance le message.

**Si la préparation tarde**, clique sur **Annuler la préparation**, appuie sur Échap ou utilise **Fermer**. Tu retrouves tes remarques et tes repères modifiables. Au bout de 12 secondes d’attente pour une même étape (copie de l’image, création du fil ou disponibilité des pièces jointes), la préparation s’interrompt aussi. Aucune réponse tardive n’ajoute de texte ou de fichier et ne change de fil.

La création déjà demandée à Pi peut aboutir à un **fil privé vide**. Dans cette même fenêtre, **Reprendre la préparation** réutilise la demande en cours ou le fil déjà créé, avec tes dernières remarques. Tu peux aussi choisir explicitement **Ce fil**. Hors préparation, Échap propose d’abandonner tes notes ; recharger la page les efface.

L’original n’est jamais modifié. Le navigateur travaille sur les pixels de l’image, pas sur une capture de la conversation. Une animation devient une image fixe. La copie est limitée à 4 096 px par côté et 8 millions de pixels. Les numéros sont reliés aux points visés, également indiqués dans le texte en pourcentages depuis le coin supérieur gauche.

L’annotation nécessite un compositeur de session et la prise en charge des pièces jointes. Elle ne s’applique pas à toutes les images de la page : elle cible les rendus intégrés et les visionneuses d’images natives de Pi quand le fil qui les a ouvertes est identifiable. Dans Coding, un fichier ouvert directement depuis le volet Fichiers est rattaché au fil principal de cette session. Pas de capture de pixels protégés par le navigateur.

`web.tsx` enregistre une contribution `composerPart` sans commande d’envoi. Chaque aperçu est relié au compositeur de sa zone. L’intégration aux visionneuses suit l’ouverture demandée par la personne, sans observateur permanent du document. La nouvelle session est créée avec les droits de la personne via `SessionWorkspace`, `shared: false` et un brouillon `Composer` natif. Aucun outil d’agent, stockage serveur ou point d’accès supplémentaire pour les annotations.

Le nouveau fil conserve le modèle par défaut du parent uniquement si le fournisseur le propose encore. Sinon, le plugin choisit le premier modèle proposé par Pi (`firstOffered`), ou aucun modèle si la liste est vide. Si cette liste est inaccessible, Pi résout lui-même les réglages.

Voir les [instructions communes](../visualizations/README.md) pour préparer les dépendances et installer le plugin. Dans ce dossier : `npm run check`, `npm test` puis `npm run test:page` (pages simulées du SDK, créations retardées ou refusées, annulation et reprise sans envoi).
