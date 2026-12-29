# Conversation minimap

Jump to your own messages from the left edge of a Pi Roam conversation. Each short line represents one of your sent messages, oldest first. The longer blue line follows your reading position. Hover or focus a line to preview it, then click or press Enter to jump immediately. Use ↑, ↓, Home and End to move between lines and Escape to dismiss the preview. On touch screens, tap a line to jump.

## Install

From the catalog root, run `pi-roam plugin install "$PWD/plugins/conversation-minimap"` and apply the change in Plugins. The web and session worker facets need no extra runtime packages. Disable it in Plugins to remove the rail.

## Long conversations

Open a conversation and the rail fills automatically. Scroll inside the rail when the lines no longer fit. Pi’s own message links jump to entries outside the rendered window. The rail stays hidden with fewer than two messages unless an indexing error needs attention.

The first visit uses the live window immediately. A read-only session worker scans older entries in small batches and sends only the signed-in reader’s message IDs and plain-text previews (up to 160 characters). The minimap never loads the old transcript into the browser to build the index. It excludes unsent drafts, other people’s messages, assistant replies, tool results, attachment contents and expanded mention context. It never submits messages or contacts an external service.

Pi Roam stores this index and a resume point on the current browser profile, separately for each person, session and conversation. **Previews are plain text in browser storage.** On return, once the conversation is readable, the rail reuses the saved marks and catches up only on gaps. Interrupted scans resume at the last completed batch. A failed scan leaves the available marks usable; the retry button restarts it. Missing, invalid or evicted indexes rebuild automatically. Without browser storage the index lasts for the page only.

## Development

Tested on Pi Roam 1.12.0. Requires `SessionHarness`, a session composer, a readable `AgentConversation` and the standard transcript DOM (`data-attach-drop`, `data-transcript-scroller`, `data-row-key`, `data-transcript-user`, `data-reveal-entry`). Without a `TranscriptEntryLink` provider, only rendered rows are available. Re-test these contracts after upgrading Pi Roam.

Run `npm install`, `npm run check` and `npm test` here. `CHROMIUM_BIN=/path/to/chrome npm run test:browser` uses an isolated server and local fake model. Set `PI_ROAM_SHOTS` for screenshots.

## Français · Navigation dans le fil

Chaque trait à gauche représente un de tes messages envoyés. Le trait bleu plus long et plus épais indique ta position. Survole un trait pour lire le début du message, clique ou touche-le pour y revenir. Au clavier, utilise les flèches haut et bas, Début et Fin, puis Entrée. Échap ferme l’aperçu.

Si les traits débordent, fais défiler la liste. Dès la première ouverture, les anciens messages sont indexés automatiquement, sans charger tout le fil dans le navigateur. Les repères disponibles restent utilisables pendant cette opération. Si elle échoue, le bouton de reprise relance l’indexation.

Le navigateur garde les identifiants de tes messages, leurs aperçus en texte clair (160 caractères maximum) et un point de reprise, séparément pour chaque personne, session et conversation. Quand tu reviens, le sélecteur utilise cet index dès que Pi confirme l’accès au fil et ne recherche que les entrées manquantes. Si le cache est effacé, il se reconstruit tout seul. L’extension ne modifie pas le brouillon.
