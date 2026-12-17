import {respectLimits} from "./balance-of-power.js";
import {sighting} from "./signals.js";
import {govern} from "./regency.js";
import {commitments,issueCouncilPlan,recommendedMandates,report} from "./national-council.js";
import {estimateFactionEconomy} from "./court.js";
import {frontTargets,warPlan,commissionFront,fronts} from "./expeditions.js";
import {cityByKey,isHostileV2,clamp,cityNameV2} from "./constants.js";
import {threatsTo,lineReserve,columnsAgainst} from "./general-staff.js";

export const regimes={sovereign:"君主",marshal:"统帅",personal:"亲政",watch:"观政"};
export const budgets={
  even:["均衡发展",35,30,15,20], growth:["发展经济",50,15,15,20],
  war:["战争动员",15,60,10,15],settle:["战后恢复",55,10,10,25],seek:["招贤纳士",30,20,30,20]
};
export const doctrines={
  balance:["富国强兵","even","ordinary","regular","均衡储备与练兵，主力留守边境。"],
  peace:["休养生息","settle","relief","farm","蠲租屯田，停常规征募，优先安置灾民。"],
  fields:["重农抑商","growth","ordinary","farm","优先修田，地方以屯田守备。"],
  commerce:["通商兴国","growth","ordinary","household","优先市集，市镇产丝换钱。"],
  scholars:["招贤纳士","seek","ordinary","household","增加礼聘和师承投入，重视学宫。"],
  north:["北定中原","war","transport","regular","向河北、中原增兵，军需转运会损耗民心。"],
  hold:["据险自守","even","ordinary","household","坚守边关，增留预备军，观政时不主动攻城。"],
  han:["奉迎天子","seek","ordinary","regular","以天子所在为进军目标，累积正统声望。"],
  remote:["远交近攻","even","ordinary","regular","主攻多线作战的近邻，优先运用互市。"],
  unite:["统一天下","war","ordinary","regular","优先进攻孤立势力，观政时争取连续进军。"]
};
export const charters={
  general:["全权治理","balanced",true,true,true],
  civil:["仅限民政","develop",true,false,false],
  military:["军政合一","recruit",true,true,true],
  build:["发展优先","develop",true,false,true],
  defend:["边防优先","recruit",false,true,true],
  clean:["清廉保守","balanced",false,false,true]
};
export const provinces=s=>Object.values(s.cities).filter(c=>c.owner===s.player);
export const leader=s=>s.officers[s.council.rule.ruler]?.name||s.factions[s.player].name;
export function financialPlan(s,profile){
  const [label,civil,army,people,reserve]=budgets[profile];
  const due=commitments(s,s.turn+1),f=s.factions[s.player];
  const e=estimateFactionEconomy(s,s.player);
  const base=Math.max(45,Math.floor(e.grossTreasury+f.treasury*.12));
  const floor=Math.min(980,Math.max(12,Math.ceil(base*reserve/100),Math.ceil(e.upkeepTreasury*1.3)));
  const coins=clamp(Math.ceil(base*(100-reserve)/100)+due.coins,36,999);
  const room=Math.max(0,coins-due.coins);
  const defense=Math.min(room,Math.ceil(room*army/(100-reserve)));
  const hiring=Math.min(room-defense,Math.ceil(room*people/(100-reserve)));
  const limits={coins,grain:clamp(45+Math.ceil(e.upkeepGrain*1.2)+army+due.grain,45,999),
    retainCoins:floor,retainGrain:clamp(Math.ceil(e.upkeepGrain*2),30,999),
    civil:coins-defense,recruits:Math.min(4000,Math.max(150,army*18)),columns:clamp(Math.ceil(army/12),2,8)};
  return {label,limits,defense,hiring,due,domestic:room-defense-hiring,civil};
}
function equipPlan(s){
  const d=s.council.dynasty;
  const [_,,law,service]=doctrines[d.aim];
  const plan=financialPlan(s,d.profile);
  const policy=d.profile==="war"?"advance":d.aim==="hold"?"defend":d.profile==="settle"?"restore":"steward";
  const next=issueCouncilPlan(s,policy,plan.limits,{...recommendedMandates("steward"),autoRecruit:d.aim!=="peace"});
  next.council.dynasty.managed=true;
  next.council.dynasty.hiring=plan.hiring;
  next.council.service=service;
  next.factions[s.player].law=law;
  delete next.council.emergencyLaw;
  return next;
}
export function installRegime(world,s,mode,aim="balance",profile){
  if(s.outcome!=="ongoing"||!Object.hasOwn(regimes,mode)||!Object.hasOwn(doctrines,aim))throw Error("治国方针已失效。");
  profile??=doctrines[aim][1];
  if(!Object.hasOwn(budgets,profile))throw Error("无此预算。");
  let n=structuredClone(s);
  const d=n.council.dynasty??={since:s.turn,history:[],merchants:[],streak:0,legitimacy:40,age:38,health:86,
    loyalties:{civil:60,military:60,local:60},generation:s.council.rule.generation,education:"mixed",scouts:{},wounds:0};
  Object.assign(d,{mode,aim,profile});
  n=equipPlan(n);
  n=govern(world,n,mode==="personal"?"direct":mode==="marshal"?"limited":"full");
  if(n.council.realm){
    n.council.realm.orders.trade=["commerce","remote"].includes(aim);
    n.council.realm.orders.talent=aim==="scholars";
  }
  n.council.dynasty.mode=mode;
  n.council.dynasty.managed=mode!=="personal";
  respectLimits(n);
  return n;
}
export function assignCharter(s,region,charter){
  if(!Object.hasOwn(charters,charter)||!s.governors[region]||s.outcome!=="ongoing")throw Error("本州尚无州牧。");
  const n=structuredClone(s);
  Object.assign(n.governors[region],{charter,directive:charters[charter][1]});
  return n;
}
export function openMonth(s){
  const d=s.council?.dynasty;
  if(!d?.managed||s.turn%3!==1||s.council.mode==="direct")return;
  const plan=financialPlan(s,d.profile);
  const policy=s.council.policy;
  d.adjustment={turn:s.turn,was:policy.coins,grain:policy.grain};
  Object.assign(policy,plan.limits);
  respectLimits(s);
  d.hiring=plan.hiring;
}
function resolveThreat(world,s,c){
  const hostile=cityByKey(world,c.key).links.map(k=>s.cities[k]).filter(a=>isHostileV2(s,c.owner,a.owner));
  const border=Math.max(0,...hostile.map(a=>Math.round(sighting(s,c.owner,a).number/500)*500));
  const protect=s.council.realm?.orders.guard&&s.council.transitions?.[c.key]?.finished===null?650:0;
  return {c,need:protect+Math.min(3600,Math.floor(border*.94)+(hostile.length>1?500:0))-c.troops};
}
// Only shift reserves by paying for an actual march. Do not strip a threatened donor.
export function reserveOrder(world,s,events,dispatch,spend){
  const d=s.council?.dynasty;
  if(!d||s.turn%3!==1||s.council.mode==="direct"||!s.autoGovernance.autoDefense)return s;
  const own=provinces(s);
  if(threatsTo(s,own).length||own.some(c=>columnsAgainst(s,c.key).length))return s;
  const balance=own.map(c=>resolveThreat(world,s,c));
  const goal=balance.filter(({c,need})=>need>=500&&!s.sieges[c.key]&&
    !s.armies.some(a=>a.targetCity===c.key&&a.faction===s.player))
    .sort((a,b)=>b.need-a.need)[0];
  if(!goal)return s;
  const busy=fronts(s).flatMap(o=>o.axes);
  const donors=balance.filter(({c,need})=>need<=-400&&c!==goal.c&&!s.sieges[c.key]&&!busy.includes(c.key)&&
    !columnsAgainst(s,c.key).length&&!s.armies.some(a=>a.targetCity===c.key&&a.faction===s.player))
    .map(({c,need})=>({c,n:Math.floor(Math.min(-need,c.troops-lineReserve(world,s,c,goal.c.key)))})).filter(x=>x.n>=400).sort((a,b)=>b.n-a.n);
  return spend(s,"reserveGuard",draft=>{
    if(!draft.council.funding?.columns||draft.factions[s.player].grain<40)return;
    for(const {c,n} of donors){
      const officer=Object.values(draft.officers).filter(o=>o.faction===s.player&&o.city===c.key&&!o.capturedBy&&!o.armyId&&
        !o.transferringTo&&!o.injuredDekads&&o.loyalty>=60&&o.key!==c.governor).sort((a,b)=>b.command-a.command)[0];
      if(!officer)continue;
      let next;
      const troops=Math.min(1200,n,goal.need);
      try{next=dispatch(world,draft,{from:c.key,to:goal.c.key,officer:officer.key,formation:"changshe",stance:"reinforce",troops});}
      catch{continue;}
      const a=next.armies.at(-1);
      if(a.route?.length>3||next.factions[s.player].grain<20)continue;
      a.homeGuard=true;
      report(next,events,"reserve-march",goal.c.key,cityNameV2(world,c.key)+"拨预备军 "+troops+" 人前往"+cityNameV2(world,goal.c.key)+"。");
      return next;
    }
  },{dispatch:true});
}
export function watchCouncil(world,s,events){
  const d=s.council?.dynasty;
  if(!d||d.mode!=="watch"||s.council.mode!=="full"||!s.council.policy||s.turn%3!==1||
    ["peace","hold"].includes(d.aim)||fronts(s).length>=(d.aim==="unite"?2:1))return s;
  const list=frontTargets(world,s).filter(k=>!fronts(s).some(o=>o.city===k));
  const priorities=list.map(k=>{
    const c=s.cities[k],f=s.factions[c.owner];
    const preference=d.aim==="north"&&/河北|中原/.test(c.region)||d.aim==="han"&&k===s.emperorCity;
    const p=warPlan(world,s,k,"concert");
    const opportunity=(d.aim==="remote"?f.fatigue||0:0)*30;
    return {k,ready:!p.stop,score:p.total+opportunity-sighting(s,s.player,c).number+(preference?9000:0)};
  }).filter(x=>x.ready).sort((a,b)=>b.score-a.score);
  if(!priorities.length)return s;
  const id=priorities[0].k;
  const n=commissionFront(world,s,id,"concert","city");
  report(n,events,"auto-war",id,"观政 · 军府奉命合击"+cityNameV2(world,id)+"。");
  return n;
}

