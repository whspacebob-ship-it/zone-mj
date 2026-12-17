import {healEffect, isAreaHeal} from "./heal.js";
import { tr } from "./i18n.js";
// PF2e 7 / 8. Keep the system's typed DamageRoll all the way to applyDamage.
// A numeric total would bypass immunities, weaknesses and resistances.
import { ID, esc, msgs, requireGM } from "./util.js";
const pending = new Map();

function castSpell(spell, message, source) {
  const { origin, casting } = message.flags?.pf2e ?? {};
  const rank = Number(origin?.castRank ?? spell?.rank);
  // ChatMessagePF2e.item reconstructs overlays, the entry and the cast rank,
  // including spells embedded in consumables.
  let item = message.item ?? spell;
  if (item?.type !== "spell" || !source?.actor || item.actor?.uuid !== source.actor.uuid) {
    throw new Error(tr("Impossible de retrouver le sort sur le lanceur d’origine.", "The spell could not be found on the original caster."));
  }
  if (item.rank !== rank || (!item.isVariant && origin?.variant?.overlays?.length)) {
    item = item.loadVariant?.({ castRank: rank, overlayIds: origin?.variant?.overlays, entryId: casting?.id });
  }
  if (!item || !Number.isInteger(rank) || rank < 1 || rank > 10 || item.rank !== rank) {
    throw new Error(tr("Le rang du sort n’a pas pu être confirmé.", "The spell rank could not be verified."));
  }
  if (item.isAttack || !item.damageKinds?.has("damage") || (item.damageKinds.has("healing") && !isAreaHeal(item))) {
    throw new Error(tr("Attaque, soin ou effet mixte. Résolvez ce sort depuis sa carte PF2e.", "Use the PF2e spell card to resolve attacks, healing, or mixed effects."));
  }
  if (Object.values(item.system.damage).some(d => ["splash", "persistent"].includes(d.category) || d.type === "bleed")) {
    throw new Error(tr("Dégâts persistants ou d’éclaboussure. Utilisez la carte PF2e.", "Use the PF2e spell card to resolve persistent or splash damage."));
  }
  return item;
}

function validateRoll(roll, heal = false) {
  if (!Number.isFinite(roll?.total) || roll.total < 0 || typeof roll.alter !== "function" ||
      !roll.instances?.length || !roll.kinds?.has("damage") || (!heal && roll.kinds.has("healing")) ||
      roll.instances.some(i => i.persistent || i.componentTotal("splash") > 0)) {
    throw new Error(tr("Jet de dégâts incompatible. Vérifiez la carte PF2e avant toute application.", "Unsupported damage roll. Check the PF2e card before applying damage."));
  }
}

function readRoll(message) {
  const context = message?.flags?.pf2e?.context;
  if (!message?.id || !message.author?.isGM || !message.flags?.[ID]?.damageFor ||
      context?.type !== "damage-roll" || context.sourceType !== "save" || message.rolls?.length !== 1) {
    throw new Error(tr("Le jet de zone du MJ est absent ou ambigu.", "The GM’s area damage roll is missing or ambiguous."));
  }
  const roll = message.rolls[0];
  validateRoll(roll, isAreaHeal(message.item) && message.flags[ID].heal === true);
  return roll;
}

async function createDamageMessage({ spell, message, source }) {
  const item = castSpell(spell, message, source);
  const result = await item.getDamage({ target: null, skipDialog: true });
  const { template, context } = result ?? {};
  if (!template?.damage?.roll || context?.sourceType !== "save") {
    throw new Error(tr("PF2e ne fournit pas de dégâts sur sauvegarde pour ce sort.", "PF2e did not provide a saving throw damage roll for this spell."));
  }
  // Let Foundry choose physical or virtual dice on the GM's client.
  const roll = await template.damage.roll.evaluate({ allowInteractive: true });
  const heal = isAreaHeal(item);
  validateRoll(roll, heal);

  const Chat = CONFIG.ChatMessage.documentClass;
  const options = [...context.options];
  const secret = context.secret || options.includes("secret");
  const data = await roll.toMessage({
    speaker: Chat.getSpeaker({ scene: source.parent, actor: source.actor, token: source }),
    flavor: `<strong>${esc(item.name)}</strong>`,
    flags: {
      [ID]: { damageFor: message.id, heal },
      pf2e: {
        origin: item.getOriginData(),
        suppressDamageButtons: true,
        context: {
          type: "damage-roll", sourceType: "save", actor: source.actor.id, token: source.id,
          domains: context.domains ?? [], options, traits: context.traits ?? [],
          contextualOptions: {}, target: null, outcome: null, unadjustedOutcome: null,
          notes: [], secret: !!secret, skipDialog: true
        }
      }
    }
  }, { create: false });
  // A damage card is not another cast. Only consumables need an embedded spell
  // for ChatMessagePF2e.item to resolve after the item has been consumed.
  if (message.flags.pf2e.casting?.embeddedSpell) data.flags.pf2e.casting = message.flags.pf2e.casting;
  if (game.modules?.get("xdy-pf2e-workbench")?.active) {
    data.flags["xdy-pf2e-workbench"] = { noAutoDamageRoll: true };
  }
  // Avoid linking unrelated, previously selected GM targets to the common roll.
  if (game.modules?.get("pf2e-toolbelt")?.active) {
    data.flags["pf2e-toolbelt"] = { targetHelper: { targets: [] } };
  }
  // Keep an already private cast private. Never use a current player target.
  data.whisper = Array.from(message.whisper ?? [], recipient => recipient.id ?? recipient);
  data.blind = !!message.blind;
  if (secret || (data.blind && !data.whisper.length)) data.whisper = [game.user.id];
  const saved = await Chat.create(data);
  readRoll(saved);
  Hooks.callAll("pf2e.damageRoll", roll);
  return saved;
}

