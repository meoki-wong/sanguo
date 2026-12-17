import {sighting} from "./signals.js";
import {serviceTypes} from "./seasons.js";
import { availableOfficersInCity, cityByKey, cityNameV2, isHostileV2 } from "./constants.js";
import { previewCityRecruit, applyCityRecruitment } from "./delegation.js";
import { CITY_BUILDINGS_V4, buildingUpgradeCost, upgradeCityBuilding } from "./court.js";
import { drillCityTroops } from "./warfare.js";
import { fundCouncilWork } from "./national-council.js";
import { canAid, payAid } from "./unrest.js";

function serving(state, key) {
  const o = state.officers[key];
  return o && o.faction === state.player && !o.armyId && !o.transferringTo && !o.capturedBy && !o.injuredDekads ? o : null;
}

export function recruitmentOffice(state, city) {
  const gov = state.governors[city.region];
  const prefect = serving(state,gov?.officer);
  if (prefect) return { name: city.region+"州牧"+prefect.name, directive: gov.directive, governor:gov };
  const open = state.council.officialLevy;
  for (const role of ["governor","commander"]) {
    const off = serving(state,city[role]);
    if (off?.city === city.key && (open || city.commission === off.key))
      return { name:(role==="governor"?"太守":"守将")+off.name, directive:"balanced" };
  }
  const general = serving(state,state.courtOffices[state.player]?.grand_general);
  if (general && (open || general.key === state.council.militaryOffice))
    return { name:"大将军"+general.name, directive:"balanced" };
  return null;
}

export function defenseNeed(world,state,c,directive) {
  const hostile = cityByKey(world,c.key).links.map(k=>state.cities[k]).filter(n=>isHostileV2(state,c.owner,n.owner));
  const incoming = state.armies.filter(a=>a.targetCity===c.key && a.stance==="attack" && isHostileV2(state,c.owner,a.faction))
    .reduce((n,a)=>n+a.troops,0);
  const enemy = Math.max(0,...hostile.map(n=>sighting(state,c.owner,n).number));
  const d=state.council?.dynasty,f=state.factions[c.owner];
  const ready=d?.managed&&f.treasury>=(state.council.policy?.retainCoins||0)+55&&f.grain>=100&&f.fatigue<36;
  const danger=ready?Math.min(3000,Math.max(1900,enemy*.86)+(hostile.length>1?300:0)+(d.aim==="hold"?300:0)):1550;
  const goal = Math.min(3400,Math.round(Math.max(incoming, enemy*.58, hostile.length ? danger : 850))
    + (directive==="recruit" ? 800 : directive==="develop" ? -180 : 0));
  return { goal, priority: (incoming ? 10000 : 0) + (hostile.length ? 900 : 0) + goal - c.troops };
}

