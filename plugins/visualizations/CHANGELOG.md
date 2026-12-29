# Changelog

## Non publié

- Compatibilité avec Pi Roam 1.12.0 et migration des tests composants vers `testing/component`. La préparation locale accepte aussi `code-diff` et remplace les liens de paquets de développement par leurs dépendances npm prévues.
- Le composant `code-blocks` reçoit les langages actifs du registre dans la propriété facultative `reservedLanguages` pour éviter les doubles rendus.

## [0.3.0]

- Le socle conserve `AnswerFoot` et `code-blocks`, et publie le registre des moteurs et l’action facultative d’annotation.
- Migration : installer séparément `satochiche.d2`, `satochiche.flint` et `satochiche.annotations` pour conserver les trois fonctions. La route du worker appartient désormais à `satochiche.d2`.

## [0.2.0]

- Correction du contraste des libellés D2 sur les fonds personnalisés, sans toucher à la source ni aux couleurs lisibles.
- Annotation de D2, Flint et des images prises en charge par les visionneuses Pi. Commentaire global ou huit repères numérotés, déplaçables à la souris, au toucher et au clavier.
- Préparation d’un brouillon ici ou dans une nouvelle session privée, sans reprise de l’historique ni envoi automatique. Le nouveau fil reçoit aussi la source D2 ou Flint.

## [0.1.0]

- Rendu intégré de D2 et Microsoft Flint dans les réponses de Pi Roam.
