import {isAreaHeal,isAreaHarm} from "./heal.js";
import { tr } from "./i18n.js";
const MODULE = "zone-mj";
const CAST_OPTION = "origin:action:slug:cast-a-spell";
const asked = new WeakMap();
const pending = new Set();
const completed = new Set();
let begin;

function localAuthor(message) {
  return message?.author?.id === game.user.id;
}

function handled(message) {
  return Boolean(message?.flags?.[MODULE]?.placed || completed.has(message?.id));
}

// Since PF2e 8.5, posting a description and spending a spell are distinguishable.
function castCard(message) {
  const flags = message?.flags?.pf2e;
  if (!flags?.casting || message.blind || message.whisper?.length || message.whisper?.size || message.isContentVisible === false) return false;
  if (message.rolls?.length || (flags.context?.type && flags.context.type !== "spell-cast")) return false;
  if (flags.origin?.type && flags.origin.type !== "spell") return false;
  const [major, minor] = String(game.system?.version ?? "").split(".").map(Number);
  if ((major > 8 || (major === 8 && minor >= 5)) && !flags.origin?.rollOptions?.includes(CAST_OPTION)) return false;
  // PF2e updates the same card once the user has picked a variant.
  return !/data-action=["']spell-variant["']/.test(message.content) || /data-action=["']spell-template["']/.test(message.content);
}

/** Resolve a public cast, including its rank and overlays, on the current scene. */
export function readCast(message) {
  if (!canvas.ready || !canvas.scene || !castCard(message)) return null;
  if (message.speaker?.scene && message.speaker.scene !== canvas.scene.id) return null;
  // PF2e's own getter also reconstructs spells embedded in a consumable.
  const spell = message.item;
  const area = spell?.system?.area;
  if (spell?.type !== "spell" || !area?.type || !(Number(area.value) > 0)) return null;
  if (spell.system.traits?.value?.includes("aura")) return null;
  const kinds = spell.damageKinds;
  if (kinds?.has("healing") && !kinds.has("damage") && !isAreaHeal(spell) && !isAreaHarm(spell)) return null;
  const actor = spell.actor;
  if (!actor?.isOwner || !actor.uuid) return null;
  if (message.flags.pf2e.origin?.actor && message.flags.pf2e.origin.actor !== actor.uuid) return null;
  const tokens = canvas.scene.tokens;
  const tokenId = message.speaker?.token || message.token?.id;
  let source = tokenId ? tokens.get(tokenId) : null;
  if (!tokenId) {
    const sameActor = Array.from(tokens.values()).filter(token => token.actor?.uuid === actor.uuid);
    if (sameActor.length === 1) source = sameActor[0];
  }
  if (source?.actor?.uuid !== actor.uuid) return null;
  return { message, spell, source };
}

function matches(template, cast) {
  if (!template || !cast || template.parent?.id !== canvas.scene.id || template.isEffectArea === false) return false;
  const { message, spell } = cast;
  const area = template.flags?.pf2e;
  if (area?.messageId !== message.id || area?.areaShape !== spell.system.area.type) return false;
  const original = message.flags.pf2e.origin;
  const placed = area.origin;
  if (!placed?.uuid || placed.uuid !== spell.uuid) return false;
  if (placed.actor && placed.actor !== spell.actor.uuid) return false;
  if (original?.castRank && placed.castRank !== original.castRank) return false;
  return JSON.stringify(original?.variant?.overlays ?? []) === JSON.stringify(placed.variant?.overlays ?? []);
}

function lookup(cast, templateId) {
  if (!cast) return null;
  const collection = game.release?.generation >= 14 ? canvas.scene.regions : canvas.scene.templates;
  if (templateId != null) {
    const doc = collection?.get(templateId);
    return matches(doc, cast) ? doc : null;
  }
  const docs = Array.from(collection?.values() ?? []);
  return docs.reverse().find(doc => matches(doc, cast)) ?? null;
}

/** Re-read PF2e's references locally. The active GM can perform the same check as the caster. */
export function findTemplate(messageId, templateId = null) {
  return lookup(readCast(game.messages.get(messageId)), templateId);
}

function resumeButton(message, root) {
  root.querySelector("[data-zone-mj-resume]")?.remove();
  if (!localAuthor(message) || handled(message) || pending.has(message.id) || !castCard(message)) return;
  const container = root.querySelector(".message-content") ?? root;
  const template = findTemplate(message.id);
  if (!template) return;
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.zoneMjResume = message.id;
  button.textContent = tr("Reprendre cette zone", "Resume this area");
  button.title = tr("Relancer la détection des cibles sur la zone déjà placée.", "Detect targets again in the area you already placed.");
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    button.disabled = true;
    void resumePlacement(message.id, template.id);
  });
  container.append(button);
}

function refresh(message) {
  if (!message?.id || !localAuthor(message)) return;
  for (const root of document.querySelectorAll(`.chat-message[data-message-id="${CSS.escape(message.id)}"]`)) {
    resumeButton(message, root);
  }
}

