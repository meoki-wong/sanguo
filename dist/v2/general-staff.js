import { intelligence } from "./recon.js";
const observed=(s,f,c)=>s.council?.realm?(c.report||intelligence(s,f,c)).number:c.troops;
import { availableOfficersInCity, campaignMarchGrain, cityByKey, cityNameV2, computeMarchDekads,
  expeditionGarrison, findRoadPath, isHostileV2, roadTerrain } from "./constants.js";

export function columnsAgainst(state, key) {
  const defender = state.cities[key].owner;
  return state.armies.filter(a => a.targetCity === key && ["attack","besiege","engaged"].includes(a.stance)
    && a.troops>0 && isHostileV2(state,defender,a.faction));
}

export function threatsTo(state, towns) {
  return towns.map(city=>{
    const enemies = columnsAgainst(state, city.key);
    const relief = state.armies.filter(a=>a.faction===city.owner && a.stance==="reinforce" && a.targetCity===city.key)
      .reduce((n,a)=>n+a.troops,0);
    const attack = enemies.reduce((n,a)=>n+a.troops*(a.supplyCut ? .65 : 1),0);
    const shortage = Math.round(attack*1.25-city.troops-relief);
    return {city, shortage, enemy:enemies[0]?.faction, siege:Boolean(state.sieges[city.key])};
  }).filter(t=>t.siege || t.shortage>0).sort((a,b)=>Number(b.siege)-Number(a.siege)||b.shortage-a.shortage);
}

export function localIntent(world, state, fk, towns) {
  const f = state.factions[fk];
  const threat = threatsTo(state,towns)[0];
  const short = state.armies.some(a=>a.faction===fk && a.supplyCut && a.troops>0);
  const answer = (choice,reason,focus=null)=>({choice,reason,focus});
  if (threat) return answer("reserve",threat.siege?"先解城围":"敌军逼近，预调援军",threat.enemy);
  if (short || f.grain<45 || f.treasury<24 || f.fatigue>=48)
    return answer("reserve", short?"粮道被截":f.fatigue>=48?"久战休整":"钱粮告急，暂缓扩张");
  if (towns.some(c=>c.unrest>=45 || c.publicOrder<40)) return answer("reserve","安抚民变，暂停征役");
  if (!world) return answer("pressure","核对边境军情");
  const odds = new Map();
  for (const home of towns) for (const k of cityByKey(world,home.key).links) {
    const foe = state.cities[k];
    if (!isHostileV2(state,fk,foe.owner)) continue;
    const standing = state.council.relations?.[fk]?.[foe.owner]?.trust || 0;
    const support = cityByKey(world,k).links.map(key=>state.cities[key]).filter(c=>c.owner===fk
      && c.key!==home.key && c.training>=62 && !state.sieges[c.key] && c.troops>1600);
    const second = Math.max(0,...support.map(c=>c.troops-600)) * .55;
    const weakness = second + (home.troops-480)*(.65+home.training*.006) - observed(state,fk,foe) - foe.wall*.6
      - standing*12 + (state.council?.realm?0:foe.publicOrder<48?500:0) + (!state.council?.realm&&foe.foodReserve<30?360:0);
    odds.set(foe.owner, Math.max(weakness,odds.get(foe.owner)??-Infinity));
  }
  const best = [...odds].sort((a,b)=>b[1]-a[1])[0];
  if (!best) return answer("bargain","边境有约，整顿内政");
  if (best[1]<-300 && (odds.size>=2 || towns.length<=2)) return answer("bargain","强敌压境，争取盟援",best[0]);
  return answer("pressure",best[1]>0?"邻郡防线薄弱":"集结优势兵力",best[0]);
}

// Keep enough men at the donor to withstand an exposed flank. A column cannot
// teleport past sieges, allied borders without passage rights, or a cut road.
export function defensiveFloor(world,state,c,destination) {
  const recent=state.council?.realm?.aftermath?.[c.key];
  const recovering=recent&&recent.owner===c.owner&&recent.since+9>state.turn;
  const garrison = Math.max(expeditionGarrison(state,c),recovering?1050:0);
  const adjacent = cityByKey(world,c.key).links.map(k=>state.cities[k])
    .filter(n=>n.key!==destination && isHostileV2(state,c.owner,n.owner));
  const incoming = columnsAgainst(state,c.key).reduce((n,a)=>n+a.troops,0);
  const flank = Math.max(0,...adjacent.map(n=>Math.min(1250,Math.max(0,observed(state,c.owner,n)-1700)*.35)));
  return Math.ceil(Math.max(garrison, incoming*1.15,flank));
}

// A city with a hostile neighbour must keep enough defenders after donating a column.
export function lineReserve(world,state,c,destination) {
  const neighbours = cityByKey(world,c.key).links.map(k=>state.cities[k])
    .filter(n=>n.key!==destination && isHostileV2(state,c.owner,n.owner));
  const breach=cityByKey(world,c.key).links.some(k=>state.sieges[k]||columnsAgainst(state,k).length);
  const threat = Math.max(0,...neighbours.map(n=>observed(state,c.owner,n)));
  return Math.max(defensiveFloor(world,state,c,destination),breach?1450:0,
    threat ? Math.min(2900,Math.max(1450,Math.ceil(threat*.82))) : 850);
}

