import {healEffect} from "./heal.js";
import {tr} from "./i18n.js";
import {ID, needsSave, run, warn, msg, msgs, gm, chief, idsGM, requireGM, flag, setting, card, isGMCard, validBoard, boardData, rowOf, same, saveData, recipient, automatic, estimate, esc} from "./util.js";
import {installCasting, readCast, findTemplate} from "./cast.js";
import {targetsFor} from "./geometry.js";
import {inviteContent, invite, dismiss, alertPlayer, answer, closePrompt, rollSave, marker, readResult} from "./rolls.js";
import {rollDamage, applyDamage} from "./damage.js";
import {display, hide, repaint, confirmAction} from "./panel.js";

const jobs = new Map();
const actions = new Set();
const Chat = () => globalThis.CONFIG?.ChatMessage?.documentClass ?? ChatMessage;
const findBoard = id => msgs().find(m=>validBoard(m)&&flag(m,"board").cast===id);
const sharedPool=(a,b)=>a.actor===b.actor || (a.troop && a.troop===b.troop);
const unfinished = r => r.status==="open"&&!r.excluded&&same(r);
const ready = (b,r) => unfinished(r) && automatic(b,r)!=null;
const damageCard = b => {
 const m=msg(b.damageId);
 return isGMCard(m) && flag(m,"damageFor")===b.cast ? m : null;
};

// Every client receives chat hooks. Only the current primary GM writes results.
// Queue by cast, including the handoff, so near-simultaneous saves can't erase each other.
function serial(key, fn) {
 const result=(jobs.get(key)??Promise.resolve()).catch(()=>{}).then(()=>{
  requireGM();return fn();
 });
 jobs.set(key,result);
 const cleanup=()=>{if(jobs.get(key)===result)jobs.delete(key)};
 result.then(cleanup,cleanup);
 return result;
}
function boardText(b) {
 const rows=b.rows.filter(r=>!r.excluded);
 const count=rows.filter(r=>r.status==="applied").length;
 const saved=rows.filter(r=>r.degree!=null).length;
 const summary=[rows.length+tr(rows.length===1?" cible":" cibles",rows.length===1?" target":" targets")];
 if(b.stat)summary.push(saved+tr(saved===1?" sauvegarde":" sauvegardes",saved===1?" save":" saves"));
 if(count)summary.push(count+tr(count===1?" validée":" validées"," resolved"));
 if(b.closed)summary.unshift(tr("Clôturé","Closed"));
 return card("Zone MJ · "+b.name,summary.join(" · "),"board",tr("Ouvrir le suivi","Open tracker"));
}
function requestContent(name){
 return card("Zone MJ · "+(name||tr("Sort de zone","Area spell")),
  tr("Placement terminé. Le MJ peut reprendre la résolution.","Area placed. The GM can resume resolution."),
  "resume",tr("Résoudre","Resolve"));
}
// Each client owns its own Foundry targets. The GM signals completion on
// the original card without publishing any of the tracker’s target data.
let autoTargets = null;
async function clearAutoTargets(message) {
 if (!autoTargets || message.id !== autoTargets.cast || message.author?.id !== game.user.id) return;
 const {scene, ids} = autoTargets;
 autoTargets = null;
 if (!canvas.ready || canvas.scene?.id !== scene || !game.user.targets) return;
 const selected = [...game.user.targets].map(token => token.id);
 const keep = selected.filter(id => !ids.has(id));
 if (keep.length !== selected.length) await canvas.tokens.setTargets(keep, {mode:"replace"});
}
Hooks.on("targetToken", (user, token, targeted) => {
 if (user.id === game.user.id && !targeted) autoTargets?.ids.delete(token.id);
});
Hooks.on("updateChatMessage", (message, _changes, _options, userId) => {
 if (game.users.get(userId)?.isGM && flag(message, "targetsFinished")) run(() => clearAutoTargets(message));
});

