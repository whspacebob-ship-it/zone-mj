// Keep both languages available locally, including when the GM chooses a
// different language from Foundry's own interface. No client values are stored.
const namespace="zone-mj";
function clientLanguage(){
 const raw=globalThis.game?.i18n?.lang ?? globalThis.document?.documentElement?.lang;
 if(!raw)return "fr";
 return /^fr(?:[_-]|$)/i.test(raw)?"fr":"en";
}
export function language(){
 const s=globalThis.game?.settings;
 if(!s?.get||s.settings?.has?.(namespace+".uiLanguage")===false)return clientLanguage();
 try{
  const forced=s.get(namespace,"uiLanguage");
  if(forced==="fr"||forced==="en")return forced;
 }catch{ /* Startup before the world settings are registered. */ }
 return clientLanguage();
}
export const tr=(fr,en)=>language()==="fr"?fr:en;
if(globalThis.Hooks?.once) Hooks.once("init",()=>{
 // Use the GM's Foundry locale at first registration. A bilingual label
 // keeps the selector easy to find even after switching the module language.
 const fr=clientLanguage()==="fr";
 game.settings.register(namespace,"uiLanguage",{
  name:"Langue de l’interface / Interface language",scope:"world",config:true,restricted:true,
  hint:fr?"Le MJ choisit la langue du module pour toute la table. Le mode automatique suit la langue de Foundry de chaque personne.":
    "The GM sets the module language for the entire table. Automatic follows each person's Foundry language.",
  type:String,choices:{auto:fr?"Automatique · langue de chaque client":"Automatic · each client's language",fr:"Français",en:"English"},
  default:"auto",requiresReload:true
 });
});
