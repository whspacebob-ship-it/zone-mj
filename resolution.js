import {flag,needsSave,automatic,msg,msgs,same} from "./util.js";
import {effectsFor} from "./profiles.js";
import {tr} from "./i18n.js";

export const receiptPrefix="zone-mj:resolution:";
const healthPaths=["system.attributes.hp.value","system.attributes.hp.temp","system.attributes.hp.sp.value"];
const get=(object,path)=>path.split(".").reduce((value,key)=>value?.[key],object);

export function handledOutside(board,row,token=same(row)){
 const source=msg(board.custom?.bomb);
 if(!source)return false;
 // Toolbelt records which roll indices were applied to this target.
 const applied=source.flags?.["pf2e-toolbelt"]?.targetHelper?.applied;
 if(Object.values(applied?.[row.id]??applied?.[token?.uuid]??{}).some(value=>value===true))return true;
 return token?.actor.getFlag?.("qol-mj","blockedDamage")===source.id;
}

export function ready(b,r,damage){
 if(r.status!=="open"||r.excluded||!same(r)||r.reaction==="pending"||handledOutside(b,r))return false;
 if(b.deals)return !!damage&&automatic(b,r)!=null;
 const effect=effectsFor(b,r);
 return !!(effect?.condition||effect?.uuid);
}

export function rowState(b,r,damage){
 if(r.status==="applied")return tr("Appliqué","Applied");
 if(r.status==="external"||handledOutside(b,r))return tr("Traité hors Zone MJ","Resolved outside Zone MJ");
 if(r.status==="applying")return tr("Application en cours","Applying");
 if(r.status==="correcting"&&!r.error)return tr("Correction en cours","Correcting");
 if(r.status==="verify"||r.status==="correcting")return tr("À vérifier","Needs review");
 if(r.excluded)return r.corrected?tr("Corrigé · cible exclue","Corrected · target excluded"):tr("Exclu","Excluded");
 if(r.reaction==="pending")return tr("Réaction annoncée","Reaction announced");
 if(needsSave(b,r)&&r.degree==null&&r.override==null)return tr("Sauvegarde en attente","Save pending");
 if(ready(b,r,damage))return r.reaction==="shield"?tr("Prêt · Blocage au bouclier","Ready · Shield Block"):tr("Prêt à appliquer","Ready to apply");
 return b.deals&&!damage?tr("Jet de dégâts en attente","Damage roll pending"):tr("À résoudre","Awaiting resolution");
}

export function canBlock(board,row,token=same(row)){
 const original=msg(board.custom?.bomb);
 const shield=token?.actor.attributes?.shield;
 return !!(original&&row.id===board.custom.primary&&!board.custom.missed&&
  original.rolls?.[0]?.instances?.some(i=>!i.persistent&&["bludgeoning","piercing","slashing"].includes(i.type))&&
  shield?.raised&&!shield.broken&&!shield.destroyed);
}

export function isReceipt(m){
 return m?.flags?.pf2e?.context?.type==="damage-taken"&&
  m.flags.pf2e.context.options?.some(o=>typeof o==="string"&&o.startsWith(receiptPrefix));
}

function effectsKey(actor){
 return JSON.stringify(Array.from(actor.items??[]).filter(i=>["effect","condition"].includes(i.type))
  .map(i=>[i.id,i._stats?.modifiedTime??null,i.system?.value?.value??null]));
}

export function healthSnapshot(token){
 const actor=token.actor;
 const shield=actor.heldShield;
 return {values:Object.fromEntries(healthPaths.map(path=>[path,get(actor,path)])),
  shield:shield?{id:shield.id,hp:shield.hitPoints.value}:null,
  effects:effectsKey(actor),defeated:!!token.combatant?.isDefeated};
}

export function captureCorrection(token,operation,before){
 const after=healthSnapshot(token);
 if(before.effects!==after.effects||before.defeated!==after.defeated||
    !before.values[healthPaths[0]]||!after.values[healthPaths[0]])return null;
 const matches=msgs().filter(m=>isReceipt(m)&&m.author?.id===game.user.id&&
  m.speaker?.token===token.id&&m.flags.pf2e.context.options.includes(receiptPrefix+operation));
 if(matches.length!==1)return null;
 const message=matches[0],receipt=message.flags.pf2e.appliedDamage;
 if(!receipt||receipt.uuid!==token.actor.uuid||receipt.persistent?.length)return null;
 const values=receipt.updates.map(({path,value})=>({path,from:before.values[path],to:after.values[path],delta:value}));
 if(values.some(change=>!healthPaths.includes(change.path)||!Number.isFinite(change.from)||
  !Number.isFinite(change.to)||change.from-change.to!==change.delta))return null;
 const shield=receipt.shield?after.shield:null;
 if(receipt.shield&&(!shield||shield.id!==receipt.shield.id||before.shield?.id!==shield.id||
    before.shield.hp-shield.hp!==receipt.shield.damage))return null;
 return {id:message.id,values,shield:shield?{...shield,previous:before.shield.hp}:null,
  effects:after.effects,defeated:after.defeated};
}

export async function undoOne(row){
 const token=same(row),record=row.correction;
 const receipt=msg(record?.id);
 if(!token||!record||!isReceipt(receipt)||!receipt.author?.isGM||
    !receipt.flags.pf2e.context.options.includes(receiptPrefix+row.operation)||
    receipt.flags.pf2e.appliedDamage?.uuid!==token.actor.uuid)
  throw Error(tr("Le reçu PF2e de cette cible est indisponible.","The PF2e receipt for this target is unavailable."));
 const current=healthSnapshot(token);
 const patch={};
 let alreadyRestored=true,unchanged=true;
 for(const {path,from,to} of record.values){
  if(!healthPaths.includes(path)||!Number.isFinite(from)||!Number.isFinite(to))throw Error(tr("Reçu invalide.","Invalid receipt."));
  unchanged&&=current.values[path]===to;
  alreadyRestored&&=current.values[path]===from;
  patch[path]=from;
 }
 if(record.shield){
  const shield=token.actor.items.get(record.shield.id);
  unchanged&&=shield?.hitPoints.value===record.shield.hp;
  alreadyRestored&&=shield?.hitPoints.value===record.shield.previous;
  patch.items=[{_id:record.shield.id,"system.hp.value":record.shield.previous}];
 }
 if(current.effects!==record.effects||current.defeated!==record.defeated||(!unchanged&&(!alreadyRestored||row.status!=="correcting")))
  throw Error(tr("La cible a changé depuis l’application. Vérifie ses PV dans PF2e.","The target has changed since application. Check its HP in PF2e."));
 if(receipt.flags.pf2e.appliedDamage.isReverted&&!alreadyRestored)
  throw Error(tr("Le reçu a déjà été annulé dans PF2e.","This receipt was already reverted in PF2e."));
 if(!alreadyRestored&&!await token.actor.update(patch,{damageUndo:true}))
  throw Error(tr("La correction n’a pas été enregistrée.","The correction was not saved."));
 if(!receipt.flags.pf2e.appliedDamage.isReverted)await receipt.setFlag("pf2e","appliedDamage.isReverted",true);
}

export const reactionLabel=()=>tr("Résolution gérée dans Zone MJ","Resolution managed in Zone MJ");
