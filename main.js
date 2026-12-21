import {ready,canBlock,handledOutside,healthSnapshot,captureCorrection,undoOne,isReceipt,reactionLabel} from "./resolution.js";
import {configureProfile,applyEffects,installPersistentZones,isBombDamage,configureBomb,effectsFor,isFlurryCard} from "./profiles.js";
import {healEffect,harmEffect} from "./heal.js";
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
 if(count)summary.push(count+tr(count===1?" appliquée":" appliquées"," applied"));
 const waiting=rows.filter(r=>r.status==="open"&&needsSave(b,r)&&r.degree==null&&r.override==null).length;
 const reactions=rows.filter(r=>r.status==="open"&&r.reaction==="pending").length;
 if(waiting)summary.push(waiting+tr(" sauvegardes en attente"," saves pending"));
 if(reactions)summary.push(reactions+tr(" réactions annoncées"," reactions announced"));
 const countReady=b.scene===canvas.scene?.id?rows.filter(r=>ready(b,r,damageCard(b))).length:0;
 if(!b.closed&&countReady)summary.push(countReady+tr(" prêtes à appliquer"," ready to apply"));
 if(b.recharge)summary.push(tr("Recharge · round ","Cooldown · round ")+b.recharge);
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
 const original=msg(b.custom?.bomb);
 if(original&&flag(original,"managedDamage")){
  const primary=b.rows.find(r=>r.id===b.custom.primary);
  // A public damage card carries only availability, never hidden target or save data.
  const open=!!(primary&&!b.closed&&!b.custom.missed&&!primary.excluded&&primary.status==="open"&&
   primary.reaction!=="shield"&&!primary.reactionKind&&!handledOutside(b,primary));
  if(flag(original,"blockWindow")!==open)await original.setFlag(ID,"blockWindow",open);
 }
 const included = b.rows.filter(row => !row.excluded);
 const finished = b.closed || (included.length > 0 && included.every(row => ["applied","external"].includes(row.status)||handledOutside(b,row)));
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
   r.effect=b.harm?harmEffect(t.actor):healEffect(t.actor);
   if(b.harm&&r.effect==="healing")r.excluded=true;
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
  if(b.custom){b.damageId=(await rollDamage({custom:b})).id;b.error="";return}
  const cast=readCast(msg(b.cast));
  if(!cast||cast.spell.uuid!==b.spell||cast.spell.rank!==b.rank||cast.source.id!==b.source)throw Error(tr("Le sort ou son rang a changé.","The spell or its rank has changed."));
  b.damageId=(await rollDamage(cast)).id;
  b.error="";
 }catch(e) {
  b.error=String(e.message??e);
  console.warn("Zone MJ | Dégâts",e);
 }
}
async function openCustomZone(profile,targets,{region=null,cast=null,cooldown=false,original=null,quiet=false}={}){
 requireGM();
 const prior=original&&findBoard(original);
 if(prior){
  const state=boardData(prior);
  if(state.closed||state.rows.some(r=>r.status!=="open"))throw Error(tr("L’application a déjà commencé.","Application has already started."));
  await serial(state.cast,async()=>{
   const fresh=boardData(prior);
   if(fresh.closed||fresh.rows.some(r=>r.status!=="open"))return;
   fresh.rules=profile;
   await commit(prior,fresh);
   show(prior);
  });
  return;
 }
 const matching=cast&&findBoard(cast);
 if(matching){if(!quiet)show(matching);return}
 const key=cast??(original?`custom-${original}`:`custom-${foundry.utils.randomID()}`);
 const existing=findBoard(key);
 if(existing){if(!quiet)show(existing);return}
 const encounter=game.combat;
 const track=cooldown&&profile.cooldown&&encounter?.started;
 const trackKey=profile.itemUuid??region;
 const available=encounter?.getFlag(ID,"recharge")?.find(entry=>entry.key===trackKey);
 if(track&&available?.round>encounter.round)throw Error(tr("Disponible au round ","Available in round ")+available.round);
 const b={custom:profile,name:profile.name,stat:profile.stat??null,dc:profile.dc??null,basic:!!profile.basic,
  deals:!!(profile.formula||profile.bomb),mixed:false,rank:null,source:profile.sourceId,boardId:null,
  cast:key,area:region,scene:canvas.scene.id,hasDefense:!!profile.stat,
  revision:0,rows:[],closed:false,error:"",damageId:null};
 addRows(b,targets);
 await serial(track?"recharge-"+encounter.id:key,async()=>{
  if(findBoard(key))return;
  if(track){
   const entries=encounter.getFlag(ID,"recharge")??[];
   if(entries.some(entry=>entry.key===trackKey&&entry.round>encounter.round))
    throw Error(tr("Capacité en recharge.","Ability on cooldown."));
   const duration=await new Roll(profile.cooldown).evaluate({allowInteractive:true});
   if(!Number.isSafeInteger(duration.total)||duration.total<1)throw Error(tr("Recharge annulée.","Cooldown roll canceled."));
   const round=encounter.round+duration.total;
   await encounter.setFlag(ID,"recharge",[...entries.filter(entry=>entry.key!==trackKey),{key:trackKey,round}]);
   b.recharge=round;
  }
  const m=await Chat().create({speaker:{alias:"Zone MJ"},content:boardText(b),whisper:idsGM(),flags:{[ID]:{board:structuredClone(b)}}});
  if(!m)throw Error(tr("Création du suivi refusée.","Could not create the tracker."));
  b.boardId=m.id;
  if(b.custom?.bomb)await msg(b.custom.bomb)?.setFlag(ID,"managedDamage",true);
  await commit(m,b);
  if(!quiet)show(m);
  await sendPrompts(b);
  if(setting("autoDamage")&&b.rows.some(unfinished))await damage(b);
  await commit(m,b);
 });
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
 return b.rows.filter(r=>(!target||target===r.id)&&ready(b,r,damageCard(b)));
}
async function confirmDamage(m,target) {
 const b=boardData(m);
 const dmg=damageCard(b),rows=eligible(b,target);
 if((b.deals&&!dmg)||!rows.length||b.closed)return;
 const list=rows.map(r=>{
  const profile=effectsFor(b,r);
  const effect=profile?.condition||profile?.uuid?tr(" · effet configuré"," · configured effect"):"";
  const value=b.deals?" · "+estimate(dmg,automatic(b,r),b,r)+(r.effect==="healing"?tr(" PV soignés"," HP restored"):tr(" dégâts"," damage")):"";
  return "<li><b>"+esc(same(r).name)+"</b>"+value+effect+"</li>";
 }).join("");
 const extra=b.rows.filter(r=>unfinished(r)&&!ready(b,r,dmg)).length;
 const body="<p>"+esc(b.name)+(b.deals?tr(" · avant immunités, faiblesses et résistances."," · before immunities, weaknesses and resistances.") : "")+"</p><ul>"+list+"</ul>"+
  (extra?"<p>"+tr("Cibles en attente inchangées · ","Pending targets left unchanged · ")+extra+"</p>":"")+
  "<p>"+(!b.deals?tr("Les effets sélectionnés seront appliqués.","The selected effects will be applied."):b.heal?tr("PF2e va appliquer les soins et dégâts validés.","PF2e will apply the confirmed healing and damage."):tr("PF2e va traiter les dégâts validés.","PF2e will apply the confirmed damage."))+"</p>";
 if(!await confirmAction((b.custom||b.rules)?tr("Valider la résolution de zone","Confirm area resolution"):b.heal?tr("Valider les soins et dégâts","Confirm healing and damage"):tr("Valider les dégâts","Confirm damage"),body,tr("Appliquer","Apply")))return;
 await serial(b.cast,async()=>{
  const state=boardData(m);
  if(state.closed||state.revision!==b.revision||damageCard(state)?.id!==dmg?.id||await sync(m,state)){
   warn(tr("Les résultats ont changé. Vérifie le tableau avant de confirmer à nouveau.","Results have changed. Review the tracker before confirming again."));return;
  }
  const selected=eligible(state,target);
  if(selected.length!==rows.length||selected.some(r=>!rows.some(previous=>previous.id===r.id)||
    state.rows.some(x=>x!==r&&(!x.excluded||x.status==="applied")&&sharedPool(x,r)))){
   throw Error(tr("Cible indisponible ou acteur lié en double. Vérifie la sélection.","Missing target or duplicate linked actor. Check the selection."));
  }
  for(const r of selected) {
   const multiplier=automatic(state,r);
   if(!ready(state,r,dmg))continue;
   // Persist before calling PF2e. A lost connection never turns into an automatic retry.
   if(r.reaction==="shield"&&!canBlock(state,r)){
    r.reaction="pending";
    r.error=tr("Le bouclier ou le déclencheur a changé.","The shield or trigger changed.");
    await commit(m,state);
    continue;
   }
   r.status="applying";r.appliedMultiplier=multiplier;r.operation=foundry.utils.randomID();
   await commit(m,state);
   try{
    requireGM();
    const token=same(r);
    if(!token||(state.deals&&!damageCard(state)))throw Error(tr("La cible ou le jet a disparu.","The target or roll is missing."));
    if(state.deals&&multiplier!==0){
     const before=healthSnapshot(token);
     await applyDamage({damageMessage:dmg,target:token,multiplier,effect:r.effect,board:state,
      operation:r.operation,shieldBlock:r.reaction==="shield"});
     const effect=effectsFor(state,r);
     if(!effect?.condition&&!effect?.uuid)r.correction=captureCorrection(token,r.operation,before);
    }
    if(state.custom||state.rules)await applyEffects(state,r,token.actor);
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
 if(actions.has(m.id)||(b.closed&&action!=="undo"))return;
 actions.add(m.id);
 try{
  if(action==="apply")return await confirmDamage(m,target);
  if(action==="close"&&!await confirmAction(tr("Clôturer le suivi","Close tracker"),tr("<p>Fermer les demandes restantes sans changer les PV ni supprimer la zone ?</p>","<p>Close pending requests and leave HP and the area unchanged?</p>"),tr("Clôturer","Close")))return;
  const previous=b.rows.find(x=>x.id===target);
  if(action==="external"&&!await confirmAction(tr("Déjà traité ailleurs","Already resolved elsewhere"),
   "<p>"+esc(tr("Verrouiller cette cible dans Zone MJ sans modifier ses PV ?","Lock this target in Zone MJ without changing its HP?"))+"</p>",
   tr("Confirmer","Confirm")))return;
  if(action==="undo"&&(!previous?.correction||!await confirmAction(tr("Corriger cette cible","Correct this target"),
   "<p>"+esc(tr("Annuler l’application de Zone MJ pour ce pion uniquement, puis l’exclure ?","Undo the Zone MJ application for this token only, then exclude it?"))+"</p>",
   tr("Annuler l’application","Undo application"))))return;
  if(action==="roll"&&previous?.owner&&!await confirmAction(tr("Sauvegarde du PJ","PC saving throw"),tr("<p>Effectuer la sauvegarde à la place du joueur ?</p>","<p>Roll the save on the player’s behalf?</p>"),tr("Lancer","Roll")))return;
  await serial(b.cast,async()=>{
   const state=boardData(m);
   if(state.closed&&action!=="undo")return;
   const row=state.rows.find(r=>r.id===target);
   if(action==="undo"){
    if(!row?.correction||!["applied","correcting"].includes(row.status))return;
    row.status="correcting";
    await commit(m,state);
    try{
     await undoOne(row);
     row.status="open";row.excluded=true;row.corrected=true;row.reaction=null;
     row.correction=null;row.error=null;
    }catch(error){row.error=error.message}
    await commit(m,state);
    return;
   }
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
    case "reaction":
     if(!row||row.excluded||handledOutside(state,row))return;
     row.reaction="pending";row.error=null;break;
    case "reaction-done":
     if(!row||row.excluded||handledOutside(state,row))return;
     row.reaction="reviewed";row.error=null;break;
    case "block":
     if(!row||row.excluded||row.reaction!=="pending"||!canBlock(state,row)||handledOutside(state,row))return;
     row.reaction="shield";row.error=null;break;
    case "external":
     if(!row||row.excluded)return;
     row.status="external";row.error=null;
     await dismiss(row);break;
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
     if(row.excluded){await dismiss(row);row.invite=null}
     else {
      await sendPrompts(state);
      if(setting("autoDamage")&&!state.damageId)await damage(state);
     }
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
async function receiveReaction(m,userId){
 const payload=flag(m,"reaction");
 if(!payload||m.author?.id!==userId||payload.slug!=="shield-block"||
    m.flags?.pf2e?.context?.type!=="reaction"||typeof payload.source!=="string")return;
 const board=findBoard("bomb-"+payload.source);
 if(!board||!flag(msg(payload.source),"managedDamage"))return;
 await serial(flag(board,"board").cast,async()=>{
  const state=structuredClone(flag(board,"board"));
  const scene=game.scenes?.get(state.scene)??(canvas.scene?.id===state.scene?canvas.scene:null);
  const row=state.rows.find(r=>scene?.tokens.get(r.id)?.uuid===payload.token);
  const token=row&&scene?.tokens.get(row.id);
  if(!token||token.actor?.uuid!==row.actor||token.hidden&&!m.author.isGM)return;
  if(state.closed||!row||row.excluded||row.status!=="open"||row.reaction==="shield"||row.reactionKind||
     !token.actor.testUserPermission(m.author,"OWNER")||m.speaker?.token!==token.id||handledOutside(state,row,token)||!canBlock(state,row,token))return;
  const hasShield=Array.from(token.actor.items??[]).some(i=>i.slug==="shield-block"&&!i.isSuppressed);
  if(!hasShield)return;
  row.reaction="pending";row.reactionKind="shield-block";
  await commit(board,state);
 });
}
const managed=m=>flag(m,"damageFor")||flag(m,"managedDamage");

function bindCard(m,root) {
 // PF2e can include its own damage controls in the roll HTML even when
 // suppressDamageButtons is set. Remove these only from our common roll.
 if(isReceipt(m)&&isGMCard(m)){
  root.classList.add("zm-receipt");
  for(const button of root.querySelectorAll('[data-action="revertDamage"]'))button.remove();
  return;
 }
 if(managed(m)){
  root.classList.add("zm-managed-damage");
  for(const controls of root.querySelectorAll('.damage-application,.pf2e-toolbelt-target-buttons,[data-action="applyDamage"],[data-action="shieldBlock"]'))controls.remove();
  if(m.isContentVisible!==false&&!root.querySelector(".zm-managed-label")){
   const label=document.createElement("p");label.className="zm-managed-label";
   label.textContent=reactionLabel();
   const tracker=isGMCard(m)&&flag(m,"damageFor")?findBoard(flag(m,"damageFor")):findBoard("bomb-"+m.id);
   if(chief()&&tracker){
    const open=document.createElement("button");
    open.type="button";open.textContent=tr("Ouvrir le suivi","Open tracker");
    open.onclick=()=>run(()=>openBoard(tracker));
    label.append(" ",open);
   }
   (root.querySelector(".message-content")??root).append(label);
  }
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
 }else {
  if(!chief()||isFlurryCard(m)||m.flags?.pf2e?.origin?.traits?.includes("aura")||
     !m.item||m.item.system?.traits?.value?.includes("aura"))return;
  const bomb=isBombDamage(m);
  const ability=["action","feat"].includes(m.item.type)||m.item.actor?.type==="hazard"||
   (m.item.type==="spell"&&findBoard(m.id)&&!m.item.slug?.match(/^(?:heal|harm)$/));
  if(!bomb&&!ability)return;
  const button=document.createElement("button");
  button.type="button";
  button.textContent=bomb?tr("Résoudre l’éclaboussure","Resolve splash"):tr("Configurer la zone","Configure area");
  button.onclick=()=>run(()=>bomb?configureBomb(m,openCustomZone):configureProfile(m,openCustomZone));
  node.append(button);
  return;
 }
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
 installPersistentZones(openCustomZone);
});
Hooks.on("createChatMessage",(m,_options,userId)=>{
 if(isGMCard(m)&&flag(m,"invite"))alertPlayer(m);
 if(!chief())return;
 if(flag(m,"request"))run(()=>resolve(flag(m,"request"),m.author));
 if(flag(m,"saveRequest"))run(()=>handleSaveRequest(m));
 if(flag(m,"reaction"))run(()=>receiveReaction(m,userId));
 if(marker(m))run(()=>handleResult(m));
});
Hooks.on("renderChatMessageHTML",bindCard);
Hooks.on("deleteChatMessage",m=>{closePrompt(m.id);hide(m.id)});
Hooks.on("canvasTearDown",()=>{autoTargets=null;hide()});

Hooks.on("getSceneControlButtons",controls=>{
 if(!chief()||!controls.tokens?.tools)return;
 controls.tokens.tools.zoneMJ={name:"zoneMJ",title:tr("Zone MJ · Résoudre une région","Zone MJ · Resolve a region"),
  icon:"fa-solid fa-burst",button:true,order:Object.keys(controls.tokens.tools).length+10,
  onChange:()=>run(()=>configureProfile(null,openCustomZone))};
});

// Foundry 14's right-click menu is independent of the rendered damage buttons.
Hooks.on("getDocumentContextOptions",(_application,options)=>{
 if(!Array.isArray(options))return;
 for(const option of options){
  if(!String(option.label??option.name).startsWith("PF2E.DamageButton."))continue;
  const visible=option.visible;
  option.visible=function(element){
   const id=element?.closest?.("[data-message-id]")?.dataset.messageId??element?.dataset?.messageId;
   return !managed(msg(id))&&(typeof visible==="function"?visible.call(this,element):visible!==false);
  };
 }
});