// Appointments carry local authority. Campaigns and emergency conscription still require personal orders.
export function runPrefectures(world, state, events) {
  const data = state.council;
  const player = state.player;
  const stock = state.factions[player];
  const towns = Object.values(state.cities).filter(c=>c.owner===player);
  const orders = [];
  const performance={};
  for(const [region,gov] of Object.entries(state.governors)){
    const prior=data.districts?.[region];
    const seats=towns.filter(c=>c.region===region);
    if(!seats.length)continue;
    performance[region]={officer:gov.officer,turn:state.turn,coins:0,grain:0,
      projects:0,handled:0,delayed:0,towns:seats.length,
      change:prior?seats.length-prior.towns:0,order:Math.round(seats.reduce((n,c)=>n+c.publicOrder,0)/seats.length)};
  }
  data.districts=performance;
  data.officeReports = orders;
  const note = (city, official, detail, done=false) => {
    const text = official + " · " + cityNameV2(world,city.key) + " · " + detail;
    orders.push({ city:city.key, turn:state.turn, text, done });
    const line=performance[city.region];
    if(line){
      if(done)line.handled++;
      else if(!detail.includes("暂无"))line.delayed++;
    }
    if (done) events.push({ kind:"cabinet-work", turn:state.turn, faction:player, city:city.key, text });
  };
  const spend = (kind,gov,work,civil=false) => {
    const line=gov&&performance[Object.keys(state.governors).find(r=>state.governors[r]===gov)];
    const floor = gov?.budgetReserve ?? (data.policy ? 0 : 60);
    const coins=Math.min(Math.max(0,stock.treasury-floor),Math.max(0,(gov?.spendingCap??Infinity)-(line?.coins||0)));
    const before=[stock.treasury,stock.grain];
    if (!data.policy) {
      const reserve = stock.treasury-coins;
      stock.treasury -= reserve;
      try { work(state); } finally { stock.treasury += reserve; }
    }else fundCouncilWork(state,kind,work,{ civil, coins });
    if(line){
      line.coins+=Math.max(0,before[0]-stock.treasury);
      line.grain+=Math.max(0,before[1]-stock.grain);
      if(kind==="governors"&&stock.treasury<before[0])line.projects++;
    }
  };
  const regions = [];
  for (const [region,gov] of Object.entries(state.governors)) {
    const seats = towns.filter(c=>c.region===region);
    if (!seats.length || state.officers[gov.officer]?.faction !== player) {
      delete state.governors[region];
      continue;
    }
    const actor = serving(state,gov.officer);
    if (!actor) {
      note(seats[0],region+"州牧","出征、在途、被俘或养伤，暂缓理政");
      continue;
    }
    const name = region+"州牧"+actor.name;
    regions.push({name,gov,seats});
    for (const c of seats) {
      if (state.sieges[c.key]) continue;
      if (c.policy === "balanced" || c.policy === c.regionalPolicy) {
        c.policy = c.regionalPolicy = gov.directive==="recruit" ? "barracks" : gov.directive==="develop" ? "commerce" : "balanced";
      }
      const idle = availableOfficersInCity(state,c.key).filter(o=>o.loyalty>=60 && o.key!==c.governor && o.key!==c.commander);
      for (const [job,stat] of [["commander","command"],["governor","governance"]]) {
        if (c[job] || !idle.length) continue;
        const next = idle.sort((a,b)=>b[stat]-a[stat]).shift();
        c[job] = next.key;
        note(c,name,"补任"+next.name+"为"+(job==="governor"?"太守":"守将"),true);
      }
    }
  }
  const urgent = towns.filter(c=>(c.unrest||0)>=30 || c.publicOrder<50)
    .sort((a,b)=>(b.unrest||0)-(a.unrest||0)||a.publicOrder-b.publicOrder);
  for (const c of urgent) {
    const gov = regions.find(r=>r.seats.includes(c));
    const inspector = serving(state, state.courtOffices[player]?.imperial_censor);
    const local = serving(state,c.governor);
    const name = gov?.name || (local && c.commission===local.key ? "太守"+local.name :
      inspector && data.inspector===inspector.key ? "御史"+inspector.name : null);
    if (!name) continue;
    spend("relief",gov?.gov,draft=>{
      const why = canAid(draft,c);
      if (why) note(c,name,"赈济暂缓 · "+why);
      else { payAid(draft,c); note(c,name,"拨 12 钱 18 粮赈济，治安 +12",true); }
    },true);
  }

  // Reserve a full levy before discretionary construction. A city may have only one batch.
  const candidates = [];
  for (const c of towns) {
    const office = recruitmentOffice(state,c);
    if (!office||["civil","build"].includes(office.governor?.charter)) continue;
    const need = defenseNeed(world,state,c,office.directive);
    const op=[data.operation,...data.wings||[]].find(w=>w?.phase==='备战'&&w.axes.includes(c.key));
    if(op?.phase==="备战"&&op.axes.includes(c.key)) {
      need.goal=Math.max(need.goal,Math.ceil(state.cities[op.city].troops*1.7+650));
      need.priority+=5000;
    }
    if (c.troops < need.goal) candidates.push({c,office,...need});
  }
  for (const {c,office,goal} of candidates.sort((a,b)=>b.priority-a.priority)) {
    const name = office.name;
    if (data.officialLevy===false) { note(c,name,"官员征募已关闭"); continue; }
    if (c.publicOrder<60 || c.unrest>=30) { note(c,name,"治安不足 60 或民怨达 30，先安民"); continue; }
    if (c.recruitment) { note(c,name,"编练中，尚需 "+c.recruitment.remaining+" 旬"); continue; }
    const floor = office.governor?.budgetReserve ?? (data.policy ? 0 : 60);
    const type=serviceTypes[data.service]||serviceTypes.regular;
    if (stock.treasury-(type.goldCost||22) < floor) { note(c,name,"征募暂缓 · 须留备 "+floor+" 钱"); continue; }
    spend("levies",office.governor,draft=>{
      const lot = previewCityRecruit(draft,c.key);
      if (!lot.ok) {
        note(c,name,"征募暂缓 · "+(stock.treasury<lot.goldCost || stock.grain<lot.grainCost ? "可拨 "+stock.treasury+" 钱 "+stock.grain+" 粮，需 "+lot.goldCost+" 钱 "+lot.grainCost+" 粮" : lot.reason));
        return;
      }
      applyCityRecruitment(draft,c,lot);
      note(c,name,"防务目标 "+goal+"，征 "+lot.amount+" 人，"+(lot.dekads===3?"三":lot.dekads)+"旬编练 · "+lot.goldCost+" 钱 "+lot.grainCost+" 粮",true);
    });
  }
  for (const {seats,gov,name} of regions) {
    const floor = gov.budgetReserve ?? 60;
    const build = () => {
      if(["defend","clean"].includes(gov.charter))return;
      const tracks = gov.directive==="recruit" ? ["workshop","farm","academy","market"] : ["farm","market","academy","workshop"];
      const preferred={fields:"farm",commerce:"market",scholars:"academy"}[data.dynasty?.aim];
      const works = seats.filter(c=>!state.sieges[c.key] && !c.construction && !c.recruitment).map(c=>{
        const id = c.publicOrder < 58 && c.buildings.academy<5 ? "academy" :
          preferred&&c.buildings[preferred]<4?preferred:tracks.slice().sort((a,b)=>c.buildings[a]-c.buildings[b])[0];
        const lv = c.buildings[id]+1;
        return {c,id,lv,cost:buildingUpgradeCost(state,player,id,lv)};
      }).filter(x=>x.lv<=5).sort((a,b)=>a.cost-b.cost)[0];
      if (!works) return;
      const {c,id,cost}=works;
      if (stock.treasury-cost<floor) { note(c,name,"营建暂缓 · 工费 "+cost+"，须留备 "+floor+" 钱"); return; }
      spend("governors",gov,draft=>{
        if (stock.treasury<cost) { note(c,name,"营建暂缓 · 民政可拨 "+stock.treasury+"，需 "+cost+" 钱"); return; }
        const built = upgradeCityBuilding(world,draft,c.key,id,{silent:true});
        stock.treasury=built.factions[player].treasury;
        c.construction=built.cities[c.key].construction;
        note(c,name,"兴建"+CITY_BUILDINGS_V4[id].name+" · "+cost+" 钱",true);
      },true);
    };
    const train = () => {
      if (["civil","build","clean"].includes(gov.charter))return;
      const c = seats.filter(c=>!state.sieges[c.key] && c.troops>=200 && c.training<(gov.directive==="recruit"?80:65)
        && state.turn-(c.lastDrillTurn??-3)>=3).sort((a,b)=>a.training-b.training)[0];
      if (!c) return;
      if (stock.treasury-18 < floor) { note(c,name,"操练暂缓 · 须留备 "+floor+" 钱"); return; }
      spend("regionalDrill",gov,draft=>{
        if (stock.treasury<18 || stock.grain<12) { note(c,name,"操练暂缓 · 需 18 钱 12 粮"); return; }
        const trained=drillCityTroops(world,draft,c.key,{silent:true});
        Object.assign(c,trained.cities[c.key]);
        Object.assign(stock,trained.factions[player]);
        note(c,name,"操练至 "+c.training+" · 18 钱 12 粮",true);
      });
    };
    if (gov.directive==="recruit") { train(); build(); }
    else { build(); train(); }
    if (!orders.some(row=>row.text.startsWith(name))) note(seats[0],name,"辖城暂无缺额或可开工项目");
  }
}
