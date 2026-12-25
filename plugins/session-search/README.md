# Sessions dans Search

Ouvrir **Search** (Ctrl+K ou ⌘K). Saisir un ou plusieurs mots : les titres, commandes et destinations de Pi Roam restent disponibles. Jusqu’à quatre extraits provenant de sessions distinctes apparaissent aussi. Un clic ouvre le message exact.

**Filtrer les sessions par projet ou dossier** garde les mots saisis. Accès direct aux filtres : Ctrl+Maj+F ou ⌘⇧F. Choisir un projet (ou « Hors projet »), puis **Dossier de travail…** pour lister les dossiers des sessions correspondantes. Les filtres se combinent avec **Demandes**, **Réponses** et **Titres**. Une requête momentanément invalide ou un clic sur « Réessayer » conserve les filtres tant que la recherche reste ouverte. Changer de projet réinitialise le choix du dossier. Un dossier correspond au chemin exact sur sa machine pour la conversation principale, pas au contenu des fichiers.

Dès deux caractères, chaque terme peut être un début de mot : `Flin` ou `micro flin` retrouve « Microsoft Flint » sans astérisque. Les mots doivent apparaître dans un même message. Les correspondances exactes passent avant les préfixes, puis les demandes avant les réponses. Les passages sont regroupés par session ; la session en cours est classée en dernier. Sans requête, la vue affiche les sessions récentes.

La source de Search ne renvoie rien dans le champ @. RolePlaces fournit les titres et les projets accessibles. La recherche combine jusqu’à 100 messages accessibles avant filtrage. Les demandes incluent celles d’autres participants. Une session archivée ou non indexée reste absente de la recherche de messages. Le choix de dossier lit à la demande les métadonnées des conversations principales, par lots de six. Aucun historique enregistré par le plugin.

Le service serveur complète `SessionSearch` en interrogeant l’index FTS5 de `pi.search` en lecture seule (format 1). Seules les personnes peuvent l’appeler. Les sessions sont contrôlées via `SessionAccess` avant classement BM25 et de nouveau avec `Locate` avant envoi des extraits. Aucun second index. En cas de changement de format, les résultats exacts de Pi Roam restent disponibles.

Vérifier avec `npm run check`, `npm test` et `CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser`.
