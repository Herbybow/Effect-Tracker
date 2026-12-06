import OBR, { buildImage, buildLabel } from "@owlbear-rodeo/sdk";
import { setupMovementTool } from "./movement.js";
const NS="com.effect-tracker/data";
const INIT_NS="rodeo.owlbear.initiative-tracker/metadata";
const EFFECT_TYPES={bleed:{label:"Bleed",icon:"Bleed.svg",color:"blood"},poison:{label:"Poison",icon:"Poison.svg",color:"poison"},fire:{label:"Fire",icon:"Fire.svg",color:"fire"},regen:{label:"Regen",icon:"Regen.svg",color:"regen"},mark:{label:"Mark",icon:"Mark.svg",color:"mark"},horror:{label:"Horror",icon:"Horror.svg",color:"horror"},shield:{label:"Shield",icon:"Shield.svg",color:"shield"},toucher:{label:"Toucher",icon:"Toucher.svg",color:"toucher"},critique:{label:"Critique",icon:"Critique.svg",color:"critique"},resistance:{label:"Résistance",icon:"Résistance.svg",color:"resistance"}};
const VALUE_EFFECTS={stunt:{label:"Stunt",icon:"Stunt.svg",color:"stunt"},root:{label:"Root",icon:"Root.svg",color:"root"},blind:{label:"Blind",icon:"Blind.svg",color:"blind"},silent:{label:"Silent",icon:"Silent.svg",color:"silent"},gel:{label:"Gel",icon:"Gel.svg",color:"gel"},esquive:{label:"Esquive",icon:"Esquive.svg",color:"esquive"}};
let characters=[], activeId=null, selectedId=null, busy=false, queued=false, personalData={}, effectsExpanded=false, diceExpanded=false, macrosExpanded=false, clearMode=false, latestRollTotal=null;
const pendingDiceRequests=new Map();
const $=id=>document.getElementById(id);
const isCharacter=item=>item?.layer==="CHARACTER"&&item?.type==="IMAGE";
function errorText(error){if(error?.message)return error.message;if(typeof error==="string")return error;try{return JSON.stringify(error);}catch{return String(error);}}
function effectList(value){return Array.isArray(value)?value:(value&&typeof value==="object"?[value]:[]);}
function notify(message){const t=$("toast");if(!t)return;t.textContent=message;t.classList.add("show");window.setTimeout(()=>t.classList.remove("show"),2800);}
function effectsOf(item){
 const effects=item?.metadata?.[NS]?.effects||{};
 return Object.entries(EFFECT_TYPES).flatMap(([type,config])=>{
  const raw=effects[type],list=effectList(raw);
  return list.filter(b=>Number(b.charges)>0).map(b=>({id:b.id||"legacy",power:Number.isFinite(Number(b.power))?Number(b.power):(Number(b.damage)||1),charges:Math.max(0,Number(b.charges)||0),type,...config}));
 });
}
function valueEffectsOf(item){const data=item?.metadata?.[NS]?.effects||{};return Object.entries(VALUE_EFFECTS).map(([type,config])=>({type,...config,value:Math.max(0,Math.min(type==="esquive"?12:9,Number(data[type])||0))}));}
function active(){return characters.find(x=>x.id===activeId)||null;}
function viewed(){return characters.find(x=>x.id===selectedId)||active();}
function render(){
 const item=viewed(), full=!!item&&item.id===activeId;
 renderStats(item);
 const assignButton=$("assign-character"), initiativeButton=$("add-to-initiative"), candidate=characters.find(c=>c.id===selectedId);
 const displayedCharacter=candidate||active();
 $("character-name").textContent=displayedCharacter?.name||"Select Character";
 assignButton.hidden=!candidate||candidate.id===activeId;
 assignButton.disabled=!candidate||candidate.id===activeId;
 assignButton.textContent="Assign";
 const alreadyInInitiative=!!candidate&&candidate.metadata?.[INIT_NS]!==undefined;
 initiativeButton.hidden=!candidate||alreadyInInitiative;
 initiativeButton.disabled=!candidate||alreadyInInitiative;
 const current=$("current-effects");current.replaceChildren();
 const activeEffects=item?effectsOf(item):[];
 const values=item?valueEffectsOf(item).filter(e=>e.value>0):[];
 const firstEffects=activeEffects.filter(e=>["bleed","poison","fire","regen"].includes(e.type));
 const thirdEffects=activeEffects.filter(e=>["mark","horror","shield"].includes(e.type));
 const secondValues=values.filter(e=>["stunt","root","blind","silent"].includes(e.type));
 const thirdValues=values.filter(e=>e.type==="gel");
 const fourthEffects=activeEffects.filter(e=>["toucher","critique","resistance"].includes(e.type));
 const fourthValues=values.filter(e=>e.type==="esquive");
 const hasCurrent=firstEffects.length||secondValues.length||thirdEffects.length||thirdValues.length||fourthEffects.length||fourthValues.length;
 current.className=hasCurrent?"current-list":"empty";if(clearMode&&hasCurrent)current.classList.add("clear-selecting");
 const actionButtons=document.querySelector(".action-buttons");actionButtons.hidden=!full;if(!full)clearMode=false;
 const clearButton=$("clear-effects");clearButton.textContent=clearMode?"Cancel":"Clear";clearButton.setAttribute("aria-pressed",String(clearMode));
 if(!item)current.textContent="Select and Assign a Character";
 else if(!hasCurrent)current.textContent="No Effect";
 else {
  const chargeTag=effect=>{const tag=document.createElement("span");tag.className=`effect-tag effect-${effect.type}`;tag.dataset.clearEffect=effect.type;tag.dataset.clearId=effect.id;tag.style.minHeight=`${26+(Math.max(1,Number(effect.charges)||1)-1)*12}px`;const amount=document.createElement("span");amount.textContent=`${effect.charges}×${effect.power}`;const icon=document.createElement("img");icon.className="current-effect-icon";icon.src=`./effects/${effect.icon}`;icon.alt="";tag.append(amount,icon);return tag;};
  const valueTag=effect=>{const tag=document.createElement("span");tag.className=`value-effect-tag value-${effect.type}`;tag.dataset.clearEffect=effect.type;const icon=document.createElement("img");icon.src=`./effects/${effect.icon}`;icon.alt=effect.label;const value=document.createElement("strong");value.textContent=String(effect.value);tag.append(icon,value);return tag;};
  const appendRow=(entries,className)=>{if(!entries.length)return;const row=document.createElement("div");row.className=`current-effect-row ${className}`;for(const entry of entries)row.append(entry.kind==="value"?valueTag(entry.effect):chargeTag(entry.effect));current.append(row);};
  appendRow(firstEffects.map(effect=>({kind:"charge",effect})),"current-row-one");
  appendRow(secondValues.map(effect=>({kind:"value",effect})),"current-row-two");
  appendRow([...thirdValues.map(effect=>({kind:"value",effect})),...thirdEffects.map(effect=>({kind:"charge",effect}))],"current-row-three");
  appendRow([...fourthEffects.map(effect=>({kind:"charge",effect})),...fourthValues.map(effect=>({kind:"value",effect}))],"current-row-four");
 }
 $("effect-controls").hidden=!full||!effectsExpanded;
 const effectsToggle=$("toggle-effects");
 effectsToggle.hidden=!full;
 effectsToggle.setAttribute("aria-expanded",String(!!full&&effectsExpanded));
 effectsToggle.setAttribute("aria-label",effectsExpanded?"Collapse effects":"Expand effects");
 effectsToggle.title=effectsExpanded?"Collapse effects":"Expand effects";
 const diceToggle=$("toggle-dice"),dicePanel=$("dice-controls");
 diceToggle.hidden=!full;
 diceToggle.setAttribute("aria-expanded",String(!!full&&diceExpanded));
 diceToggle.setAttribute("aria-label",diceExpanded?"Collapse Dés":"Expand Dés");
 diceToggle.title=diceExpanded?"Collapse Dés":"Expand Dés";
 dicePanel.hidden=!(full&&diceExpanded);
 const macrosToggle=$("toggle-capacites"),macroSection=$("macro-section");
 macrosToggle.hidden=!(full&&diceExpanded);
 macrosToggle.setAttribute("aria-expanded",String(!!full&&diceExpanded&&macrosExpanded));
 macroSection.hidden=!(full&&diceExpanded&&macrosExpanded);
 const capacityList=personalData?.capacitiesByCharacter?.[activeId]||[];
 document.querySelectorAll("[data-macro]").forEach(button=>{
  const slot=Number(button.dataset.macro),config=capacityList[slot-1]||{};
  const count=Number(config.count??1),die=Number(config.die)||6,modifier=Number(config.modifier)||0;
  const equation=count+"d"+die+(modifier>=0?"+":"")+modifier;
  const label=String(config.name||"").trim()||equation;
  button.textContent=label;
  button.style.backgroundColor=config.name?String(config.color||"#302b35"):"";
  button.style.color=config.name?(isLightCapacityColor(config.color)?"#17141c":"#ffffff"):"";
 });
 $("bleed-controls").hidden=false;
 $("third-effect-controls").hidden=false;
 $("modifier-board").hidden=false;
 if(item){const values=valueEffectsOf(item);document.querySelectorAll(".value-effect-column").forEach(column=>{const effect=values.find(e=>e.type===column.dataset.effect);column.querySelectorAll("button[data-value]").forEach(button=>button.classList.toggle("active",!!effect&&effect.value>0&&Number(button.dataset.value)===effect.value));});}

}