export function validDynasty(s){
  const d=s.council?.dynasty;
  if(!d)return d===undefined;
  const num=(v,n=1e9)=>Number.isSafeInteger(v)&&v>=0&&v<=n;
  const city=k=>Object.hasOwn(s.cities,k);
  return Object.hasOwn(doctrines,d.aim)&&Object.hasOwn(budgets,d.profile)&&Object.hasOwn(regimes,d.mode)
    &&["mixed","civil","military"].includes(d.education)&&typeof d.managed==="boolean"
    &&num(d.since,s.turn)&&num(d.age,200)&&num(d.health,100)&&num(d.legitimacy,100)&&num(d.generation,1000)&&num(d.streak)
    &&["military","local","civil"].every(k=>num(d.loyalties?.[k],100))&&num(d.hiring,999)
    &&d.scouts&&Object.entries(d.scouts).every(([k,t])=>city(k)&&num(t,s.turn+6))
    &&(d.ward==null||typeof d.ward.name==="string"&&d.ward.name.length<=12&&num(d.ward.age,130)&&num(d.ward.generation,1000)&&(!d.ward.officer||Object.hasOwn(s.officers,d.ward.officer)))
    &&Array.isArray(d.history)&&d.history.length<=100&&d.history.every(r=>num(r?.turn,s.turn)&&typeof r.name==="string"
      &&Array.isArray(r.towns)&&r.towns.every(city)&&num(r.generation,1000)&&num(r.population))
    &&Array.isArray(d.merchants)&&d.merchants.length<=3&&d.merchants.every(t=>t&&city(t.from)&&city(t.to)
      &&Object.hasOwn(s.factions,t.other)&&num(t.due,s.turn+3)&&["grain","iron","salt","silk","timber","medicine"].includes(t.type)
      &&t.size===(t.type==="grain"?24:4))
    &&Object.values(s.factions).every(f=>!f.goods||["iron","timber","salt","silk","medicine"].every(k=>num(f.goods[k],300)));
}