/** Author-only retry for an existing area after an interrupted hand-off to the GM. */
export async function resumePlacement(messageId, templateId = null) {
  const message = game.messages.get(messageId);
  if (!begin || !localAuthor(message) || handled(message) || pending.has(messageId)) return false;
  pending.add(messageId);
  try {
    const cast = readCast(message);
    const template = lookup(cast, templateId);
    if (!template) {
      ui.notifications.warn(tr("Zone MJ • La zone ou son lanceur est introuvable sur cette scène.", "Zone MJ • The area or its caster could not be found on this scene."));
      return false;
    }
    if (await begin({ ...cast, template }) === false) return false;
    completed.add(messageId);
    try {
      await message.setFlag(MODULE, "placed", template.uuid);
    } catch (error) {
      console.warn(tr("Zone MJ | Le marqueur de lancement n’a pas été enregistré.", "Zone MJ | Could not save the spell cast marker."), error);
    }
    return true;
  } catch (error) {
    console.error(tr("Zone MJ | Résolution interrompue", "Zone MJ | Resolution interrupted"), error);
    ui.notifications.error(tr("Zone MJ • La résolution a échoué. Vous pouvez reprendre la zone sur la carte du sort.", "Zone MJ • Could not resolve this area. You can resume from the spell card."));
    return false;
  } finally {
    pending.delete(messageId);
    refresh(message);
  }
}

async function propose(message) {
  if (!localAuthor(message) || handled(message) || !game.settings.get(MODULE, "automatic")) return;
  const cast = readCast(message);
  if (!cast || lookup(cast)) return;
  const signature = JSON.stringify([cast.spell.uuid, cast.spell.rank, message.flags.pf2e.origin?.variant]);
  if (asked.get(message) === signature) return;
  asked.set(message, signature);
  const content = document.createElement("p");
  content.textContent = tr(
    `Placer la zone de « ${cast.spell.name} » pour repérer les cibles ? Vous pourrez aussi le faire depuis la carte du sort.`,
    `Place the area for “${cast.spell.name}” to identify targets? You can also do this later from the spell card.`
  );
  const accepted = await foundry.applications.api.DialogV2.confirm({
    window: { title: tr("Zone MJ • Placement", "Zone MJ • Area placement") },
    content: content.outerHTML,
    yes: { label: tr("Placer la zone", "Place area"), icon: "fa-solid fa-bullseye" },
    no: { label: tr("Plus tard", "Later") },
    rejectClose: false,
    modal: true
  });
  if (!accepted || asked.get(message) !== signature || handled(message) || pending.has(message.id)) return;
  const current = readCast(game.messages.get(message.id));
  if (!current || lookup(current)) return;
  // v13 returns the preview, v14 returns the region. Only the creation hook
  // can start the hand-off, so cancelling or rotating a preview never rolls.
  await current.spell.placeTemplate(current.message);
}

function requestPlacement(message, _options, userId) {
  if (userId !== game.user.id) return;
  void propose(message).catch(error => {
    console.error(tr("Zone MJ | Placement interrompu", "Zone MJ | Area placement interrupted"), error);
    ui.notifications.warn(tr("Zone MJ • Utilisez le bouton de placement sur la carte du sort.", "Zone MJ • Use the placement button on the spell card."));
  });
}

function localPlacement(template, userId) {
  const id = template.flags?.pf2e?.messageId;
  if (!id || userId !== game.user.id) return null;
  const message = game.messages.get(id);
  if (!localAuthor(message) || handled(message) || !matches(template, readCast(message))) return null;
  return message;
}

/** Register once, after the world settings are available. */
export function installCasting(start) {
  if (begin) return;
  begin = start;
  Hooks.on("preCreateChatMessage", (message, _data, _options, userId) => {
    if (userId !== game.user.id || !game.modules.get("xdy-pf2e-workbench")?.active || !readCast(message)) return;
    message.updateSource({ "flags.xdy-pf2e-workbench.noAutoDamageRoll": true });
  });
  Hooks.on("createChatMessage", requestPlacement);
  Hooks.on("updateChatMessage", (message, changes, options, userId) => {
    if ("content" in changes || changes.flags?.pf2e?.origin?.variant) requestPlacement(message, options, userId);
  });
  Hooks.on("deleteChatMessage", message => { completed.delete(message.id); });
  Hooks.on("renderChatMessageHTML", resumeButton);
  // Chat often renders before the canvas, including after a reconnect.
  Hooks.on("canvasReady", () => {
    for (const root of document.querySelectorAll(".chat-message[data-message-id]")) {
      const message = game.messages.get(root.dataset.messageId);
      if (localAuthor(message)) resumeButton(message, root);
    }
  });

  const documentName = game.release?.generation >= 14 ? "Region" : "MeasuredTemplate";
  Hooks.on("preCreate" + documentName, (template, _data, _options, userId) => {
    if (!game.modules.get("pf2e-toolbelt")?.active || !localPlacement(template, userId)) return;
    template.updateSource({ "flags.pf2e-toolbelt.targetHelper.skip": true });
  });
  Hooks.on("create" + documentName, (template, _options, userId) => {
    const message = localPlacement(template, userId);
    if (message) void resumePlacement(message.id, template.id);
  });
  Hooks.on("delete" + documentName, template => {
    const id = template.flags?.pf2e?.messageId;
    if (id) refresh(game.messages.get(id));
  });
}
