import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {enrichWorld} from "../dist/personnel.js";
import {advanceDekad,appointOfficer,createGameV2,deserializeStateV2,dispatchArmy,executeDiplomacy} from "../dist/v2/engine.js";
import {appointRegionalGovernor} from "../dist/v2/delegation.js";
import {appointCourtOffice} from "../dist/v2/court.js";
import {issueCouncilPlan,councilBalance,recommendedMandates} from "../dist/v2/national-council.js";
import {grievance,relieveTown,settleUnrest} from "../dist/v2/unrest.js";
import {withdrawCutColumn,findRelief} from "../dist/v2/general-staff.js";
import {runPrefectures} from "../dist/v2/prefectures.js";

const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const fresh=(year=208,player="liu")=>createGameV2(world,year,player,{council:true});
const load=s=>deserializeStateV2(world,JSON.stringify(s));
function tick(s,n=3) {
  for(let i=0;i<n;i++) s=advanceDekad(world,s,{skipAi:true});
  return load(s);
}

test("an allowance is a ceiling, not a payment or monthly income, and only turns over when the next month starts",()=>{
  const s=fresh();
  const proposed=issueCouncilPlan(s,"steward",{coins:44,civil:24,retainCoins:110});
  assert.deepEqual(s.factions,proposed.factions);
  assert.equal(councilBalance(proposed).coins,12);
  const paid=tick(issueCouncilPlan(s,"defend",{},recommendedMandates("defend")));
  assert.equal(councilBalance(paid).coins,12);
  assert.equal(councilBalance(paid,paid.council.policy,4).coins,36);
  assert.throws(()=>issueCouncilPlan(s,"defend",{coins:10,civil:11}));
});

for (const role of ["develop","balanced","recruit","governor","commander","grand_general"]) {
  test(role+" may raise one regular levy despite zero civil funds, with no free or duplicate conscripts",()=>{
    let s=issueCouncilPlan(fresh(),"advance",{coins:22,grain:16,civil:0,recruits:110});
    const c=s.cities.jiangxia;
    c.troops=700;
    if (role==="grand_general") s=appointCourtOffice(s,role,s.courtOffices.liu.grand_general);
    else if (["governor","commander"].includes(role)) s=appointOfficer(s,c.key,role,c[role]);
    else s=appointRegionalGovernor(world,s,c.region,c.governor,role,0);
    const a=tick(s);
    const b=a.cities.jiangxia;
    assert.equal(b.troops,700);
    assert.equal(b.recruitment.amount,110);
    assert.equal(b.recruitment.remaining,3);
    assert.equal(a.council.month.recruits,110);
    assert.equal(a.council.month.civil,0);
    assert.equal(a.council.month.coins,22);
    assert.equal(a.council.month.grain,16);
    assert.ok(a.council.officeReports.some(r=>r.done && r.text.includes("征 110 人")));
    assert.equal(tick(a).cities.jiangxia.troops,810);
  });
}

test("a provincial reserve, opt-out, closed quota, and siege each stop the governor and give a reason",()=>{
  let s=fresh();
  const c=s.cities.jiangxia;
  c.troops=600;
  s=issueCouncilPlan(appointRegionalGovernor(world,s,c.region,c.governor,"recruit",0),"advance");
  for (const [setup,reason] of [
    [n=>n.governors[c.region].budgetReserve=500,/留备/],
    [n=>n.council.officialLevy=false,/关闭/],
    [n=>n.council.policy.recruits=0,/额度/],
    [n=>n.sieges.jiangxia={},/围困/],
  ]) {
    const n=structuredClone(s);
    setup(n);
    n.turn=3;
    runPrefectures(world,n,[]);
    assert.ok(!n.cities.jiangxia.recruitment);
    assert.ok(n.council.officeReports.some(r=>!r.done && reason.test(r.text)));
  }
});

test("a governor can refill posts, restore order, and pay aid from the same civil allowance",()=>{
  const seed=fresh();
  const home=seed.cities.jiangxia;
  const s=issueCouncilPlan(appointRegionalGovernor(world,seed,home.region,home.governor,"balanced",0),
    "steward",{civil:12,coins:12});
  Object.assign(s.cities.jiangxia,{commander:null,unrest:50,publicOrder:42});
  const n=tick(s);
  assert.ok(n.cities.jiangxia.commander);
  assert.equal(n.council.month.civil,12);
  assert.ok(n.council.officeReports.some(r=>r.done && r.text.includes("赈济")));
  assert.ok(n.cities.jiangxia.unrest<45);
});

