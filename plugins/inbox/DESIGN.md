---
name: Inbox · Pi Roam
description: Une seule liste pour répondre aux agents et consulter les rapports.
colors:
  text-primary: "oklch(17.76% 0 0)"
  text-secondary: "oklch(48.15% 0 0)"
  text-link: "oklch(48.15% 0.075 231.49)"
  text-negative: "oklch(48.15% 0.1571 25)"
  background-canvas: "oklch(99.14% 0 0)"
  background-fill-secondary: "oklch(94.85% 0 0)"
  border-primary: "oklch(56.88% 0 0)"
  border-secondary: "oklch(91.41% 0 0)"
typography:
  ui-primary: {fontFamily: '"Niphra Sans", "Helvetica Neue", "Arial", sans-serif', fontSize: "1rem", fontWeight: 400, lineHeight: 1.5}
  ui-secondary: {fontFamily: '"Niphra Sans", "Helvetica Neue", "Arial", sans-serif', fontSize: "0.875rem", fontWeight: 400, lineHeight: 1.428571, letterSpacing: "0rem"}
  inbox: {fontSize: "1.375rem", fontWeight: 600, lineHeight: 1.3, letterSpacing: "-0.02em"}
  group: {fontSize: "1rem", fontWeight: 600, lineHeight: 1.4}
  tab: {fontSize: "0.95rem", fontWeight: 500, lineHeight: 1.3}
  subject: {fontSize: "1rem", fontWeight: 600, lineHeight: 1.38}
  detail: {fontSize: "clamp(1.25rem, 1.65vw, 1.5rem)", fontWeight: 600, lineHeight: 1.3, letterSpacing: "-0.015em"}
rounded:
  small: "0.1875rem"
  medium: "0.375rem"
  badge: "1rem"
  tab: "1.5rem"
spacing:
  gap-small: "0.5rem"
  small: "0.75rem"
  group: "1.25rem"
components:
  badge: {backgroundColor: "{colors.background-fill-secondary}", textColor: "{colors.text-primary}", rounded: "{rounded.badge}", height: "1.35rem", padding: "0 0.35rem"}
  badge-rail: {backgroundColor: "{colors.background-canvas}"}
  tab: {textColor: "{colors.text-secondary}", typography: "{typography.tab}", rounded: "{rounded.tab}", padding: "0.38rem 0.8rem"}
  tab-active: {textColor: "{colors.text-primary}"}
  row: {textColor: "{colors.text-primary}", rounded: "{rounded.medium}", padding: "0.875rem 0.75rem", width: "100%"}
  filter: {backgroundColor: "{colors.background-canvas}", textColor: "{colors.text-primary}", rounded: "{rounded.small}", padding: "0.25rem 0.5rem", width: "100%"}
  back: {textColor: "{colors.text-link}", rounded: "{rounded.small}"}
---

# Design System: Inbox · Pi Roam

## Overview

**Creative North Star: "Deux groupes dans la même liste"**

Sous « Rechercher » dans Coding, le compteur Inbox indique combien de décisions attendent une réponse. Il disparaît à zéro. Les rapports restent visibles dans « À lire », avec leur propre compteur.

L’Inbox sert à agir sur place (mode Operate). Après une réponse dans le formulaire de Pi, la sélection passe à une autre décision disponible, jamais à un rapport.

**Key Characteristics:**
- « À décider » avant « À lire » ; « Historique » à part.
- Un fond continu, des filets fins et une sélection neutre.

## Colors

Les valeurs ci-dessus correspondent au thème clair de Pi. Utiliser les variables `--semantic-color-*` du même nom pour suivre le thème de l’hôte, y compris en mode sombre.

- **Graphite** : texte principal pour le sujet, secondaire pour la source, la date et les états.
- **Bleu** : liens et contour du focus clavier dans Inbox (2 px vers l’intérieur).
- **Corail** : icône et source précédée de « Alerte ». Le sujet garde sa couleur normale.

## Typography

Pi fournit Niphra Sans via `--semantic-typography-ui-primary` et `--semantic-typography-ui-secondary`. Les titres et sujets se distinguent par la graisse. Les dates, positions et compteurs utilisent des chiffres tabulaires.

## Layout

À partir de **44 rem disponibles dans Inbox**, la liste occupe 38 % du contenu (minimum 17 rem). Liste et détail défilent séparément. En dessous, le détail remplace la liste et propose « Retour à la liste ».

Si la fenêtre mesure moins de 48 rem ou que le pointeur manque de précision (`pointer: coarse`), les onglets et boutons de barre mesurent au moins 2,75 rem de haut. Les lignes passent à 1 rem de marge intérieure verticale.

## Elevation & Depth

Aucune ombre ajoutée. Des filets de 1 px séparent les groupes et les volets. Les lignes et onglets mélangent le texte principal au transparent en sRGB : 5 % au survol, 8 % pour la sélection. En couleurs forcées, `Highlight` encadre la sélection.

## Shapes

Petit rayon de Pi pour les champs, rayon moyen pour les lignes. Les compteurs et onglets sont arrondis en capsules. Le détail reste sans carte englobante.

## Components

- **Liste** : source et date au-dessus du sujet, limité à trois lignes. L’historique ajoute le statut. Sans filtre, les groupes vides restent visibles.
- **Clavier** : l’icône clavier ouvre un popover Elanor avec les actions et les touches actives dans Pi, puis un lien vers les préférences natives. Dans la liste, distinguer la ligne au clavier (contour) du message ouvert (fond). Les chiffres ne valident jamais un choix.
- **Filtres** : recherche dans les messages chargés et sélection de la source. Échap dans la recherche ferme et efface les filtres.
- **Détail** : position et navigation dans le groupe courant ; flèches désactivées aux extrémités. `RequestSheet` fournit les réponses natives. En cas d’échec de chargement, proposer « Réessayer ».

## Do's and Don'ts

### Do:
- **Do** : conserver les compteurs par groupe, même si le compteur de navigation est absent.

### Don't:
- **Don't** : ne jamais additionner rapports et décisions, ni marquer un rapport comme lu à l’affichage de son extrait.
