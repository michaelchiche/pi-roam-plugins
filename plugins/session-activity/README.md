# Session activity

The six-dot activity indicator replaces the browser tab icon while Pi works on the current session. When work finishes, stops or fails, the original icon returns. Each tab tracks its own session independently. Pair it with [Browser tab titles](../tab-title/) to show the session name as well.

The plugin reads only `activity.attention`. It never opens messages or polls the server. It follows the system color scheme and stays still when reduced motion is enabled. Browsers may throttle background tabs.

Install from this directory with `pi-roam plugin install "$PWD"`. See the [catalog](../../README.md) for browser tests.

## Français · Activité de la session

Les six points de la barre latérale s’animent à la place de l’icône de Pi Roam dans l’onglet du navigateur. Quand Pi termine, s’arrête ou échoue, l’icône d’origine revient. Chaque onglet suit la session qu’il affiche, même quand un autre onglet est au premier plan. Le titre reste géré séparément, notamment par `satochiche.tabtitle`.

Le plugin web lit uniquement l’état `activity.attention` de la session, sans lire les messages ni interroger périodiquement le serveur. Il adapte les couleurs au thème système. Avec la réduction des animations, les points restent fixes. Certains navigateurs ralentissent ou suspendent l’animation des onglets en arrière-plan.

Installation depuis ce dossier : `pi-roam plugin install "$PWD"`. Pour le développement avec le SDK Pi Roam 1.10.0 : `npm install --ignore-scripts`, `npm run check`, puis `CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser`.
