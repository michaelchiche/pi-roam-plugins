# Readable Markdown

Write Markdown in a session, then send it. Headings, emphasis, links, lists, tables and code appear directly in the bubble, including when you reopen the session. The draft stays plain text. The plugin also styles headings, quotes, separators and tables in replies, documents and comments using the current Elanor theme.

Install this folder as described in the [catalog](../../README.md). No settings, tools, server hooks or extra runtime packages are required. Disabling the plugin restores the original display.

## Rendering boundaries

- A page hold watches Elanor message bodies in the loaded history, including newly mounted rows. It renders a sibling with Elanor's `Markdown` for sent text from you, other people and other sessions' agents. Only the displayed version changes. The original paragraph stays in place for Pi and plugins that read it.
- Quoted replies, attachments, pending messages and custom cards keep their native UI. Text runs containing interactive mentions or over 64,000 UTF-16 units stay native. Plain text keeps its original spacing. Markdown images become links, not automatic downloads.
- `sent.tsx` depends on the transcript's sender attributes and the Elanor message body class prefix, not its hash. If the markup stops matching, messages stay native. `markdown.module.css` ships with the plugin rather than an inline style blocked by the page's content security policy.

Development: install dev dependencies with Node 26.15.1 or later. Run `npm run check` and `npm test` with Chrome or Chromium available (`CHROMIUM_BIN` can point to it). The Pi Roam 1.12 SDK runs component tests plus a complete send and reload on an isolated server with a fake model, on desktop and phone.

## Français · Markdown lisible

Écris ton message en Markdown et envoie-le. Titres, gras, italique, liens, listes, tableaux et code s’affichent directement dans la bulle, y compris dans l’historique. Le brouillon et le texte envoyé ne changent pas. Les réponses et documents reprennent les couleurs du thème clair ou sombre.

Aucun réglage. Les citations, les pièces jointes, les messages en attente et les blocs qui contiennent une mention interactive gardent leur affichage natif, tout comme les blocs de plus de 64 000 unités UTF-16. Les images Markdown deviennent des liens. Désactiver le plugin rétablit l’affichage d’origine.
