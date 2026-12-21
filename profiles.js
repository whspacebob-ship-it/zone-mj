import {ID,labels,esc,outcomes,chief,run,requireGM,setting,msg} from "./util.js";
import {tr} from "./i18n.js";
import {targetsFor} from "./geometry.js";

const conditions = ["clumsy","drained","enfeebled","frightened","off-guard","prone","sickened","slowed","stunned","stupefied"];
const options=(items,value)=>items.map(([key,label])=>`<option value="${esc(key)}" ${key===value?"selected":""}>${esc(label)}</option>`).join("");
const regions=()=>Array.from(canvas.scene?.regions?.values()??[]).filter(r=>!r.flags?.pf2e?.origin?.traits?.includes("aura"));
const profileOf=(scene,item)=>scene.getFlag(ID,"abilities")?.find(profile=>profile.itemUuid===item?.uuid);
const eligibleAbility=item=>item&&(["action","feat"].includes(item.type)||item.actor?.type==="hazard")&&
 !item.system?.traits?.value?.includes("aura");
const flurrySources=new Set(["NLHHHiAcdnZ5ohc2","nbfNETdpee8CVM17","bBORql3kKsSyXllk"]);
const flurrySlugs=new Set(["flurry-of-blows","monks-flurry","monk-s-flurry"]);
const flurryOptions=["qol-mj:flurry","action:flurry-of-blows","origin:action:slug:flurry-of-blows"];

// PF2e can associate the native ability or a Strike with a Flurry card.
// The combined damage card can have only QOL MJ flags and PF2e context.
export function isFlurryCard(message){
 const {pf2e,["qol-mj"]:qol}=message?.flags??{};
 if(qol?.flurryRoll||qol?.flurryStarted===true)return true;
 for(const options of [pf2e?.context?.options,pf2e?.origin?.rollOptions]){
  if(flurryOptions.some(option=>options?.includes?.(option)||options?.has?.(option)))return true;
 }
 const item=message?.item;
 if(flurrySlugs.has(item?.slug??item?.system?.slug))return true;
 if(["action","feat"].includes(item?.type)&&/^(flurry of blows|déluge de coups|rafale de coups)$/i.test(item.name??""))return true;
 return [pf2e?.origin?.uuid,item?.sourceId,item?._stats?.compendiumSource,item?.flags?.core?.sourceId]
  .some(uuid=>typeof uuid==="string"&&flurrySources.has(uuid.split(".").at(-1)));
}
const triggerOptions=()=>[["",tr("Une fois","Once")],["start",tr("Début du tour","Start of turn")],["end",tr("Fin du tour","End of turn")]];
const durationOptions=()=>[["native",tr("Durée de l’effet","Effect’s own duration")],["rounds",tr("Rounds","Rounds")],["minutes",tr("Minutes","Minutes")],["hours",tr("Heures","Hours")],["encounter",tr("Rencontre","Encounter")]];

export function damageRollClass(){
 const rolls=CONFIG.Dice?.rolls??[];
 const cls=rolls.find(r=>r.name==="DamageRoll");
 if(!cls)throw Error(tr("Jet de dégâts PF2e indisponible.","PF2e damage roll unavailable."));
 return cls;
}

export async function typedDamage(formula){
 const DamageRoll=damageRollClass();
 if(!DamageRoll.validate(formula)) throw Error(tr("Formule de dégâts PF2e invalide.","Invalid PF2e damage formula."));
 return new DamageRoll(formula).evaluate({allowInteractive:true});
}

function damageFormula(amount,type){
 if(!amount)return "";
 if(!/^(?:[1-9]\d{0,2}d(?:4|6|8|10|12|20|100)|\d{1,5})(?:\s*[+-]\s*\d{1,5})?$/.test(amount)||
    !Object.hasOwn(CONFIG.PF2E.damageTypes,type))throw Error(tr("Formule attendue, p. ex. 6d6 + 4.","Enter a damage formula, e.g. 6d6 + 4."));
 return `{(${amount})[${type}]}`;
}

