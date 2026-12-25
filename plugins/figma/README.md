# Figma MCP

Connect Pi Roam to the official Figma MCP server at `https://mcp.figma.com/mcp`. **Figma must approve registration of the Pi Roam OAuth client.** If registration returns HTTP 403, ask Figma to approve that client before retrying. This plugin never registers under another name.

## Connect an account

1. Install from the catalogue root: `pi-roam plugin install "$PWD/plugins/figma"`. As a Pi owner, open **Preferences → Figma MCP**. Projects on this Pi share one account, so review both MCP server access and Figma permissions first.
2. Select **Connect to Figma** and open **Authorize Pi Roam on Figma**. Once authorized, check the connection status in preferences.
3. If the browser runs on another machine, the callback to `127.0.0.1` may not open. Copy the full URL from the address bar into the masked **Figma callback URL** field in preferences and choose **Confirm URL**. **Never send a callback URL or code in chat.** Each attempt expires after ten minutes or when replaced. Restart sign-in if the token exchange fails.

The settings and callback page follow Pi Roam’s language (English by default, French available). Agents can check the connection with `satochiche__figma__auth__status` but cannot start or finish sign-in or obtain the authorization link. Pi provides `mcp__figma__*` tools subject to access permissions. **Disconnect** removes the local connection. Revoke access in Figma separately if needed.

## Storage and upgrades

The server uses Authorization Code with PKCE, verifies the loopback callback and its `state`, and stores encrypted credentials in Pi’s `Secrets` vault. It registers the native `figma` MCP server in Global after the exchange. Switching accounts keeps the old credentials until the new ones are saved. Concurrent requests share one token refresh; a late response cannot restore a disconnected account.

Credentials registered under any other OAuth client name are not used for sign-in or refresh, nor deleted on read. **Plan to reconnect** before migrating a live instance. The settings and backend contracts now carry translatable error messages (v2); the read-only agent status and stored document remain v1.

## Offline checks

From the plugin directory: `npm install --ignore-scripts`, `npm run check`, `npm test`. For desktop and mobile checks, run `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/path/to/chrome npm test`. Tests use simulated responses and a temporary loopback server, never a Figma account.

---

## Français · Figma MCP

Ce connecteur utilise le serveur officiel `https://mcp.figma.com/mcp` et demande à Figma d’enregistrer le client **Pi Roam**. L’autorisation dépend de Figma : un refus HTTP 403 bloque toute nouvelle connexion. Dans ce cas, demander l’autorisation du client à Figma ; le plugin ne se présente jamais sous une autre identité.

### Connexion et droits

Un propriétaire de Pi ouvre **Préférences → Figma MCP**, choisit **Se connecter à Figma**, puis ouvre le lien d’autorisation. Le compte est partagé à l’échelle de Pi : vérifier les accès du serveur MCP et les permissions du compte Figma avant de connecter un projet.

Le retour OAuth arrive sur un port éphémère de `127.0.0.1`. Si le navigateur est sur une autre machine, copier l’adresse complète de retour **dans le champ masqué des préférences uniquement**. Ne pas envoyer de code ni d’adresse de retour dans une discussion. La tentative expire après dix minutes ou dès son remplacement. Une erreur d’échange nécessite de relancer la connexion.

Le worker conserve `satochiche__figma__auth__status` en lecture seule. Les outils `start` et `complete` ont été retirés : seuls les propriétaires peuvent modifier le compte ou recevoir le lien. Les outils MCP `mcp__figma__*` restent fournis par Pi selon les droits attribués. La déconnexion retire la connexion locale ; révoquer également l’accès dans Figma si nécessaire.

### Mise à jour et stockage

Les enregistrements sous une autre identité ne sont pas utilisés, ni pour se connecter ni pour renouveler les jetons. Les données existantes ne sont pas supprimées à la lecture. **Prévoir une reconnexion** avec Pi Roam avant de migrer l’instance active. Si Figma n’autorise pas Pi Roam, l’intégration ne sera pas disponible après migration.

Le serveur effectue l’échange Authorization Code + PKCE, vérifie le retour local et son `state`, et stocke les identifiants OAuth chiffrés dans `Secrets`. L’enregistrement du serveur MCP natif `figma` au niveau Global intervient après l’échange. Un changement de compte ne remplace la connexion précédente qu’après l’enregistrement des nouveaux identifiants. Le renouvellement est partagé entre appels concurrents ; une réponse tardive ne peut pas rétablir un compte déconnecté.

### Vérification hors ligne

Avec les dépendances préparées : `npm run check` et `npm test`. Pour inclure les préférences sur ordinateur et mobile : `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/chemin/vers/chrome npm test`. Les tests utilisent des réponses simulées et un serveur temporaire sur la boucle locale, jamais un compte Figma.
