# D2 diagrams

Enable [Inline visualizations](../visualizations/README.md) and `satochiche.d2`. After installing dependencies, run `npm run assets` in this directory to prepare the D2 worker, WebAssembly and licenses. Keep `vendor/` and `node_modules/` with the plugin. Flint is not required.

Ask for a completed answer with a fenced `d2` block. Write ordinary D2 source inside the fence, for example `Read -> Analyze -> Validate`. Labels stay exactly as written. Controls follow Pi Roam’s language setting, with English as the fallback.

- Select the diagram to zoom. Toggle **Actual size** and **Fit to window**, then press Escape or **Close**. **Show code** reveals the original source for copying.
- Diagram rendering runs locally. For custom fills, the renderer adjusts low-contrast labels where possible without changing the source. It accepts up to 24,000 characters and limits rendering to 30 seconds for a cold start or 10 seconds when warm.
- A failed preview leaves the source visible. Select **Retry** to run it again. [Annotations](../annotations/README.md) are optional.

## Français

`satochiche.d2` affiche les blocs `d2` dans les réponses terminées. Il nécessite le socle `satochiche.visualizations` 0.3.0, pas Flint. Le bouton Annoter apparaît avec `satochiche.annotations` et un compositeur disponible.

Dans une réponse finale, insérer un bloc clôturé avec le langage `d2` au milieu du texte :

```d2
direction: down
Jira -> Code
Jira -> Interface
Code -> Synthèse
Interface -> Synthèse
Synthèse -> Validation
```

Un clic sur le diagramme l’agrandit ; **Taille réelle** et **Ajuster** changent l’échelle. Échap ou **Fermer** revient au texte. **Voir le code** conserve la copie native de la source.

## Contraste D2

Sur les diagrammes aux couleurs personnalisées, `contrast.ts` compare les luminances sRGB des libellés et des fonds d’après le graphe compilé. Si le rapport est inférieur à **4,5:1**, le rendu privilégie un neutre du thème, puis noir ou blanc. Les fonds, les couleurs déjà lisibles et le texte source restent intacts. Le contrôle fonctionne aussi dans les réponses existantes, en thème clair et sombre. Il ne garantit pas le seuil sur les dégradés, fonds complexes ou libellés trop transparents et ne recolore pas la syntaxe interne du code, des classes ou des tables SQL.

## Exécution locale

Un Web Worker D2.js 0.5.0 (D2 0.12.0) traite les demandes en série et s’arrête après 45 s d’inactivité. Le WASM n’est téléchargé depuis cette instance qu’au premier diagramme, puis mis en cache par le navigateur. Le serveur ne fournit qu’un module JS statique supplémentaire : `GET /x/satochiche.d2/d2-0.5.0.js` (public, identique pour tous). La politique de sécurité du worker refuse les connexions réseau. Aucune modification de la politique de la page, aucun service tiers ni accès aux fichiers d’un projet. Le système de fichiers du compilateur contient uniquement la source du bloc ; les SVG sont des images inertes, pas du HTML injecté.

Limites : 24 000 caractères, 30 s à froid / 10 s à chaud, taille de sortie bornée. Aucun moteur de graphiques requis : le contraste utilise directement `@kurkle/color`.

## Installation

Après la préparation des dépendances, `npm run assets` copie dans `vendor/` le worker et le WASM officiels de `@d2lang/d2`, la licence MPL-2.0 et ses notices. Conserver `vendor/` et `node_modules/`. Mettre à jour ensemble la version du worker, sa route, le protocole et le test navigateur lors d’un changement de D2.js.

Voir les [instructions communes](../visualizations/README.md) pour préparer les dépendances, installer le plugin et lancer les tests.
