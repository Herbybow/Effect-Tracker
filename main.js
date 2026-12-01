import OBR, { buildImage, buildLabel } from "@owlbear-rodeo/sdk";
const NS="com.effect-tracker/data";
const INIT_NS="rodeo.owlbear.initiative-tracker/metadata";
const EFFECT_TYPES={bleed:{label:"Bleed",icon:"Bleed.svg",color:"blood"},poison:{label:"Poison",icon:"Poison.svg",color:"poison"},fire:{label:"Fire",icon:"Fire.svg",color:"fire"},regen:{label:"Regen",icon:"Regen.svg",color:"regen"},mark:{label:"Mark",icon:"Mark.svg",color:"mark"},horror:{label:"Horror",icon:"Horror.svg",color:"horror"},shield:{label:"Shield",icon:"Shield.svg",color:"shield"},toucher:{label:"Toucher",icon:"Toucher.svg",color:"toucher"},critique:{label:"Critique",icon:"Critique.svg",color:"critique"},resistance:{label:"Résistance",icon:"Résistance.svg",color:"resistance"}};
const VALUE_EFFECTS={stunt:{label:"Stunt",icon:"Stunt.svg",color:"stunt"},root:{label:"Root",icon:"Root.svg",color:"root"},blind:{label:"Blind",icon:"Blind.svg",color:"blind"},silent:{label:"Silent",icon:"Silent.svg",color:"silent"},gel:{label:"Gel",icon:"Gel.svg",color:"gel"},esquive:{label:"Esquive",icon:"Esquive.svg",color:"esquive"}};
let characters=[], activeId=null, selectedId=null, busy=false, queued=false, personalData={}, effectsExpanded=false;
const $=id=>document.getElementById(id);
const isCharacter=item=>item?.layer==="CHARACTER"&&item?.type==="IMAGE";
function errorText(error){if(error?.message)return error.message;if(typeof error==="string")return error;try{return JSON.stringify(error);}catch{return String(error);}}
function notify(message){const t=$("toast");if(!t)return;t.textContent=message;t.classList.add("show");window.setTimeout(()=>t.classList.remove("show"),2800);}
function effectsOf(item){
 const effects=item?.metadata?.[NS]?.effects||{};
 return Object.entries(EFFECT_TYPES).flatMap(([type,config])=>{
  const raw=effects[type];const list=Array.isArray(raw)?raw:(raw&&typeof raw==="object"?[raw]:[]);
  return list.filter(b=>Number(b.charges)>0).map(b=>({id:b.id||"legacy",power:Number.isFinite(Number(b.power))?Number(b.power):(Number(b.damage)||1),charges:Math.max(0,Number(b.charges)||0),type,...config}));
 });
}
function valueEffectsOf(item){const data=item?.metadata?.[NS]?.effects||{};return Object.entries(VALUE_EFFECTS).map(([type,config])=>({type,...config,value:Math.max(0,Math.min(9,Number(data[type])||0))}));}
function active(){return characters.find(x=>x.id===activeId)||null;}
function viewed(){return characters.find(x=>x.id===selectedId)||active();}
function render(){
 const item=viewed(), full=!!item&&item.id===activeId;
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
 current.className=hasCurrent?"current-list":"empty";
 if(!item)current.textContent="Select and Assign a Character";
 else if(!hasCurrent)current.textContent="No Effect";
 else {
  const chargeTag=effect=>{const tag=document.createElement("span");tag.className=`effect-tag effect-${effect.type}`;tag.style.minHeight=`${26+(Math.max(1,Number(effect.charges)||1)-1)*12}px`;const amount=document.createElement("span");amount.textContent=`${effect.charges}×${effect.power}`;const icon=document.createElement("img");icon.className="current-effect-icon";icon.src=`./effects/${effect.icon}`;icon.alt="";tag.append(amount,icon);return tag;};
  const valueTag=effect=>{const tag=document.createElement("span");tag.className=`value-effect-tag value-${effect.type}`;const icon=document.createElement("img");icon.src=`./effects/${effect.icon}`;icon.alt=effect.label;const value=document.createElement("strong");value.textContent=String(effect.value);tag.append(icon,value);return tag;};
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
 $("bleed-controls").hidden=false;
 $("third-effect-controls").hidden=false;
 $("modifier-board").hidden=false;
 if(item){const values=valueEffectsOf(item);document.querySelectorAll(".value-effect-column").forEach(column=>{const effect=values.find(e=>e.type===column.dataset.effect);column.querySelectorAll("button[data-value]").forEach(button=>button.classList.toggle("active",!!effect&&effect.value>0&&Number(button.dataset.value)===effect.value));});}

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
 toucher:{title:"Toucher",description:"Bonus ou malus temporaire au Toucher. Les charges disparaissent à la fin du tour.",color:"#3399CC"},
 critique:{title:"Critique",description:"Bonus ou malus temporaire au Critique. Les charges disparaissent à la fin du tour.",color:"#CCCC99"},
 resistance:{title:"Résistance",description:"Bonus ou malus temporaire à la Résistance. Les charges disparaissent à la fin du tour.",color:"#CC6666"},
 esquive:{title:"Esquive",description:"Modifie temporairement la valeur d'Esquive.",color:"#669966"}
};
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
  const incoming=(Array.isArray(old)?old:[old]).filter(b=>Number(b.charges)>0).map(b=>({...b,id:b.id||crypto.randomUUID()}));
  if(!incoming.length)continue;
  await OBR.scene.items.updateItems([id],items=>{for(const item of items){const data=JSON.parse(JSON.stringify(item.metadata?.[NS]||{}));data.effects??={};const existing=data.effects.bleed,list=Array.isArray(existing)?existing:(existing?[existing]:[]),seen=new Set(list.map(b=>b.id).filter(Boolean));for(const b of incoming)if(!seen.has(b.id))list.push(b);data.effects.bleed=list;item.metadata={...item.metadata,[NS]:data};}});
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
async function refresh(){if(busy){queued=true;return;}busy=true;try{characters=await OBR.scene.items.getItems(isCharacter);const meta=await OBR.player.getMetadata();personalData=meta?.[NS]||{};await migratePersonalEffects();const preferred=personalData.activeCharacterId;activeId=characters.some(i=>i.id===preferred)?preferred:null;if(activeId){const assigned=characters.find(i=>i.id===activeId);if(assigned){await ensureEffectSlots(assigned);await syncLocalEffectIcons(assigned);await syncLocalTurnDice(assigned);}}else{await syncLocalEffectIcons(null);await syncLocalTurnDice(null);}if(!selectedId||!characters.some(i=>i.id===selectedId))selectedId=((await OBR.player.getSelection())||[]).find(id=>characters.some(i=>i.id===id))||null;render();}catch(e){console.error(e);notify(`Could not load characters: ${errorText(e)}`);}finally{busy=false;if(queued){queued=false;void refresh();}}}
async function update(id,mutate){await OBR.scene.items.updateItems([id],items=>{for(const item of items){const d=JSON.parse(JSON.stringify(item.metadata?.[NS]||{}));d.effects??={};mutate(d);item.metadata={...item.metadata,[NS]:d};}});}
async function setActive(id){const meta=await OBR.player.getMetadata(),data=JSON.parse(JSON.stringify(meta?.[NS]||{}));data.activeCharacterId=id;delete data.effectsByCharacter;await OBR.player.setMetadata({[NS]:data});personalData=data;activeId=id;selectedId=id;const assigned=characters.find(i=>i.id===id);if(assigned)await ensureEffectSlots(assigned);await syncLocalEffectIcons(assigned);await syncLocalTurnDice(assigned);render();}
async function addToInitiative(id){
 const item=characters.find(c=>c.id===id);if(!item){notify("Select a character token on the map first.");return;}
 try{await OBR.scene.items.updateItems([id],items=>{for(const sceneItem of items){if(sceneItem.metadata?.[INIT_NS]===undefined){sceneItem.metadata={...sceneItem.metadata,[INIT_NS]:{count:"0",active:false}};}}});notify(`${item.name||"Character"} added to Initiative.`);await refresh();}
 catch(e){console.error(e);notify(`Could not add to Initiative: ${errorText(e)}`);}
}
async function clearEffects(){const item=active();if(!item){notify("Assign a character first.");return;}try{let changed=false;await update(item.id,d=>{d.effects??={};for(const type of ["bleed","poison","fire","regen","horror"]){const raw=d.effects[type],list=Array.isArray(raw)?raw:(raw&&typeof raw==="object"?[raw]:[]);const remaining=list.map(b=>{const charges=Math.max(0,Number(b.charges)||0);if(charges>0)changed=true;return {...b,charges:Math.max(0,charges-1)};}).filter(b=>b.charges>0);if(remaining.length)d.effects[type]=remaining;else delete d.effects[type];}const gel=Math.max(0,Number(d.effects.gel)||0);if(gel>0){d.effects.gel=gel-1;changed=true;}});if(!changed){notify("No active effect charges to clear.");return;}notify("Consumed one charge from each active effect. No damage was dealt.");await refresh();}catch(e){console.error(e);notify(`Could not clear effects: ${errorText(e)}`);}}
async function setValueEffect(type,value){const item=active(),config=VALUE_EFFECTS[type];if(!item||!config)return;try{await update(item.id,d=>{d.effects[type]=value;});document.querySelectorAll(`.value-effect-column[data-effect="${type}"] button`).forEach(button=>button.classList.toggle("active",Number(button.dataset.value)===value&&value!==0));await refresh();}catch(e){console.error(e);notify(`Could not update ${config.label}: ${errorText(e)}`);}}
async function applyModifier(type,charges){
 const input=$("modifier-"+type),raw=String(input?.value??"").trim(),value=Number(raw),item=active(),config=EFFECT_TYPES[type];
 if(!item){notify("Assign a character first.");return;}
 if(raw===""||!Number.isInteger(value)||value< -100||value>100){notify("Enter a whole number between -100 and 100 first.");return;}
 try{await update(item.id,d=>{d.effects??={};const list=Array.isArray(d.effects[type])?d.effects[type]:(d.effects[type]?[d.effects[type]]:[]);list.push({id:crypto.randomUUID(),power:value,charges,appliedAt:new Date().toISOString(),schemaVersion:2});d.effects[type]=list.filter(b=>Number(b.charges)>0);});if(input)input.value="";await refresh();}
 catch(e){console.error(e);notify("Could not apply "+config.label+": "+errorText(e));}
}
async function hitEffects(){const item=active();if(!item){notify("Assign a character first.");return;}try{let changed=false;await update(item.id,d=>{d.effects??={};for(const type of ["stunt","gel","esquive"]){const value=Math.max(0,Number(d.effects[type])||0);if(value>0){d.effects[type]=Math.max(0,value-1);changed=true;}}for(const type of ["mark","shield"]){const raw=d.effects[type],list=Array.isArray(raw)?raw:(raw&&typeof raw==="object"?[raw]:[]);const remaining=list.map(b=>{const charges=Math.max(0,Number(b.charges)||0);if(charges>0)changed=true;return {...b,charges:Math.max(0,charges-1)};}).filter(b=>b.charges>0);if(remaining.length)d.effects[type]=remaining;else delete d.effects[type];}});if(!changed){notify("No Stunt, Gel, Mark or Shield to reduce.");return;}notify("Hit applied: Stunt/Gel power and Mark/Shield charges reduced by 1.");await refresh();}catch(e){console.error(e);notify(`Could not apply Hit: ${errorText(e)}`);}}
async function applyEffect(type,power){const item=active(),config=EFFECT_TYPES[type];if(!item||!config){notify("Assign a character first.");return;}try{await update(item.id,d=>{const v=d.effects[type],list=Array.isArray(v)?v:(v&&typeof v==="object"?[v]:[]);list.push({id:crypto.randomUUID(),power,charges:3,appliedAt:new Date().toISOString(),schemaVersion:2});d.effects[type]=list.filter(b=>b.charges>0);});await refresh();}catch(e){console.error(e);notify(`Could not apply ${config.label}: ${errorText(e)}`);}}
OBR.onReady(()=>{void(async()=>{try{
 await OBR.action.setHeight(1300);await OBR.action.setWidth(325);
 const initiativePopoverId="com.effect-tracker/initiative-bar";
 $("open-initiative").addEventListener("click",async()=>{
  try{
   const [position,width,height,scale]=await Promise.all([OBR.viewport.getPosition(),OBR.viewport.getWidth(),OBR.viewport.getHeight(),OBR.viewport.getScale()]);
   const center=await OBR.viewport.transformPoint(position);
   await OBR.popover.open({id:initiativePopoverId,url:"https://herbybow.github.io/Effect-Tracker/initiative/",width:Math.max(900,Math.min(1600,width*scale-24)),height:210,anchorReference:"POSITION",anchorPosition:{left:center.x,top:center.y+(height*scale)/2-8},anchorOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},transformOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},disableClickAway:true,marginThreshold:8});
  }catch(error){console.error(error);notify("Could not open Initiative: "+errorText(error));}
 });
 OBR.contextMenu.create({id:"rodeo.owlbear.initiative-tracker/menu/toggle",icons:[
  {icon:"https://herbybow.github.io/Effect-Tracker/Effects.svg",label:"Add to Initiative",filter:{every:[{key:"layer",value:"CHARACTER",coordinator:"||"},{key:"layer",value:"MOUNT"},{key:"type",value:"IMAGE"},{key:["metadata",INIT_NS],value:undefined}],permissions:["UPDATE"]}},
  {icon:"https://herbybow.github.io/Effect-Tracker/Effects.svg",label:"Remove from Initiative",filter:{every:[{key:"layer",value:"CHARACTER",coordinator:"||"},{key:"layer",value:"MOUNT"},{key:"type",value:"IMAGE"}],permissions:["UPDATE"]}}
 ],onClick(context){OBR.scene.items.updateItems(context.items,sceneItems=>{const add=sceneItems.every(item=>item.metadata[INIT_NS]===undefined);sceneItems.forEach((item,index)=>{if(add)item.metadata={...item.metadata,[INIT_NS]:{count:String(index),active:false}};else{const metadata={...item.metadata};delete metadata[INIT_NS];item.metadata=metadata;}});});}});
 document.querySelectorAll(".drop[alt]").forEach(icon=>icon.addEventListener("click",event=>{event.stopPropagation();const type=icon.alt.toLowerCase();showEffectHelp(type,icon);}));
 document.addEventListener("click",event=>{const tip=$("effect-help");if(tip&&!tip.contains(event.target)&&!event.target.closest(".drop"))tip.classList.remove("visible");});
 document.querySelectorAll(".effect-column button[data-tier]").forEach(b=>b.addEventListener("click",()=>applyEffect(b.dataset.effect,Number(b.dataset.tier))));
 document.querySelectorAll(".value-effect-column button[data-value]").forEach(b=>b.addEventListener("click",()=>setValueEffect(b.dataset.effect,Number(b.dataset.value))));
$("assign-character").addEventListener("click",async()=>{const candidate=characters.find(c=>c.id===selectedId);if(!candidate){notify("Select a character token on the map first.");return;}try{await setActive(candidate.id);notify(`${candidate.name||"Character"} is now assigned to your Effect Tracker.`);}catch(e){console.error(e);notify(`Could not assign character: ${errorText(e)}`);}});
 $("add-to-initiative").addEventListener("click",()=>{const candidate=characters.find(c=>c.id===selectedId);if(candidate)void addToInitiative(candidate.id);});
 $("toggle-effects").addEventListener("click",()=>{effectsExpanded=!effectsExpanded;render();});
 $("clear-effects").addEventListener("click",()=>void clearEffects());
 $("hit-effects").addEventListener("click",()=>void hitEffects());
 document.querySelectorAll(".modifier-charge").forEach(button=>button.addEventListener("click",()=>void applyModifier(button.dataset.effect,Number(button.dataset.charges))));
 OBR.scene.items.onChange(()=>{void refresh();});
 OBR.player.onChange(player=>{const picked=(player?.selection||[]).find(id=>characters.some(c=>c.id===id));if(picked){selectedId=picked;render();}});
 OBR.scene.onReadyChange(ready=>{if(ready)void refresh();});await refresh();
 }catch(e){console.error(e);notify(`Startup error: ${errorText(e)}`);} })();});
window.addEventListener("error",e=>{console.error("Effect Tracker script error:",e.message);});
window.addEventListener("unhandledrejection",e=>{console.error("Effect Tracker connection error:",e.reason);});