const DEFAULT_STATS={lifeMax:10,life:10,mentalMax:10,mental:10,toucher:0,critique:0,drame:0,resistance:0,armure:0,lucidite:0,esquive:Array(12).fill(false),espoir:[false,false,false,false,false,false],deathdoor:[false,false,false,false,false,false]};
function statsOf(item){
 const raw=item?.metadata?.[NS]?.stats||{},out={...DEFAULT_STATS,...raw};
 const groups=["base","equipment","conditions","food"],keys=["lifeMax","mentalMax","toucher","critique","drame","resistance","armure","lucidite"];
 const baseDefaults={lifeMax:20,mentalMax:20,toucher:70,critique:10,drame:2,resistance:0,armure:0,lucidite:0};
 out.statSources=raw.statSources&&typeof raw.statSources==="object"?raw.statSources:{base:Object.fromEntries(keys.map(k=>[k,raw[k]!==undefined&&Number.isFinite(Number(raw[k]))?Number(raw[k]):baseDefaults[k]])),equipment:{},conditions:{},food:{}};
 for(const group of groups){out.statSources[group]=out.statSources[group]||{};for(const key of keys){const fallback=group==="base"?(raw[key]!==undefined&&Number.isFinite(Number(raw[key]))?Number(raw[key]):baseDefaults[key]):0;out.statSources[group][key]=Number.isFinite(Number(out.statSources[group][key]))?Number(out.statSources[group][key]):fallback;}}
 for(const key of keys){const total=groups.reduce((sum,g)=>sum+Number(out.statSources[g][key]||0),0);out[key]=key==="lifeMax"||key==="mentalMax"?Math.max(1,Math.min(999,total||10)):total;}
 for(const key of ["life","mental"])out[key]=Number.isFinite(Number(raw[key]))?Number(raw[key]):out[key==="life"?"lifeMax":"mentalMax"];
 for(const key of ["espoir","deathdoor"])out[key]=Array.from({length:6},(_,i)=>!!raw[key]?.[i]);
 const legacyEsquive=Math.max(0,Math.min(12,Number(item?.metadata?.[NS]?.effects?.esquive)||0));
 out.esquive=Array.from({length:12},(_,i)=>Array.isArray(raw.esquive)?!!raw.esquive[i]:i<legacyEsquive);
 out.life=Math.max(-out.lifeMax,Math.min(out.lifeMax,out.life));out.mental=Math.max(-out.mentalMax,Math.min(out.mentalMax,out.mental));return out;
}
function statIcon(file,alt){const key=file==="Vie.svg"?"life":file==="Vie Negative.svg"?"life-negative":file==="Mental.svg"?"mental":file==="Mental Negative.svg"?"mental-negative":({"Toucher.svg":"toucher","Drame.svg":"drame","Critique.svg":"critique","Résistance.svg":"resistance","Armure.svg":"armure","Lucidité.svg":"lucidite","Hope.svg":"espoir","Deathdoor.svg":"deathdoor","Esquive.svg":"esquive"}[file]||"");return '<img class="stats-icon" data-stat-help="'+key+'" src="./effects/'+file+'" alt="'+alt+'">';}
function statBarMarkup(key,max,value){
 const positive=Math.max(0,value),negativePosition=Math.max(0,max+Math.min(0,value));
 const fill=key==="life"?"#e34b58":"#a66be8",negativeFill=key==="life"?"#79502f":"#633b91";
 const positivePct=max?positive/max*100:0,negativePct=max?negativePosition/max*100:0,critical=value<=0;
 return '<span class="stat-total">'+max+'</span><div class="stat-bar-block">'+
 '<input class="stat-range positive '+key+'" data-stat-bar="'+key+'" data-range="positive" type="range" min="0" max="'+max+'" step="1" value="'+positive+'" style="background:linear-gradient(to right,'+fill+' 0%,'+fill+' '+positivePct+'%,#080808 '+positivePct+'%,#080808 100%)" aria-label="'+key+' bar" '+(critical?'hidden':'')+'>'+
 '<div class="stat-range-placeholder" '+(critical?'':'hidden')+' aria-hidden="true"></div>'+
 '<input class="stat-range negative '+key+'" data-stat-bar="'+key+'" data-range="negative" type="range" min="0" max="'+max+'" step="1" value="'+negativePosition+'" style="background:linear-gradient(to right,'+negativeFill+' 0%,'+negativeFill+' '+negativePct+'%,#080808 '+negativePct+'%,#080808 100%)" aria-label="'+key+' critical bar" '+(critical?'':'hidden')+'>'+
 '</div>'+statIcon(value>0?(key==="life"?"Vie.svg":"Mental.svg"):(key==="life"?"Vie Negative.svg":"Mental Negative.svg"),key==="life"?"Vie":"Mental")+'<strong class="stat-current" id="'+key+'-value">'+value+'</strong>';
}
function currentModifier(item,type){
 const raw=item?.metadata?.[NS]?.effects?.[type],list=effectList(raw);
 const effectModifier=list.filter(effect=>Number(effect.charges)>0).reduce((total,effect)=>total+(Number(effect.power)||0),0);
 const values=valueEffectsOf(item).reduce((total,effect)=>total+(type==="toucher"?(effect.type==="blind"?-10*effect.value:effect.type==="gel"?-5*effect.value:0):type==="critique"&&effect.type==="gel"?-5*effect.value:0),0);
 const movement=Math.max(0,Number(personalData?.movementByCharacter?.[item?.id])||0);
 const movementModifier=type==="toucher"?(movement===0?10:movement<=3?0:movement<=7?-(movement-3)*10:-40):0;
 return effectModifier+values+movementModifier;
}
function formatAdjusted(base,modifier){return base+modifier;}
function affectedClass(modifier){return modifier!==0?" stat-score-affected":"";}
function renderStats(item){
 const panel=$("stats-panel"),content=$("stats-content");
 if(!panel||!content)return;
 panel.hidden=!item||item.id!==activeId;
 if(panel.hidden)return;
 const s=statsOf(item),touchMod=currentModifier(item,"toucher"),critMod=currentModifier(item,"critique"),resMod=currentModifier(item,"resistance"),drameMod=currentModifier(item,"drame");
 const checks=key=>{const checkedFile=key==="espoir"?"Hope check.svg":key==="deathdoor"?"Deathdoor Check.svg":"Esquive check.svg",uncheckedFile=key==="espoir"?"Hope uncheck.svg":key==="deathdoor"?"Deathdoor Uncheck.svg":"Esquive uncheck.svg",slots=key==="esquive"&&s.esquive.slice(0,6).every(Boolean)?12:6;return '<div class="stat-checks">'+Array.from({length:slots},(_,i)=>'<label class="stat-check"><input type="checkbox" data-stat-check="'+key+'" value="'+i+'" '+(s[key][i]?"checked":"")+' aria-label="'+key+' '+(i+1)+'"><span><img src="./effects/'+(s[key][i]?checkedFile:uncheckedFile)+'" alt=""></span></label>').join('')+'</div>';};
 content.innerHTML=
 '<div class="stats-row stats-life">'+statBarMarkup("life",s.lifeMax,s.life)+'</div>'+
 '<div class="stats-row stats-mental">'+statBarMarkup("mental",s.mentalMax,s.mental)+'</div>'+
 '<div class="stats-row stat-score-row stats-aligned-score">'+
 '<span class="stat-base">'+s.toucher+'</span>'+statIcon("Toucher.svg","Toucher")+'<strong class="stat-score'+affectedClass(touchMod)+'">'+formatAdjusted(s.toucher,touchMod)+'</strong></div>'+
 '<div class="stats-row stat-score-row stats-crit-drama">'+
 '<span class="stat-base">'+s.critique+'</span>'+statIcon("Drame.svg","Drame")+'<strong class="stat-score drame-score'+affectedClass(drameMod)+'">'+formatAdjusted(100-s.drame,drameMod)+'</strong>'+
 statIcon("Critique.svg","Critique")+'<strong class="stat-score'+affectedClass(critMod)+'">'+formatAdjusted(s.critique,critMod)+'</strong></div>'+
 '<div class="stats-row stat-score-row stats-aligned-score">'+
 '<span class="stat-base">'+s.resistance+'</span>'+statIcon("Résistance.svg","Résistances")+'<strong class="stat-score'+affectedClass(resMod)+'">'+formatAdjusted(s.resistance,resMod)+'</strong></div>'+
 ((s.armure!==0||s.lucidite!==0)?'<div class="stats-row stat-score-row stats-armor-lucidite">'+
 (s.armure!==0?'<span class="stat-base"></span>'+statIcon("Armure.svg","Armure")+'<strong class="stat-score">'+s.armure+'</strong>':'<span class="stat-base"></span><span></span><strong></strong>')+
 (s.lucidite!==0?'<span class="stat-base"></span>'+statIcon("Lucidité.svg","Lucidité")+'<strong class="stat-score">'+s.lucidite+'</strong>':'<span class="stat-base"></span><span></span><strong></strong>')+'</div>':'')+
 '<div class="stats-row stats-check-row">'+statIcon("Esquive.svg","Esquive")+checks("esquive")+'</div>'+
 '<div class="stats-row stats-check-row">'+statIcon("Hope.svg","Espoir")+checks("espoir")+'</div>'+
 '<div class="stats-row stats-check-row">'+statIcon("Deathdoor.svg","Deathdoor")+checks("deathdoor")+'</div>';
}