async function commit(m,b) {
 requireGM();
 if(!validBoard(m) || b.boardId!==m.id || flag(m,"board").cast!==b.cast)throw Error(tr("Carte de suivi invalide.","Invalid tracker card."));
 b.revision++;
 // Foundry can retain object references. Keep our mutable working copy separate.
 if(!await m.update({["flags."+ID+".board"]:structuredClone(b),content:boardText(b)}))throw Error(tr("Enregistrement du suivi refusé.","Could not save the tracker."));
 repaint(m);
 const included = b.rows.filter(row => !row.excluded);
 const finished = b.closed || (included.length > 0 && included.every(row => row.status === "applied"));
 if(finished){
  const cast=msg(b.cast);
  if(cast&&!flag(cast,"targetsFinished")){
   try{await cast.setFlag(ID,"targetsFinished",true)}
   catch(error){console.warn("Zone MJ | Could not release automatic targets",error)}
  }
 }
}
function show(m) {
 requireGM();
 display(m, (action,target,value)=>run(()=>operate(m,action,target,value)));
}
function addRows(b,tokens){
 for(const t of tokens) {
  if(!["character","npc"].includes(t.actor?.type)||b.rows.some(r=>r.id===t.id))continue;
  const r=rowOf(t);
  if(b.heal){
   r.effect=healEffect(t.actor);
   if(!r.effect)continue;
  }
  r.troop=t.flags?.pf2e?.troop?.id??null;
  // Several linked tokens can share one HP pool.
  if(b.rows.some(x=>sharedPool(x,r)&&!x.excluded))r.excluded=true;
  b.rows.push(r);
 }
}
async function sendPrompts(b,force=false) {
 for(const r of b.rows) {
  if(!unfinished(r)||!needsSave(b,r)||r.degree!=null)continue;
  try {
   const owner=recipient(same(r))?.id??null;
   if(force||owner!==r.owner){await dismiss(r);r.invite=null}
   r.owner=owner;
   await invite(b,r);
  } catch(e){console.warn("Zone MJ | Invitation",e);warn(tr("Invitation interrompue. Utilise « Relancer les demandes » ou lance le jet côté MJ.","Could not send a prompt. Resend the requests or roll as the GM."))}
 }
}
async function damage(b) {
 if(!b.deals||b.mixed||damageCard(b))return;
 if(b.rows.some(r=>r.status!=="open"))throw Error(tr("Jet initial manquant après validation. Poursuis manuellement.","The damage roll is missing after confirmation. Continue manually."));
 try {
  const cast=readCast(msg(b.cast));
  if(!cast||cast.spell.uuid!==b.spell||cast.spell.rank!==b.rank||cast.source.id!==b.source)throw Error(tr("Le sort ou son rang a changé.","The spell or its rank has changed."));
  b.damageId=(await rollDamage(cast)).id;
  b.error="";
 }catch(e) {
  b.error=String(e.message??e);
  console.warn("Zone MJ | Dégâts",e);
 }
}
async function resolve(request,author) {
 const {cast,scene,area}=request;
 if(!cast||!area||!author)return false;
 if(canvas.scene?.id!==scene||!canvas.ready) {
  warn(tr("Zone MJ · Ouvre la scène du lanceur puis clique sur « Résoudre » dans le chat.","Zone MJ · Open the caster’s scene, then click Resolve in chat."));
  return false;
 }
 return serial(cast,async()=>{
  const original=msg(cast);
  if(!original||original.author?.id!==author.id)throw Error(tr("Auteur du sort non vérifié.","Could not verify who cast the spell."));
  const exists=findBoard(cast);
  if(exists){show(exists);return true}
  const sourceCast=readCast(original);
  const zone=findTemplate(cast,area);
  if(!sourceCast || !zone)throw Error(tr("Zone ou sort introuvable. Vérifie la scène, puis reprends la demande.","Could not find the area or spell. Check the scene and resume the request."));
  const {source,spell}=sourceCast;
  if(!author.isGM&&!source.actor.testUserPermission(author,"OWNER"))throw Error(tr("Lanceur non autorisé.","You do not control the caster."));
  const targets=await targetsFor(zone);
  requireGM();
  const b={...saveData(spell),name:spell.name,rank:spell.rank,spell:spell.uuid,source:source.id,
   boardId:null,cast,area,scene,hasDefense:!!(spell.system.defense?.save||spell.system.defense?.passive),
   revision:0,rows:[],closed:false,error:"",damageId:null};
  addRows(b,targets);
  const m=await Chat().create({speaker:{alias:"Zone MJ"},content:boardText(b),whisper:idsGM(),flags:{[ID]:{board:structuredClone(b)}}});
  if(!m)throw Error(tr("Création du suivi refusée.","Could not create the tracker."));
  b.boardId=m.id;
  await commit(m,b);
  show(m);
  await sendPrompts(b);
  await commit(m,b);
  if(setting("autoDamage")&&b.rows.some(unfinished))await damage(b);
  await commit(m,b);
  return true;
 });
}
async function start({message,template}) {
 if(!gm()){warn(tr("Zone MJ · Aucun MJ actif. Reprends la zone depuis la carte du sort quand le MJ sera connecté.","Zone MJ · No active GM. Resume from the spell card once the GM connects."));return false}
 if(setting("worldTargeting")&&!flag(message,"targetsFinished")){
  try{
   const hits=await targetsFor(template);
   const ids=hits.filter(t=>!t.hidden&&t.object?.isVisible===true).map(t=>t.id);
   const selected=new Set([...(game.user.targets??[])].map(token=>token.id));
   const scene=canvas.scene.id;
   const previous=autoTargets?.scene===scene?autoTargets.ids:new Set();
   autoTargets={cast:message.id,scene,ids:new Set(ids.filter(id=>!selected.has(id)||previous.has(id)))};
   await canvas.tokens.setTargets(ids,{mode:"replace"});
  }catch(e){console.warn("Zone MJ | Ciblage visuel",e);warn(tr("Ciblage visuel indisponible. Le MJ recalcule la zone.","Map targeting unavailable. The GM will recalculate the area."))}
 }
 const request={cast:message.id,scene:template.parent.id,area:template.id,name:message.item.name};
 if(chief())return resolve(request,message.author);
 return !!await Chat().create({speaker:{alias:"Zone MJ"},whisper:idsGM(),flags:{[ID]:{request}},
  content:requestContent(request.name)});
}
const pendingSaveRequests = new Set();
async function handleSaveRequest(request) {
 const inviteId=flag(request,"saveRequest");
 if(typeof inviteId!=="string"||!request.author||request.author.isGM||pendingSaveRequests.has(inviteId))return;
 const invitation=msg(inviteId), invite=flag(invitation,"invite");
 if(!isGMCard(invitation)||!invite||invite.done||invite.user!==request.author.id)return;
 const board=msg(invite.boardId), info=flag(board,"board");
 if(!validBoard(board)||info.closed||info.scene!==canvas.scene?.id||invite.scene!==info.scene||invite.cast!==info.cast)return;

 pendingSaveRequests.add(inviteId);
 try{
  await serial(info.cast,async()=>{
   const current=boardData(board);
   if(current.closed)return;
   await sync(board,current);
   const row=current.rows.find(entry=>entry.id===invite.target);
   const token=row&&unfinished(row);
   if(!token||token.hidden||token.actor.type!=="character"||token.actor.uuid!==invite.actor||
      row.invite!==inviteId||row.owner!==request.author.id||row.degree!=null||!needsSave(current,row)||
      !token.actor.testUserPermission(request.author,"OWNER"))return;
   await rollSave(current,token);
   await sync(board,current);
  });
 }finally{pendingSaveRequests.delete(inviteId)}
}
async function handleResult(result) {
 const m=msg(marker(result)?.[1]);
 if(!validBoard(m))return;
 const info=flag(m,"board");
 if(info.closed||info.scene!==canvas.scene?.id)return;
 await serial(info.cast,async()=>{
  const b=boardData(m);
  const r=readResult(result,b);
  if(r){await commit(m,b);await dismiss(r)}
 });
}
async function sync(m,b) {
 if(b.closed)return false;
 const dirty=new Set();
 for(const result of msgs()){
  const markerData=marker(result);
  if(!markerData||markerData[1]!==m.id)continue;
  const row=b.rows.find(r=>r.id===markerData[2]);
  if(!row||row.manual||row.result===result.id)continue;
  if(row.result && (msg(row.result)?.timestamp??0)>=(result.timestamp??0))continue;
  const r=readResult(result,b);
  if(r)dirty.add(r);
 }
 if(!dirty.size)return false;
 await commit(m,b);
 for(const r of dirty)await dismiss(r);
 return true;
}
async function openBoard(m) {
 const b=boardData(m);
 return serial(b.cast,async()=>{
  const state=boardData(m);
  if(!state.boardId){state.boardId=m.id;await commit(m,state)}
  await sync(m,state);show(m);
 });
}
function eligible(b,target) {
 return b.rows.filter(r=>(!target||target===r.id)&&ready(b,r));
}
async function confirmDamage(m,target) {
 const b=boardData(m);
 const dmg=damageCard(b),rows=eligible(b,target);
 if(!dmg||!rows.length||b.closed)return;
 const list=rows.map(r=>"<li><b>"+esc(same(r).name)+"</b> · "+estimate(dmg,automatic(b,r))+(r.effect==="healing"?tr(" PV soignés"," HP restored"):tr(" dégâts"," damage"))+"</li>").join("");
 const extra=b.rows.filter(r=>unfinished(r)&&!ready(b,r)).length;
 const body="<p>"+esc(b.name)+tr(" · avant immunités, faiblesses et résistances."," · before immunities, weaknesses and resistances.")+"</p><ul>"+list+"</ul>"+
  (extra?"<p>"+tr("Cibles en attente inchangées · ","Pending targets left unchanged · ")+extra+"</p>":"")+
  "<p>"+(b.heal?tr("PF2e va appliquer les soins et dégâts validés.","PF2e will apply the confirmed healing and damage."):tr("PF2e va traiter les dégâts validés.","PF2e will apply the confirmed damage."))+"</p>";
 if(!await confirmAction(b.heal?tr("Valider les soins et dégâts","Confirm healing and damage"):tr("Valider les dégâts","Confirm damage"),body,tr("Appliquer","Apply")))return;
 await serial(b.cast,async()=>{
  const state=boardData(m);
  if(state.closed||state.revision!==b.revision||damageCard(state)?.id!==dmg.id||await sync(m,state)){
   warn(tr("Les résultats ont changé. Vérifie le tableau avant de confirmer à nouveau.","Results have changed. Review the tracker before confirming again."));return;
  }
  const selected=eligible(state,target);
  if(selected.length!==rows.length||selected.some(r=>state.rows.some(x=>x!==r&&!x.excluded&&sharedPool(x,r)))){
   throw Error(tr("Cible indisponible ou acteur lié en double. Vérifie la sélection.","Missing target or duplicate linked actor. Check the selection."));
  }
  for(const r of selected) {
   const multiplier=automatic(state,r);
   if(!unfinished(r)||multiplier==null)continue;
   // Persist before calling PF2e. A lost connection never turns into an automatic retry.
   r.status="applying";r.appliedMultiplier=multiplier;
   await commit(m,state);
   try{
    requireGM();
    const token=same(r);
    if(!token||!damageCard(state))throw Error(tr("La cible ou le jet a disparu.","The target or roll is missing."));
    if(multiplier!==0)await applyDamage({damageMessage:dmg,target:token,multiplier,effect:r.effect});
    r.status="applied";
   }catch(e){
    console.error("Zone MJ | Application interrompue",e);
    r.status="verify";r.error=String(e.message??e);
   }
   await commit(m,state);
   if(r.invite)await dismiss(r);
  }
 });
}
async function operate(m,action,target,value){
 requireGM();
 const b=boardData(m);
 if(actions.has(m.id)||b.closed)return;
 actions.add(m.id);
 try{
  if(action==="apply")return await confirmDamage(m,target);
  if(action==="close"&&!await confirmAction(tr("Clôturer le suivi","Close tracker"),tr("<p>Fermer les demandes restantes sans changer les PV ni supprimer la zone ?</p>","<p>Close pending requests and leave HP and the area unchanged?</p>"),tr("Clôturer","Close")))return;
  const previous=b.rows.find(x=>x.id===target);
  if(action==="roll"&&previous?.owner&&!await confirmAction(tr("Sauvegarde du PJ","PC saving throw"),tr("<p>Effectuer la sauvegarde à la place du joueur ?</p>","<p>Roll the save on the player’s behalf?</p>"),tr("Lancer","Roll")))return;
  await serial(b.cast,async()=>{
   const state=boardData(m);
   if(state.closed)return;
   const row=state.rows.find(r=>r.id===target);
   if(target&&(!row||row.status!=="open"||!same(row)))return;
   if(["npcs","roll"].includes(action)) {
    if(!state.stat||!Number.isFinite(state.dc))return;
    await sync(m,state);
    for(const r of state.rows){
     const t=unfinished(r);
     if(!t||!needsSave(state,r)||r.degree!=null||(action==="npcs"?t.actor.type!=="npc":r!==row))continue;
     try{await rollSave(state,t)}
     catch(e){warn(t.name+" · "+e.message)}
    }
    await sync(m,state);
    return;
   }
   switch(action){
    case "damage": await damage(state);break;
    case "close":
     state.closed=true;
     await commit(m,state);
     for(const r of state.rows)await dismiss(r);
     hide(m.id);return;
    case "add":
     addRows(state,canvas.tokens.controlled.map(t=>t.document));
     await sendPrompts(state);
     if(setting("autoDamage")&&!state.damageId&&state.rows.some(unfinished))await damage(state);
     break;
    case "resend":await sendPrompts(state,true);break;
    case "dc":
     if(!state.stat||state.rows.some(r=>r.degree!=null||r.status!=="open")||!Number.isInteger(+value)||+value<1||+value>99)throw Error(tr("DD attendu entre 1 et 99, avant les jets.","Set a DC from 1 to 99 before rolling."));
     state.dc=+value;await sendPrompts(state,true);break;
    case "include":
     if(value&&state.rows.some(r=>r!==row&&sharedPool(r,row)&&!r.excluded))throw Error(tr("Un autre pion partage déjà les PV de cet acteur.","Another token already shares this actor’s HP."));
     row.excluded=!value;
     if(row.excluded){await dismiss(row);row.invite=null}else await sendPrompts(state);
     break;
    case "degree":
     if(!["","0","1","2","3"].includes(value))return;
     row.degree=value===""?null:+value;
     row.manual=true;row.total=null;row.override=null;
     await dismiss(row);row.invite=null;
     if(row.degree==null){row.manual=false;await sendPrompts(state)}
     break;
    case "mult":
     if(!["","0","0.5","1","2"].includes(value))return;
     row.override=value===""?null:+value;break;
    default:return;
   }
   await commit(m,state);
  });
 }finally{actions.delete(m.id);repaint(m)}
}
function bindCard(m,root) {
 // PF2e can include its own damage controls in the roll HTML even when
 // suppressDamageButtons is set. Remove these only from our common roll.
 if(isGMCard(m)&&flag(m,"damageFor")){
  for(const controls of root.querySelectorAll(".damage-application,.pf2e-toolbelt-target-buttons"))controls.remove();
  return;
 }
 if(m.isContentVisible===false)return;
 const inv=flag(m,"invite"),req=flag(m,"request");
 const node=root.querySelector(".message-content")??root;
 let handler,content;
 if(validBoard(m)&&game.user.isGM){
  content=boardText(flag(m,"board"));
  if(chief())handler=()=>openBoard(m);
 }else if(req&&(game.user.isGM||m.author?.id===game.user.id)){
  content=requestContent(msg(req.cast)?.item?.name??req.name);
  if(chief())handler=()=>resolve(req,m.author);
 }else if(inv&&isGMCard(m)){
  content=inviteContent(m);
  if(!inv.done&&inv.user===game.user.id)handler=()=>answer(m);
 }else return;
 // Rebuild only our own private cards, escaping dynamic fields in card().
 // Other clients can use a different language from the author.
 if(!content)return;
 node.innerHTML=content;
 const btn=node.querySelector("[data-zm]");
 if(!btn)return;
 if(!handler){btn.remove();return}
 btn.onclick=event=>{event.preventDefault();event.stopPropagation();run(handler)};
}