export function findRelief(world,state,fk,towns,target) {
  const funds = state.factions[fk];
  const attackers = columnsAgainst(state,target.key);
  const hostile = attackers.reduce((n,a)=>n+a.troops,0);
  const siege = state.sieges[target.key];
  const existing = state.armies.some(a=>a.faction===fk && a.targetCity===target.key && a.stance==="reinforce");
  if(target.reliefAt!=null && (state.turn-target.reliefAt<5 || siege && target.reliefAt>=siege.startedTurn-2) && target.reliefFor===fk) return;
  if(existing || !hostile || target.troops > hostile*1.4 && target.foodReserve>32) return;
  const latest = (siege ? 0 : 2) + Math.ceil(Math.min(target.foodReserve/12+1,
    (target.wall+target.troops*.12)/Math.max(45,hostile*.038)));
  const options = [];
  for (const c of towns) {
    if (c.key===target.key || state.sieges[c.key] || c.troops<1050 || columnsAgainst(state,c.key).length) continue;
    const officer = availableOfficersInCity(state,c.key,fk).filter(o=>o.loyalty>=52)
      .sort((a,b)=>(b.command-18*Number(b.key===c.governor))-(a.command-18*Number(a.key===c.governor)))[0];
    if (!officer) continue;
    const route = findRoadPath(world,state,fk,c.key,target.key,{allowEnemyEnd:false,maxHops:4});
    if (!route || route.slice(1,-1).some(k=>state.sieges[k] || state.cities[k].owner!==fk)) continue;
    const available = c.troops-lineReserve(world,state,c,target.key);
    const troops = Math.min(2100,available,Math.max(700,Math.ceil(hostile*1.35-target.troops)));
    if (troops<400 || (target.troops+troops)*1.25 < hostile) continue;
    const eta = computeMarchDekads(world,route,c.troopType,state.weather,officer,"changshe");
    const grain = campaignMarchGrain(troops,eta,true,state.weather);
    if (eta>latest || grain+Math.ceil(troops/550)*eta>funds.grain) continue;
    const score = troops + officer.command*5 - eta*380 - grain*5;
    options.push({helper:c,helperOff:officer,route,troops,grain,score,eta});
  }
  return options.sort((a,b)=>b.score-a.score)[0];
}

export function gatherBehindLine(world,s,fk,towns,base){
  const pool=[];
  for(const c of towns){
    if(c.key===base.key||s.sieges[c.key]||columnsAgainst(s,c.key).length||c.troops<1350)continue;
    const troops=Math.min(1800,c.troops-lineReserve(world,s,c,base.key));
    if(troops<450)continue;
    const helperOff=availableOfficersInCity(s,c.key,fk).filter(o=>o.loyalty>=55).sort((a,b)=>b.command-a.command)[0];
    if(!helperOff)continue;
    const route=findRoadPath(world,s,fk,c.key,base.key,{allowEnemyEnd:false,maxHops:4});
    if(!route||route.slice(1).some(k=>s.sieges[k]||s.cities[k].owner!==fk))continue;
    const time=computeMarchDekads(world,route,c.troopType,s.weather,helperOff,"changshe");
    const grain=campaignMarchGrain(troops,time,true,s.weather);
    if(s.factions[fk].grain>=grain+65)pool.push({helper:c,helperOff,route,troops,grain,eta:time,score:troops-time*140});
  }
  return pool.sort((a,b)=>b.score-a.score)[0];
}

export function targetValue(world, state, base, target) {
  const nearby = cityByKey(world,target.key).links.map(k=>state.cities[k]);
  const approach = nearby.filter(n=>n.owner===base.owner && !state.sieges[n.key]);
  const defense = nearby.filter(n=>n.owner===target.owner && !state.sieges[n.key]);
  const relief = Math.max(0,...defense.map(n=>n.troops-1200));
  const exposure = defensiveFloor(world,state,base,target.key)-expeditionGarrison(state,base);
  const terrain = roadTerrain(base.key,target.key);
  const barrier = terrain==="pass" ? 380 : terrain==="river" && base.troopType!=="navy" ? 260 : 0;
  return (approach.length-1)*330 - relief*.38 - exposure - barrier +
    (100-target.publicOrder)*5 + (100-target.foodReserve)*4 + (defense.length ? 0 : 420);
}

export function withdrawCutColumn(world,state,a,events) {
  if (!a.supplyCut || a.grain>6 || !["attack","besiege"].includes(a.stance)) return false;
  return recallColumn(world,state,a,events,"粮道断绝");
}

export function recallColumn(world,state,a,events,reason) {
  const origin = state.cities[a.from];
  if (!origin || a.to===a.from) return false;
  const path = origin.owner===a.faction ? [a.from] : Object.values(state.cities)
    .filter(c=>c.owner===a.faction)
    .map(c=>findRoadPath(world,state,a.faction,a.from,c.key,{allowEnemyEnd:false}))
    .filter(Boolean).sort((a,b)=>a.length-b.length)[0];
  if (!path) return false;
  const siege = state.sieges[a.targetCity];
  if (siege) siege.attackerArmyIds = siege.attackerArmyIds.filter(id=>id!==a.id);
  const at = a.stance==="besiege" ? 1 : a.progress;
  a.stance="retreat";
  a.route=[a.to,...path];
  a.from=a.route[0];
  a.to=origin.key;
  a.targetCity=path.at(-1);
  a.step=0;
  a.progress=1-at;
  a.delayDekads=0;
  events.push({turn:state.turn,faction:a.faction,kind:"retreat",city:origin.key,
    text:state.factions[a.faction].name+"军因"+reason+"撤向"+cityNameV2(world,a.targetCity)+"。"});
  return true;
}
