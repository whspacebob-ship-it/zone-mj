import {ID,gm,requireGM,needsSave,flag,doc,msg,run,warn,setting,labels,isGMCard,same,card,idsGM} from "./util.js";
import {tr} from "./i18n.js";
const attempts=new Set();
const prompts=new Map();
const areaName=()=>tr("Sort de zone","Area spell");
const rollLabel=stat=>tr("Demander le jet · ","Request roll · ")+(labels[stat]??tr("Sauvegarde","Save"));
const closedInvite=()=>`<small>Zone MJ · ${tr("Demande de sauvegarde clôturée.","Save request closed.")}</small>`;
function inviteCard(name,spell,stat){
 return card(tr("Zone · ","Area · ")+name,spell+tr(" · Sauvegarde demandée par le MJ"," · Save requested by the GM"),"save",rollLabel(stat));
}
// The sender's language may differ from the recipient's. Render from the
// original references without changing the shared ChatMessage.
export function inviteContent(m){
 const inv=flag(m,"invite");
 if(!isGMCard(m)||!inv||(!game.user.isGM&&inv.user!==game.user.id))return "";
 if(inv.done)return closedInvite();
 const t=globalThis.canvas?.scene?.id===inv.scene?doc(inv.target):null;
 const visible=t?.actor?.uuid===inv.actor&&(game.user.isGM||(!t.hidden&&t.actor.isOwner));
 const name=visible?t.name:tr("Personnage","Character");
 return inviteCard(name,msg(inv.cast)?.item?.name??areaName(),inv.stat);
}
function validInvite(m){
 const payload=flag(m,"invite");
 if(!isGMCard(m)||!payload||payload.user!==game.user.id||game.user.isGM||payload.scene!==canvas.scene?.id||payload.done)return null;
 const t=doc(payload.target);
 if(t?.actor?.type!=="character"||!t.actor.isOwner||t.hidden||t.actor.uuid!==payload.actor)return null;
 return payload;
}
export function closePrompt(id){
 prompts.get(id)?.remove();prompts.delete(id);
}
export function alertPlayer(m){
 const inv=validInvite(m);
 if(!inv||prompts.has(m.id)||attempts.has(m.id))return;
 let stack=document.getElementById("zm-prompts");
 if(!stack){stack=document.createElement("aside");stack.id="zm-prompts";document.body.append(stack)}
 const box=document.createElement("div");box.className="zm-prompt";
 const text=document.createElement("b");text.textContent=doc(inv.target).name+" · "+(msg(inv.cast)?.item?.name??areaName());
 const btn=document.createElement("button");btn.type="button";btn.textContent=rollLabel(inv.stat);
 btn.onclick=()=>run(()=>answer(m));
 const later=document.createElement("button");later.type="button";later.textContent=tr("Plus tard","Later");later.title=tr("Le bouton reste dans le chat","You can still roll from chat");
 later.onclick=()=>closePrompt(m.id);
 box.append(text,btn,later);stack.append(box);prompts.set(m.id,box);
}
export async function answer(m){
 const inv=validInvite(m);
 if(!inv||attempts.has(m.id))return warn(tr("Cette sauvegarde est déjà traitée ou indisponible.","This save has already been handled or is unavailable."));
 const referee=gm();
 if(!referee)return warn(tr("Aucun MJ actif.","No active GM."));
 attempts.add(m.id);
 try{
  const Chat=globalThis.CONFIG?.ChatMessage?.documentClass??ChatMessage;
  await Chat.create({
   whisper:[referee.id],
   flags:{[ID]:{saveRequest:m.id}},
   content:tr("Zone MJ · Demande de jet de sauvegarde.","Zone MJ · Saving throw requested.")
  });
 }finally{attempts.delete(m.id)}
}
export async function rollSave(b,t){
 requireGM();
 const spell=b.custom?.itemUuid ? await fromUuid(b.custom.itemUuid) : msg(b.cast)?.item;
 if((!b.custom&&spell?.type!=="spell")||!t?.actor?.isOwner)throw Error(tr("Sort ou permissions indisponibles.","The spell is unavailable or you lack permission."));
 const stat=t.actor.saves?.[b.stat]??t.actor.getStatistic(b.stat);
 if(!stat||!Number.isFinite(b.dc)||!labels[b.stat])throw Error(tr("Vérifie le DD et le type de sauvegarde.","Check the DC and saving throw type."));
 const roller=stat.check?.roll?stat.check:stat;
 const params={token:t,item:spell,origin:spell?.actor,dc:{value:b.dc},extraRollOptions:["zone-mj:save:"+b.boardId+":"+t.id],skipDialog:!setting("worldDialogs")};
 const modern=Number(game.release?.generation)>=14;
 const modeKey=modern?"messageMode":"rollMode";
 const blindMode=modern?"blind":"blindroll";
 // An already-private GM check can still show the physical dice dialog.
 if(t.hidden||(t.actor.type==="npc"&&setting("privateNPC"))||game.settings.get("core",modeKey)===blindMode){
  params[modeKey]=modern?"gm":"gmroll";
 }
 return roller.roll(params);
}
export async function invite(b,r){
 const t=same(r);
 if(!t||!r.owner||!needsSave(b,r)||!Number.isFinite(b.dc)||r.excluded||r.degree!=null||r.status!=="open")return;
 if(r.invite&&msg(r.invite)&&!flag(msg(r.invite),"invite")?.done)return;
 const data={scene:b.scene,user:r.owner,actor:r.actor,boardId:b.boardId,target:r.id,cast:b.cast,stat:b.stat,dc:b.dc,done:false};
 const Chat=globalThis.CONFIG?.ChatMessage?.documentClass??ChatMessage;
 const request=await Chat.create({speaker:{alias:"Zone MJ"},whisper:[r.owner,...idsGM()],
  flags:{[ID]:{invite:data}},
  content:inviteCard(t.name,b.name,b.stat)});
 if(request)r.invite=request.id;
}
export async function dismiss(r){
 const m=msg(r.invite);
 if(!m||!isGMCard(m)||!flag(m,"invite")||flag(m,"invite").done)return;
 await m.update({["flags."+ID+".invite.done"]:true,content:closedInvite()});
}
export function marker(m){
 const c=m?.flags?.pf2e?.context;
 if(c?.type!=="saving-throw"||!Array.isArray(c.options))return null;
 const found=c.options.find(x=>typeof x==="string"&&x.startsWith("zone-mj:save:"));
 return found?.match(/^zone-mj:save:([a-zA-Z0-9_-]+):([a-zA-Z0-9_-]+)$/);
}
export function readResult(m,b){
 const match=marker(m);
 if(!match||match[1]!==b.boardId||b.closed)return;
 const r=b.rows.find(x=>x.id===match[2]),c=m.flags.pf2e.context;
 const t=r&&same(r);
 if(!t||!needsSave(b,r)||r.manual||!m.rolls?.length||!Number.isFinite(m.rolls[0]?.total)||r.excluded||r.status!=="open"||!m.author||r.result===m.id)return;
 if(!m.author.isGM)return;
 if(c.token!==t.id||c.actor!==t.actor.id||c.dc?.value!==b.dc||c.type!=="saving-throw")return;
 if(!b.stat||!(m.flags.pf2e.modifierName===b.stat||c.options.includes("check:statistic:"+b.stat)))return;
 const n=["criticalFailure","failure","success","criticalSuccess"].indexOf(c.outcome);
 const degree=n>=0?n:m.rolls?.[0]?.options?.degreeOfSuccess;
 if(!Number.isInteger(degree)||degree<0||degree>3||(!c.isReroll&&r.degree!=null))return;
 r.result=m.id;r.degree=degree;r.total=m.rolls?.[0]?.total??null;r.override=null;
 return r;
}
Hooks.on("preCreateChatMessage",m=>{
 if(game.modules.get("xdy-pf2e-workbench")?.active&&marker(m))m.updateSource({"flags.xdy-pf2e-workbench.noAutoDamageRoll":true});
});
Hooks.on("updateChatMessage",m=>{if(flag(m,"invite")?.done)closePrompt(m.id)});
Hooks.on("canvasTearDown",()=>{for(const id of prompts.keys())closePrompt(id)});