function effectInputs(i,label,stored){
 return `<fieldset><legend>${esc(label)}</legend>
 <label>${tr("Condition","Condition")} <select name="condition${i}">${options([["","—"],...conditions.map(slug=>[slug,CONFIG.PF2E.conditionTypes?.[slug]??slug])],stored?.condition??"")}</select></label>
 <label>${tr("Valeur","Value")} <input type="number" name="value${i}" min="1" max="20" value="${stored?.value??1}"></label>
 <label>${tr("UUID de l’effet PF2e","PF2e effect UUID")} <input name="effect${i}" value="${esc(stored?.uuid??"")}" placeholder="Compendium.pf2e.…"></label>
 </fieldset>`;
}

export async function configureProfile(message,openZone){
 requireGM();
 if(isFlurryCard(message))return;
 if(!canvas.ready||!canvas.scene)throw Error(tr("Ouvre la scène.","Open the scene."));
 const available=regions();
 if(!available.length)throw Error(tr("Place une zone PF2e ou dessine une région sur la scène.","Place a PF2e area or draw a region on the scene."));
 const linked=available.find(r=>r.flags?.pf2e?.messageId===message?.id&&message);
 const selected=linked??available.find(r=>r.object?.controlled)??available[0];
 const item=message?.item;
 const stored=selected.getFlag(ID,"profile")??profileOf(canvas.scene,item);
 if(item?.system?.traits?.value?.includes("aura"))return;
 const name=stored?.name??item?.name??selected.name;
 const hint=tr("Place d’abord la zone depuis la carte PF2e ou dessine une région. Renseigne les paramètres selon le texte de la capacité.",
 "Place the area from its PF2e card or draw a region first. Enter settings from the ability’s rules text.");
 const saveChoices=[["",tr("Aucune","None")],...Object.entries(labels)];
 const Dialog=foundry.applications.api.DialogV2;
 const result=await Dialog.wait({window:{title:"Zone MJ · "+tr("Résoudre une région","Resolve a region")},position:{width:570},classes:["zm-profile-dialog"],
  content:`<div class="zm-profile-fields"><p>${hint}</p>
   <label>${tr("Région","Region")} <select name="region">${options(available.map(r=>[r.id,r.name]),selected.id)}</select></label>
   <label>${tr("Nom","Name")} <input name="title" value="${esc(name)}" maxlength="120"></label>
   <label>${tr("Sauvegarde","Save")} <select name="stat">${options(saveChoices,stored?.stat??"")}</select></label>
   <label>${tr("DD","DC")} <input name="dc" type="number" min="1" max="99" value="${stored?.dc??""}"></label>
   <label><input name="basic" type="checkbox" ${stored?.basic!==false?"checked":""}>${tr("Sauvegarde basique","Basic save")}</label>
   <label>${tr("Dégâts","Damage")} <input name="amount" placeholder="6d6 + 4" value="${esc(stored?.amount??"")}"></label>
   <label>${tr("Type de dégâts","Damage type")} <select name="type">${options(Object.entries(CONFIG.PF2E.damageTypes),stored?.type??"fire")}</select></label>
   <label>${tr("Déclenchement","Trigger")} <select name="trigger">${options(triggerOptions(),stored?.trigger??"")}</select></label>
   <label>${tr("Recharge en rounds, ex. 1d4","Cooldown in rounds, e.g. 1d4")} <input name="cooldown" value="${esc(stored?.cooldown??"")}"></label>
   <details><summary>${tr("Conditions, bonus et malus","Conditions, buffs and debuffs")}</summary>
    <p>${tr("Pour les effets, colle l’UUID d’un objet Effet PF2e. Sans sauvegarde, utilise la première ligne.",
      "For effects, paste the UUID of a PF2e Effect item. With no save, use the first row.")}</p>
    <label>${tr("Durée","Duration")} <select name="unit">${options(durationOptions(),stored?.unit??"native")}</select></label>
    <label>${tr("Nombre","Number")} <input type="number" name="duration" min="1" max="1000" value="${stored?.duration??1}"></label>
    ${outcomes().map((label,i)=>effectInputs(i,label,stored?.effects?.[i])).join("")}
   </details></div>`,
  buttons:[{action:"save",label:tr("Continuer","Continue"),default:true,callback:(_event,button)=>new FormData(button.form)},
    {action:"stop",label:tr("Arrêter la zone persistante","Stop persistent area"),callback:(_event,button)=>({stop:new FormData(button.form).get("region")})},
    {action:"cancel",label:tr("Annuler","Cancel"),callback:()=>null}],rejectClose:false});
 if(!result||result==="close")return;
 requireGM();
 if(result.stop){await canvas.scene.regions.get(result.stop)?.unsetFlag(ID,"profile");return}
 const data=result;
 const region=regions().find(r=>r.id===data.get("region"));
 if(!region)throw Error(tr("Région introuvable.","Region not found."));
 const stat=data.get("stat")||null,dc=Number(data.get("dc"));
 if(stat&&(!Object.hasOwn(labels,stat)||!Number.isInteger(dc)||dc<1||dc>99))throw Error(tr("DD invalide.","Invalid DC."));
 const effects=await Promise.all(outcomes().map(async(_,i)=>{
  const condition=data.get("condition"+i),uuid=data.get("effect"+i)?.trim(),value=Number(data.get("value"+i));
  if(condition&&(!conditions.includes(condition)||!Number.isInteger(value)||value<1||value>20))throw Error(tr("Condition invalide.","Invalid condition."));
  if(uuid && (await fromUuid(uuid))?.type!=="effect")throw Error(tr("UUID d’effet invalide.","Invalid effect UUID."));
  return {condition,value,uuid};
 }));
 const amount=data.get("amount").trim(),type=data.get("type"),formula=damageFormula(amount,type);
 const trigger=data.get("trigger"),cooldown=data.get("cooldown").trim();
 if(!formula&&!stat&&!effects.some(e=>e.condition||e.uuid))throw Error(tr("Ajoute une sauvegarde, des dégâts ou un effet.","Add a save, damage, or effect."));
 if(cooldown&&!/^(?:[1-9]|1\d|20|1d[468]|1d10|1d12)$/.test(cooldown))throw Error(tr("Recharge attendue, ex. 1d4 ou 3.","Enter a cooldown, e.g. 1d4 or 3."));
 const unit=data.get("unit"),duration=Number(data.get("duration"));
 if(!durationOptions().some(([key])=>key===unit)||!Number.isInteger(duration)||duration<1||duration>1000)throw Error(tr("Durée invalide.","Invalid duration."));
 const sourceId=message?.speaker?.token??stored?.sourceId??canvas.tokens.controlled[0]?.id??null;
 const profile={name:data.get("title").trim()||name,stat,dc:stat?dc:null,basic:stat&&data.has("basic"),amount,type,formula,
  trigger,cooldown,unit,duration,effects,sourceId,itemUuid:item?.uuid??stored?.itemUuid??null};
 if(trigger){await region.setFlag(ID,"profile",profile);return}
 if(eligibleAbility(item)&&item.uuid){
  const profiles=canvas.scene.getFlag(ID,"abilities")??[];
  await canvas.scene.setFlag(ID,"abilities",[...profiles.filter(p=>p.itemUuid!==item.uuid),profile]);
 }
 const targets=await targetsFor(region);
 await openZone(profile,targets,{region:region.id,cooldown:true,original:message?.id});
}