export async function rollDamage(args) {
  requireGM();
  const id = args.message?.id;
  if (!id) throw new Error(tr("Le message du sort est introuvable.", "The spell message could not be found."));
  const existing = msgs().find(m => m.flags?.[ID]?.damageFor === id && m.author?.isGM);
  if (existing) {
    readRoll(existing);
    return existing;
  }
  if (!pending.has(id)) {
    pending.set(id, createDamageMessage(args).finally(() => pending.delete(id)));
  }
  return pending.get(id);
}

export async function applyDamage({ damageMessage, target, multiplier, effect }) {
  requireGM();
  if (![0, 0.5, 1, 2].includes(multiplier)) throw new Error(tr("Multiplicateur de dégâts invalide.", "Invalid damage multiplier."));
  if (multiplier === 0) return;
  const roll = readRoll(damageMessage);
  const actor = target?.actor;
  const origin = damageMessage.speakerActor ?? damageMessage.actor;
  const item = damageMessage.item;
  if (!actor?.hitPoints || !origin || item?.type !== "spell") {
    throw new Error(tr("Cible, lanceur ou sort indisponible. Vérifiez la scène.", "The target, caster, or spell is unavailable. Check the scene."));
  }
  const heal = damageMessage.flags[ID].heal === true;
  if (heal && (!isAreaHeal(item) || !effect || healEffect(actor) !== effect)) {
    throw new Error(tr("La cible a changé. Vérifiez son état dans PF2e.", "The target changed. Check its current state in PF2e."));
  }
  if (heal && effect === "healing") {
    // PF2e's native healing button passes a negative total to applyDamage.
    return actor.applyDamage({ damage: -roll.total, token: target, item, skipIWR: true, shieldBlockRequest: false });
  }
  const context = damageMessage.flags.pf2e.context;
  const options = new Set();
  const originOptions = [];
  for (const option of context.options) {
    if (option.startsWith("self:")) originOptions.push("origin:" + option.slice(5));
    else if (!/^(?:self|target)(?::|$)|^origin:(ally|enemy)$/.test(option)) options.add(option);
  }
  if (actor.alliance) options.add(actor.alliance === origin.alliance ? "origin:ally" : "origin:enemy");

  // PF2e resolves temporary effects for damage-received via an internal helper.
  // Do not silently skip an applicable effect when that API is unavailable.
  const rules = origin.synthetics?.ephemeralEffects?.["damage-received"]?.target ?? [];
  if (rules.length) {
    const test = [...context.options, ...options, ...origin.getRollOptions(["damage-received"]), ...actor.getSelfRollOptions("target")];
    for (const rule of rules) {
      if (await rule({ test, resolvables: { spell: item } })) {
        throw new Error(tr("Effet temporaire sur les dégâts reçus. Résolvez cette cible manuellement dans PF2e.", "A temporary effect modifies incoming damage. Resolve this target manually in PF2e."));
      }
    }
  }

  const clone = actor.getContextualClone(originOptions);
  for (const option of [...originOptions, ...clone.getSelfRollOptions()]) options.add(option);
  // PF2e floors each scaled DamageInstance and preserves its damage type.
  const damage = roll.alter(multiplier, 0);
  if (!Number.isFinite(damage?.total) || !damage.instances?.length) throw new Error(tr("Échec de la pondération des dégâts.", "Could not apply the damage multiplier."));
  return clone.applyDamage({
    damage, token: target, item, rollOptions: options,
    skipIWR: false, shieldBlockRequest: false, outcome: context.outcome ?? null
  });
}
