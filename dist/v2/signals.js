import {intelligence} from "./recon.js";
import {cityByKey,cityNameV2,hashStr,isHostileV2} from "./constants.js";
import {report} from "./national-council.js";

export function sighting(s,viewer,c){
  if(s.council?.realm)return c.report||intelligence(s,viewer,c);
  const d=s.council?.dynasty;
  if(!d||viewer===c.owner||viewer===s.player&&(d.scouts[c.key]>=s.turn||
    s.spies?.some(x=>x.cityKey===c.key&&x.infiltration>=30)))return {number:c.troops,exact:true};
  const estimate=Math.max(250,Math.round(c.troops/500)*500);
  const error=Math.abs(hashStr(viewer+c.key+Math.floor(s.turn/3)))%3-1;
  const decoy=(c.decoyUntil??-1)>=s.turn&&c.decoyOwner===c.owner;
  return {number:Math.max(150,estimate+error*150+(decoy?850:0)),exact:false};
}
export function scout(world,s,key,decoy=false){
  const n=structuredClone(s),c=n.cities[key],f=n.factions[n.player],d=n.council.dynasty;
  const cost=decoy?18:10;
  if(!d||!c||n.outcome!=="ongoing"||f.treasury<cost)throw Error("国库不足或目标失效。");
  if(decoy){
    if(c.owner!==n.player||n.sieges[key]||c.decoyUntil>=n.turn)throw Error("须选择未受围且尚未布设疑兵的己城。");
    c.decoyUntil=n.turn+8;c.decoyOwner=n.player;
  }else{
    if(c.owner===n.player||d.scouts[key]>=n.turn||!cityByKey(world,key).links.some(k=>n.cities[k].owner===n.player))throw Error("须选择尚未探明的接壤敌城。");
    d.scouts[key]=n.turn+5;
  }
  f.treasury-=cost;
  report(n,null,"scout",key,cityNameV2(world,key)+(decoy?"设疑兵九旬，影响敌方兵力判断。":"斥候已回报，六旬内军议采用实数。"));
  return n;
}
export function theatreScore(world,s,faction,c){
  if(!s.council?.dynasty)return 0;
  const rear=cityByKey(world,c.key).links.map(k=>s.cities[k]);
  const allies=rear.filter(t=>t.owner===c.owner&&!s.sieges[t.key]);
  const relief=allies.reduce((sum,t)=>sum+Math.max(0,sighting(s,faction,t).number-1350),0);
  const exposed=s.armies.filter(a=>a.faction===c.owner&&a.stance==="attack"&&a.targetCity!==c.key).length;
  const axis=rear.filter(t=>t.owner===faction).length;
  const crossing=s.armies.some(a=>a.faction===c.owner&&a.route?.includes(c.key)&&a.targetCity!==c.key);
  return 550*axis+Math.min(2,exposed)*440+(crossing?1100:0)-Math.min(2450,relief*.5)+(!allies.length?850:0);
}
export function enemyRuses(world,s,events){
  if(!s.council?.dynasty||s.turn%9)return;
  for(const [fk,plan] of Object.entries(s.council.plans||{})){
    const f=s.factions[fk],c=s.cities[plan.base];
    if(!f||!c||c.owner!==fk||f.treasury<100||c.decoyUntil>=s.turn||s.sieges[c.key]||!["recover","muster"].includes(plan.kind))continue;
    if(!cityByKey(world,c.key).links.some(k=>isHostileV2(s,fk,s.cities[k].owner)&&sighting(s,fk,s.cities[k]).number>c.troops*1.2))continue;
    f.treasury-=18;c.decoyOwner=fk;c.decoyUntil=s.turn+8;
    if(s.council.dynasty.scouts[c.key]>=s.turn)report(s,events,"scout",c.key,cityNameV2(world,c.key)+"多树旌旗，斥候识破疑兵。");
  }
}

export function countReport(s,c){
  const info=sighting(s,s.player,c);
  if(info.at===null)return "未探明";
  return (info.exact?"":"约 ")+info.number.toLocaleString();
}
