# Session search

Open **Search** with Ctrl+K or ⌘K and type a few words. Alongside Pi Roam’s usual results, you’ll see up to four excerpts from different sessions. Select an excerpt to open the matching message.

Use **Filter sessions by project or folder** or Ctrl+Shift+F (⌘⇧F on Mac) for the full list. Select a project or **No project**, then **Working directory…** to filter by the exact directory and machine. Combine those filters with **Prompts**, **Replies** or **Titles**. Changing the project clears the directory; retrying a search preserves both.

Type `Flin` or `micro flin` to find “Microsoft Flint” without wildcards. The last word of each term can match a prefix of at least two characters. All terms must occur in the same message. On Pi Roam 1.12, Chinese, Japanese and Korean characters match in sequence: `压缩 flin` finds “压缩图表 Microsoft Flint”, but not “解压，缩小 Microsoft Flint”. Exact matches rank ahead of prefixes, then prompts ahead of replies. Results are grouped by session, with the current one last. Clear the query to see recent sessions.

Only people can request prefixes. The server checks Read before ranking and applying the limit, then checks again when resolving titles and paths. The plugin combines up to 100 accessible messages before filtering, with excerpts of at most 300 characters. Folder lookups read main conversation metadata, not files. Archived or unindexed sessions do not appear in message results.

Prefix search opens the `pi.search` FTS5 index read-only (format 2 in Pi Roam 1.12, or legacy format 1). The plugin stores no search history and never rebuilds or migrates the index. If the file is unavailable or its format is unknown, the plugin skips prefixes and relies on Pi Roam’s native `SessionSearch`.

See the [catalog](../../README.md) for setup and browser tests.

## Français · Sessions dans Search

Ouvrir **Search** (Ctrl+K ou ⌘K). Saisir un ou plusieurs mots : les titres, commandes et destinations de Pi Roam restent disponibles. Jusqu’à quatre extraits provenant de sessions distinctes apparaissent aussi. Un clic ouvre le message exact.

**Filtrer les sessions par projet ou dossier** garde les mots saisis. Accès direct aux filtres : Ctrl+Maj+F ou ⌘⇧F. Choisir un projet (ou « Hors projet »), puis **Dossier de travail…** pour lister les dossiers des sessions correspondantes. Les filtres se combinent avec **Demandes**, **Réponses** et **Titres**. Une requête momentanément invalide ou un clic sur « Réessayer » conserve les filtres tant que la recherche reste ouverte. Changer de projet réinitialise le choix du dossier. Un dossier correspond au chemin exact sur sa machine pour la conversation principale, pas au contenu des fichiers.

`Flin` ou `micro flin` retrouve « Microsoft Flint » sans astérisque. Dès deux caractères, le dernier mot de chaque terme peut être un préfixe. Tous les termes doivent apparaître dans un même message. Sur Pi Roam 1.12, les caractères chinois, japonais et coréens se recherchent en séquence : `压缩 flin` retrouve « 压缩图表 Microsoft Flint », mais pas « 解压，缩小 Microsoft Flint ». Les correspondances exactes passent avant les préfixes, puis les demandes avant les réponses. Les passages sont regroupés par session ; la session en cours est classée en dernier. Sans requête, la vue affiche les sessions récentes.

La source de Search ne renvoie rien dans le champ @. RolePlaces fournit les titres et les projets accessibles. La recherche combine jusqu’à 100 messages accessibles avant filtrage. Les demandes incluent celles d’autres participants. Une session archivée ou non indexée reste absente de la recherche de messages. Le choix de dossier lit à la demande les métadonnées des conversations principales, par lots de six. Aucun historique enregistré par le plugin.

Seules les personnes peuvent demander des résultats par préfixe. Le serveur vérifie le droit de lecture via `SessionAccess` avant le classement BM25 et l’application de la limite, puis à nouveau lors de la résolution du titre et du chemin avec `Locate`. Les extraits sont limités à 300 caractères.

Le plugin interroge l’index FTS5 de `pi.search` en lecture seule (format 2 de Pi Roam 1.12 ou ancien format 1). Il ne le reconstruit pas et ne le migre pas. Si le fichier est indisponible ou son format inconnu, le plugin n’ajoute aucun préfixe et s’en tient à la recherche native `SessionSearch`.

Vérifier avec `npm run check`, `npm test` et `CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser`.