test("a long-held town can revolt after warning, recover with relief, and field a working local command",()=>{
  const s=fresh(199,"cao");
  const home=s.cities.shouchun;
  Object.assign(home,{publicOrder:5,troops:300,governor:null,commander:null});
  s.factions.cao.taxLevel="high";
  for(const turn of [3,6]) {
    s.turn=turn;
    settleUnrest(world,s,[]);
  }
  assert.equal(home.warnedUnrest,6);
  assert.equal(home.owner,"cao");
  assert.equal(s.council.receipts.filter(r=>r.kind==="civil-warning").length,1);
  const saved=relieveTown(world,load(s),home.key);
  assert.equal(saved.factions.cao.treasury,s.factions.cao.treasury-12);
  assert.throws(()=>relieveTown(world,saved,home.key));
  saved.factions.cao.taxLevel="normal";
  saved.factions.cao.law="relief";
  saved.cities.shouchun.publicOrder=80;
  for(const turn of [9,12]) {
    s.turn=saved.turn=turn;
    settleUnrest(world,s,[]);
    settleUnrest(world,saved,[]);
    if (turn===9) assert.equal(home.owner,"cao");
  }
  assert.equal(home.owner,"local-shouchun");
  assert.equal(saved.cities.shouchun.owner,"cao");
  assert.equal(s.council.factions[home.owner].cause,"popular");
  assert.equal(s.officers[home.commander].faction,home.owner);
  assert.equal(home.troops,300);
  assert.ok(advanceDekad(world,load(s)).council.plans[home.owner]);
  const corrupt=structuredClone(s);
  corrupt.cities.shouchun.unrest=101;
  assert.throws(()=>load(corrupt));
});

test("same unrest applies to rivals, but no uprising while under siege and no imperial funds are taken",()=>{
  const n=fresh();
  const c=n.cities.shouchun;
  const before=n.factions.liu.treasury;
  Object.assign(c,{publicOrder:18,unrest:85,warnedUnrest:0});
  n.turn=6;
  n.sieges[c.key]={};
  assert.ok(grievance(n,c).hold);
  settleUnrest(world,n,[]);
  assert.equal(c.owner,"cao");
  delete n.sieges[c.key];
  n.turn=9;
  const troops=c.troops;
  settleUnrest(world,n,[]);
  assert.equal(c.owner,"local-shouchun");
  assert.equal(n.factions.liu.treasury,before);
  assert.equal(c.troops,troops);
  assert.equal(n.council.crisis,null);
});

function attack() {
  const s=fresh(199,"ce");
  s.cities.shouchun.troops=750;
  s.cities.moling.troops=4000;
  return dispatchArmy(world,s,{from:"moling",to:"shouchun",troops:2400,officer:s.cities.moling.commander,stance:"attack"});
}
test("local commanders read a march before siege, send a funded relief column and leave reserves",()=>{
  const initial=attack();
  const n=advanceDekad(world,initial);
  assert.equal(n.council.rivals.cao.source,"rules");
  assert.equal(n.council.plans.cao.kind,"relieve");
  assert.equal(n.council.plans.cao.target,"shouchun");
  assert.match(n.council.plans.cao.action,/驰援/);
  const column=n.armies.find(a=>a.faction==="cao" && a.stance==="reinforce" && a.targetCity==="shouchun");
  assert.ok(column);
  assert.equal(initial.cities[column.from].troops-n.cities[column.from].troops,column.troops);
  assert.ok(n.cities[column.from].troops>=480);
  assert.ok(n.factions.cao.grain<initial.factions.cao.grain);
  initial.factions.cao.grain=0;
  assert.equal(findRelief(world,initial,"cao",Object.values(initial.cities).filter(c=>c.owner==="cao"),initial.cities.shouchun),undefined);
});

test("cut supply triggers a real retreat, and a winning rival rejects a cheap ceasefire until exhausted",()=>{
  const s=attack();
  const a=s.armies[0];
  Object.assign(a,{supplyCut:true,grain:3,progress:.75});
  assert.equal(withdrawCutColumn(world,s,a,[]),true);
  assert.equal(a.stance,"retreat");
  assert.equal(a.targetCity,"moling");
  assert.equal(a.progress,.25);
  const n=attack();
  n.player="cao";
  assert.throws(()=>executeDiplomacy(world,n,"ce","truce"),/上风/);
  n.factions.ce.fatigue=60;
  const signed=executeDiplomacy(world,n,"ce","truce");
  assert.equal(signed.armies[0].stance,"retreat");
  assert.equal(signed.treaties.at(-1).kind,"truce");
});
