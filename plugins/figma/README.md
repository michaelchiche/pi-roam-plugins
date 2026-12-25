# Figma MCP

Ce connecteur utilise le serveur officiel `https://mcp.figma.com/mcp` et demande à Figma d’enregistrer le client **Pi Roam**. L’autorisation dépend de Figma : un refus HTTP 403 bloque toute nouvelle connexion. Dans ce cas, demander l’autorisation du client à Figma ; le plugin ne se présente jamais sous une autre identité.

## Connexion et droits

Un propriétaire de Pi ouvre **Préférences → Figma MCP**, choisit **Se connecter à Figma**, puis ouvre le lien d’autorisation. Le compte est partagé à l’échelle de Pi : vérifier les accès du serveur MCP et les permissions du compte Figma avant de connecter un projet.

Le retour OAuth arrive sur un port éphémère de `127.0.0.1`. Si le navigateur est sur une autre machine, copier l’adresse complète de retour **dans le champ masqué des préférences uniquement**. Ne pas envoyer de code ni d’adresse de retour dans une discussion. La tentative expire après dix minutes ou dès son remplacement. Une erreur d’échange nécessite de relancer la connexion.

Le worker conserve `hermes__figma__auth__status` en lecture seule. Les outils `start` et `complete` ont été retirés : seuls les propriétaires peuvent modifier le compte ou recevoir le lien. Les outils MCP `mcp__figma__*` restent fournis par Pi selon les droits attribués. La déconnexion retire la connexion locale ; révoquer également l’accès dans Figma si nécessaire.

## Mise à jour et stockage

Les enregistrements sous une autre identité ne sont pas utilisés, ni pour se connecter ni pour renouveler les jetons. Les données existantes ne sont pas supprimées à la lecture. **Prévoir une reconnexion** avec Pi Roam avant de migrer l’instance active. Si Figma n’autorise pas Pi Roam, l’intégration ne sera pas disponible après migration.

Le serveur effectue l’échange Authorization Code + PKCE, vérifie le retour local et son `state`, et stocke les identifiants OAuth chiffrés dans `Secrets`. L’enregistrement du serveur MCP natif `figma` au niveau Global intervient après l’échange. Un changement de compte ne remplace la connexion précédente qu’après l’enregistrement des nouveaux identifiants. Le renouvellement est partagé entre appels concurrents ; une réponse tardive ne peut pas rétablir un compte déconnecté.

## Vérification hors ligne

Avec les dépendances préparées : `npm run check` et `npm test`. Pour inclure les préférences sur ordinateur et mobile : `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/chemin/vers/chrome npm test`. Les tests utilisent des réponses simulées et un serveur temporaire sur la boucle locale, jamais un compte Figma.
