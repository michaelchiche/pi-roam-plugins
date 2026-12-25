# Session dashboard

When [Follow-up](../followup/) is installed, your next actions appear here separately from unread replies. Opening a session never completes its action.

See unread replies, pending requests and active sessions across Global and your projects on Pi Roam’s home screen. **New session** opens the Coding composer in Global without creating an empty conversation. Select any session to resume it. If you cannot create sessions in Global, the dashboard offers **Open Coding** instead.

The sidebar shows available models, not subscription quotas. It moves below the session lists on small screens. No provider API calls or credentials are needed. Turn off **Use this home** to return to the classic view on this device. The guest and first-run screens stay unchanged.

Pi Roam 1.10.0 only provides a slot for a secondary tile. The dashboard mounts next to the native home view and leaves it alone when that anchor is missing. Recheck the anchor after a host upgrade. The dashboard respects the viewer’s access, does not mark sessions as read, and only opens conversations on request. The interface follows Pi Roam’s language (English or French).

See the [catalog](../../README.md) for installation and testing. No extra runtime dependencies are needed.

## Français · Accueil des sessions

Sur l’accueil Pi Roam (`/?app=pi.home.app`), retrouvez les demandes de la boîte de réception, les sessions à consulter, les travaux en cours et les sessions récentes de Global et de ses projets. **Nouvelle session** ouvre le compositeur de Coding dans Global sans créer de session vide. Sans droit de création dans Global, **Ouvrir Coding** remplace cette action. Chaque ligne de session ouvre la conversation correspondante.

À droite, puis sous les sessions sur téléphone : fournisseurs, modèle des nouvelles sessions, réglages et, si elle est proposée, visite guidée. Les nombres sont les **modèles proposés** à une nouvelle session dans Global. Pi Roam 1.10 ne communique pas les pourcentages restants ni les dates de réinitialisation des abonnements. Le plugin n’appelle aucun fournisseur et ne lit aucune clé.

Désactivez **Utiliser cet accueil** pour revenir à l’accueil classique, qui conserve notamment les accès Radius. Cliquez sur **Activer l’accueil des sessions** pour rétablir cette vue. Ce choix est propre à la personne sur son appareil. L’application de démarrage partagée, l’introduction, la première connexion et l’accueil invité restent inchangés.

### Intégration

- Le serveur déclare trois sélections en lecture seule. Pi applique les droits du lecteur et ses propres marques de lecture. La toute première réponse, qui n’a pas encore de marque de lecture, est aussi signalée si l’accueil a vu la session en cours pendant cette visite. Pour une session active, le temps indiqué part du dernier message, pas du démarrage d’un outil. Aucun transcript n’est ouvert en arrière-plan. Les demandes sont comptées via `RequestInbox` pour la personne connectée. Aucune action n’est effectuée à sa place.
- Le navigateur utilise les liens de Coding, les formulaires de Pi et les couleurs d’Elanor. Les titres, projets, états et modèles dépendent des données accessibles ; les listes se mettent à jour sans rafraîchissement. Interface en français et anglais selon la langue de Pi.
- Dans le SDK 1.10, `HomeParts` ne propose que la seconde tuile, pas un remplacement de l’accueil. Le `pageHold` monte donc un portail à côté de `[data-home-view] > [data-home-back]` uniquement dans `pi.home.app`. Sans cet ancrage, ou à la désactivation du plugin, Pi conserve son rendu. Revalider ces sélecteurs et les destinations de Coding lors d’une mise à jour.

### Installation et contrôles

Depuis ce dossier, avec Node.js ≥ 26.15.1 et le SDK Pi Roam 1.10.0. Pas de dépendance supplémentaire en production.

```sh
npm install --install-links --ignore-scripts
npm run check
npm test
CHROMIUM_BIN=/chemin/vers/chrome npm run test:browser
pi-roam plugin install "$PWD"
```

Les tests navigateur démarrent un Pi isolé, avec un fournisseur de test. Pour capturer les vues, définir `PI_ROAM_SHOTS` vers un dossier temporaire. Ne pas installer une deuxième copie si le plugin existe déjà.
