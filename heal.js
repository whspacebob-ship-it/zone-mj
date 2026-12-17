/** The PF2e spell variant has a 30-foot emanation and a single shared roll. */
export function isAreaHeal(spell) {
  const base = spell?.original ?? spell;
  const sources = [base?.sourceId, base?._stats?.compendiumSource, base?.uuid];
  const identified = sources.some(source => /^Compendium\.pf2e\.spells-srd\.Item\.rfZpqmj0AIIdkVIs$/.test(source))
    || base?.slug === "heal" || base?.system?.slug === "heal";
  const area = spell?.system?.area;
  return identified && spell.type === "spell" && String(spell.system.time?.value) === "3"
    && area?.type === "emanation" && Number(area.value) === 30;
}

export function healEffect(actor) {
  if (!actor?.hitPoints || actor.isDead) return null;
  const traits = actor.traits ?? actor.system?.traits?.value ?? [];
  const has = trait => typeof traits.has === "function" ? traits.has(trait) : traits.includes(trait);
  if (has("undead")) return "damage";
  if (has("construct") || actor.hitPoints.negativeHealing || actor.isImmuneTo?.("healing")) return null;
  return "healing";
}

export function isAreaHarm(spell) {
  const base = spell?.original ?? spell;
  const sources = [base?.sourceId, base?._stats?.compendiumSource, base?.uuid];
  const area = spell?.system?.area;
  return (sources.includes("Compendium.pf2e.spells-srd.Item.wdA52JJnsuQWeyqz") ||
    base?.slug === "harm" || base?.system?.slug === "harm") && spell?.type === "spell" &&
    String(spell.system.time?.value) === "3" && area?.type === "emanation" && Number(area.value) === 30;
}

export function harmEffect(actor) {
  if (!actor?.hitPoints || actor.isDead) return null;
  const traits = actor.traits ?? actor.system?.traits?.value ?? [];
  const has = trait => typeof traits.has === "function" ? traits.has(trait) : traits.includes(trait);
  if (has("undead")) return actor.isImmuneTo?.("healing") ? null : "healing";
  if (has("construct") || actor.hitPoints.negativeHealing) return null;
  return "damage";
}
