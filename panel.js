import {ready,rowState,canBlock,handledOutside} from "./resolution.js";
import {effectsFor} from "./profiles.js";
import {needsSave, esc, msg, boardData, same, labels, outcomes, flag, isGMCard, estimate, automatic} from "./util.js";
import {tr} from "./i18n.js";

let current=null;
const multText=n=>n===0.5?"× ½":"× "+n;
const button=(action,label,disabled=false,style="")=>`<button type="button" class="${style}" data-act="${action}" ${disabled?"disabled":""}>${label}</button>`;
const options=(items,selected)=>items.map(([id,text])=>`<option value="${id}" ${String(selected??"")===String(id)?"selected":""}>${esc(text)}</option>`).join("");
const available=r=>r.status==="open"&&!r.excluded&&same(r);
function renderRow(b,r,dmg) {
 const token=same(r);
 const mult=automatic(b,r);
 const points=estimate(dmg,mult,b,r);
 const effect=effectsFor(b,r);
 const hasEffect=effect?.condition||effect?.uuid;
 const locked=b.closed||!token||r.status!=="open";
 const disabled=locked||r.excluded;
 const save=needsSave(b,r);
 const canRoll=save&&Number.isFinite(b.dc)&&r.degree==null&&!disabled;
 const who=!token?tr("Pion absent","Missing token"):token.actor.type==="npc"?tr("PNJ","NPC"):r.owner?tr("PJ · ","PC · ")+(game.users.get(r.owner)?.name??tr("joueur","player")):tr("PJ · MJ","PC · GM");
 const roll=r.total!=null?tr("Jet ","Roll ")+r.total:r.manual&&r.degree!=null?tr("Décision du MJ","GM ruling"):r.invite&&r.degree==null?tr("Invitation envoyée","Request sent"):"";
 const state=rowState(b,r,dmg);
 const canApply=ready(b,r,dmg);
 const requiresReview=r.reaction==="pending";
 const controls=[];
 if(!disabled&&!handledOutside(b,r)){
  if(requiresReview){
   if(canBlock(b,r))controls.push(button("block",tr("Retenir le blocage","Confirm Shield Block"),false,"zm-link"));
   controls.push(button("reaction-done",tr("Reprendre la résolution","Resume resolution"),false,"zm-link"));
  }else if(b.deals&&r.effect!=="healing"&&r.reaction!=="shield"){
   controls.push(button("reaction",tr("Signaler une réaction","Flag a reaction"),false,"zm-link"));
  }
  if(b.deals)controls.push(button("external",tr("Déjà traité ailleurs","Already resolved elsewhere"),false,"zm-link"));
 }
 if(r.correction&&["applied","correcting"].includes(r.status)&&token)
  controls.push(button("undo",tr("Corriger cette cible","Correct this target"),false,"zm-link"));
 const statusClass=r.status==="applied"?"zm-done":r.status!=="open"?"zm-check":"";
 const selector=options([["",tr("En attente","Pending")],...outcomes().map((x,i)=>[i,x])],r.degree);
 const auto=automatic(b,{...r,override:null});
 const choices=options([["",auto==null?tr("Choisir","Choose"):"Auto "+multText(auto)],...[0,0.5,1,2].map(x=>[x,multText(x)])],r.override);
 return `<div class="zm-row ${statusClass}${r.excluded?" zm-out":""}" data-target="${esc(r.id)}">
  <label><input type="checkbox" aria-label="${tr("Inclure la cible","Include target")}" data-act="include" ${r.excluded?"":"checked"} ${locked?"disabled":""}>
   <span><strong title="${esc(token?.name)}">${esc(token?.name??r.id)}</strong><small>${esc(who)}${token?.hidden?tr(" · caché"," · hidden"):""}</small></span>
  </label>
  <div>${save?`<select data-act="degree" aria-label="${tr("Degré de réussite","Degree of success")}" ${disabled?"disabled":""}>${selector}</select>
  ${canRoll?button("roll",r.owner?tr("Lancer à sa place","Roll for player"):tr("Lancer","Roll"),false,"zm-link"):`<small>${esc(roll||" ")}</small>`}`:`<small>${tr("Sans sauvegarde","No save")}</small>`}</div>
  <div>${b.deals&&!b.mixed&&r.effect!=="healing"?`<select data-act="mult" aria-label="${tr("Part des dégâts","Damage multiplier")}" ${disabled?"disabled":""}>${choices}</select>`:"—"}</div>
  <div class="zm-resolution-state"><strong>${esc(state)}</strong>
   ${canApply&&!b.closed?(points!=null?button("apply",points+(r.effect==="healing"?tr(" PV soignés"," HP healed"):tr(" dég."," dmg")),false,"zm-one"):
    hasEffect?button("apply",tr("Effet","Effect"),false,"zm-one"):""):""}
   ${controls.join("")}</div>
  ${r.error?`<small class="zm-warning">${esc(r.error)} ${tr("Vérifie les PV avant toute intervention manuelle.","Check HP before making manual changes.")}</small>`:""}
 </div>`;
}
function draw(m){
 const {element:el}=current;
 const b=boardData(m);
 const damage=msg(b.damageId);
 const dmg=isGMCard(damage)&&flag(damage,"damageFor")===b.cast?damage:null;
 const rows=b.rows.filter(r=>!r.excluded);
 const count=rows.filter(r=>r.degree!=null).length;
 const remaining=rows.filter(r=>available(r)&&needsSave(b,r)&&r.degree==null);
 const npcs=remaining.filter(r=>same(r).actor.type==="npc").length;
 const toApply=rows.filter(r=>ready(b,r,dmg)).length;
 const allowDC=b.stat&&!b.closed&&b.rows.every(r=>r.degree==null&&r.status==="open");
 const content=el.querySelector(".zm-body");
 const scroll=content?.scrollTop??0;
 const hint=b.recharge?tr("Recharge jusqu’au round ","Cooldown until round ")+b.recharge:
 b.custom||b.rules?tr("Vérifie les cibles, sauvegardes et effets avant de valider.","Review targets, saves and effects before confirming."):b.harm?tr("Les vivants font une Vigueur basique. Coche les morts-vivants consentants pour leur appliquer les soins.","Living targets attempt a basic Fortitude save. Include willing undead to heal them."):b.heal?tr("Les vivants admissibles reçoivent les soins sans jet. Les morts-vivants font un jet de Vigueur basique.","Eligible living targets are healed without a save. Undead attempt a basic Fortitude save."):b.mixed?tr("Sort mêlant soins et dégâts. Résous les effets sur la carte PF2e.","This spell heals and deals damage. Resolve its effects on the PF2e spell card."):!b.deals?tr("Ce sort ne comporte pas de dégâts. Résous ses effets selon le texte du sort.","This spell deals no damage. Follow its description to resolve its effects."):b.stat&&!b.basic||(!b.stat&&b.hasDefense)?tr("Choisis la part de dégâts de chaque cible selon le texte du sort.","Choose a damage multiplier for each target according to the spell description."):tr("Estimation avant immunités, faiblesses et résistances. Corrige les exceptions avant de valider.","Estimates exclude immunities, weaknesses and resistances. Adjust exceptions before confirming.");
 el.innerHTML=`<header><div><small>ZONE MJ   /   ${b.rank==null?tr("ZONE","AREA"):tr("RANG","RANK")+" "+esc(b.rank)}${b.closed?tr("   /   CLÔTURÉ","   /   CLOSED"):""}</small>
 <h2>${esc(b.name)}</h2></div><button type="button" data-act="hide" aria-label="${tr("Masquer le suivi","Hide tracker")}" title="${tr("Retrouve le suivi dans le chat","Reopen this tracker from chat")}">×</button></header>
 <section class="zm-summary"><div><small>${b.basic?tr("Sauvegarde basique","Basic save"):tr("Sauvegarde","Save")}</small><b>${labels[b.stat]??tr("Aucune","None")} ${b.stat?`· ${tr("DD","DC")} ${allowDC?`<input type="number" aria-label="${tr("DD","DC")}" min="1" max="99" data-act="dc" value="${esc(b.dc??"")}">`:esc(b.dc??"?")}`:""}</b></div>
 <div><small>${b.stat?tr("Résultats","Results"):tr("Cibles","Targets")}</small><b>${b.stat?count+" / ":""}${b.stat?rows.filter(r=>needsSave(b,r)).length:rows.length}</b></div>
 <div><small>${b.heal?tr("Jet commun","Shared roll"):tr("Dégâts communs","Shared damage")}</small><b>${dmg?esc(dmg.rolls[0]?.total):"—"}</b></div></section>
 ${!b.closed?`<nav>${b.stat?button("npcs",tr("Jets des PNJ (","Roll NPC saves (")+npcs+")",!npcs||!Number.isFinite(b.dc),"zm-major"):""}
 ${button("add",tr("Ajouter la sélection","Add selected tokens"))}
 ${b.stat?button("resend",tr("Relancer les demandes","Resend requests"),!remaining.some(r=>same(r).actor.type==="character")||!Number.isFinite(b.dc)):""}
 ${b.deals&&!b.mixed&&!dmg?button("damage",b.heal?tr("Lancer le jet commun","Roll shared dice"):tr("Lancer les dégâts","Roll damage")):""}</nav>`:""}
 <div class="zm-headings"><span>${tr("Cible","Target")}</span><span>${tr("Sauvegarde","Save")}</span><span>${tr("Part","Multiplier")}</span><span>${b.heal?tr("Effet","Effect"):tr("Dégâts","Damage")}</span></div>
 <div class="zm-body">${b.rows.map(r=>renderRow(b,r,dmg)).join("")||`<p>${tr("Aucune créature détectée. Sélectionne les pions à ajouter sur la carte.","No creatures detected. Select tokens on the map to add them.")}</p>`}</div>
 <footer>${b.error?`<p class="zm-warning">${esc(b.error)}</p>`:""}<p>${hint}</p>
 ${b.closed?"":`<div>${button("close",tr("Clôturer","Close"))}${(b.deals&&!b.mixed||b.custom||b.rules)?button("apply",tr("Appliquer aux cibles prêtes (","Apply to ready targets (")+toApply+")",!toApply||b.deals&&!dmg,"zm-major"):""}</div>`}</footer>`;
 el.querySelector(".zm-body").scrollTop=scroll;
}
export function hide(id) {
 if(!current||id&&id!==current.id)return;
 current.element.remove();current=null;
}
export function repaint(m){
 if(current?.id===m.id&&flag(m,"board")?.scene===canvas.scene?.id)draw(m);
}
export function display(m,submit){
 hide();
 boardData(m);
 const el=document.createElement("dialog");
 el.id="zm-board";el.setAttribute("aria-label",tr("Suivi du sort de zone","Area spell tracker"));
 document.body.append(el);
 current={id:m.id,element:el};
 function dispatch(node,value){
  const action=node.dataset.act;
  if(action==="hide"){hide(m.id);return}
  const target=node.closest("[data-target]")?.dataset.target??null;
  submit(action,target,value);
 }
 let drag=null;
 el.addEventListener("pointerdown",event=>{
  if(event.button!==0||!event.target.closest("header")||event.target.closest("button"))return;
  const rect=el.getBoundingClientRect();
  drag={x:event.clientX-rect.left,y:event.clientY-rect.top};
  el.setPointerCapture(event.pointerId);
  event.preventDefault();
 });
 el.addEventListener("pointermove",event=>{
  if(!drag)return;
  el.style.right="auto";
  el.style.left=Math.max(0,Math.min(innerWidth-el.offsetWidth,event.clientX-drag.x))+"px";
  el.style.top=Math.max(0,Math.min(innerHeight-el.offsetHeight,event.clientY-drag.y))+"px";
 });
 el.addEventListener("lostpointercapture",()=>{drag=null});
 el.addEventListener("click",event=>{
  const btn=event.target.closest("button[data-act]");
  if(btn&&!btn.disabled)dispatch(btn);
 });
 el.addEventListener("change",event=>{
  const input=event.target;
  if(input.dataset.act&&!input.disabled)dispatch(input,input.type==="checkbox"?input.checked:input.value);
 });
 el.addEventListener("close",()=>hide(m.id));
 draw(m);el.show();
}
export function confirmAction(title,content,label){
 return foundry.applications.api.DialogV2.confirm({
  window:{title:"Zone MJ · "+title},content,yes:{label},no:{label:tr("Annuler","Cancel")},rejectClose:false,modal:true
 });
}