export function effectsFor(b,r){
 return (b.custom??b.rules)?.effects?.[b.stat?r.degree??-1:0];
}

export async function applyEffects(b,r,actor){
 const effect=effectsFor(b,r);
 if(!effect)return;
 if(effect.condition){
  const existing=actor.getCondition(effect.condition);
  const value=existing?.system?.value?.value;
  if(!existing || (typeof value==="number"&&value<effect.value))
   await actor.increaseCondition(existing??effect.condition,{value:existing?effect.value-value:effect.value,max:effect.value});
 }
 if(effect.uuid){
  const item=await fromUuid(effect.uuid);
  if(item?.type!=="effect")throw Error(tr("Effet PF2e introuvable.","PF2e effect not found."));
  const source=item.toObject();
  delete source._id;
  source._stats={...source._stats,compendiumSource:item.uuid};
  const config=b.custom??b.rules;
  if(config.unit!=="native")source.system.duration={
   ...source.system.duration,unit:config.unit,value:config.duration,expiry:"turn-start",sustained:false
  };
  await actor.createEmbeddedDocuments("Item",[source]);
 }
}

export function installPersistentZones(openZone){
 Hooks.on("createRegion",region=>{
  if(!chief()||!setting("automatic")||!canvas.ready||region.parent!==canvas.scene||
     region.flags?.pf2e?.origin?.traits?.includes("aura"))return;
  const original=msg(region.flags?.pf2e?.messageId);
  const item=original?.item;
  if(!original||isFlurryCard(original)||!eligibleAbility(item))return;
  const profile=profileOf(region.parent,item);
  if(!profile)return;
  run(async()=>openZone({...profile,sourceId:original.speaker?.token??profile.sourceId},
   await targetsFor(region),{region:region.id,cooldown:true,original:original.id}));
 });
 Hooks.on("updateCombat",(combat,change)=>{
  if(!chief()||!combat.started||!canvas.ready||(combat.scene&&combat.scene.id!==canvas.scene?.id)||
     !("round" in change||"turn" in change))return;
  const {current,previous}=combat;
  if(!current||!previous||current.round<previous.round||
    (current.round===previous.round&&(current.turn??-1)<=(previous.turn??-1)))return;
  for(const region of regions()){
   const profile=region.getFlag(ID,"profile");
   const turn=profile?.trigger==="start"?current:profile?.trigger==="end"?previous:null;
   const token=turn?.tokenId&&canvas.scene.tokens.get(turn.tokenId);
   if(!token||!turn.round)continue;
   run(async()=>{
    if(!(await targetsFor(region)).some(t=>t.id===token.id))return;
    await openZone(profile,[token],{region:region.id,cast:`region-${region.id}-${combat.id}-${turn.round}-${turn.turn}-${profile.trigger}`,quiet:true});
   });
  }
 });
}

