---
description: Vérifier commits, push, PR, fusion et version déployée
argument-hint: [branche, PR ou environnement]
---
Fais un audit de livraison en lecture seule du travail de ce fil. Cible éventuelle : $ARGUMENTS

Identifie le dépôt, le worktree et la branche à partir du fil et vérifie leur état actuel. Si plusieurs cibles sont plausibles, demande laquelle contrôler. Vérifie séparément les changements locaux, le commit testé et les résultats des tests disponibles, la présence du commit sur le distant, la PR et son SHA, son état de fusion dans l’API de la forge, puis la version réellement chargée et sa santé dans chaque environnement demandé. Compare les empreintes des fichiers déployés si la version seule ne suffit pas. Ne confonds pas PR fermée et fusionnée, ni fusion et déploiement. Signale les changements locaux ou les commits non publiés, même si une ancienne version est fusionnée.

Réponds par un verdict, un tableau court étape / état / preuve (lien ou SHA) et la prochaine action utile. Marque « non vérifié » ou « sans objet » plutôt que de déduire une réussite. Ne modifie rien, ne publie rien, ne lance ni fusion ni déploiement. N'affiche aucun secret.
