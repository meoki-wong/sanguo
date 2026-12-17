import {activeTreaty,clamp,cityByKey,isHostileV2} from "./constants.js";

// Promise and delivery are different. Only a funded, live undertaking can
// divert reserves from the normal monthly muster. Never count a pre-war column.
export function owedCampaign(s,side) {
  for(const pact of s.council?.realm?.leagues??[]){
    const lead=pact.roles.find(x=>x.side===side&&x.task==="lead"&&!x.done);
    if(!lead||pact.until<=s.turn||!activeTreaty(s,...pact.sides)||
      !pact.roles.some(x=>x.task==="grain"&&x.done)||!isHostileV2(s,side,pact.enemy))continue;
    if(s.armies.some(a=>a.faction===side&&a.troops>=400&&!a.supplyCut&&
        ["attack","besiege","engaged"].includes(a.stance)&&!lead.existing?.includes(a.id)&&s.cities[a.targetCity]?.owner===pact.enemy))continue;
    return pact;
  }
}

// Population, mobilization and war damage are stocks. Good officials improve the
// sustainable level of order instead of giving an uncapped monthly bonus.
export function provinceOutlook(state,c,service=0) {
  const f=state.factions[c.owner];
  const abroad=state.armies.filter(a=>a.faction===c.owner&&a.from===c.key&&a.stance!=="retreat")
    .reduce((sum,a)=>sum+a.troops,0);
  const losses=Math.round((c.lostLabor||0)*100/Math.max(500,c.manpowerMax||2400));
  const active=c.recruitment?3:0;
  const rows={
    乡里:72, 教化:Math.min(11,(c.buildings?.academy||0)*2+Math.round(Math.max(0,service)*.65)),
    仓储:(c.foodReserve??50)>=70?5:(c.foodReserve??50)<25?-9:0,
    赋役:(f.taxLevel==="high"?-10:f.taxLevel==="low"?5:0)+(f.law==="relief"?6:f.law==="transport"?-4:0),
    征发:-Math.min(26,Math.ceil(losses*.38)+active+Math.floor(abroad/850)),
    兵灾:-Math.floor((c.devastation||0)/4)-Math.floor((f.fatigue||0)/6)-(state.sieges[c.key]?18:0),
    民生:!f.grain?-14:(c.reliefUntil>=state.turn?5:0)
  };
  const target=clamp(Object.values(rows).reduce((a,v)=>a+v,0),10,100);
  return {rows,target,losses};
}
export function settleLocalOrder(s,c,service){
  const {target}=provinceOutlook(s,c,service);
  const delta=target-c.publicOrder;
  c.publicOrder=clamp(c.publicOrder+Math.sign(delta)*Math.min(10,Math.ceil(Math.abs(delta)/4)),0,100);
}
export function changeLimit(s,lock){
  if(!s.council?.realm||!s.council.policy||s.outcome!=="ongoing"||s.council.mode==="direct")throw Error("当前没有委任额度。");
  const n=structuredClone(s),d=n.council;
  d.dynasty.managed=!lock;
  if(lock) d.realm.caps={...d.policy};
  else delete d.realm.caps;
  return n;
}
export function respectLimits(s){
  const d=s.council,caps=d?.realm?.caps;
  if(!caps)return;
  for(const k of ["coins","grain","civil","recruits","columns"])d.policy[k]=Math.min(d.policy[k],caps[k]);
  for(const k of ["retainCoins","retainGrain"])d.policy[k]=Math.max(d.policy[k],caps[k]);
  d.dynasty.managed=false;
}
export function guardPledge(s,c){
  const role=s.council?.realm?.leagues.flatMap(x=>x.roles)
    .find(x=>x.task==="cover"&&x.side===c.owner&&x.base===c.key&&!x.done);
  return role?.pledged||0;
}
export function preparePledge(s,role,enemy){
  if(role.task==="grain")return;
  role.baseline=s.cities[role.base]?.troops||0;
  if(role.task==="cover")role.pledged=Math.max(1400,Math.min(2000,role.baseline));
  role.existing=s.armies.filter(a=>a.faction===role.side&&s.cities[a.targetCity]?.owner===enemy).map(a=>a.id);
}
export function militaryProof(world,s,deal,role) {
  const k=role.side, c=s.cities[role.base];
  if(role.task==="cover"){
    const intact=c.owner===k&&!s.sieges[role.base]&&c.troops>=(role.pledged||1400)
      &&cityByKey(world,c.key).links.some(key=>s.cities[key].owner===deal.enemy);
    if(role.last===s.turn)return false;
    role.streak=intact?(role.last===s.turn-1?(role.streak||0)+1:1):0;
    role.last=s.turn;
    if(role.streak<3)return false;
    role.proof={city:c.key,turn:s.turn,men:role.pledged||1400,kind:"hold"};
    return true;
  }
  const army=s.armies.find(a=>a.faction===k&&a.troops>=400&&s.cities[a.targetCity]?.owner===deal.enemy
    &&["attack","besiege","engaged"].includes(a.stance)&&!role.existing?.includes(a.id)&&!a.supplyCut);
  if(!army)return false;
  const contacted=army.stance==="engaged"||army.stance==="besiege";
  if(!contacted&&role.column!==army.id){role.column=army.id;role.last=s.turn;return false;}
  if(!contacted&&role.last!==s.turn-1){role.last=s.turn;return false;}
  role.proof={kind:contacted?"battle":"march",army:army.id,city:army.targetCity,men:army.troops,turn:s.turn};
  return true;
}

// Compare a secondary front against the cost of holding two separate supply lines.
export function diversion(s,side,primary,options,available){
  if(!s.council?.realm||available<2||!primary)return;
  const f=s.factions[side],plan=s.council.plans?.[side];
  if(!plan||plan.standDown||f.fatigue>25||f.treasury<115)return;
  const fronts=options.filter(o=>o.from.key!==primary.from.key&&o.off.key!==primary.off.key&&o.to.key!==primary.to.key
    && o.from.publicOrder>=70 && o.from.training>=65 && o.score>.88
    && f.grain>=primary.forecast.grainCost+o.forecast.grainCost+primary.reserve+o.reserve+65
    && (primary.to.owner===o.to.owner||plan.enemy===o.to.owner));
  return fronts.sort((a,b)=>b.score-a.score)[0];
}
export function pressure(world,s,side,target){
  if(!s.council?.realm)return 0;
  const promises=s.council.realm.leagues.filter(t=>t.enemy===side&&t.sides.includes(target.owner));
  const risk=cityByKey(world,target.key).links.filter(k=>isHostileV2(s,side,s.cities[k].owner)&&s.cities[k].owner!==target.owner).length;
  return promises.length*630-risk*195;
}
