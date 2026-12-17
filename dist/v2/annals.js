import {clamp,cityByKey,isHostileV2} from "./constants.js";
import {nationalCensus,population} from "./households.js";
import {report} from "./national-council.js";
import {remember} from "./strategy.js";

// Optional scenario dilemmas. A different starting side has a different frontier,
// and local costs and benefits stay with that frontier even if it later falls.
const context={
  184:["乡里结保","郡县征发频繁，流民请求在城外自筑营垒。","refuge"],
  190:["西行道路","讨董诸军调粮，过境的粮车已挤占民道。","supply"],
  194:["徐州流民","东境流离的民户正沿官道投奔诸侯。","refuge"],
  199:["河北军市","河上豪商愿转运军粟，却要占用来年春耕的牲口。","supply"],
  208:["江上渡口","荆襄兵祸未息，沿江商户请求在渡口互市。","trade"],
  219:["荆襄旧盟","汉中战事过后，边郡商人想重开关市。","trade"],
  225:["南中来客","山中部众带家眷北上，请求安置田宅。","refuge"],
  234:["渭上屯田","西线战事迁延，前军请在边地置仓。","supply"],
  251:["群英入市","豪族带领商旅穿过诸侯边界，等待商税诏令。","trade"],
  262:["剑阁运粮","蜀道转运日渐艰难，军中请预储粮秣。","supply"],
  265:["江防商议","大江两岸互相戒备，商贾仍在请求通航。","trade"]
};
export function dilemma(world,s){
  const row=context[s.year];
  if(!s.council||!row||s.council.annal||s.outcome!=="ongoing")return;
  const own=Object.values(s.cities).filter(c=>c.owner===s.player&&!s.sieges[c.key]);
  const town=own.filter(c=>cityByKey(world,c.key).links.some(k=>isHostileV2(s,s.player,s.cities[k].owner)))
    .sort((a,b)=>a.publicOrder-b.publicOrder||a.foodReserve-b.foodReserve)[0]||own[0];
  if(!town)return;
  const [name,story,type]=row;
  const choices={
    trade:["通关 · 得 25 钱，城防 −30","设防 · 花 18 钱，城防 +40"],
    supply:["备粮 · 得 32 粮，劳力 −100","保耕 · 花 15 钱，治安 +8"],
    refuge:["安置 · 花 30 粮，增民 480","发赈 · 花 12 钱，民怨 −12"]
  }[type];
  return {name,story,type,choices,town};
}
export function settleDilemma(world,state,choice){
  const s=structuredClone(state);
  const item=dilemma(world,s);
  if(!item||![0,1].includes(choice))throw Error("这份奏章已失效。");
  const {name,choices,town:c,type}=item;
  const f=s.factions[s.player];
  if(type==="trade"&&!choice){
    if(c.wall<=30)throw Error("城防不足以开放关市。");
    c.wall-=30;f.treasury+=25;
    for(const fk of new Set(cityByKey(world,c.key).links.map(k=>s.cities[k].owner)))if(fk!==s.player)remember(s,fk,s.player,10,"通关互市");
  }else if(type==="trade"){
    f.treasury-=18;c.wallMax+=40;c.wall+=40;
  }else if(type==="supply"&&!choice){
    if(c.manpower<100)throw Error("劳力不足。");
    c.manpower-=100;
    c.lostLabor=(c.lostLabor||0)+100;
    f.grain+=32;
  }else if(type==="supply"){
    f.treasury-=15;c.publicOrder=clamp(c.publicOrder+8,0,100);
  }else if(!choice){
    f.grain-=30;c.civilians=population(c)+480;
  }else{
    f.treasury-=12;c.unrest=Math.max(0,(c.unrest||0)-12);
    if(c.unrest<45)delete c.warnedUnrest;
  }
  if(f.treasury<0||f.grain<0)throw Error("本次决议所需钱粮不足。");
  s.council.annal={name,choice:choices[choice],turn:s.turn,city:c.key};
  report(s,null,"annal",c.key,name+" · "+choices[choice]);
  return s;
}
export function assessment(s){
  const census=nationalCensus(s);
  const towns=Object.values(s.cities).filter(c=>c.owner===s.player);
  const order=towns.length?Math.round(towns.reduce((sum,c)=>sum+c.publicOrder,0)/towns.length):0;
  const gain=towns.length-s.council.initialCities;
  const scores=[["民生",Math.round((order+Math.min(100,census.output))/2)],["安定",Math.max(0,100-Math.round(census.fatigue)-census.unrest*5)],
    ["守土",Math.min(100,Math.round(towns.length*100/s.council.initialCities))]];
  const theme=!towns.length?"国祚已终":towns.length===Object.keys(s.cities).length?"天下一统":
    census.fatigue>=48?"连年用兵":gain>=3?"开疆拓土":gain<0?"整军复地":order>=85?"治境安民":"守业待时";
  return {scores,theme,gain};
}
