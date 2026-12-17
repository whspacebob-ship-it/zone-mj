import {isAreaHeal,isAreaHarm} from "./heal.js";
import {tr} from "./i18n.js";
export const ID="zone-mj";
export const labels={
 get reflex(){return tr("Réflexes","Reflex")},
 get fortitude(){return tr("Vigueur","Fortitude")},
 get will(){return tr("Volonté","Will")}
};
export const outcomes=()=>[
 tr("Échec critique","Critical failure"),tr("Échec","Failure"),
 tr("Réussite","Success"),tr("Réussite critique","Critical success")
];
export const multipliers=[2,1,0.5,0];
export const esc=s=>String(s??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
export const flag=(m,k)=>m?.flags?.[ID]?.[k];
export const msgs=()=>game.messages.contents??Array.from(game.messages.values());
export const people=()=>game.users.contents??Array.from(game.users.values());
export const gm=()=>game.users.activeGM??people().find(u=>u.isGM&&u.active);
export const chief=()=>game.user.isGM && gm()?.id===game.user.id;
export const idsGM=()=>people().filter(u=>u.isGM).map(u=>u.id);
export const doc=id=>globalThis.canvas?.scene?.tokens?.get(id);
export const msg=id=>game.messages.get(id);
export const warn=s=>ui.notifications.warn(s);
export const run=fn=>Promise.resolve().then(fn).catch(error=>{
 console.error("Zone MJ",error);
 ui.notifications.error("Zone MJ · "+error.message);
});
export const isGMCard=m=>m?.author?.isGM===true;
export const validBoard=m=>isGMCard(m)&&!!flag(m,"board");
export const setting=k=>game.settings.get(ID,k);
export function requireGM(){
 if(!chief())throw Error(tr("Seul le MJ actif principal peut résoudre ce sort.","Only the primary active GM can resolve this spell."));
}
export function recipient(t){
 if(!t?.actor||t.actor.type!=="character"||t.hidden)return null;
 const owners=people().filter(u=>!u.isGM&&u.active&&t.actor.testUserPermission(u,"OWNER"));
 return owners.find(u=>u.character?.id===t.actor.id)??owners[0]??null;
}
export function saveData(spell){
 const defense=spell.system.defense?.save,stat=defense?.statistic;
 const s=spell.spellcasting?.statistic;
 const dc=s?.withRollOptions?.({item:spell})?.dc?.value??s?.dc?.value;
 const damage=spell.damageKinds;
 const kinds=new Set(damage??Object.values(spell.system.damage??{}).flatMap(d=>Array.from(d.kinds??["damage"])));
 const harm=isAreaHarm(spell),heal=isAreaHeal(spell)||harm;
 const mixed=!heal&&kinds.has("damage")&&kinds.has("healing");
 const basic=defense?.basic===true;
 return {heal,harm,stat:heal?"fortitude":Object.hasOwn(labels,stat)?stat:null,dc:Number.isFinite(dc)?dc:null,basic:heal||basic,
   deals:heal||kinds.has("damage"),mixed};
}
export const needsSave=(b,r)=>!!b.stat&&(!b.heal||r.effect==="damage");
export function automatic(b,r){
 if(!b.deals||b.mixed)return null;
 if(b.heal&&r.effect==="healing")return 1;
 if(b.heal&&r.effect!=="damage")return null;
 if(r.override!=null)return r.override;
 if(!b.stat)return b.hasDefense?null:1;
 return b.basic&&r.degree!=null?multipliers[r.degree]:null;
}
export function estimate(dmg,mult,b,r){
 if(!dmg||mult==null)return null;
 if(mult===0)return 0;
 if(b?.custom?.bomb&&(b.custom.missed||r?.id!==b.custom.primary))return Math.floor(flag(dmg,"splashTotal")*mult);
 const roll=dmg.rolls?.[0];
 if(!roll)return null;
 try{if(mult!==1&&typeof roll.alter==="function")return roll.alter(mult,0).total}catch{}
 return Math.floor(roll.total*mult);
}
export function card(title,desc,action,label){
 return `<section class="zm-card"><b>${esc(title)}</b><span>${esc(desc)}</span><button type="button" data-zm="${action}">${esc(label)}</button></section>`;
}
export function rowOf(t){
 const who=recipient(t);
 return {id:t.id,actor:t.actor.uuid,owner:who?.id??null,invite:null,excluded:false,override:null,degree:null,result:null,total:null,status:"open"};
}
export function same(r){
 const t=doc(r.id);return t?.actor?.uuid===r.actor?t:null;
}
export function boardData(m){
 if(!validBoard(m))throw Error(tr("Carte de résolution absente.","The resolution card is missing."));
 const data=flag(m,"board");
 if(data.scene!==canvas.scene?.id)throw Error(tr("Reviens sur la scène de ce sort.","Return to the scene where this spell was cast."));
 return structuredClone(data);
}
