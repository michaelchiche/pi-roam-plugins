# Changelog

## [0.1.0]

- Les contrôles simultanés reprennent le dernier échange sans écraser un changement de titre détecté entre-temps. Un modèle choisi explicitement mais indisponible n’est plus remplacé en silence.

- Une correction manuelle des majuscules suffit à protéger le titre.

- Les titres trop longs ne sont plus coupés. Le plugin privilégie une reformulation complète et peut réparer les anciens titres automatiques manifestement tronqués au prochain échange.

- Renommage en arrière-plan et menu contextuel pour les sessions de Global et de tous les projets. Liste des modèles de Global et consignes de génération sans a priori sur le projet.
- Préservation des titres personnalisés avant la première prise en charge. La longueur des titres est celle du réglage global, y compris au décodage de la réponse du modèle.