const STATS_POPOVER_ID="com.effect-tracker/stats-editor";
const STATS_POPOVER_MODE=new URLSearchParams(window.location.search).get("stats-editor")==="1";
const RESULTS_POPOVER_ID="com.effect-tracker/roll-results";
const RESULTS_POPOVER_MODE=new URLSearchParams(window.location.search).get("roll-results")==="1";
const CAPACITY_POPOVER_ID="com.effect-tracker/capacity-editor";
const CAPACITY_POPOVER_MODE=new URLSearchParams(window.location.search).get("capacity-editor")==="1";
const CAPACITY_SLOT=Math.max(1,Math.min(10,Number(new URLSearchParams(window.location.search).get("slot"))||1));
let comparisonRefresh=0;
async function currentTurnCharacter(sceneItems=null){
 const items=sceneItems||await OBR.scene.items.getItems(isCharacter);
 return items.find(item=>item.metadata?.[INIT_NS]?.active===true)||null;
}
async function renderResultComparison(sceneItems=null){
 const refreshId=++comparisonRefresh;
 const outcomeNode=document.getElementById("results-outcome");
 const thresholdsNode=document.getElementById("results-thresholds");
 const characterNode=document.getElementById("results-character");
 const resultsWindow=document.getElementById("results-window");
 if(latestRollTotal===null)return;
 const item=await currentTurnCharacter(sceneItems);
 if(refreshId!==comparisonRefresh)return;
 if(!item){
  if(outcomeNode)outcomeNode.textContent="Aucun personnage actif dans Initiative.";
  if(thresholdsNode)thresholdsNode.textContent="";
  return;
 }
 if(characterNode)characterNode.textContent=item.name||"Personnage";
 const stats=statsOf(item);
 const critique=stats.critique+currentModifier(item,"critique");
 const toucher=stats.toucher+currentModifier(item,"toucher");
 const drame=100-stats.drame+currentModifier(item,"drame");
 let outcome;
 if(latestRollTotal<=critique)outcome={key:"critique",label:"Réussite Critique",color:"#FFFF66",icon:"Critique.svg",detail:"Gagne et Octroie 4",mental:"Mental.svg"};
 else if(latestRollTotal<=toucher)outcome={key:"success",label:"Succès",color:"#009966",icon:"Toucher.svg"};
 else if(latestRollTotal>=drame)outcome={key:"drama",label:"Échec Catastrophique",color:"#9933FF",icon:"Drame.svg",detail:"Subit et Inflige 4",mental:"Mental Negative.svg"};
 else outcome={key:"failure",label:"Échec",color:"#993333"};
 if(resultsWindow)resultsWindow.dataset.outcome=outcome.key;
 if(outcomeNode){
  outcomeNode.replaceChildren();
  outcomeNode.dataset.outcome=outcome.key;
  outcomeNode.style.color=outcome.color;
  if(outcome.icon){const icon=document.createElement("img");icon.src="./effects/"+outcome.icon;icon.alt="";outcomeNode.append(icon);}
  const label=document.createElement("strong");label.textContent=outcome.label;outcomeNode.append(label);
  if(outcome.detail){const detail=document.createElement("span");detail.textContent=outcome.detail+" ";outcomeNode.append(detail);const mental=document.createElement("img");mental.src="./effects/"+outcome.mental;mental.alt="Mental";mental.className="outcome-mental-icon";outcomeNode.append(mental);}
 }
 if(thresholdsNode)thresholdsNode.textContent="";
}
function installResultsDiagnostics(){
 const totalNode=document.getElementById("results-total");
 const unCompNode=document.getElementById("results-uncompared");
 if(!totalNode||!unCompNode)return;
 const seenRolls=new Set();
 const historyRows=[];
 let sceneItemsCache=null,sceneItemsPending=null;
 const getSceneItems=async()=>{
  if(sceneItemsCache)return sceneItemsCache;
  if(!sceneItemsPending)sceneItemsPending=OBR.scene.items.getItems(isCharacter).then(items=>sceneItemsCache=items).finally(()=>{sceneItemsPending=null;});
  return sceneItemsPending;
 };
 const focusCurrentTurnCharacter=async(sceneItems=null)=>{
  try{
   const character=await currentTurnCharacter(sceneItems);
   if(!character)return;
   await OBR.player.select([character.id],true);
   const bounds=await OBR.scene.items.getItemBounds([character.id]);
   const center=await OBR.viewport.transformPoint(bounds.center);
   const width=await OBR.viewport.getWidth(),height=await OBR.viewport.getHeight();
   const relative=await OBR.viewport.inverseTransformPoint({x:center.x-width/2,y:center.y-height/2});
   const scale=await OBR.viewport.getScale();
   await OBR.viewport.animateTo({scale,position:{x:-relative.x*scale,y:-relative.y*scale}});
  }catch(error){console.error("Could not focus current Initiative character:",error);}
 };
 const clearCompared=()=>{
  latestRollTotal=null;
  totalNode.textContent="—";
  const characterNode=document.getElementById("results-character");
  const resultsWindow=document.getElementById("results-window");
  if(characterNode)characterNode.textContent="—";
  if(resultsWindow)delete resultsWindow.dataset.outcome;
  const outcomeNode=document.getElementById("results-outcome");
  const thresholdsNode=document.getElementById("results-thresholds");
  if(outcomeNode)outcomeNode.textContent="";
  if(thresholdsNode)thresholdsNode.textContent="";
 };
 const addHistory=(total,character,dieType)=>{
  const row=document.createElement("div");
  row.className="uncompared-roll";
  row.dataset.character=character?.id||"";
  const sender=document.createElement("span");
  sender.className="uncompared-sender";
  sender.textContent=character?.name||"Personnage non assigné";
  const value=document.createElement("strong");
  value.className="uncompared-value";
  value.textContent=String(total);
  const die=document.createElement("img");
  die.className="history-die";
  die.src="./effects/d"+dieType+".svg";
  die.alt="d"+dieType;
  die.title="d"+dieType;
  const historyTotal=document.createElement("span");
  historyTotal.className="history-total";
  historyTotal.append(value,die);
  row.append(sender,historyTotal);
  unCompNode.prepend(row);
  historyRows.unshift(row);
  while(historyRows.length>5){
   const oldest=historyRows.pop();
   oldest.remove();
  }
 };
 const processPlayerRoll=(playerKey,metadata,animate=false)=>{
  const roll=metadata?.["com.battle-system.bones/metadata_logroll"];
  if(!roll||typeof roll!=="object"||typeof roll.rollHtml!=="string")return;
  const match=roll.rollHtml.match(/<strong[^>]*>\s*(-?\d+)\s*<\/strong>/i);
  if(!match)return;
  let total=Number(match[1]);
  // Identify the die from Bones!' rendered roll. D100 uses a d100 tens die and d10 units die.
  const dieMatch=roll.rollHtml.match(/\bd(100|20|12|10|8|6|4)\b/i);
  const loggedDie=dieMatch?Number(dieMatch[1]):100;
  const tensFace=roll.rollHtml.match(/<span\b(?=[^>]*\bclass\s*=\s*["'][^"']*\bd100\b)[^>]*>\s*(\d{1,2})\s*<\/span>/i);
  const unitsFace=roll.rollHtml.match(/<span\b(?=[^>]*\bclass\s*=\s*["'][^"']*\bd10\b)[^>]*>\s*(\d)\s*<\/span>/i);
  if(tensFace&&unitsFace&&Number(tensFace[1])===0&&Number(unitsFace[1])===0)total=100;
  if(!Number.isFinite(total))return;
  const trackerRequest=metadata?.[NS]?.trackerRollRequest;
  const requestAge=trackerRequest?.created?Date.now()-Date.parse(trackerRequest.created):Infinity;
  // Bones! may stamp its result separately from the request timestamp, so correlate recent requests.
  const isRecentTrackerRequest=Number.isFinite(requestAge)&&requestAge>=-5000&&requestAge<=30000;
  const requestedDie=Number(trackerRequest?.die);
  const isD2Request=isRecentTrackerRequest&&requestedDie===2&&loggedDie===4;
  const isTrackerD100=isRecentTrackerRequest&&requestedDie===100&&loggedDie===100;
  const isTrackerRoll=isD2Request||isTrackerD100;
  const dieType=isD2Request?2:loggedDie;
  if(isD2Request)total=total%2===0?1:2;
  const senderId=roll.senderId||playerKey;
  const slotKey=playerKey||senderId;
  const assignedCharacterId=metadata?.[NS]?.activeCharacterId||null;
  const rollKey=slotKey+"|"+(roll.created||roll.rollHtml);
  if(seenRolls.has(rollKey))return;
  seenRolls.add(rollKey);
  if(seenRolls.size>200)seenRolls.delete(seenRolls.values().next().value);
  void (async()=>{
   const sceneItems=await getSceneItems();
   const current=sceneItems.find(item=>item.metadata?.[INIT_NS]?.active===true)||null;
   const assignedCharacter=sceneItems.find(item=>item.id===assignedCharacterId)||null;
   const isCurrentTurnPlayer=!!current&&!!assignedCharacter&&assignedCharacter.id===current.id;
   addHistory(total,assignedCharacter,dieType);
   // Only an explicit D100 roll from Effect Tracker participates in outcome comparison.
   if(!isTrackerRoll||dieType!==100||!isCurrentTurnPlayer)return;
   latestRollTotal=total;
   totalNode.textContent=String(total);
   void renderResultComparison(sceneItems);
   if(animate&&senderId===await OBR.player.getId())void focusCurrentTurnCharacter(sceneItems);
  })();
 };
 Promise.all([OBR.player.getConnectionId(),OBR.player.getMetadata()]).then(([connectionId,meta])=>processPlayerRoll(connectionId,meta,false)).catch(()=>{});
 OBR.player.onChange(player=>processPlayerRoll(player.connectionId||player.id,player.metadata,true));
 OBR.party.getPlayers().then(players=>players.forEach(player=>processPlayerRoll(player.connectionId||player.id,player.metadata,false))).catch(()=>{});
 OBR.party.onChange(players=>players.forEach(player=>processPlayerRoll(player.connectionId||player.id,player.metadata,true)));
 let lastCurrentTurnId=null,turnInitialized=false,turnCheck=Promise.resolve();
 const checkTurnChange=async()=>{
  const sceneItems=await getSceneItems();
  const character=sceneItems.find(item=>item.metadata?.[INIT_NS]?.active===true)||null;
  const nextId=character?.id||null;
  if(!turnInitialized){lastCurrentTurnId=nextId;turnInitialized=true;return;}
  if(nextId===lastCurrentTurnId)return;
  lastCurrentTurnId=nextId;
  clearCompared();
 };
 OBR.scene.items.onChange(()=>{sceneItemsCache=null;turnCheck=turnCheck.then(checkTurnChange).catch(error=>console.error("Could not detect Initiative turn change:",error));});
 turnCheck=turnCheck.then(checkTurnChange).catch(error=>console.error("Could not initialize Initiative turn tracking:",error));
}

const CAPACITY_COLORS=[
 {name:"Black",value:"#000000"},{name:"Silver",value:"#C0C0C0"},{name:"Gray",value:"#808080"},{name:"White",value:"#FFFFFF"},
 {name:"Maroon",value:"#800000"},{name:"Red",value:"#FF0000"},{name:"Purple",value:"#800080"},{name:"Fuchsia",value:"#FF00FF"},
 {name:"Green",value:"#008000"},{name:"Lime",value:"#00FF00"},{name:"Olive",value:"#808000"},{name:"Yellow",value:"#FFFF00"},
 {name:"Navy",value:"#000080"},{name:"Blue",value:"#0000FF"},{name:"Teal",value:"#008080"},{name:"Aqua",value:"#00FFFF"}
];
function isLightCapacityColor(value){
 const hex=String(value||"#302b35").replace("#","");
 if(!/^[0-9a-f]{6}$/i.test(hex))return false;
 const channels=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4));
 return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722>0.42;
}
function currentCapacityList(){
 const source=personalData?.capacitiesByCharacter?.[activeId];
 return Array.from({length:10},(_,i)=>source?.[i]||{name:"",color:"#000000",count:1,die:6,modifier:0});
}
async function openCapacityEditor(slot){
 const item=active();if(!item){notify("Assign a character first.");return;}
 if(!CAPACITY_POPOVER_MODE){
  try{await OBR.popover.open({id:CAPACITY_POPOVER_ID,url:"https://herbybow.github.io/Effect-Tracker/?capacity-editor=1&slot="+slot,width:250,height:310,anchorReference:"POSITION",anchorPosition:{left:340,top:168},anchorOrigin:{horizontal:"LEFT",vertical:"TOP"},transformOrigin:{horizontal:"LEFT",vertical:"TOP"},disableClickAway:true,marginThreshold:0});}
  catch(error){console.error(error);notify("Could not open Capacité: "+errorText(error));}
  return;
 }
 const config=currentCapacityList()[slot-1];
 $("capacity-name").value=config.name||"";
 $("capacity-count").textContent=String([0,1,2,3,4].includes(Number(config.count))?Number(config.count):1);
 $("capacity-modifier").value=(Number(config.modifier)>0?"+":"")+String(Math.max(-10,Math.min(10,Number(config.modifier)||0)));
 $("capacity-modifier-sign").textContent=Number(config.modifier)<0?"−":"+";
 $("capacity-die").dataset.die=String([4,6,8].includes(Number(config.die))?Number(config.die):6);
 $("capacity-die").querySelector("img").src="./effects/d"+$("capacity-die").dataset.die+".svg";
 $("capacity-die").querySelector("img").alt="D"+$("capacity-die").dataset.die;
 const color=CAPACITY_COLORS.some(entry=>entry.value===config.color)?config.color:"#000000";
 $("capacity-color-trigger").dataset.color=color;
 $("capacity-color-trigger").style.backgroundColor=color;
 const palette=$("capacity-color-palette");palette.replaceChildren();
 CAPACITY_COLORS.forEach(entry=>{
  const option=document.createElement("button");option.type="button";option.className="capacity-color-option";
  option.style.backgroundColor=entry.value;option.title=entry.name;option.setAttribute("aria-label",entry.name);
  option.addEventListener("click",()=>{ $("capacity-color-trigger").dataset.color=entry.value;$("capacity-color-trigger").style.backgroundColor=entry.value;palette.hidden=true;});
  palette.append(option);
 });
 $("capacity-editor").hidden=false;
}
async function closeCapacityEditor(){
 $("capacity-editor").hidden=true;
 if(CAPACITY_POPOVER_MODE){try{await OBR.popover.close(CAPACITY_POPOVER_ID);}catch(error){console.error(error);}}
}
async function saveCapacityEditor(){
 const item=active();if(!item)return;
 const count=Number($("capacity-count").textContent),modifier=Number($("capacity-modifier").value);
 if(!Number.isInteger(count)||count<0||count>10){notify("Nombre must be a whole number from 0 to 10.");return;}
 if(!Number.isInteger(modifier)||modifier< -10||modifier>10){notify("Modificateur must be a whole number from -10 to 10.");return;}
 const die=Number($("capacity-die").dataset.die),color=$("capacity-color-trigger").dataset.color||"#FF0000";
 try{
  const meta=await OBR.player.getMetadata(),data=JSON.parse(JSON.stringify(meta?.[NS]||{}));
  data.capacitiesByCharacter??={};
  const list=Array.from({length:10},(_,i)=>data.capacitiesByCharacter[activeId]?.[i]||{name:"",color:"#000000",count:1,die:6,modifier:0});
  const notation=count+"d"+die+(modifier>=0?"+":"")+modifier;
  const name=$("capacity-name").value.trim()||notation;
  list[CAPACITY_SLOT-1]={name,color,count,die,modifier};
  data.capacitiesByCharacter[activeId]=list;
  await OBR.player.setMetadata({[NS]:data});personalData=data;
  await closeCapacityEditor();render();notify("Capacité "+CAPACITY_SLOT+" saved.");
 }catch(error){console.error(error);notify("Could not save Capacité: "+errorText(error));}
}

async function openResultsPopover(){
 if(RESULTS_POPOVER_MODE)return;
 try{await OBR.popover.open({id:RESULTS_POPOVER_ID,url:"https://herbybow.github.io/Effect-Tracker/?roll-results=1",width:160,height:290,anchorReference:"POSITION",anchorPosition:{left:340,top:168},anchorOrigin:{horizontal:"LEFT",vertical:"TOP"},transformOrigin:{horizontal:"LEFT",vertical:"TOP"},disableClickAway:true,marginThreshold:0});}
 catch(error){console.error(error);notify("Could not open Résultats: "+errorText(error));}
}
async function openStatsEditor(){
 const item=active();if(!item){notify("Assign a character first.");return;}
 if(!STATS_POPOVER_MODE){
  try{await OBR.popover.open({id:STATS_POPOVER_ID,url:"https://herbybow.github.io/Effect-Tracker/?stats-editor=1",width:790,height:470,anchorReference:"POSITION",anchorPosition:{left:340,top:168},anchorOrigin:{horizontal:"LEFT",vertical:"TOP"},transformOrigin:{horizontal:"LEFT",vertical:"TOP"},disableClickAway:true,marginThreshold:0});}
  catch(error){console.error(error);notify("Could not open Edit Stats: "+errorText(error));}
  return;
 }
 const s=statsOf(item),form=$("stats-form");
 for(const group of ["base","equipment","conditions","food"])for(const key of ["lifeMax","mentalMax","toucher","critique","drame","resistance","armure","lucidite"])form.elements.namedItem(group+"_"+key).value=s.statSources[group][key]===0?"":String(s.statSources[group][key]);
 $("stats-modal").hidden=false;
}
async function closeStatsEditor(){
 $("stats-modal").hidden=true;
 if(STATS_POPOVER_MODE){try{await OBR.popover.close(STATS_POPOVER_ID);}catch(error){console.error(error);}}
}
async function saveEditedStats(){
 const item=active();if(!item)return;
 const form=$("stats-form"),data=new FormData(form),next={},groups=["base","equipment","conditions","food"],keys=["lifeMax","mentalMax","toucher","critique","drame","resistance","armure","lucidite"];
 next.statSources={};
 for(const group of groups){next.statSources[group]={};for(const key of keys){const value=Number(data.get(group+"_"+key));next.statSources[group][key]=Number.isFinite(value)?value:0;}}
 for(const key of keys){const total=groups.reduce((sum,g)=>sum+next.statSources[g][key],0);next[key]=key==="lifeMax"||key==="mentalMax"?Math.max(1,Math.min(999,total||10)):total;}
 const previous=statsOf(item);next.life=previous.life;next.mental=previous.mental;
 next.life=Math.max(-next.lifeMax,Math.min(next.lifeMax,next.life));next.mental=Math.max(-next.mentalMax,Math.min(next.mentalMax,next.mental));
 for(const key of ["espoir","deathdoor","esquive"])next[key]=previous[key];
 try{await update(item.id,d=>{d.stats=next;});closeStatsEditor();await refresh();}catch(e){console.error(e);notify("Could not save Stats: "+errorText(e));}
}

async function saveStatsCheckbox(input){
 const item=active();if(!item)return;
 const key=input.dataset.statCheck,index=Number(input.value),checked=input.checked;
 try{await update(item.id,d=>{const s=statsOf(item);s[key]=s[key].map((_,i)=>checked?i<=index:i<index&&s[key][i]);d.stats=s;if(key==="esquive")d.effects.esquive=s.esquive.filter(Boolean).length;});await refresh();}catch(e){input.checked=!checked;console.error(e);notify("Could not update "+key+": "+errorText(e));}
}

function handleStatsBarInput(event){
 const input=event.target;if(!input.matches("input[data-stat-bar]"))return;
 const key=input.dataset.statBar,range=input.dataset.range,rawValue=Number(input.value),max=Number(input.max),value=range==="negative"?rawValue-max:rawValue;
 const block=input.closest(".stat-bar-block"),positive=block.querySelector('[data-stat-bar="'+key+'"][data-range="positive"]'),negative=block.querySelector('[data-stat-bar="'+key+'"][data-range="negative"]'),placeholder=block.querySelector(".stat-range-placeholder");
 const critical=value<=0,negativePosition=Math.max(0,max+Math.min(0,value));
 positive.value=String(Math.max(0,value));negative.value=String(negativePosition);
 positive.hidden=critical;placeholder.hidden=!critical;negative.hidden=!critical;
 const valueLabel=$(key+"-value");if(valueLabel)valueLabel.textContent=String(value);
 const barIcon=$("stats-content").querySelector(".stats-"+key+" .stats-icon");
 if(barIcon){const isNegative=value<=0;barIcon.src="./effects/"+(value>0?(key==="life"?"Vie.svg":"Mental.svg"):(key==="life"?"Vie Negative.svg":"Mental Negative.svg"));barIcon.dataset.statHelp=key+(isNegative?"-negative":"");}
 const fill=key==="life"?"#e34b58":"#a66be8",negativeFill=key==="life"?"#79502f":"#633b91";
 const positivePct=max?Math.max(0,Math.min(100,Number(positive.value)/max*100)):0,negativePct=max?Math.max(0,Math.min(100,negativePosition/max*100)):0;
 positive.style.background='linear-gradient(to right,'+fill+' 0%,'+fill+' '+positivePct+'%,#080808 '+positivePct+'%,#080808 100%)';
 negative.style.background='linear-gradient(to right,'+negativeFill+' 0%,'+negativeFill+' '+negativePct+'%,#080808 '+negativePct+'%,#080808 100%)';
}
async function saveCurrentStat(input){
 const item=active();if(!item)return;
 const key=input.dataset.statBar,rawValue=Number(input.value),value=input.dataset.range==="negative"?rawValue-Number(input.max):rawValue;
 const next=statsOf(item);next[key]=value;
 try{await update(item.id,d=>{d.stats=next;});await refresh();}catch(e){console.error(e);notify("Could not update "+key+": "+errorText(e));}
}

const EFFECT_HELP={
 bleed:{title:"Saignement",description:"Subit un dégât par Bleed au début de chaque tour.",color:"#e36b86"},
 poison:{title:"Empoisonné",description:"Subit un dégât par Poison au début de chaque tour.",color:"#78d58d"},
 fire:{title:"Enflammé",description:"Subit un dégât par Flamme au début de chaque tour.",color:"#ffad70"},
 regen:{title:"Renouvelé",description:"Subit un soin par Regen au début de chaque tour.",color:"#ffd484"},
 stunt:{title:"Assommé",description:"Empêche toute action tant que le Stunt est actif.",color:"#FFCC00"},
 root:{title:"Enchevêtré",description:"Empêche l'Esquive, -1 déplacement par Root actif.",color:"#d97745"},
 blind:{title:"Aveuglé",description:"-10 Toucher par Blind actif.",color:"#FFFFFF"},
 silent:{title:"Silencieux",description:"Empêche Sort, Techniques et Dialogues tant que le Silence est actif.",color:"#f29cff"},
 gel:{title:"Gelé",description:"-5 Toucher et Critique par Gel actif, ainsi qu'un point de dégat par action.",color:"#4ad5ff"},
 mark:{title:"Marqué",description:"Subit +1 dégât par Marque pour chaque dégât subit.",color:"#c45b91"},
 horror:{title:"Horreur",description:"Subit un mental par horreur au début de chaque tour.",color:"#503199"},
 shield:{title:"Protection",description:"Subit -1 dégât par Protection pour chaque dégât subit.",color:"#999999"},
 toucher:{title:"Toucher",description:"Bonus/Malus temporaire au score de Toucher pour 1 à 3 tours.",color:"#3399CC"},
 critique:{title:"Critique",description:"Bonus/Malus temporaire au score de Critique pour 1 à 3 tours.",color:"#CCCC99"},
 resistance:{title:"Résistances",description:"Bonus/Malus temporaire au score de Résistances pour 1 à 3 tours.",color:"#CC6666"},
 esquive:{title:"Esquive",description:"Chaque Token offre 30% de chances d’Esquive. Ils peuvent être Combinées et Doivent être consommé avant de lancer les dés.",color:"#669966"}
};
const STAT_HELP={
 life:{title:"Vie",color:"#e34b58",description:name=>"Santé physique de "+name+", à Zéro, inflige une deathdoor"},
 "life-negative":{title:"Vie Négatif",color:"#79502f",description:name=>"Santé lamentable de "+name+", chaque dégât subit inflige une Deathdoor"},
 mental:{title:"Mental",color:"#a66be8",description:name=>"Mental de "+name+", à Zéro, inflige une Affliction"},
 "mental-negative":{title:"Mental Négatif",color:"#633b91",description:name=>"Mental désastreux de "+name+", risque de crise cardiaque"},
 toucher:{title:"Toucher",color:"#3399CC",description:name=>"Score de Toucher de "+name+", Faire un Jet inférieur ou égal au Score de Toucher est Indispensable pour réussir son assaut"},
 drame:{title:"Drame",color:"#8b5cc7",description:name=>"Score de Drame de "+name+", Faire un Jet supérieur ou égal au Score de Drame implique que l’action échoue de Façon Spectaculaire, en plus d’affecter le Mental du lanceur et des Alliés proches de 4 - 1 par case les séparant de l’action)"},
 critique:{title:"Critique",color:"#CCCC99",description:name=>"Score de Critique de "+name+", Faire un Jet inférieur ou égal au Score de Critique inflige Dégâts max +2 et Effets +1, en plus de remonter le Mental du lanceur et des Alliés proches de 4 - 1 par case les séparant de l’action)"},
 resistance:{title:"Résistances",color:"#CC6666",description:()=>"Faire un Jet inférieur ou égal au Score de Résistance permet de Résister à des Effets Spécifiques. (Il n’existe pas de résistance critique)"},
 armure:{title:"Armure",color:"#999999",description:(name,s)=>"Réduit les dégâts Physiques subits de "+s.armure+". Ne protège pas des dégâts d’Effets"},
 lucidite:{title:"Lucidité",color:"#a66be8",description:(name,s)=>"Réduit les dégâts Mentaux subits de "+s.lucidite+". Ne protège pas des dégâts d’Effets"},
 espoir:{title:"Espoir",color:"#ffd484",description:name=>"Utiliser un Espoir permet de garantir un Critique sans lancer les dés. Si les dés ont déjà été lancés, il faudra que "+name+" négocie."},
 esquive:{title:"Esquive",color:"#669966",description:()=>"Chaque Token offre 30% de chances d’Esquive. Ils peuvent être Combinées et Doivent être consommé avant de lancer les dés."},
 deathdoor:{title:"Deathdoor",color:"#b05a67",description:(name,s)=>{const n=s.deathdoor.filter(Boolean).length;const stages=[["Premier Seuil. Jette 3 dés ⚅. si ⚀⚀⚀, "," meurt. Sinon, il subit 1D4+2 Mental et les inflige aux Alliés proches"],["Second Seuil. Jette 3 dés ⚅. si ⚀⚀, "," meurt. Sinon, il subit 1D4+2 Mental et les inflige aux Alliés proches"],["Troisième Seuil. Jette 3 dés ⚅. si ⚀, "," meurt. Sinon, il subit 1D4+2 Mental et les inflige aux Alliés proches"],["Quatrième Seuil. Jette 4 dés ⚅. si ⚀, "," meurt. Sinon, il subit 1D4+2 Mental et les inflige aux Alliés proches"],["Cinquième Seuil. Jette 5 dés ⚅. si ⚀, "," meurt. Sinon, il subit 1D4+2 Mental et les inflige aux Alliés proches"],["Dernier Seuil : Portes de la Mort. Jette 6 dés ⚅. si ⚀, "," meurt. Sinon, il subit 1D4+2 Mental et les inflige aux Alliés proches"]];const stage=stages[Math.min(5,n)];return stage[0]+name+stage[1];}}
};
function showStatHelp(type,anchor){const data=STAT_HELP[type],item=active();if(!data)return;const s=statsOf(item||null),name=item?.name||"ce personnage",tip=$("effect-help");if(!tip)return;$("effect-help-title").textContent=data.title;$("effect-help-title").style.color=data.color;if(type==="esquive")$("effect-help-description").innerHTML='Chaque Token offre 30<span style="display:inline;font-weight:700;white-space:nowrap">%</span> de chances d’Esquive. Ils peuvent être Combinées et Doivent être consommé avant de lancer les dés.';
 else $("effect-help-description").textContent=data.description(name,s);tip.dataset.effect="stat-"+type;tip.classList.add("visible");const rect=anchor.getBoundingClientRect(),width=tip.offsetWidth||280;tip.style.left=Math.max(8,Math.min(window.innerWidth-width-8,rect.left+rect.width/2-width/2))+"px";tip.style.top=Math.min(window.innerHeight-tip.offsetHeight-8,rect.bottom+8)+"px";}

function showEffectHelp(type,anchor){
 const data=EFFECT_HELP[type],tip=$("effect-help");
 if(!data||!tip)return;
 if(tip.dataset.effect===type&&tip.classList.contains("visible")){tip.classList.remove("visible");return;}
 $("effect-help-title").textContent=data.title;
 $("effect-help-title").style.color=data.color;
 $("effect-help-description").textContent=data.description;
 tip.dataset.effect=type;tip.classList.add("visible");
 const rect=anchor.getBoundingClientRect(),width=tip.offsetWidth||280;
 const left=Math.max(8,Math.min(window.innerWidth-width-8,rect.left+rect.width/2-width/2));
 tip.style.left=left+"px";
 tip.style.top=Math.min(window.innerHeight- tip.offsetHeight-8,rect.bottom+8)+"px";
}

const MAP_ICON_FILES={bleed:"Bleed.png",poison:"Poison.png",fire:"Fire.png",regen:"Regen.png",stunt:"Stunt.png",root:"Root.png",blind:"Blind.png",silent:"Silent.png",gel:"Gel.png",mark:"Mark.png",horror:"Horror.png",shield:"Shield.png",toucher:"Toucher.png",critique:"Critique.png",resistance:"Résistance.png",esquive:"Esquive.png"};
function bundledEffectImage(type){
 const file=MAP_ICON_FILES[type];
 if(!file)return null;
 const dimensions={bleed:[61,83],poison:[58,81],fire:[61,83],regen:[60,83],stunt:[88,87],root:[78,66],blind:[84,61],silent:[82,69],gel:[67,77],mark:[79,68],horror:[82,74],shield:[69,76],toucher:[70,66],critique:[88,85],resistance:[77,77],esquive:[60,65]}[type];
 return {width:dimensions[0],height:dimensions[1],mime:"image/png",url:new URL("./PNG/"+file,document.baseURI).href};
}
async function syncLocalEffectIcons(character=active()){
 const existing=await OBR.scene.local.getItems(item=>!!(item.metadata?.[NS]?.effectTrackerAssetTest||item.metadata?.[NS]?.effectTrackerMapIcon));
 const activeTypes=new Set();
 if(character){
  for(const effect of effectsOf(character))if(effect.charges>0)activeTypes.add(effect.type);
  for(const effect of valueEffectsOf(character))if(effect.value>0)activeTypes.add(effect.type);
 }
 const bounds=character?await OBR.scene.items.getItemBounds([character.id]):null;
 const iconRowHeight=bounds?Math.max(10,bounds.height*0.14):0;
 const outerGap=bounds?bounds.height*0.06:0;
 const rowTypes=[["bleed","poison","fire","regen"],["stunt","root","blind","silent"],["gel","mark","horror","shield"],["toucher","critique","resistance","esquive"]];
 const activeRows=rowTypes.map(types=>types.filter(type=>activeTypes.has(type)&&MAP_ICON_FILES[type]));
 const visibleRows=activeRows.filter(row=>row.length>0);
 const wanted=new Map();
 if(bounds&&visibleRows.length){
  const iconScale=Math.max(0.001,Math.min(iconRowHeight*0.02,bounds.width/4*0.02));
  for(let rowIndex=0;rowIndex<visibleRows.length;rowIndex++){
   const row=visibleRows[rowIndex];
   const verticalSlots=visibleRows.length-rowIndex-0.7;
   const y=bounds.min.y-outerGap-iconRowHeight*verticalSlots;
   for(let column=0;column<row.length;column++){
    const type=row[column],image=bundledEffectImage(type);
    const x=bounds.min.x+bounds.width*(0.0625+column*0.25);
    wanted.set(type,{image,size:iconScale,position:{x,y}});
   }
  }
 }
 const existingByType=new Map(),duplicates=[];
 for(const item of existing){
  const meta=item.metadata?.[NS]?.effectTrackerMapIcon||item.metadata?.[NS]?.effectTrackerAssetTest;
  if(meta?.characterId!==character?.id||!wanted.has(meta?.type)||existingByType.has(meta.type)){duplicates.push(item.id);continue;}
  existingByType.set(meta.type,item);
 }
 if(duplicates.length)await OBR.scene.local.deleteItems(duplicates);
 const additions=[],updates=[];
 for(const [type,geometry] of wanted){
  const old=existingByType.get(type);
  if(old){
   const p=old.position||{},sc=old.scale||{},oldImage=old.image||{};
   if(oldImage.url!==geometry.image.url||oldImage.width!==geometry.image.width||oldImage.height!==geometry.image.height||
      Math.abs((p.x??0)-geometry.position.x)>0.01||Math.abs((p.y??0)-geometry.position.y)>0.01||
      Math.abs((sc.x??0)-geometry.size)>0.001||Math.abs((sc.y??0)-geometry.size)>0.001){
    updates.push({id:old.id,position:geometry.position,size:geometry.size,image:geometry.image});
   }
   continue;
  }
  const icon=buildImage(geometry.image,{offset:{x:0,y:0},dpi:256}).scale({x:geometry.size,y:geometry.size})
   .position(geometry.position).layer("ATTACHMENT").attachedTo(character.id).disableHit(true).locked(true)
   .metadata({[NS]:{effectTrackerMapIcon:{characterId:character.id,type}}}).build();
  additions.push(icon);
 }
 if(updates.length)await OBR.scene.local.updateItems(updates.map(x=>x.id),items=>{
  for(const item of items){
   const update=updates.find(x=>x.id===item.id);
   if(update){item.image=update.image;item.position=update.position;item.scale={x:update.size,y:update.size};}
  }
 });
 if(additions.length)await OBR.scene.local.addItems(additions);
}
async function syncLocalTurnDice(character=active()){
 const existing=await OBR.scene.local.getItems(item=>!!item.metadata?.[NS]?.effectTrackerLocalDie);
 const rolls=character?.metadata?.[INIT_NS]?.turnDiceRolls||[];
 const wanted=new Map(rolls.filter(d=>["stunt","root","blind","silent"].includes(d.type)&&Number(d.roll)>0).map(d=>[d.type,d]));
 const bounds=character?await OBR.scene.items.getItemBounds([character.id]):null;
 const center=bounds?.center;
 const gap=104,startX=center?center.x-((wanted.size-1)*gap)/2:0;
 const y=center?center.y+bounds.height/2+48:0;
 const oldByType=new Map();
 for(const item of existing){
  const meta=item.metadata?.[NS]?.effectTrackerLocalDie;
  if(meta?.characterId!==character?.id||!wanted.has(meta?.type)){await OBR.scene.local.deleteItems([item.id]);continue;}
  oldByType.set(meta.type,item);
 }
 const palette={stunt:{bg:"#f2c400",fg:"#241d00"},root:{bg:"#a87545",fg:"#000000"},blind:{bg:"#ffffff",fg:"#222222"},silent:{bg:"#f29cff",fg:"#301027"}};
 const faces=["⚀","⚁","⚂","⚃","⚄","⚅"],add=[];
 for(const [type,die] of wanted){
  const old=oldByType.get(type),roll=Number(die.roll),x=startX+[...wanted.keys()].indexOf(type)*gap;
  if(old){const p=old.position||{};if(old.text?.plainText!==faces[roll-1]||Math.abs((p.x??0)-x)>0.01||Math.abs((p.y??0)-y)>0.01){
    await OBR.scene.local.updateItems([old.id],items=>items.map(item=>({...item,position:{x,y},text:{...item.text,plainText:faces[roll-1]}})));
   }continue;
  }
  const colors=palette[type];
  add.push(buildLabel().plainText(faces[roll-1]).width(32).height(32).padding(0).fontSize(24).fontWeight(800)
   .textAlign("CENTER").textAlignVertical("MIDDLE").fillColor(colors.fg).backgroundColor(colors.bg).backgroundOpacity(1)
   .position({x,y}).layer("ATTACHMENT").attachedTo(character.id).locked(true).disableHit(true)
   .name(type+" D6: "+roll).metadata({[NS]:{effectTrackerLocalDie:{characterId:character.id,type,roll}}}).build());
 }
 if(add.length)await OBR.scene.local.addItems(add);
}
async function migratePersonalEffects(){
 const byCharacter=personalData?.effectsByCharacter||{};
 for(const [id,entry] of Object.entries(byCharacter)){
  const old=entry?.effects?.bleed;if(!old)continue;
  const incoming=effectList(old).filter(b=>Number(b.charges)>0).map(b=>({...b,id:b.id||crypto.randomUUID()}));
  if(!incoming.length)continue;
  await OBR.scene.items.updateItems([id],items=>{for(const item of items){const data=JSON.parse(JSON.stringify(item.metadata?.[NS]||{}));data.effects??={};const existing=data.effects.bleed,list=effectList(existing),seen=new Set(list.map(b=>b.id).filter(Boolean));for(const b of incoming)if(!seen.has(b.id))list.push(b);data.effects.bleed=list;item.metadata={...item.metadata,[NS]:data};}});
 }
 if(Object.keys(byCharacter).length){const clean={...personalData};delete clean.effectsByCharacter;await OBR.player.setMetadata({[NS]:clean});personalData=clean;}
}

async function ensureEffectSlots(character){
 const placeholders=await OBR.scene.items.getItems(item=>!!item.metadata?.[NS]?.effectTrackerSlot);
 if(placeholders.length)await OBR.scene.items.deleteItems(placeholders.map(item=>item.id));
 if(!character)return;

 // Remove legacy shared map icons. Effect icons are now created only in the
 // player's local scene from their imported Attachment assets.
 const sharedIcons=await OBR.scene.items.getItems(item=>
  item.metadata?.[NS]?.effectTrackerPng||
  item.metadata?.[NS]?.effectTrackerIcon||
  item.metadata?.[NS]?.effectTrackerSvg
 );
 if(sharedIcons.length)await OBR.scene.items.deleteItems(sharedIcons.map(item=>item.id));
}
async function refresh(){if(busy){queued=true;return;}busy=true;try{characters=await OBR.scene.items.getItems(isCharacter);const meta=await OBR.player.getMetadata();personalData=meta?.[NS]||{};await migratePersonalEffects();const preferred=personalData.activeCharacterId;activeId=characters.some(i=>i.id===preferred)?preferred:null;if(activeId){const assigned=characters.find(i=>i.id===activeId);if(assigned){await ensureEffectSlots(assigned);await syncLocalEffectIcons(assigned);await syncLocalTurnDice(assigned);}}else{await syncLocalEffectIcons(null);await syncLocalTurnDice(null);}if(!selectedId||!characters.some(i=>i.id===selectedId))selectedId=((await OBR.player.getSelection())||[]).find(id=>characters.some(i=>i.id===id))||null;render();if(RESULTS_POPOVER_MODE)renderResultComparison();}catch(e){console.error(e);notify(`Could not load characters: ${errorText(e)}`);}finally{busy=false;if(queued){queued=false;void refresh();}}}
async function update(id,mutate){await OBR.scene.items.updateItems([id],items=>{for(const item of items){const d=JSON.parse(JSON.stringify(item.metadata?.[NS]||{}));d.effects??={};mutate(d);item.metadata={...item.metadata,[NS]:d};}});}
async function setActive(id){const meta=await OBR.player.getMetadata(),data=JSON.parse(JSON.stringify(meta?.[NS]||{}));data.activeCharacterId=id;delete data.effectsByCharacter;await OBR.player.setMetadata({[NS]:data});personalData=data;activeId=id;selectedId=id;const assigned=characters.find(i=>i.id===id);if(assigned)await ensureEffectSlots(assigned);await syncLocalEffectIcons(assigned);await syncLocalTurnDice(assigned);render();if(RESULTS_POPOVER_MODE)renderResultComparison();}
async function addToInitiative(id){
 const item=characters.find(c=>c.id===id);if(!item){notify("Select a character token on the map first.");return;}
 try{await OBR.scene.items.updateItems([id],items=>{for(const sceneItem of items){if(sceneItem.metadata?.[INIT_NS]===undefined){sceneItem.metadata={...sceneItem.metadata,[INIT_NS]:{count:"0",active:false}};}}});notify(`${item.name||"Character"} added to Initiative.`);await refresh();}
 catch(e){console.error(e);notify(`Could not add to Initiative: ${errorText(e)}`);}
}
async function clearEffects(){if(!active()){notify("Assign a character first.");return;}clearMode=!clearMode;render();notify(clearMode?"Choose one effect in Current to remove.":"Effect removal cancelled.");}
async function removeCurrentEffect(type,id){const item=active();if(!item)return;try{await update(item.id,d=>{d.effects??={};if(Object.prototype.hasOwnProperty.call(VALUE_EFFECTS,type)){d.effects[type]=0;if(type==="esquive"&&d.stats?.esquive)d.stats.esquive=Array(12).fill(false);}else{const list=effectList(d.effects[type]);let index=list.findIndex(effect=>(effect.id||"legacy")===id);if(index<0)index=0;if(index>=0)list.splice(index,1);if(list.length)d.effects[type]=list;else delete d.effects[type];}});clearMode=false;await refresh();notify("Effect removed.");}catch(e){console.error(e);notify("Could not remove effect: "+errorText(e));}}
async function setValueEffect(type,value){const item=active(),config=VALUE_EFFECTS[type];if(!item||!config)return;try{await update(item.id,d=>{d.effects[type]=value;});document.querySelectorAll(`.value-effect-column[data-effect="${type}"] button`).forEach(button=>button.classList.toggle("active",Number(button.dataset.value)===value&&value!==0));await refresh();}catch(e){console.error(e);notify(`Could not update ${config.label}: ${errorText(e)}`);}}
async function applyModifier(type,charges){
 const input=$("modifier-"+type),raw=String(input?.value??"").trim(),value=Number(raw),item=active(),config=EFFECT_TYPES[type];
 if(!item){notify("Assign a character first.");return;}
 if(raw===""||!Number.isInteger(value)||value< -100||value>100){notify("Enter a whole number between -100 and 100 first.");return;}
 try{await update(item.id,d=>{d.effects??={};const list=effectList(d.effects[type]);list.push({id:crypto.randomUUID(),power:value,charges,appliedAt:new Date().toISOString(),schemaVersion:2});d.effects[type]=list.filter(b=>Number(b.charges)>0);});if(input)input.value="";await refresh();}
 catch(e){console.error(e);notify("Could not apply "+config.label+": "+errorText(e));}
}
async function hitEffects(){const item=active();if(!item){notify("Assign a character first.");return;}try{let changed=false;await update(item.id,d=>{d.effects??={};for(const type of ["stunt","root","blind","silent","gel"]){const value=Math.max(0,Number(d.effects[type])||0);if(value>0){d.effects[type]=Math.max(0,value-1);changed=true;}}for(const type of ["mark","shield"]){const raw=d.effects[type],list=effectList(raw);const remaining=list.map(b=>{const charges=Math.max(0,Number(b.charges)||0);if(charges>0)changed=true;return {...b,charges:Math.max(0,charges-1)};}).filter(b=>b.charges>0);if(remaining.length)d.effects[type]=remaining;else delete d.effects[type];}});if(!changed){notify("No eligible effects to reduce.");return;}notify("Hit applied: Stunt, Root, Blind, Silent, Gel, Mark and Shield reduced by 1.");await refresh();}catch(e){console.error(e);notify(`Could not apply Hit: ${errorText(e)}`);}}
async function applyEffect(type,power){const item=active(),config=EFFECT_TYPES[type];if(!item||!config){notify("Assign a character first.");return;}try{await update(item.id,d=>{const v=d.effects[type],list=effectList(v);list.push({id:crypto.randomUUID(),power,charges:3,appliedAt:new Date().toISOString(),schemaVersion:2});d.effects[type]=list.filter(b=>b.charges>0);});await refresh();}catch(e){console.error(e);notify(`Could not apply ${config.label}: ${errorText(e)}`);}}
OBR.onReady(()=>{void(async()=>{try{
 if(STATS_POPOVER_MODE){document.body.classList.add("stats-popover-mode");}
 if(CAPACITY_POPOVER_MODE){document.body.classList.add("capacity-popover-mode");}
 else if(CAPACITY_POPOVER_MODE){document.body.classList.add("capacity-popover-mode");}
 else if(RESULTS_POPOVER_MODE){
   document.body.classList.add("results-popover-mode","results-popover-collapsed");
   const resultsWindow=document.getElementById("results-window");
   if(resultsWindow){
    resultsWindow.hidden=false;
    resultsWindow.title="Click to collapse or expand compared results";
    resultsWindow.addEventListener("click",async()=>{
     const collapsed=!document.body.classList.contains("results-popover-collapsed");
     document.body.classList.toggle("results-popover-collapsed",collapsed);
     try{
      await OBR.popover.setWidth(RESULTS_POPOVER_ID,collapsed?90:160);
      await OBR.popover.setHeight(RESULTS_POPOVER_ID,collapsed?90:290);
     }catch(error){console.error("Could not resize Résultats popover:",error);}
    });
   }
  }
 else{await OBR.action.setHeight(1300);await OBR.action.setWidth(316);void setupMovementTool().catch(error=>{console.error("Movement setup failed:",error);const status=document.getElementById("movement-status");if(status)status.textContent="Movement setup failed: "+(error?.message||String(error));});}
 const initiativePopoverId="com.effect-tracker/initiative-bar";let initiativeOpen=false;
 $("open-initiative").addEventListener("click",async()=>{
  try{
   if(initiativeOpen){await OBR.popover.close(initiativePopoverId);initiativeOpen=false;return;}
   await OBR.popover.open({id:initiativePopoverId,url:"https://herbybow.github.io/Effect-Tracker/initiative/",width:1500,height:150,anchorReference:"POSITION",anchorPosition:{left:340,top:8},anchorOrigin:{horizontal:"LEFT",vertical:"TOP"},transformOrigin:{horizontal:"LEFT",vertical:"TOP"},disableClickAway:true,marginThreshold:0});
   initiativeOpen=true;
  }catch(error){console.error(error);notify("Could not toggle Initiative: "+errorText(error));}
 });
 OBR.contextMenu.create({id:"rodeo.owlbear.initiative-tracker/menu/toggle",icons:[
  {icon:"https://herbybow.github.io/Effect-Tracker/Effects.svg",label:"Add to Initiative",filter:{every:[{key:"layer",value:"CHARACTER",coordinator:"||"},{key:"layer",value:"MOUNT"},{key:"type",value:"IMAGE"},{key:["metadata",INIT_NS],value:undefined}],permissions:["UPDATE"]}},
  {icon:"https://herbybow.github.io/Effect-Tracker/Effects.svg",label:"Remove from Initiative",filter:{every:[{key:"layer",value:"CHARACTER",coordinator:"||"},{key:"layer",value:"MOUNT"},{key:"type",value:"IMAGE"}],permissions:["UPDATE"]}}
 ],onClick(context){OBR.scene.items.updateItems(context.items,sceneItems=>{const add=sceneItems.every(item=>item.metadata[INIT_NS]===undefined);sceneItems.forEach((item,index)=>{if(add)item.metadata={...item.metadata,[INIT_NS]:{count:String(index),active:false}};else{const metadata={...item.metadata};delete metadata[INIT_NS];item.metadata=metadata;}});});}});
 document.querySelectorAll(".drop[alt]").forEach(icon=>icon.addEventListener("click",event=>{event.stopPropagation();const type=icon.alt==="Résistance"?"resistance":icon.alt.toLowerCase();showEffectHelp(type,icon);}));
 $("stats-content").addEventListener("click",event=>{const icon=event.target.closest("img[data-stat-help]");if(icon){event.stopPropagation();showStatHelp(icon.dataset.statHelp,icon);}});
 $("stats-form").addEventListener("click",event=>{const button=event.target.closest(".stats-edit-help-icon");if(button){event.preventDefault();event.stopPropagation();const icon=button.querySelector("[data-stat-help]");if(icon)showStatHelp(icon.dataset.statHelp,button);}});
 $("stats-form").addEventListener("focusin",event=>{if(event.target.matches(".stats-edit-group input[type=number]"))event.target.select();});
 document.addEventListener("click",event=>{const tip=$("effect-help");if(tip&&!tip.contains(event.target)&&!event.target.closest(".drop")&&!event.target.closest("#stats-content img[data-stat-help]")&&!event.target.closest(".stats-edit-help-icon"))tip.classList.remove("visible");});
 document.querySelectorAll(".effect-column button[data-tier]").forEach(b=>b.addEventListener("click",()=>applyEffect(b.dataset.effect,Number(b.dataset.tier))));
 document.querySelectorAll(".value-effect-column button[data-value]").forEach(b=>b.addEventListener("click",()=>setValueEffect(b.dataset.effect,Number(b.dataset.value))));
$("assign-character").addEventListener("click",async()=>{const candidate=characters.find(c=>c.id===selectedId);if(!candidate){notify("Select a character token on the map first.");return;}try{await setActive(candidate.id);notify(`${candidate.name||"Character"} is now assigned to your Effect Tracker.`);}catch(e){console.error(e);notify(`Could not assign character: ${errorText(e)}`);}});
 $("add-to-initiative").addEventListener("click",()=>{const candidate=characters.find(c=>c.id===selectedId);if(candidate)void addToInitiative(candidate.id);});
 $("toggle-effects").addEventListener("click",()=>{effectsExpanded=!effectsExpanded;render();});
 $("toggle-dice").addEventListener("click",()=>{diceExpanded=!diceExpanded;if(!diceExpanded)macrosExpanded=false;render();});
 $("toggle-capacites").addEventListener("click",()=>{macrosExpanded=!macrosExpanded;render();});
 if(CAPACITY_POPOVER_MODE){
  $("capacity-color-trigger").addEventListener("click",()=>{$("capacity-color-palette").hidden=!$("capacity-color-palette").hidden;});
  $("capacity-die").addEventListener("click",()=>{const current=Number($("capacity-die").dataset.die)||6;const next=current===4?6:current===6?8:4;$("capacity-die").dataset.die=String(next);$("capacity-die").querySelector("img").src="./effects/d"+next+".svg";$("capacity-die").querySelector("img").alt="D"+next;});
  $("capacity-count").addEventListener("click",()=>{const sequence=[1,2,3,4,0],current=Number($("capacity-count").textContent)||0,next=sequence[(sequence.indexOf(current)+1)%sequence.length];$("capacity-count").textContent=String(next);});
  ["capacity-name","capacity-modifier"].forEach(id=>$(id).addEventListener("focus",event=>event.target.select()));
  $("capacity-modifier").addEventListener("input",event=>{$("capacity-modifier-sign").textContent=Number(event.target.value)<0?"−":"+";});
  $("capacity-cancel").addEventListener("click",()=>void closeCapacityEditor());
  $("capacity-form").addEventListener("submit",event=>{event.preventDefault();void saveCapacityEditor();});
 }
 document.querySelectorAll("[data-die]").forEach(button=>button.addEventListener("click",async()=>{
   const dieType=Number(button.dataset.die);
   if(![2,4,6,8,10,12,20,100].includes(dieType))return;
   try{
    const senderName=await OBR.player.getName();
    const senderId=await OBR.player.getId();
    const created=new Date().toISOString();
    const playerMetadata=await OBR.player.getMetadata();
    await OBR.player.setMetadata({
     [NS]:{...(playerMetadata?.[NS]||{}),trackerRollRequest:{created,die:dieType}},
     "com.battle-system.bones/metadata_bonesroll":{
      notation:"d"+(dieType===2?4:dieType),
      created,
      senderName,
      senderId,
      viewers:"ALL"
     }
    });
    notify("d"+dieType+" roll sent to Bones!");
   }catch(error){console.error("Could not send dice roll to Bones:",error);notify("Could not send dice roll to Bones!: "+errorText(error));}
  }));
 document.querySelectorAll("[data-macro]").forEach(button=>button.addEventListener("click",async()=>{
  const slot=Number(button.dataset.macro);
  const config=(personalData?.capacitiesByCharacter?.[activeId]||[])[slot-1];
  if(!activeId||!config){notify("Assign a character and configure this Capacité first.");return;}
  const count=Number(config.count),die=Number(config.die),modifier=Number(config.modifier);
  if(!Number.isInteger(count)||count<0||count>10||![4,6,8].includes(die)||!Number.isInteger(modifier)||modifier< -10||modifier>10){
   notify("This Capacité has invalid settings.");return;
  }
  if(count===0)return;
  const notation=count+"d"+die+(modifier>=0?"+":"")+modifier;
  try{
   const senderName=await OBR.player.getName();
   const senderId=await OBR.player.getId();
   const created=new Date().toISOString();
   const playerMetadata=await OBR.player.getMetadata();
   await OBR.player.setMetadata({
    [NS]:{...(playerMetadata?.[NS]||{}),trackerRollRequest:{created,die,count,modifier,notation,capacitySlot:slot}},
    "com.battle-system.bones/metadata_bonesroll":{
     notation,
     created,
     senderName,
     senderId,
     viewers:"ALL"
    }
   });
   notify("Bones! roll: "+notation);
  }catch(error){
   console.error("Could not send Capacité roll to Bones:",error);
   notify("Could not launch "+notation+": "+errorText(error));
  }
 }));
 document.querySelectorAll("[data-edit-macro]").forEach(button=>button.addEventListener("click",()=>void openCapacityEditor(Number(button.dataset.editMacro))));
 const selectDiagnostics=document.getElementById("select-results-diagnostics");if(selectDiagnostics)selectDiagnostics.addEventListener("click",()=>{const output=document.getElementById("results-diagnostic-log");if(output){output.focus();output.select();}});
 $("edit-stats").addEventListener("click",openStatsEditor);
 $("cancel-stats").addEventListener("click",closeStatsEditor);
 $("stats-modal").addEventListener("click",event=>{if(event.target===$("stats-modal"))event.stopPropagation();});
 $("stats-form").addEventListener("submit",event=>{event.preventDefault();void saveEditedStats();});
 $("stats-content").addEventListener("input",handleStatsBarInput);
 $("stats-content").addEventListener("change",event=>{if(event.target.matches("input[data-stat-check]"))void saveStatsCheckbox(event.target);});
 let statBarDrag=null;
 $("stats-content").addEventListener("pointerdown",event=>{
  const input=event.target.closest("input[data-stat-bar]");if(!input||event.button!==0)return;
  event.preventDefault();
  const rect=input.getBoundingClientRect(),max=Number(input.max),ratio=Math.max(0,Math.min(1,(event.clientX-rect.left)/Math.max(1,rect.width)));
  const startValue=input.dataset.range==="negative"?-max+ratio*max:ratio*max;
  statBarDrag={key:input.dataset.statBar,pointerId:event.pointerId,startX:event.clientX,startValue,max,width:Math.max(1,rect.width)};
  $("stats-content").setPointerCapture?.(event.pointerId);
  const active=$("stats-content").querySelector('[data-stat-bar="'+statBarDrag.key+'"][data-range="'+(startValue<=0?"negative":"positive")+'"]');
  if(active){active.value=String(startValue<=0?max+startValue:startValue);active.dispatchEvent(new Event("input",{bubbles:true}));}
 });
 $("stats-content").addEventListener("pointermove",event=>{
  if(!statBarDrag||event.pointerId!==statBarDrag.pointerId)return;
  const drag=statBarDrag,value=Math.max(-drag.max,Math.min(drag.max,Math.round(drag.startValue+((event.clientX-drag.startX)/drag.width)*drag.max)));
  const range=value<=0?"negative":"positive",active=$("stats-content").querySelector('[data-stat-bar="'+drag.key+'"][data-range="'+range+'"]');
  if(active){const raw=range==="negative"?drag.max+value:value;if(Number(active.value)!==raw){active.value=String(raw);active.dispatchEvent(new Event("input",{bubbles:true}));}}
 });
 const finishStatBarDrag=event=>{
  if(!statBarDrag||event.pointerId!==statBarDrag.pointerId)return;
  const drag=statBarDrag;statBarDrag=null;
  const active=$("stats-content").querySelector('[data-stat-bar="'+drag.key+'"][data-range="'+(Number($(drag.key+"-value").textContent)<=0?"negative":"positive")+'"]');
  if(active)active.dispatchEvent(new Event("change",{bubbles:true}));
  if($("stats-content").hasPointerCapture?.(event.pointerId))$("stats-content").releasePointerCapture(event.pointerId);
 };
 $("stats-content").addEventListener("pointerup",finishStatBarDrag);
 $("stats-content").addEventListener("pointercancel",finishStatBarDrag);
 $("stats-content").addEventListener("change",event=>{if(event.target.matches("input[data-stat-bar]"))void saveCurrentStat(event.target);});

 $("clear-effects").addEventListener("click",()=>void clearEffects());
 $("current-effects").addEventListener("click",event=>{if(!clearMode)return;const tag=event.target.closest("[data-clear-effect]");if(!tag)return;event.preventDefault();event.stopPropagation();void removeCurrentEffect(tag.dataset.clearEffect,tag.dataset.clearId||"");});
 $("hit-effects").addEventListener("click",()=>void hitEffects());
 document.querySelectorAll(".modifier-charge").forEach(button=>button.addEventListener("click",()=>void applyModifier(button.dataset.effect,Number(button.dataset.charges))));
 document.querySelectorAll(".modifier-step").forEach(button=>button.addEventListener("click",()=>{const input=$(button.dataset.target);if(!input)return;const step=Number(input.step)||1,min=Number(input.min),max=Number(input.max),next=Math.max(Number.isFinite(min)?min:-Infinity,Math.min(Number.isFinite(max)?max:Infinity,(Number(input.value)||0)+Number(button.dataset.step)*step));input.value=String(next);input.dispatchEvent(new Event("input",{bubbles:true}));}));
 OBR.scene.items.onChange(()=>{void refresh();});
 OBR.player.onChange(async player=>{const picked=(player?.selection||[]).find(id=>characters.some(c=>c.id===id));if(picked){selectedId=picked;}try{const meta=await OBR.player.getMetadata();personalData=meta?.[NS]||{};render();}catch(error){console.error("Could not refresh personal movement modifiers:",error);if(picked)render();}});
 OBR.scene.onReadyChange(ready=>{if(ready)void refresh();});await refresh();if(RESULTS_POPOVER_MODE)installResultsDiagnostics();if(STATS_POPOVER_MODE&&active())await openStatsEditor();if(CAPACITY_POPOVER_MODE){await openCapacityEditor(CAPACITY_SLOT);}
 if(!STATS_POPOVER_MODE&&!RESULTS_POPOVER_MODE&&!CAPACITY_POPOVER_MODE)await openResultsPopover();
 }catch(e){console.error(e);notify(`Startup error: ${errorText(e)}`);} })();});
window.addEventListener("error",e=>{console.error("Effect Tracker script error:",e.message);});
window.addEventListener("unhandledrejection",e=>{console.error("Effect Tracker connection error:",e.reason);});
