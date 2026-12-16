# Sorts de zone et autres modules PF2e

Les versions de Toolbelt, Workbench et Automations de la capture demandent Foundry 14.360 ou plus récent dans la branche 14. Leurs versions minimales de PF2e sont respectivement [8.1.0 pour Toolbelt 3.50.0](https://github.com/reonZ/pf2e-toolbelt/blob/fe4627b9acd2033e8f1beb3848efcf6c2ee4ce14/module.json), [8.2.0 pour Workbench 7.4.4](https://github.com/xdy/xdy-pf2e-workbench/blob/34ace167c5162cf5106a22ab66935a44965ad6f4/static/module.json) et [8.0.2 pour Automations 1.4.5](https://github.com/reyzor1991/pf2e-automations/blob/72d8b5f034f60b9424a18b6c66c68eca57611097/module.json). Ces versions ne conviennent pas à Foundry 13.

## Réglages de la table

Zone MJ 1.1 utilise les réglages du monde pour le ciblage et les dialogues. Les anciens verrous Force Client Settings de `zone-mj.targeting` et `zone-mj.dialogs` sont ignorés. Le MJ configure les nouvelles options dans Zone MJ. Les recommandations qui suivent concernent les autres modules.

## Éviter les doublons

Ces recommandations reposent sur la lecture des sources. Vérifiez-les sur une copie du monde avec les réglages de votre table. Les intitulés anglais facilitent la recherche dans les paramètres des modules.

| Module | Réglage conseillé pour un premier essai |
| --- | --- |
| [PF2e Toolbelt](https://github.com/reonZ/pf2e-toolbelt/blob/fe4627b9acd2033e8f1beb3848efcf6c2ee4ce14/src/tools/target-helper/tool/tool.ts#L277) | Si vous utilisez **Target Helper** ailleurs, gardez-le activé. En cas de second dialogue de ciblage, chaque utilisateur peut décocher **Template Helper**. Pour supprimer aussi les lignes de cibles supplémentaires dans le chat, décochez **Add Targets to Messages**. Ces réglages concernent toutes les actions de cet utilisateur. |
| [PF2e Workbench](https://github.com/xdy/xdy-pf2e-workbench/blob/34ace167c5162cf5106a22ab66935a44965ad6f4/static/lang/en.json#L311) | MJ et joueurs, choisissez **No** pour **Autoroll damage for cast spells that are not attacks**. Pour conserver le jet automatique des sorts sans sauvegarde, choisissez **For a non-attack non-save spell**. Laissez désactivée l’intégration expérimentale **Enable PF2e Toolbelt save integration**. Si les sorts de PNJ restent privés, vérifiez aussi **Cast Private Spell**. Zone MJ utilise les cartes publiques. Si Workbench exige des cibles avant de lancer le sort, assouplissez ce rappel pour permettre le placement en premier. |
| [PF2e Automations](https://github.com/reyzor1991/pf2e-automations/tree/72d8b5f034f60b9424a18b6c66c68eca57611097/rule-groups) | Conservez ses règles propres aux sorts. Vérifiez les effets secondaires et les dégâts persistants avant toute application manuelle. |
| Automated Animations et macros d’animation | Vérifiez les macros personnalisées si un second gabarit ou un second jet apparaît. Une animation seule ne nécessite aucun changement de réglage. |

Évitez d’activer deux modules de résolution de zone ou deux outils de placement pour le même sort. Quand vous confirmez les dégâts via le module, ne cliquez pas aussi sur les boutons d’application de la carte PF2e.

## Essai rapide à deux comptes

1. Placez un PJ et deux PNJ dans une **Boule de feu**, puis un témoin hors zone. Faites lancer le sort par un PJ, puis recommencez avec un lanceur PNJ.
2. Vérifiez qu’un seul placement est demandé, que les trois cibles sont correctes et qu’un seul jet de dégâts sert à toutes.
3. Le joueur doit pouvoir lancer la sauvegarde de son PJ. Le MJ garde les jets des PNJ. Relevez les PV avant de valider les dégâts.
4. Confirmez les dégâts côté MJ. Vérifiez que chaque cible reçoit sa part une seule fois, que les résistances sont prises en compte et que le témoin conserve tous ses PV.

## Références de conception

[AoE Easy Resolve 6.5](https://github.com/kerplunk177/AOE-Easy-Resolve) décrit un fonctionnement proche sous Foundry 14 avec carte après placement, jet de dégâts manuel et sauvegardes groupées des PNJ. Aucune licence libre explicite n’a été identifiée pour cette version. Deux projets sous licence MIT documentent des idées complémentaires sous Foundry 14. [Isaac’s PF2e Automation](https://github.com/zarex97/isaacs-pf2e-automation) propose de vérifier les cibles dès le placement. [PF2e Area Triggers](https://github.com/jjthibau/pf2e-area-triggers) distingue les effets persistants de l’impact initial. Aucun code de ces projets n’est repris. Ils ne sont pas nécessaires à l’installation.
