# Image annotations

Pin feedback to an image and prepare a reply without changing the original. `satochiche.annotations` works with Pi Roam’s native image viewer. With `satochiche.visualizations` 0.3.0 and an active renderer, you can also annotate diagrams and charts in replies.

The controls and generated draft follow Pi Roam’s language, with English as the fallback and French available. Your comments stay exactly as you wrote them. [Guide en français](#annotations-dimages).

## Annotate an image

1. Open a file or tool image in Pi’s viewer and select **Annotate** next to the download button. In a gallery, this acts on the current image. For D2 diagrams and Flint charts, use **Annotate** above the preview.
2. Write a general comment, or click the image to place a numbered pin. Clicking again moves an empty pin. Once you enter a comment, the next click adds a new pin. You can place up to eight pins, with 2,000 characters per comment.
3. Drag a pin to reposition it. With the keyboard, press Enter on the image to place a pin at the center. Choose **Show pin** and use the arrow keys to move it. Hold Shift to move in larger steps.
4. Choose where to put your draft:
   - **New private thread** (default): select **Create thread and draft**. Pi creates a private session under the same parent with the annotated PNG, your notes and, for D2 or Flint, the original source file. It doesn’t copy the conversation history or touch the existing draft. If you can’t create a session, nothing is added to the original thread automatically.
   - **This thread**: select **Add to draft** to append your notes and the PNG to the current draft. Selected text stays intact.
5. Review the message and attachments. Pi uploads the files to the destination and shows progress and any errors in its composer. **The plugin never sends the message.**

## Cancel or retry

While Pi prepares a draft, choose **Cancel preparation**, press Escape or use **Close** to return to your notes. Preparation also stops if copying the image, creating the session or waiting for attachments takes more than 12 seconds per step. A late response won’t change a draft or open a session.

A pending request can still leave an empty private thread. In the same dialog, **Resume preparation** reuses the pending request or existing session with your latest notes. You can also switch to **This thread**. When preparation is idle, Escape asks whether to discard your annotations. Reloading the page clears them.

## Scope and privacy

The browser copies the image pixels, not the surrounding conversation. An animated image becomes a still frame. Capture is limited to 4,096 pixels per side and 8 million pixels in total. The draft lists pin positions as percentages measured from the top left. The browser’s restrictions on protected images still apply.

Annotation requires a session composer with attachment support. The plugin works only on integrated previews and native viewers it can associate with a specific conversation. In Coding, opening an image from the Files pane targets the session’s main conversation. The plugin adds no agent tools, server storage or API endpoints for annotations.

Pi uses your permissions to create the private session. The parent’s default model is used if still offered. Otherwise, the plugin picks the first available model or none if the list is empty. If the list can’t be read, Pi resolves the settings.

## Setup and checks

See the [shared installation guide](../visualizations/README.md) for dependencies and installation. From this directory, run `npm run check`, `npm test` and `npm run test:page`.

## Annotations d’images

`satochiche.annotations` fonctionne seul sur les images natives de Pi Roam. Avec le socle `satochiche.visualizations` 0.3.0 et un moteur actif, il propose aussi l’annotation des aperçus dans les réponses.

### Annoter une image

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

Voir les [instructions communes](../visualizations/README.md) pour préparer les dépendances et installer le plugin. Dans ce dossier : `npm run check`, `npm test` puis `npm run test:page` (composants dans Chromium sur un serveur réel du SDK, créations retardées ou refusées, annulation et reprise sans envoi).