export function isBombDamage(message){
 const item=message.item;
 const context=message.flags?.pf2e?.context;
 return item?.type==="weapon" && item.system.group==="bomb" && context?.type==="damage-roll" &&
  ["criticalSuccess","success","failure"].includes(context.outcome) && message.rolls?.length>0 &&
  message.rolls[0].instances?.some(i=>i.componentTotal?.("splash")>0);
}

export async function configureBomb(message,openZone){
 requireGM();
 if(!isBombDamage(message))return;
 const ref=message.flags.pf2e.context.target?.token;
 const targets=Array.from(canvas.scene.tokens.values()).filter(t=>t.object&&["character","npc"].includes(t.actor?.type));
 const primary=targets.find(t=>t.uuid===ref);
 const result=await foundry.applications.api.DialogV2.wait({
  window:{title:"Zone MJ · "+message.item.name},
  content:`<p>${tr("Vérifie la cible principale et la portée. Les dégâts directs proviennent du jet PF2e existant.","Confirm the primary target and radius. Direct damage uses the existing PF2e roll.")}</p>
   <label>${tr("Cible principale","Primary target")} <select name="primary">${options([["","—"],...targets.map(t=>[t.id,t.name])],primary?.id??"")}</select></label>
   <label>${tr("Rayon d’éclaboussure","Splash radius")} <input name="radius" type="number" min="0" max="60" value="5"></label>`,
  buttons:[{action:"ok",label:tr("Calculer","Calculate"),default:true,callback:(_event,button)=>new FormData(button.form)},
   {action:"cancel",label:tr("Annuler","Cancel"),callback:()=>null}],rejectClose:false
 });
 if(!result||result==="close")return;
 const center=targets.find(t=>t.id===result.get("primary")),radius=Number(result.get("radius"));
 if(!center||!Number.isFinite(radius)||radius<0||radius>60)throw Error(tr("Cible ou rayon invalide.","Invalid target or radius."));
 const roll=message.rolls[0];
 const nativeSplash=message.rolls.slice(1).filter(r=>r.options?.splashOnly);
 const materials=Array.from(roll.materials??[]).filter(m=>/^[a-z-]+$/.test(m));
 const splash=roll.instances.flatMap(instance=>{
  const n=instance.componentTotal("splash");
  return n>0&&Object.hasOwn(CONFIG.PF2E.damageTypes,instance.type)?[`(${n}[splash])[${[instance.type,...materials].join(",")}]`]:[];
 }).join(",");
 if(!splash)throw Error(tr("Éclaboussure non reconnue.","Splash damage not recognized."));
 const affected=targets.filter(t=>t===center||(radius>0&&center.object.distanceTo(t.object)<=radius));
 const missed=message.flags.pf2e.context.outcome==="failure";
 await openZone({name:message.item.name,formula:null,bomb:message.id,splash:`{${splash}}`,
  primary:center.id,missed,nativeSplash:nativeSplash.length===1,sourceId:message.speaker?.token??null,itemUuid:message.item.uuid},affected,{cast:"bomb-"+message.id});
}
