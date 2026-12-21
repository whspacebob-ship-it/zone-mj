# Zone MJ 1.4.1 · PF2e area spells

## Installation and GM settings

1. Close the world. Extract the module folder under the server’s user data folder. Check for `Data/modules/zone-mj/module.json`. When updating, replace the old folder and preserve the same module ID.
2. Restart Foundry, enable the module in your PF2e world, and reload all clients. Players do not need a separate download. Configure the module under **Configure Settings**.
3. All module settings use Foundry’s world scope. They apply to connected players and future logins. Normal players cannot override them with local preferences. Force Client Settings may stay enabled for other modules. It is optional here. Existing world keys are preserved. Old client values are ignored.
4. Under **Langue de l’interface / Interface language**, choose **Automatic** to follow each reader’s Foundry locale, or **Français** or **English** to use one language for everyone. Choose separately for each module. In automatic mode French locales use French and other locales use English. Accept Foundry’s client reload prompt. PF2e’s own dialogs, names and user text keep their original language. Some historical chat text and saved errors remain in their original language.

## Using the module

- Start with one GM and one player on the same scene. The caster needs permission to place areas. Test a public Fireball with a PC, two NPCs and a creature outside the area. Repeat with an NPC caster. Private cards, auras and pure healing are skipped. Before PF2e 8.5 simply sharing a spell card may also show the prompt.
- Choose **Place area** or use the native button later. Canceling placement does not refund the spell slot. Visible targets are set on placement. The primary GM receives an independent list including hidden creatures. Check allies, the caster and defeated tokens. Untick exclusions or add selected tokens. Moving the area later does not recalculate the initial hit.
- The GM controls automatic targeting (on by default) and saving throw modifier dialogs (off by default) for all clients. Each connected PC owner receives a localized prompt and can also roll from chat without selecting the token. The GM can roll for absent players and roll NPC saves individually or together.
- One automatic damage roll is shared. For basic saves the module suggests double, full, half or no damage. For other saves choose the multiplier manually. Correct exceptions before confirming. Use an individual amount or the group button to apply to ready targets. Only GM confirmation applies HP changes. Estimates precede immunities, weaknesses and resistances. Check HP manually if a row is locked after an error.
- Reopen the tracker from GM chat. Retain all related messages until resolution is complete. For a failed handoff, return to the same scene and use **Resolve**. **Close** ends requests without removing the area. Use PF2e for attack spells, mixed healing/damage, splash, persistent damage, ongoing effects and exceptions.
- To avoid duplicate rolls, review Workbench’s spell auto-damage and Toolbelt save integration. If two targeting prompts appear, review Toolbelt’s Template Helper. No external settings are changed.
- On v14 the system handles region membership. V13 templates ignore elevation and approximate gridless coverage. Verify geometry in your own world. Tests used two simulated clients, not a live Foundry campaign.

## Three-action Heal

Select the three-action variant on the PF2e card and place the 30-foot emanation around the caster. A single roll at the cast rank covers healing for eligible living creatures and vitality damage to undead. Only undead attempt a basic Fortitude save. Living creatures with negative healing and constructs without the undead trait are skipped. The GM reviews targets and confirms the effects.

Zone MJ clears the targets it added on the caster’s client once all included targets have been resolved or the GM closes the tracker. Partial application keeps targets selected.

All saving throws and the shared damage or healing roll use the active GM’s dice settings. A player can request a saving throw from the prompt, and the GM enters any physical dice on the GM client.

### Harm, three actions

Place the 30-foot emanation from the PF2e card. One roll at the cast rank deals void damage to living targets with a basic Fortitude save, and heals willing undead. The GM includes willing undead in the tracker before applying the roll.

### Breath weapons, impulses, hazards and other abilities

On Foundry 14, place the area from the PF2e card or draw a region. Choose **Configure area** on the ability card or **Zone MJ · Resolve a region** in scene controls. Enter the save, DC and typed damage from the ability. Enter a cooldown such as `1d4` for a breath weapon. The tracker shows the round it becomes available again, using the GM’s dice mode. The ability’s saved configuration is reused on the same scene when a new PF2e region is placed from its card.

Choose **Start of turn** or **End of turn** to arm a persistent region. A private tracker card opens the corresponding resolution for a combatant inside the region at that point. The GM confirms application. To disable it, select the region and choose **Stop persistent area**.

Under **Conditions, buffs and debuffs**, assign a condition and a PF2e Effect item UUID per degree of success. Use the first row for an effect without a save. Keep the effect’s own duration or choose rounds, minutes, hours or encounter duration. Enter parameters from rules text when they are not available as structured PF2e data.

### Alchemical bombs

Choose **Resolve splash** on the native PF2e damage message. Check the primary target and splash radius, and exclude creatures protected by an ability. On a hit, the primary target uses the native damage roll and surrounding creatures take splash only. A miss applies splash only. Complete the application in the Zone MJ tracker when using this workflow.

## License

The project's original code and documentation are licensed under the [GNU General Public License, version 3 only](LICENSE) (GPL-3.0-only).
The [historical MIT notice](NOTICE-MIT) preserves the attribution and terms of prior MIT releases. Foundry and Pathfinder content is not included.

## Track reactions and correct an individual target

The tracker shows pending saves, declared reactions, ready damage and completed applications per target. **Flag a reaction** pauses that row while other targets can still be resolved. Use **Resume resolution** after adjudication. **Already resolved elsewhere** locks a row without changing HP if another workflow already applied it.

Choose **Resolve splash** on a bomb's damage message to hand the result to Zone MJ. For a qualifying physical attack against the primary target, **QOL MJ 1.9.2** can announce Shield Block. The GM confirms the block and applies damage in the tracker. Native and Toolbelt damage controls are hidden on managed cards. External macros that edit HP directly can bypass these controls.

**Correct this target** reverts the HP changes tied to its PF2e receipt and then excludes the target. Other rows remain intact. The current values must still match the receipt. Changes involving conditions, persistent damage, defeat, or a missing receipt require manual review. The correction does not refund a spent reaction.
