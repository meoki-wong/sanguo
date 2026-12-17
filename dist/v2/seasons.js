import { cityByKey, clamp } from "./constants.js";
import { population } from "./households.js";

// Twelve shares total twelve ordinary harvests. One calendar year is 36 dekads.
const yieldShares=[.74,.68,.58,.64,.72,1.2,.96,.85,2.01,1.83,1.04,.75];
export function season(turn) {
  const index=Math.floor(Math.max(0,turn-1)/3)%12;
  return {index, harvest:yieldShares[index], name:["冬藏","备耕","春耕","育秧","青黄不接","夏收","伏暑","备秋","秋收","入仓","修渠","越冬"][index]};
}
export const serviceTypes={
  regular:{label:"常募",summary:"22 钱 16 粮，三旬编练，治安 −3"},
  levy:{label:"征发",summary:"16 钱 20 粮，两旬成军，人数多五成，治安 −9，民怨 +8",goldCost:16,grainCost:20,orderDrop:9,amountMult:1.5,baseRecruitTraining:26,time:2},
  household:{label:"府兵",summary:"18 钱 12 粮，四旬轮训，人数少两成，治安 −2，军饷减半",goldCost:18,grainCost:12,orderDrop:2,amountMult:.8,baseRecruitTraining:56,time:4},
  farm:{label:"屯田",summary:"20 钱 10 粮，五旬成军，人数少一成，治安 −1，驻守补粮",goldCost:20,grainCost:10,orderDrop:1,amountMult:.9,baseRecruitTraining:36,time:5}
};

export function settleFields(world,s,events) {
  if(!s.council)return;
  const market=season(s.turn);
  const routes=[];
  const towns=Object.values(s.cities);
  for(const f of Object.values(s.factions)){
    f.trade=0;
    f.losses=0;
    f.trades=0;
  }
  for(const c of towns){
    const f=s.factions[c.owner];
    const b=c.buildings;
    const safe=!s.sieges[c.key];
    const danger=!safe || f.grain<=0;
    if(c.civilians>3500 && danger) {
      const lost=Math.min(c.civilians-3500,Math.ceil(population(c)*(!safe?.003:.002)));
      c.civilians-=lost;
      f.losses+=lost;
    }
    if(!safe)continue;
    const good=cityByKey(world,c.key).links.map(k=>s.cities[k]).find(t=>t.owner===c.owner && t.key>c.key && !s.sieges[t.key]
      && t.publicOrder>=60 && c.publicOrder>=60 && (t.buildings.market||b.market));
    if(good){
      const value=1+Math.min(3,b.market||0)+(c.specialty!==good.specialty?1:0);
      routes.push([c.key,good.key,value]);
      f.trade+=value;
    }
    c.gear=Math.min(20,(c.gear??4)+(b.workshop||0)+(c.specialty==="arsenal"?2:0));
    c.horses=Math.min(15,(c.horses??3)+(c.specialty==="horse"?3:b.farm>=2?1:0));
    // Seasonal flood/drought. A maintained canal shields the settlement.
    if([6,7].includes(market.index)&&c.buildings.farm<3 && (c.waterworks||0)<s.turn &&
      (towns.indexOf(c)*17+s.year+Math.floor(s.turn/36)*23+market.index*7)%61===0){
      const lost=Math.min(f.grain,18);
      f.grain-=lost;
      c.devastation=clamp((c.devastation||0)+14,0,90);
      c.unrest=Math.min(100,(c.unrest||0)+12);
      events.push({turn:s.turn,faction:c.owner,kind:"flood",city:c.key,text:cityByKey(world,c.key).name+"遭水患，折粮 "+lost+"，民怨 +12。兴修水利或扩农至三级可防。"});
    }
  }
  s.council.tradeRoads=routes;
}

// Track living service groups at the garrison, never grant bonuses on more soldiers than remain.
export function serviceMix(city){
  const militia=Math.min(city.troops,city.household||0);
  const farm=Math.min(city.troops-militia,city.farmGuard||0);
  return {militia,farm};
}
export function reduceGroups(c) {
  const {militia,farm}=serviceMix(c);
  if(c.household)c.household=militia;
  if(c.farmGuard)c.farmGuard=farm;
}
export function equip(c,type,troops) {
  if(type!=="cavalry"&&type!=="siege")return 0;
  const field=type==="cavalry"?"horses":"gear";
  const cost=Math.ceil(troops/500);
  const units=c[field]??(field==="gear"?4:3);
  c[field]=Math.max(0,units-cost);
  return Math.max(0,cost-units)*3;
}
