import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { enrichWorld } from "../dist/personnel.js";
import { advanceDekad, createGameV2, deserializeStateV2, executeDiplomacy } from "../dist/v2/engine.js";
import { startJiangxiaRoute, issueCouncilPlan, recommendedMandates, negotiateJiangxiaPeace, setCouncilRivals } from "../dist/v2/national-council.js";
import { reviewStrategies, recordBorderChanges, trust } from "../dist/v2/strategy.js";
import { installAssignments } from "../dist/v2/assignments.js";
import { changeLaw, population, productivity, resettleVeterans, nationalCensus } from "../dist/v2/households.js";
import { recruitCityTroops } from "../dist/v2/delegation.js";
import { recruitWanderingOfficer, staffRivalFront, tickOfficerTransfers } from "../dist/v2/arts.js";
import { settleHouse, handleMinister } from "../dist/v2/house.js";
import { chapter, progress, repairTies } from "../dist/v2/chapters.js";
import { settleBattles } from "../dist/v2/aftermath.js";
import { estimateFactionEconomy } from "../dist/v2/court.js";

const world=enrichWorld(JSON.parse(fs.readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const fresh=(year=208,side="liu")=>createGameV2(world,year,side,{council:true});
const tick=(s,n)=>{for(let i=0;i<n && s.outcome==="ongoing";i++)s=advanceDekad(world,s);return s};
const restore=s=>deserializeStateV2(world,JSON.stringify(s));
const delegate=s=>installAssignments(world,issueCouncilPlan(s,"steward",{},recommendedMandates("steward")));

test("all eras have all cities, distinct mandates and loadable campaigns",()=>{
  let count=0;
  for(const e of world.scenarios) for(const f of e.factions){
    const s=restore(fresh(e.year,f.key));
    assert.equal(Object.keys(s.cities).length,44);
    assert.ok(progress(world,s).rows.length>=2);
    count++;
  }
  assert.equal(count,73);
  assert.equal(chapter(fresh(199,"cao")).id,"central");
  assert.equal(chapter(fresh(262,"shu")).id,"last");
});

test("the same garrison reaches different settlements through different obligations",()=>{
  const run=(route,relief=false)=>{
    let s=startJiangxiaRoute(world,fresh(),route);
    if(route==="conserve")s=negotiateJiangxiaPeace(s);
    return tick(relief ? changeLaw(s,"relief"):s,24);
  };
  const a=run("alliance"), b=run("defense"), c=run("conserve"), early=run("conserve",true);
  assert.ok(a.council.route.secured < b.council.route.secured);
  assert.equal(b.council.route.works,7);
  assert.ok(b.cities.jiangxia.wallMax>c.cities.jiangxia.wallMax);
  assert.ok(early.council.route.secured < c.council.route.secured);
  assert.ok(trust(a,"wu","liu")>0);
  assert.equal(c.council.reserves,500);
});

for(const [side,size] of [["liu",1],["wu",5],["cao",20]])test("one year of delegated rule · "+size+" cities",()=>{
  const original=fresh(208,side);
  const first=delegate(original);
  assert.equal(nationalCensus(first).towns,size);
  assert.ok(first.corps.length);
  assert.equal(first.corps.flatMap(c=>c.cities).length,size);
  assert.ok(first.corps.every(c=>c.mission==="defend"&&!c.allowRecruit));
  assert.deepEqual(installAssignments(world,first),first);
  let s=first;
  for(let n=0;n<12;n++){
    s=restore(tick(s,3));
    const b=s.council.books.at(-1);
    assert.equal(b.money,b.start+b.taxes-b.waste-b.administration-b.wages-b.orders+b.other);
    assert.equal(b.grain,b.grainStart+b.harvest-b.distribution-b.spoilage-b.rations-b.transport+b.otherGrain);
    assert.ok(b.orders<=s.council.policy.coins && b.transport<=s.council.policy.grain);
    assert.ok(s.factions[side].grain>=0 && s.factions[side].treasury>=0);
    assert.equal(s.turn,(n+1)*3);
  }
  assert.equal(s.council.books.length,12);
  assert.equal(original.turn,0);
});

test("levies reduce the civilian workforce beyond muster and relief accelerates recovery",()=>{
  const s=fresh();
  const city=s.cities.jiangxia;
  city.troops=2600;
  const w=recruitCityTroops(world,s,city.key);
  const amount=w.cities.jiangxia.recruitment.amount;
  assert.equal(population(city)-population(w.cities.jiangxia),amount);
  const n=tick(w,3);
  assert.ok(productivity(n.cities.jiangxia)<1);
  assert.ok(tick(changeLaw(w,"relief"),6).cities.jiangxia.lostLabor < tick(w,6).cities.jiangxia.lostLabor);
  const retired=resettleVeterans(fresh());
  assert.equal(population(retired.cities.jiangxia)-population(fresh().cities.jiangxia),250);
  assert.equal(estimateFactionEconomy(retired,"liu").garrisonTroops,2840);
});

test("three adversaries redirect for supply failure and remember lost borders",()=>{
  const s=fresh();
  setCouncilRivals(s,{});
  reviewStrategies(world,s,[]);
  for(const side of ["cao","wu","zhang"]){
    const n=structuredClone(s);
    n.armies.push({faction:side,troops:900,supplyCut:true});
    reviewStrategies(world,n,[]);
    assert.equal(n.council.plans[side].reason,"粮道被截");
    const city=Object.values(n.cities).find(c=>c.owner===side);
    city.owner=s.player;
    recordBorderChanges(n,s);
    assert.ok(trust(n,side,s.player)<-25);
    assert.throws(()=>executeDiplomacy(world,n,side,"alliance"),/失约/);
    assert.ok(trust(repairTies(world,n,side),side,s.player)>trust(n,side,s.player));
  }
  assert.ok(tick(s,6).treaties.some(t=>t.kind==="alliance"&&!t.sides.includes("liu")));
});

test("a broken promise blocks re-alliance, a funded reparation restores it",()=>{
  let s=executeDiplomacy(world,fresh(),"wu","alliance");
  s=executeDiplomacy(world,s,"wu","break");
  assert.throws(()=>executeDiplomacy(world,s,"wu","alliance"));
  const t=repairTies(world,s,"wu");
  assert.equal(t.factions.wu.treasury,s.factions.wu.treasury+20);
  assert.ok(executeDiplomacy(world,t,"wu","alliance").treaties.length);
});

test("an influential governor gives warning and accepts a reward or secedes",()=>{
  const s=fresh();
  const key=s.cities.jiangxia.governor;
  s.officers[key].loyalty=38;
  s.turn=3;
  settleHouse(world,s,[]);
  assert.equal(s.officers[key].warnedAt,3);
  const saved=handleMinister(s,key,"honour");
  saved.turn=s.turn=9;
  settleHouse(world,saved,[]);
  settleHouse(world,s,[]);
  assert.equal(saved.cities.jiangxia.owner,"liu");
  assert.equal(s.cities.jiangxia.owner,"local-jiangxia");
  assert.ok(!Object.values(s.courtOffices.liu).includes(key));
});

test("angry itinerants refuse without taking money; under good rule a local volunteers",()=>{
  const s=fresh();
  s.wanderingOfficers[0].city="jiangxia";
  const guest=s.wanderingOfficers[0];
  s.factions.liu.fatigue=66;
  assert.throws(()=>recruitWanderingOfficer(world,s,guest.id),/出仕/);
  s.factions.liu.fatigue=0;
  s.turn=9;
  s.council.rule.stable=3;
  s.cities.jiangxia.publicOrder=92;
  const after=settleHouse(world,s,[]);
  assert.equal(after.factions.liu.treasury,s.factions.liu.treasury);
  assert.ok(Object.values(after.officers).some(o=>o.name===guest.name));
});

test("battle settlements charge only once and follow officers back to the same report",()=>{
  const before=fresh();
  const s=structuredClone(before);
  s.battleReports.push({id:"test",attacker:{faction:"liu",officer:"关羽"},defender:{faction:"cao"},
    winnerFaction:"cao",losses:{winner:90,loser:380},locationKey:"jiangxia"});
  settleBattles(before,s);
  settleBattles(before,s);
  assert.equal(s.factions.liu.treasury,before.factions.liu.treasury-4);
  assert.equal(s.battleReports[0].aftermath.sides[0].losses,380);
  assert.equal(Object.values(s.officers).find(o=>o.name==="关羽").lastBattle,"test");
});

test("new ledgers and city data reject corrupt portable saves",()=>{
  const s=tick(fresh(),3);
  assert.throws(()=>restore({...s,council:{...s.council,books:[{}]}}));
  s.cities.jiangxia.civilians=-1;
  assert.throws(()=>restore(s));
});

test("vacant fronts require a connected courier and a spare general, including across a save",()=>{
  const s=fresh();
  const towns=[s.cities.xu,s.cities.runan];
  const general=Object.values(s.officers).find(o=>o.city==="runan" && o.faction==="cao");
  general.city="xu";
  towns[1].commander=towns[1].governor=null;
  staffRivalFront(world,s,"cao",towns,"runan");
  assert.equal(s.officerTransfers.length,0);
  const companion=Object.values(s.officers).find(o=>o.city==="shouchun" && o.faction==="cao");
  companion.city="xu";
  towns[0].commander=companion.key;
  s.sieges.xu={};
  staffRivalFront(world,s,"cao",towns,"runan");
  assert.equal(s.officerTransfers.length,0);
  delete s.sieges.xu;
  staffRivalFront(world,s,"cao",towns,"runan");
  assert.equal(s.officerTransfers.length,1);
  assert.equal(general.city,null);
  assert.equal(general.transferringTo,"runan");
  const loaded=restore(s);
  tickOfficerTransfers(world,loaded);
  assert.equal(loaded.officers[general.key].city,"runan");
  assert.equal(loaded.officers[companion.key].city,"xu");
  assert.equal(loaded.officerTransfers.length,0);
});

test("two trained columns coordinate only if both are ready and their shared supplies cover the march",()=>{
  const s=fresh();
  for (const c of Object.values(s.cities)) {
    if (!["liu","cao"].includes(c.owner)) c.troops=6000;
    if (c.owner==="cao") c.troops=1400;
  }
  for (const k of ["runan","xiangyang"]) Object.assign(s.cities[k],{
    troops:3200, training:82, publicOrder:88, morale:90, troopType:"infantry"
  });
  const attack=state=>tick(state,1).armies.filter(a=>a.faction==="cao" && a.targetCity==="jiangxia");
  const columns=attack(s);
  assert.equal(columns.length,2);
  assert.equal(new Set(columns.map(a=>a.from)).size,2);
  const lean=structuredClone(s);
  lean.factions.cao.grain=35;
  assert.equal(attack(lean).length,0);
  s.cities.runan.training=44;
  assert.equal(attack(s).length,0);
});

test("edict and event volunteers enter the register without creating a free garrison",async()=>{
  const { HISTORICAL_EVENTS_V3, resolveEventChoice }=await import("../dist/v2/events.js");
  const event=HISTORICAL_EVENTS_V3.find(e=>e.choices.some(c=>c.volunteers));
  const index=event.choices.findIndex(c=>c.volunteers);
  const s=fresh();
  s.pendingEvent={id:event.id,icon:"",title:event.title};
  const n=resolveEventChoice(world,s,index);
  assert.equal(n.cities.jiangxia.troops,s.cities.jiangxia.troops);
  assert.ok(population(n.cities.jiangxia)>population(s.cities.jiangxia));
  assert.match(n.lastTurnEvents[0].text,/征募/);
});
