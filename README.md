# Zone MJ 1.4.1 · Sorts de zone PF2e

[English guide](README-EN.md)

## Réglages imposés par le MJ

Une seule installation sur le serveur suffit. Après activation dans le monde, Foundry charge le module chez chaque joueur. Dans **Configurer les paramètres**, le MJ choisit les réglages du monde. Ils s’appliquent aussi aux absents à leur prochaine connexion. Accepte le rechargement des clients proposé par Foundry, notamment pour un changement d’interface. Les joueurs avec les permissions habituelles ne disposent pas de réglages locaux pour contourner ces choix.

Dans **Langue de l’interface / Interface language**, laisse **Automatique** pour suivre la langue Foundry de chaque lecteur, ou choisis **Français** ou **English** pour l’imposer à toute la table. Le choix est indépendant pour chaque module. Le mode automatique utilise le français pour les locales francophones et l’anglais pour les autres. Les noms, questions, données et dialogues natifs de PF2e gardent leur propre langue. Certains anciens messages et textes d’erreur enregistrés restent dans leur langue initiale.

Le module utilise les [paramètres de monde Foundry](https://foundryvtt.com/api/v14/classes/foundry.helpers.ClientSettings.html). [Force Client Settings](https://foundryvtt.com/packages/force-client-settings) peut rester installé pour le reste de la table. Aucun cadenas supplémentaire n’est nécessaire ici. Les anciennes préférences de navigateur sont ignorées. Les réglages du monde dont la clé est conservée restent actifs. Aucun réglage de Foundry, PF2e ou d’un autre module n’est modifié.


Zone MJ organise le premier impact d’un sort de zone. Il fonctionne séparément de QOL MJ et n’exige ni raccourci, ni macro, ni autre module. Il vise Foundry VTT 14 avec Pathfinder 2e 8.x, avec prise en charge des gabarits de Foundry 13 sous PF2e 7.x.

## Installation

1. Ferme Foundry si tu l’héberges localement. Extrais le ZIP dans le dossier de données utilisateur, sous `Data/modules/`. Vérifie le chemin `Data/modules/zone-mj/module.json`. Le dossier ne doit apparaître qu’une fois.
2. Redémarre le serveur Foundry, ouvre une copie de ton monde PF2e et active **Zone MJ • PF2e** dans **Gérer les modules**. Les joueurs utilisent le module du serveur.
3. Vérifie que les joueurs ont le droit de placer les zones PF2e. Garde un MJ actif sur la même scène. En présence de plusieurs MJ, seul le MJ principal désigné par Foundry pilote le suivi.
4. Consulte **COMPATIBILITE.md** pour les réglages de Workbench et Toolbelt. Le module ne modifie aucun réglage externe. Les commandes du chat et le tableau utilisent des styles locaux pour cohabiter avec Dorako UI.

## Une Boule de feu en pratique

1. Le joueur ou le MJ lance le sort avec la fiche PF2e ou un HUD qui produit la même carte publique. Il clique sur **Placer la zone**, ajuste le gabarit ou la région, puis confirme sur la carte. **Plus tard** laisse le bouton natif de placement disponible. Annuler le placement ne rembourse ni les actions ni l’emplacement du sort.
2. Au placement effectif, Zone MJ remplace les cibles visibles du lanceur par les PJ et PNJ couverts. Le MJ recalcule la liste sur sa scène et ouvre un suivi privé, y compris pour les pions cachés. La liste est figée au placement. Vérifie les alliés, le lanceur, les créatures vaincues et les exceptions du sort. Décoche une cible à écarter. Pour en ajouter, sélectionne ses pions dans Foundry et clique sur **Ajouter la sélection**.
3. Les propriétaires connectés des PJ reçoivent une demande individuelle. **Demander le jet · Réflexes** lance la sauvegarde du PJ sur le client du MJ actif. **Plus tard** laisse la demande dans le chat. Le personnage attribué au joueur est prioritaire si un PJ a plusieurs propriétaires. Un PJ sans propriétaire connecté ou caché reste au MJ.
4. Le MJ lance les sauvegardes des PNJ individuellement ou via **Jets des PNJ**. Le bouton **Lancer à sa place** demande confirmation pour un PJ connecté. Les boutons natifs de sauvegarde d’autres cartes ne transmettent pas leurs résultats à ce tableau. Utilise le menu du degré de réussite pour reporter un jet externe ou rectifier un résultat.
5. Dès que les demandes sont envoyées, un unique jet de dégâts commun part depuis le client MJ, au rang du sort. Il peut apparaître avant les réponses. Pour **21 dégâts** et une sauvegarde basique, le tableau propose 42 en échec critique, 21 en échec, 10 en réussite et 0 en réussite critique pour un seul type de dégâts. PF2e applique ensuite les immunités, faiblesses et résistances. La colonne **Part** permet de modifier chaque proposition. Pour une sauvegarde non basique, choisis la part d’après le texte du sort. Une part choisie explicitement peut aussi remplacer une sauvegarde manquante.
6. Clique sur le montant d’une cible ou sur **Appliquer aux cibles prêtes**, puis vérifie le récapitulatif et confirme. Les autres cibles restent en attente. Les PV ne changent que sur confirmation du MJ dans Zone MJ. Une cible validée reste verrouillée. Vérifie les PV en cas d’interruption ou d’erreur, puis termine la correction dans PF2e.
7. **×** masque le tableau. **Ouvrir le suivi** le retrouve dans le chat. **Clôturer** termine les demandes, conserve le suivi en lecture seule et laisse la zone sur la scène. Le bandeau du tableau permet de le déplacer.

## Réglages et reprise

- Dans les paramètres de Zone MJ, le MJ peut désactiver la proposition de placement ou le jet automatique de dégâts. Le placement depuis la carte PF2e reste actif. Le MJ fixe le ciblage automatique et la fenêtre de modificateurs pour tout le monde. Après mise à jour, les valeurs initiales sont ciblage actif et fenêtre désactivée. Les anciens réglages locaux de ciblage et de modificateurs ne sont pas importés.
- Les sauvegardes des PNJ vont par défaut aux MJ. Les pions cachés conservent des jets privés. Le jet commun d’un sort public peut être visible de tous.
- En l’absence de MJ, reprends la zone sur la carte du sort dès son retour. Si le MJ consultait une autre scène, il revient sur la bonne scène et clique sur **Résoudre** dans la demande privée. **Relancer les demandes** réattribue les PJ en attente aux propriétaires connectés. Un DD absent bloque les invitations et les jets jusqu’à sa saisie par le MJ. Le DD est modifiable avant le premier résultat.
- Garde les messages du sort, des jets et du suivi dans le chat. La reprise et la détection des doublons utilisent cet historique. Évite de supprimer ces cartes ou de faire résoudre le même sort par plusieurs onglets MJ. Le module ne peut pas empêcher les modifications manuelles des PV ni les actions d’autres modules.

## Limites de cette version

- Le lanceur doit être identifiable sur la scène. Les cartes privées ou aveugles, auras et soins purs sont ignorés. Avant PF2e 8.5, publier simplement une carte éligible peut aussi proposer le placement. Fermer la demande ne lance aucun dé. Les zones dessinées sans carte PF2e associée ne déclenchent rien.
- Le suivi couvre la première zone associée à chaque carte et son impact initial. Les déplacements ultérieurs, effets au début du tour, états, attaques de sort, soins mixtes, dégâts persistants et éclaboussures restent à résoudre dans PF2e. Si un effet temporaire du lanceur modifie les dégâts reçus et exige une résolution manuelle, le tableau le signale.
- Vérifie les pouvoirs qui changent la fraction de dégâts sans modifier le degré de réussite, les pions liés, les troupes et les effets conditionnels. La carte commune utilise la formule PF2e et ne reproduit pas toutes les notes de la carte de dégâts native.
- En v14, le calcul utilise les régions du système. En v13, il suit le surlignage du gabarit et les collisions disponibles, ignore la hauteur et échantillonne la surface des pions sur une carte sans grille. Le MJ reste arbitre de la ligne d’effet.

## Vérification

Tests simulés sous Chromium avec deux clients et les fichiers JavaScript du module, plus essais unitaires de géométrie et de dégâts. Les API ont été étudiées à partir des sources PF2e. L’installation, les permissions, les effets réels et les interactions avec tes autres modules restent à valider en monde Foundry. Le protocole à deux comptes figure dans **COMPATIBILITE.md**.

## Heal à trois actions

Choisis la variante à trois actions sur la carte PF2e et place l’émanation de 30 pieds autour du lanceur. Un seul jet au rang du sort sert aux soins des vivants et aux dégâts de vitalité des morts-vivants. Seuls les morts-vivants font une sauvegarde basique de Vigueur. Les cibles vivantes avec soins négatifs et les créatures artificielles sans trait mort-vivant sont ignorées. Le MJ vérifie les cibles et confirme l’application.

Zone MJ désélectionne les cibles qu’il a ajoutées sur le client du lanceur quand toutes les cibles incluses ont été traitées ou que le MJ clôture le suivi. Une application partielle conserve les cibles.

Les sauvegardes des PJ et PNJ ainsi que le jet commun suivent le mode de dés du MJ actif. En mode manuel, le dialogue de saisie s’ouvre chez le MJ.

### Harm à trois actions

Place l’émanation de 30 pieds depuis la carte PF2e. Un jet commun au rang du sort sert aux dégâts de néant contre les vivants, avec Vigueur basique, et aux soins des morts-vivants consentants. Le MJ coche ces derniers dans le suivi avant d’appliquer le jet.

### Souffles, impulsions, pièges et autres capacités

Sur Foundry 14, place la zone avec le bouton de gabarit PF2e quand la carte en propose un, ou dessine une région. Depuis la carte de la capacité, clique sur **Configurer la zone**. L’outil de scène **Zone MJ · Résoudre une région** permet aussi d’utiliser une région dessinée, par exemple pour un piège sans carte exploitable. Indique le DD, la sauvegarde et les dégâts selon la capacité. Pour un souffle, ajoute une recharge en rounds, telle que `1d4`. Elle utilise le mode de dés du MJ et le suivi indique le round où le souffle redevient disponible. Une configuration liée à une capacité est réutilisée sur cette scène quand un nouveau placement PF2e est associé à sa carte.

Sélectionne **Début du tour** ou **Fin du tour** pour armer une région persistante. Le suivi s’ouvre depuis la carte privée générée pour le MJ quand un combattant est dans la zone au moment choisi. Le MJ valide toujours l’application. Pour l’arrêter, sélectionne la région et utilise **Arrêter la zone persistante**.

Déplie **Conditions, bonus et malus** pour associer une condition et un effet PF2e à chacun des quatre degrés de réussite. Pour un effet sans sauvegarde, remplis la première ligne. Colle l’UUID d’un objet Effet PF2e pour appliquer ses règles nativement. Tu peux conserver sa durée ou choisir une durée en rounds, minutes, heures ou pour la rencontre. Les DD, formules et effets qui figurent uniquement dans le texte d’une capacité sont configurés par le MJ.

### Bombes alchimiques

Après le jet de dégâts natif PF2e, clique sur **Résoudre l’éclaboussure** depuis la carte de dégâts. Vérifie la cible et le rayon, puis exclus les créatures épargnées par une capacité. La cible principale conserve le jet direct de PF2e en cas de réussite, tandis que les cibles secondaires ne reçoivent que l’éclaboussure. En cas d’échec, seule l’éclaboussure s’applique. Termine l’application dans le suivi Zone MJ si tu utilises ce parcours.

## Licence

Le code original et la documentation du module sont sous [GNU General Public License version 3 uniquement](LICENSE) (GPL-3.0-only).
Le [texte MIT historique](NOTICE-MIT) conserve les crédits et les conditions des versions publiées sous MIT. Les contenus Foundry et Pathfinder ne sont pas inclus.

## Suivre les réactions et corriger une cible

Le tableau affiche pour chaque pion les sauvegardes en attente, la réaction annoncée, les dégâts prêts et l’application terminée. **Signaler une réaction** met la ligne en attente. Les autres cibles restent disponibles. Une fois la réaction arbitrée, utilise **Reprendre la résolution**. Si les PV ont déjà été mis à jour sur une autre carte, **Déjà traité ailleurs** verrouille la ligne et évite de les modifier à nouveau.

Pour les bombes, utilise **Résoudre l’éclaboussure** dès le jet de dégâts pour confier la résolution à Zone MJ. Sur la cible principale d’une attaque physique admissible, **QOL MJ 1.9.2** peut signaler le Blocage au bouclier. Le MJ clique sur **Retenir le blocage** et applique les dégâts depuis le suivi. Les contrôles de dégâts natifs et Toolbelt sont masqués sur les cartes gérées par Zone MJ. Les macros externes qui modifient directement les PV peuvent contourner ces contrôles. Zone MJ détecte le suivi d’application de Toolbelt et le blocage direct de QOL MJ sur la carte d’origine lorsqu’ils sont renseignés.

**Corriger cette cible** annule une application de PV liée à un reçu PF2e, puis exclut le pion. Les autres lignes restent intactes. La correction automatique exige que les valeurs concernées soient encore celles du reçu. Les changements de conditions, dégâts persistants, effets de mise à terre ou reçus absents nécessitent une vérification sur la fiche. La correction ne rend pas une réaction dépensée.
