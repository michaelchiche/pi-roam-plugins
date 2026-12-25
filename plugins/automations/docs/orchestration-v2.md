# Automations — exécution par graphe

**Archive du prototype local, limité à `test/`.** Cette proposition n’est pas le moteur de production. La version 0.2 délègue l’orchestration au serveur Mastra existant, comme décrit dans [Mastra](mastra.md). Les règles de reprise/retry ci-dessous sont celles du banc, pas celles du plugin installé.

## Cas de référence

La personne donne un sujet une seule fois. Les étapes « Risques » et « Tests » le reçoivent en parallèle. « Synthèse » reçoit leurs réponses, pas leurs historiques. La validation suspend l’étape « Rapport » **avant** de créer sa session. Elle n’utilise ni modèle ni place d’exécution.

```d2
direction: down
sujet: Sujet de la revue {shape: oval}
risques: Analyser les risques
tests: Préparer les tests
bilan: Synthèse
accord: Ta validation {shape: diamond}
rapport: Finaliser le rapport
sujet -> risques
sujet -> tests
risques -> bilan
tests -> bilan
bilan -> accord
accord -> rapport: Accord
```

Il y a quatre étapes IA, pas six : le sujet est un paramètre et la validation est un état de la dernière étape. Dans le test, le sujet est « Recherche ». La branche Tests finit d’abord. La consigne de synthèse est pourtant `Espaces seuls / Tester la saisie vide`, dans l’ordre prévu par l’auteur.

## Ce que l’éditeur devrait faire tout seul

- **Routine** : une consigne suffit. Pas d’éditeur de graphe obligatoire. Modèle hérité du projet, lancement manuel, planification désactivée par défaut.
- **Workflow** : relier des cartes crée les dépendances. Une carte à plusieurs entrées attend toutes les réponses ; inutile d’ajouter une carte technique pour les réunir. L’ordre des liens est stable, indépendant des déplacements sur le canevas et du temps de réponse.
- Une puce d’entrée insère `{{previous}}` (un résultat, ou les résultats étiquetés des parents directs). Une puce par parent insère par exemple `{{steps.risques.output}}`. Les identifiants sont stables et indépendants du titre affiché. Les valeurs sont substituées une fois, les sorties des agents ne sont pas du code à réinterpréter.
- Un seul suivi par lancement dans Automations. Chaque carte donne accès à son état, à la consigne effectivement envoyée, à sa propre session et à son résultat. La validation doit afficher l’action proposée et ses entrées. L’annulation d’une orchestration n’annule pas une action externe passée.

## Contrat testé

`test/graph/plan.ts` prend une définition normalisée. Il ne fait aucun appel à Pi. `test/graph/store.ts` sert uniquement dans une instance jetable. Sa table Chord contient une ligne par exécution, avec les états et les réponses indexés logiquement par étape. Elle n’a pas d’accès client.

1. Au lancement, copier la définition et les paramètres. Vérifier les identifiants, les liens, l’absence de cycles et les références d’entrée. De 1 à 20 étapes, de 1 à 3 sessions simultanées **par exécution**. Les options non implémentées sont refusées au lieu de perdre une restriction demandée.
2. Dans une transaction, relire la dernière version, réserver les étapes dont les parents ont réussi et décompter les réservations du plafond. Un retour tardif ne peut pas écraser le graphe complet. Une seule réservation est accordée même si deux ordonnanceurs la demandent simultanément.
3. Hors transaction, créer une session privée par tentative avec le choix `provider`, `model`, `thinking` à la création. Enregistrer l’association étape–session avant `SessionControl.send`. Identifiant d’envoi : exécution, étape et numéro de tentative. Une nouvelle tentative n’est pas un simple renvoi du même message.
4. Récupérer la réponse avec `SessionControl.answer` dans la session liée. Vérifier l’auteur, la tentative et la session. N’accepter que l’événement attendu dans une transaction qui relit la ligne. Une réponse finale signifie que le modèle a répondu, pas que sa mission a réussi.
5. En cas d’échec connu, ne pas lancer les enfants ; une relance manuelle ne réexécute pas la branche réussie. Chaque tentative nécessitant un accord demande un nouvel accord. Ne jamais relancer automatiquement une action externe dont l’issue est incertaine.

## Ce que prouve le test d’intégration

`test/graph-server.test.ts` utilise le serveur de test Pi Roam, de vrais processus de session et le stockage Chord. Les réponses et l’approbation sont programmées par le test. Les deux fournisseurs de test appellent uniquement le script de synchronisation fixe `test/graph/barrier.mjs` dans un projet temporaire. Aucun appel à un fournisseur payant.

- Les deux sessions atteignent la barrière avant que l’une puisse en sortir. Elles travaillent donc simultanément, ce n’est pas une déduction fondée sur leur durée.
- Les deux confirmations sont soumises en concurrence. Un doublon est rejeté. Deux demandes concurrentes de réservation obtiennent une seule synthèse.
- Premier redémarrage du serveur de test : la validation attend toujours ; sur deux accords concurrents, un seul est accepté. Seule la dernière étape est lancée.
- Deuxième redémarrage : l’agent a déjà répondu mais sa réponse n’est pas encore enregistrée par l’ordonnanceur. Le test la relit depuis la session persistée sans renvoyer de consigne.

```sh
npm run check
npm test
npm run test:page
```

## Avant tout raccordement au plugin

- **Compatibilité** : laisser `Accounts` et les exécutions séquentielles en cours sur le moteur actuel. Introduire des définitions et exécutions graphiques séparées, clés par propriétaire, contrat d’accès versionné, test de réouverture d’une base V1. Conversion explicite d’une copie seulement : la conversation partagée et `{{previous}}` après une étape ignorée n’ont pas la même sémantique que des sessions distinctes.
- **Reprise automatique** : traiter les réservations abandonnées et les incidents entre création, enregistrement et envoi. Réconcilier la session connue, ne pas supposer qu’une absence de réponse autorise à réexécuter un outil. Vérifier les droits du propriétaire à chaque effet. En cas d’annulation, n’arrêter que les sessions toujours attribuables à la tentative concernée. Le test pilote les reprises ; ce n’est pas encore un ordonnanceur de production.
- **Skills et MCP** : les sélections ne sont pas des autorisations. Une session privée ne restreint pas à elle seule les outils, les serveurs hérités ni les fichiers. Séparer « demander l’usage d’un skill » de « restreindre les outils ». Vérifier la disponibilité et l’application effective de la politique avant l’envoi, puis à l’appel ; en cas d’incertitude, bloquer. Ne pas modifier les réglages globaux du projet pour satisfaire une étape.
- **Écritures** : deux conversations ne sont pas deux copies du projet. Empêcher les écritures concurrentes sur le même espace tant qu’il n’existe pas d’isolation vérifiée. Un répertoire Git distinct réduit les conflits mais ne constitue pas une barrière de sécurité.
- **Suivi** : séparer le résumé d’exécution des sorties volumineuses, prévoir des limites par propriétaire, et traiter explicitement les branches conditionnelles ignorées. Aucune branche manquante ne doit apparaître comme une analyse réussie.
