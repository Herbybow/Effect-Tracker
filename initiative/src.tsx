import { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import Stack from "@mui/material/Stack";
import Box from "@mui/material/Box";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Input from "@mui/material/Input";
import IconButton from "@mui/material/IconButton";
import CardHeader from "@mui/material/CardHeader";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import SkipNextRounded from "@mui/icons-material/SkipNextRounded";
import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import OBR, { buildLabel, isImage, Item, Player } from "@owlbear-rodeo/sdk";
import "./style.css";

const INIT="rodeo.owlbear.initiative-tracker/metadata";
const EFFECTS_NS="com.effect-tracker/data";
const DICE_NS="rodeo.owlbear.initiative-tracker/turn-dice";
const TURN_DICE:{type:Exclude<ValueEffectType,"gel">;color:string;textColor:string}[]=[{type:"stunt",color:"#f2c400",textColor:"#241d00"},{type:"root",color:"#a87545",textColor:"#000000"},{type:"blind",color:"#ffffff",textColor:"#222222"},{type:"silent",color:"#f08acb",textColor:"#301027"}];
const DIE_FACES=["⚀","⚁","⚂","⚃","⚄","⚅"];
function rollD6(){const value=new Uint32Array(1);if(globalThis.crypto?.getRandomValues)globalThis.crypto.getRandomValues(value);else value[0]=Math.floor(Math.random()*0xffffffff);return value[0]%6+1;}
type EffectType="bleed"|"poison"|"fire"|"regen"|"mark"|"horror"|"shield"|"toucher"|"critique"|"resistance";
type ValueEffectType="stunt"|"root"|"blind"|"silent"|"gel"|"esquive";
const VALUE_EFFECT_DEFS:{type:ValueEffectType;icon:string;label:string}[]=[{type:"stunt",icon:"Stunt.svg",label:"Stunt"},{type:"root",icon:"Root.svg",label:"Root"},{type:"blind",icon:"Blind.svg",label:"Blind"},{type:"silent",icon:"Silent.svg",label:"Silent"},{type:"gel",icon:"Gel.svg",label:"Gel"},{type:"esquive",icon:"Esquive.svg",label:"Esquive"}];
const EFFECT_DEFS:{type:EffectType;icon:string;label:string}[]=[{type:"bleed",icon:"Bleed.svg",label:"Bleed"},{type:"poison",icon:"Poison.svg",label:"Poison"},{type:"fire",icon:"Fire.svg",label:"Fire"},{type:"regen",icon:"Regen.svg",label:"Regen"},{type:"mark",icon:"Mark.svg",label:"Mark"},{type:"horror",icon:"Horror.svg",label:"Horror"},{type:"shield",icon:"Shield.svg",label:"Shield"},{type:"toucher",icon:"Toucher.svg",label:"Toucher"},{type:"critique",icon:"Critique.svg",label:"Critique"},{type:"resistance",icon:"Résistance.svg",label:"Résistance"}];
type Entry={id:string;count:string;name:string;active:boolean;visible:boolean;imageUrl:string;ownerId:string;movement:number;activeEffects:EffectType[];chargeCounts:Partial<Record<EffectType,number>>;powerByEffect:Partial<Record<EffectType,number>>;valueEffects:Partial<Record<ValueEffectType,number>>;turnDamageByEffect?:Partial<Record<EffectType,number>>;turnDamage?:number};
const valid=(v:any)=>v&&typeof v==="object"&&typeof v.count==="string"&&typeof v.active==="boolean";

function Tracker(){
 const [items,setItems]=useState<Entry[]>([]);
 const [role,setRole]=useState<"GM"|"PLAYER">("PLAYER");
 const [playerColors,setPlayerColors]=useState<Record<string,string>>({});
 useEffect(()=>{OBR.player.getRole().then(setRole);return OBR.player.onChange((p:Player)=>setRole(p.role));},[]);
 useEffect(()=>{const refreshPlayers=async(players:Player[])=>{const [localId,localColor]=await Promise.all([OBR.player.getId(),OBR.player.getColor()]);setPlayerColors({...Object.fromEntries(players.map(p=>[p.id,p.color])),[localId]:localColor});};OBR.party.getPlayers().then(refreshPlayers);const offParty=OBR.party.onChange(refreshPlayers);const offPlayer=OBR.player.onChange(async(player:Player)=>{setPlayerColors(old=>({...old,[player.id]:player.color}));});return ()=>{offParty();offPlayer();};},[]);
 useEffect(()=>{
  let mounted=true;
  const refresh=async(sceneItems:Item[])=>{
   const playerMetadata=await OBR.player.getMetadata();
   const movementByCharacter=playerMetadata?.[EFFECTS_NS]?.movementByCharacter||{};
   const nextItems=sceneItems.filter(isImage).flatMap(item=>{
    const m=item.metadata[INIT]; if(!valid(m))return [];
    const effectData=item.metadata[EFFECTS_NS]?.effects||{};
    const chargeCounts:Partial<Record<EffectType,number>>={},powerByEffect:Partial<Record<EffectType,number>>={};const activeEffects=EFFECT_DEFS.filter(e=>{const raw=effectData[e.type],list=Array.isArray(raw)?raw:(raw&&typeof raw==="object"?[raw]:[]);const charges=list.reduce((sum:number,b:any)=>sum+Math.max(0,Number(b.charges)||0),0);const power=list.reduce((sum:number,b:any)=>sum+(Number.isFinite(Number(b.power))?Number(b.power):(Number(b.damage)||0)),0);if(charges>0)chargeCounts[e.type]=charges;if(charges>0)powerByEffect[e.type]=power;return charges>0;}).map(e=>e.type);
    const saved= m.turnDamageByEffect&&typeof m.turnDamageByEffect==="object"?m.turnDamageByEffect:undefined;
    const valueEffects:Partial<Record<ValueEffectType,number>>={};
    for(const e of VALUE_EFFECT_DEFS){const value=Math.max(0,Math.min(9,Number(effectData[e.type])||0));if(value>0)valueEffects[e.type]=value;}
    const movement=Math.max(0,Number(movementByCharacter[item.id])||0);
    return [{id:item.id,count:m.count,name:item.text.plainText||item.name,active:m.active,visible:item.visible,imageUrl:item.image.url,ownerId:item.createdUserId,movement,activeEffects,chargeCounts,powerByEffect,valueEffects,turnDamageByEffect:saved,turnDamage:typeof m.turnDamage==="number"?m.turnDamage:undefined}];
   });
   if(mounted)setItems(nextItems);
  };
  const refreshScene=()=>{void OBR.scene.items.getItems().then(items=>refresh(items));};
  void OBR.scene.items.getItems().then(items=>refresh(items));
  const offScene=OBR.scene.items.onChange(items=>void refresh(items));
  const offPlayer=OBR.player.onChange(()=>refreshScene());
  return ()=>{mounted=false;offScene();offPlayer();};
 },[]);

 async function nextTurn(){
  const sorted=[...items].sort((a,b)=>parseFloat(b.count)-parseFloat(a.count)); if(!sorted.length)return;
  const previous=sorted.find(i=>i.active), index=sorted.findIndex(i=>i.active), next=sorted[index<0?0:(index+1)%sorted.length];
  const turnDice=TURN_DICE.flatMap(def=>{const value=Math.max(0,Math.min(9,Number(next.valueEffects[def.type])||0));return value>0?[{type:def.type,value,roll:rollD6()}]:[];});
  await OBR.scene.items.updateItems(sorted.map(i=>i.id),sceneItems=>{
   for(const item of sceneItems){
    const initiative=item.metadata[INIT]; if(!valid(initiative))continue;
    initiative.active=item.id===next.id;
    if(item.id===previous?.id&&item.id!==next.id){
     delete initiative.turnDamage;delete initiative.turnDamageByEffect;delete initiative.turnDiceRolls;
     const previousData=item.metadata[EFFECTS_NS],previousEffects={...(previousData?.effects||{})};
     for(const type of ["toucher","critique","resistance"]){
      const raw=previousEffects[type],list=Array.isArray(raw)?raw:(raw&&typeof raw==="object"?[raw]:[]);
      const remaining=list.map((b:any)=>({...b,charges:Math.max(0,(Number(b.charges)||0)-1)})).filter((b:any)=>b.charges>0);
      if(remaining.length)previousEffects[type]=remaining;else delete previousEffects[type];
     }
     if(previousData)item.metadata[EFFECTS_NS]={...previousData,effects:previousEffects};
    }
    if(item.id===next.id)initiative.turnDiceRolls=turnDice.map(d=>({type:d.type,roll:d.roll}));
    if(item.id!==next.id)continue;
    const data=item.metadata[EFFECTS_NS], effects={...(data?.effects||{})};
    const damageByEffect:Partial<Record<EffectType,number>>={};
    const healingByEffect:Partial<Record<EffectType,number>>={};
    for(const effect of EFFECT_DEFS){
     if(["toucher","critique","resistance"].includes(effect.type))continue;
     const raw=effects[effect.type],list=Array.isArray(raw)?raw:(raw&&typeof raw==="object"?[raw]:[]);
     let damage=0;
     const remaining=list.map((b:any)=>{const charges=Math.max(0,Number(b.charges)||0),power=Math.max(0,Number(b.power)||Number(b.damage)||0);if(charges>0)damage+=power;return {...b,charges:Math.max(0,charges-1)};}).filter((b:any)=>b.charges>0);
     if(remaining.length)effects[effect.type]=remaining;else delete effects[effect.type];
     if(damage>0){if(effect.type==="regen")healingByEffect[effect.type]=damage;else damageByEffect[effect.type]=damage;}
    }
    for(const die of turnDice){const current=Math.max(0,Number(effects[die.type])||0);const remaining=Math.max(0,current-die.roll);if(remaining>0)effects[die.type]=remaining;else delete effects[die.type];}
    for(const valueType of ["gel","esquive"]){const power=Math.max(0,Number(effects[valueType])||0);if(power>0){const remaining=Math.max(0,power-1);if(remaining>0)effects[valueType]=remaining;else delete effects[valueType];}}
    const turnEffects={...damageByEffect,...healingByEffect};
    const lifeChange=["bleed","poison","fire"].reduce((sum,type)=>sum-(damageByEffect[type as EffectType]||0),0)+(healingByEffect.regen||0);
    const mentalChange=-(damageByEffect.horror||0);
    if(lifeChange!==0||mentalChange!==0){
     const stats={...(data?.stats||{})};
     if(lifeChange!==0){
      const sourceLifeMax=["base","equipment","conditions","food"].reduce((sum,group)=>sum+Math.max(0,Number(stats.statSources?.[group]?.lifeMax)||0),0);
      const configuredLifeMax=Number(stats.lifeMax);
      const lifeMax=Number.isFinite(configuredLifeMax)&&configuredLifeMax>0?configuredLifeMax:Math.max(1,sourceLifeMax||20);
      const currentLife=Number.isFinite(Number(stats.life))?Number(stats.life):lifeMax;
      stats.life=Math.max(-lifeMax,Math.min(lifeMax,currentLife+lifeChange));
     }
     if(mentalChange!==0){
      const sourceMentalMax=["base","equipment","conditions","food"].reduce((sum,group)=>sum+Math.max(0,Number(stats.statSources?.[group]?.mentalMax)||0),0);
      const configuredMentalMax=Number(stats.mentalMax);
      const mentalMax=Number.isFinite(configuredMentalMax)&&configuredMentalMax>0?configuredMentalMax:Math.max(1,sourceMentalMax||20);
      const currentMental=Number.isFinite(Number(stats.mental))?Number(stats.mental):mentalMax;
      stats.mental=Math.max(-mentalMax,Math.min(mentalMax,currentMental+mentalChange));
     }
     item.metadata[EFFECTS_NS]={...(data||{}),effects,stats};
    }else if(data?.effects){
     item.metadata[EFFECTS_NS]={...data,effects};
    }
    if(Object.keys(turnEffects).length){initiative.turnDamageByEffect=turnEffects;initiative.turnDamage=lifeChange;}else{delete initiative.turnDamageByEffect;delete initiative.turnDamage;}
   }
  });
 }
 function changeCount(id:string,value:string){setItems(old=>old.map(i=>i.id===id?{...i,count:value}:i));OBR.scene.items.updateItems([id],sceneItems=>sceneItems.forEach(item=>{const m=item.metadata[INIT];if(valid(m))m.count=value;}));}
 const visualItems=items.filter(item=>item.visible||role==="GM").sort((a,b)=>parseFloat(b.count)-parseFloat(a.count));
 const activeIndex=visualItems.findIndex(item=>item.active);
 const rotatedItems=activeIndex>0?[...visualItems.slice(activeIndex),...visualItems.slice(0,activeIndex)]:visualItems;
 return <Stack className="initiative-bar" height="100%" width="100%">
  <Box className="initiative-bar-header">
   <Box sx={{display:"flex",alignItems:"center",gap:1}}>
    <IconButton aria-label="Next turn" title="Next turn" onClick={nextTurn} disabled={!items.length} sx={{color:"#fff",width:48,height:48,"& .MuiSvgIcon-root":{fontSize:38},backgroundColor:"rgba(255,255,255,.10)",borderRadius:2,"&:hover":{backgroundColor:"rgba(255,255,255,.2)"}}}><SkipNextRounded/></IconButton>
    <Typography sx={{fontSize:"1rem",fontWeight:800,color:"#fff"}}>Initiative</Typography>
   </Box>
  </Box>
  <Divider/>
  {!items.length&&<Typography variant="caption" sx={{px:2,py:2,color:"rgba(255,255,255,.7)"}}>Select a character on the map and use “Add to Initiative” in Effect Tracker.</Typography>}
  <Box className="initiative-entries">
   {rotatedItems.filter(item=>item.active).map(item=><button key={item.id} type="button" className="initiative-active-portrait" aria-label={`Center camera on ${item.name}`} title={`Center camera on ${item.name}`} onClick={async()=>{await OBR.player.select([item.id],true);await OBR.tool.activateMode("com.effect-tracker/movement-tool","com.effect-tracker/movement-mode");const bounds=await OBR.scene.items.getItemBounds([item.id]);const center=await OBR.viewport.transformPoint(bounds.center);const w=await OBR.viewport.getWidth(),h=await OBR.viewport.getHeight();const rel=await OBR.viewport.inverseTransformPoint({x:center.x-w/2,y:center.y-h/2});const scale=await OBR.viewport.getScale();await OBR.viewport.animateTo({scale,position:{x:-rel.x*scale,y:-rel.y*scale}});}}><img src={item.imageUrl} alt={item.name}/></button>)}
   {rotatedItems.map(item=><Box key={item.id} className={`initiative-entry ${item.active?"is-active":""}`} style={item.active&&playerColors[item.ownerId]?{"--initiative-player-color":playerColors[item.ownerId]} as React.CSSProperties:undefined} onDoubleClick={async()=>{await OBR.player.select([item.id]);const bounds=await OBR.scene.items.getItemBounds([item.id]);const center=await OBR.viewport.transformPoint(bounds.center);const w=await OBR.viewport.getWidth(),h=await OBR.viewport.getHeight();const rel=await OBR.viewport.inverseTransformPoint({x:center.x-w/2,y:center.y-h/2});const scale=await OBR.viewport.getScale();await OBR.viewport.animateTo({scale,position:{x:-rel.x*scale,y:-rel.y*scale}});}}>
    <Box className="initiative-entry-heading">
     {!item.visible&&role==="GM"&&<VisibilityOffRounded fontSize="small" sx={{opacity:.55}}/>}
     <Typography component="span" sx={{fontWeight:700,fontSize:".88rem",lineHeight:1.2,overflowWrap:"anywhere",minWidth:0,flex:1}}>{item.name}</Typography>
     <Input disableUnderline className="initiative-score" value={item.count} onChange={e=>changeCount(item.id,e.target.value)} inputProps={{"aria-label":`Initiative for ${item.name}`,sx:{textAlign:"right",padding:"2px 0"}}}/>
    </Box>
    <Box className="initiative-effect-line initiative-fixed-row">
     {EFFECT_DEFS.filter(e=>["bleed","poison","fire","regen"].includes(e.type)).map(e=>{const shown=item.activeEffects.includes(e.type)||!!item.turnDamageByEffect?.[e.type];return <Box key={e.type} className="initiative-effect-cell initiative-fixed-cell" sx={{visibility:shown?"visible":"hidden"}}><img className={`initiative-effect-icon initiative-${e.type}`} src={`https://herbybow.github.io/Effect-Tracker/effects/${e.icon}`} alt={e.label}/><Typography component="span" className={`initiative-damage initiative-${e.type}`}>{item.turnDamageByEffect?.[e.type]?(e.type==="regen"?"+":"−")+item.turnDamageByEffect[e.type]:""}</Typography></Box>})}
     <Box className="initiative-total">{item.active&&item.turnDamageByEffect&&<Typography component="span" className={`initiative-turn-total ${(item.turnDamage||0)<0?"turn-total-negative":(item.turnDamage||0)>0?"turn-total-positive":"turn-total-zero"}`}>{(item.turnDamage||0)>0?"+":""}{item.turnDamage||0}</Typography>}</Box>
    </Box>
    <Box className="initiative-effect-line initiative-fixed-row">
     {VALUE_EFFECT_DEFS.filter(e=>["stunt","root","blind","silent"].includes(e.type)).map(e=>{const shown=!!item.valueEffects[e.type];return <Box key={e.type} className="initiative-effect-cell initiative-fixed-cell" sx={{visibility:shown?"visible":"hidden"}}><img className={`initiative-effect-icon initiative-${e.type}`} src={`https://herbybow.github.io/Effect-Tracker/effects/${e.icon}`} alt={e.label}/><Typography component="span" className={`initiative-value initiative-${e.type}`}>{shown&&item.active?item.valueEffects[e.type]:""}</Typography></Box>})}
    </Box>
    <Box className="initiative-effect-line initiative-fixed-row">
     {[...VALUE_EFFECT_DEFS.filter(e=>e.type==="gel"),...EFFECT_DEFS.filter(e=>["mark","horror","shield"].includes(e.type))].map(e=>{const shown=e.type==="gel"?!!item.valueEffects.gel:item.activeEffects.includes(e.type);return <Box key={e.type} className="initiative-effect-cell initiative-fixed-cell" sx={{visibility:shown?"visible":"hidden"}}><img className={`initiative-effect-icon initiative-${e.type}`} src={`https://herbybow.github.io/Effect-Tracker/effects/${e.icon}`} alt={e.label}/>{e.type==="horror"?(item.active&&!!item.turnDamageByEffect?.[e.type]?<Typography component="span" className={`initiative-damage initiative-${e.type}`}>−{item.turnDamageByEffect[e.type]}</Typography>:<Typography component="span" className="initiative-value"> </Typography>):<Typography component="span" className={`initiative-value initiative-${e.type}`}>{e.type==="gel"?item.valueEffects.gel:(item.chargeCounts[e.type as EffectType]||0)}</Typography>}</Box>})}
    </Box>
    <Box className="initiative-effect-line initiative-fixed-row">
     {EFFECT_DEFS.filter(e=>["toucher","critique","resistance"].includes(e.type)).concat(VALUE_EFFECT_DEFS.filter(e=>e.type==="esquive")).map(e => {const value = e.type==="esquive" ? item.valueEffects.esquive : item.powerByEffect[e.type as EffectType]; const shown = !!value; return (<Box key={e.type} className="initiative-effect-cell initiative-fixed-cell" sx={{visibility:shown?"visible":"hidden"}}><img className={`initiative-effect-icon initiative-${e.type}`} src={`https://herbybow.github.io/Effect-Tracker/effects/${e.icon}`} alt={e.label}/><Typography component="span" className={`initiative-value initiative-${e.type}`}>{shown ? value : ""}</Typography></Box>);})}
     {item.active&&<Box className="initiative-total initiative-movement" aria-label={`Movement: ${item.movement} hexes crossed`}>
      {item.movement===0
       ? <Typography component="span" className="initiative-movement-count movement-zero">0</Typography>
       : <><img src={item.movement>=8?"https://herbybow.github.io/Effect-Tracker/effects/Moove%20stop.svg":"https://herbybow.github.io/Effect-Tracker/effects/Moove.svg"} alt="" /><Typography component="span" className={`initiative-movement-count ${item.movement>=8?"movement-eight":item.movement===7?"movement-seven":item.movement===6?"movement-six":item.movement===5?"movement-five":item.movement===4?"movement-four":"movement-normal"}`}>{item.movement}</Typography></>}
     </Box>}
    </Box>
   </Box>)}
  </Box>
 </Stack>;
}
function App(){const [ready,setReady]=useState(false);useEffect(()=>{OBR.scene.isReady().then(setReady);return OBR.scene.onReadyChange(setReady);},[]);return ready?<Tracker/>:<Typography sx={{p:2}}>Open a scene to use the initiative tracker</Typography>;}
OBR.onReady(()=>ReactDOM.createRoot(document.getElementById("root")!).render(<App/>));