Hooks.once("init",()=>{
 for(const [key,name,hint,defaultValue] of [
  ["automatic",tr("Proposer le placement","Prompt for area placement"),
   tr("Après une carte de sort de zone publique. Le bouton natif reste disponible.","Prompt after a public area spell card. The native placement button remains available."),true],
  ["worldTargeting",tr("Cibler automatiquement sur la carte","Automatically target on the map"),
   tr("Remplace les cibles du lanceur par les pions visibles de la zone pour toute la table.","Replace each caster’s targets with visible tokens in the area."),true],
  ["autoDamage",tr("Jet de dégâts automatique","Automatic damage roll"),
   tr("Lance les dégâts une seule fois après le placement. Le MJ conserve le contrôle des PV.","Roll damage once after placement. The GM controls HP changes."),true],
  ["privateNPC",tr("Sauvegardes des PNJ réservées au MJ","Private NPC saves"),
   tr("Envoie les jets des PNJ aux MJ uniquement.","Only GMs receive NPC saving throws."),true],
  ["worldDialogs",tr("Afficher les modificateurs de sauvegarde","Show saving throw modifiers"),
   tr("Affiche le dialogue PF2e chez le MJ avant chaque sauvegarde.","Show the PF2e dialog on the GM client before every saving throw."),false]
 ])game.settings.register(ID,key,{name,hint,scope:"world",restricted:true,config:true,type:Boolean,default:defaultValue});
 installCasting(start);
});
Hooks.on("createChatMessage",m=>{
 if(isGMCard(m)&&flag(m,"invite"))alertPlayer(m);
 if(!chief())return;
 if(flag(m,"request"))run(()=>resolve(flag(m,"request"),m.author));
 if(flag(m,"saveRequest"))run(()=>handleSaveRequest(m));
 if(marker(m))run(()=>handleResult(m));
});
Hooks.on("renderChatMessageHTML",bindCard);
Hooks.on("deleteChatMessage",m=>{closePrompt(m.id);hide(m.id)});
Hooks.on("canvasTearDown",()=>{autoTargets=null;hide()});
