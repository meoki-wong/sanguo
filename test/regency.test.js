import {dilemma,settleDilemma,assessment} from "../dist/v2/annals.js";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {enrichWorld} from "../dist/personnel.js";
import {advanceDekad,createGameV2,deserializeStateV2,executeDiplomacy} from "../dist/v2/engine.js";
import {decide,petitions,govern,decree,character} from "../dist/v2/regency.js";
import {covenant,settlePacts} from "../dist/v2/compacts.js";
import {authorizeWar,changeWar,frontTargets,warPlan} from "../dist/v2/expeditions.js";
import {season,serviceTypes} from "../dist/v2/seasons.js";
import {estimateFactionEconomy} from "../dist/v2/court.js";
import {seal,unseal} from "../dist/v2/cloud-save.js";
import {lineReserve} from "../dist/v2/general-staff.js";
const world=enrichWorld(JSON.parse(readFileSync("dist/assets/world.json")));
const start=(side="cao",year=199)=>createGameV2(world,year,side,{council:true});
const restore=s=>deserializeStateV2(world,JSON.stringify(s));
const cities=s=>Object.values(s.cities).filter(c=>c.owner===s.player);
function tick(s,n=3,skipAi=true){
  for(let i=0;i<n&&s.outcome==="ongoing";i++)s=advanceDekad(world,s,{skipAi});
  return restore(s);
}

test("a memorial can be deferred or acted on once without changing the original game",()=>{
  const s=start();
  const list=petitions(world,s);
  const r=list.find(x=>x.id.startsWith("canal-"));
  const deferred=decide(world,s,r.id,false);
  assert.equal(deferred.factions.cao.treasury,s.factions.cao.treasury);
  assert.throws(()=>decide(world,deferred,r.id,true));
  const approved=decide(world,s,r.id,true);
  assert.equal(approved.cities[r.city].waterworks,108);
  assert.equal(approved.factions.cao.treasury,s.factions.cao.treasury-18);
  assert.ok(!s.cities[r.city].waterworks);
  const n=decide(world,s,"seats",true);
  assert.equal(n.council.mode,"limited");
  assert.ok(n.corps.length && Object.keys(n.governors).length);
  const direct=tick(govern(world,n,"direct"));
  assert.ok(!direct.council.month?.coins);
  assert.ok(!direct.council.officeReports?.length);
});

test("fiscal year, spring strain and trade interruptions have visible effects on stores",()=>{
  const s=start();
  s.turn=9;
  const spring=estimateFactionEconomy(s,"cao");
  s.turn=27;
  assert.ok(estimateFactionEconomy(s,"cao").grossGrain>spring.grossGrain*2);
  assert.equal(season(s.turn).name,"秋收");
  const pact=covenant(world,s,"yuan","trade");
  const settled=tick(pact);
  assert.equal(settled.factions.cao.trades,5);
  assert.ok(settled.council.books.at(-1).trade>=5);
  assert.throws(()=>covenant(world,pact,"yuan","trade"));
  for(const c of cities(pact))pact.sieges[c.key]={};
  settlePacts(world,pact,[]);
  assert.ok(pact.council.compacts[0].blocked);
});

for(const [mode,time] of Object.entries({levy:2,regular:3,household:4,farm:5}))test("commissioned "+mode+" deducts real manpower and observes training",()=>{
  const s=govern(world,start("liu",208),"limited");
  s.council.service=mode;
  s.council.policy.civil=0;
  s.council.policy.recruits=90;
  const c=s.cities.jiangxia;
  c.troops=700;
  const ordered=tick(s);
  const batch=ordered.cities.jiangxia.recruitment;
  assert.equal(batch.mode,mode);
  assert.equal(batch.remaining,time);
  assert.equal(batch.amount,90);
  assert.equal(ordered.council.month.lines.levies.coins,serviceTypes[mode].goldCost||22);
  assert.equal(ordered.cities.jiangxia.troops,700);
  const done=tick(ordered,time);
  assert.equal(done.cities.jiangxia.troops,790);
  if(mode==="farm")assert.equal(done.cities.jiangxia.farmGuard,90);
  if(mode==="household")assert.equal(done.cities.jiangxia.household,90);
});

test("199 Yuan retains a defensive line and every reinforcement preserves the donor",()=>{
  let s=govern(world,start("yuan"),"limited");
  for(let t=0;t<108;t++){
    const b=s;
    s=advanceDekad(world,s);
    for(const a of s.armies.filter(x=>x.faction==="yuan"&&x.homeGuard&&!b.armies.some(old=>old.id===x.id))){
      const c=b.cities[a.route[0]];
      assert.ok(c.troops-a.troops>=Math.min(1450,lineReserve(world,b,c,a.targetCity)));
    }
  }
  assert.ok(cities(s).length>=3);
  assert.ok(s.council.defence.lines.length);
  restore(s);
});

test("a real delegated campaign assembles, marches, conquers and integrates Ye",()=>{
  const s=govern(world,start(),"full");
  assert.ok(frontTargets(world,s).includes("ye"));
  const plan=warPlan(world,s,"ye");
  assert.ok(plan.stop);
  let n=authorizeWar(world,s,"ye","concert");
  assert.throws(()=>authorizeWar(world,n,"ye","concert"));
  let marched=false;
  for(let i=0;i<42&&n.council.operation;i++){
    n=tick(n,1,false);
    if(n.armies.some(a=>a.operation&&a.stance==="attack"))marched=true;
  }
  assert.ok(marched);
  assert.equal(n.cities.ye.owner,"cao");
  assert.equal(n.council.wars[0].phase,"功成");
  assert.ok(n.council.wars[0].grain>0);
  assert.ok(n.council.transitions.ye.finished);
  assert.ok(!s.council.operation);
});

test("campaign pause and cancellation preserve opted-out authority",()=>{
  const s=govern(world,start("ce"),"limited");
  const plan=authorizeWar(world,s,"shouchun","raid");
  const paused=changeWar(plan,"pause",world);
  assert.equal(tick(paused,1).council.operation.phase,"暂缓");
  const live=tick(plan,1);
  assert.ok(live.armies.some(a=>a.operation));
  const canceled=restore(changeWar(live,"recall",world));
  assert.ok(!canceled.council.operation);
  assert.ok(!canceled.armies.some(a=>a.operation&&a.stance==="attack"));
  assert.throws(()=>authorizeWar(world,govern(world,s,"direct"),"shouchun","raid"));
});

test("only the selected local officer earns the patent and a second audit is refused",()=>{
  const s=start(),id=s.courtOffices.cao.grand_general;
  const o=s.officers[id];
  o.diverted=12;
  const n=decree(s,id,"audit");
  assert.equal(n.factions.cao.treasury,s.factions.cao.treasury);
  assert.throws(()=>decree(n,id,"audit"));
  const m=decree(n,id,"patent");
  assert.equal(character(m,m.officers[id]).clout,character(s,o).clout+10);
  assert.equal(m.officers[id].rankGrant,1);
});

test("alliances can coordinate military pressure, while hostages actually leave and return",()=>{
  const s=start();
  const allied=executeDiplomacy(world,s,"yuan","alliance");
  const kin=covenant(world,allied,"yuan","kin");
  assert.equal(kin.treaties.find(t=>t.sides.includes("yuan")).expires,72);
  const league=covenant(world,kin,"yuan","league",null,"biao");
  assert.equal(league.council.coalitions.yuan.enemy,"biao");
  const pledge=covenant(world,s,"yuan","pledge");
  const ids=pledge.council.compacts[0].officers;
  assert.ok(ids.every(id=>pledge.officers[id].capturedBy&&!pledge.officers[id].city));
  const after=tick(pledge,18);
  assert.ok(ids.every(id=>!after.officers[id].capturedBy&&after.officers[id].city));
});

test("border settlement hands over the garrison and truce bars further attacks",()=>{
  const s=govern(world,start(),"full");
  const key="puyang";
  const n=restore(covenant(world,s,"yuan","cede",key));
  assert.equal(n.cities[key].owner,"yuan");
  assert.equal(n.cities[key].troops,s.cities[key].troops);
  assert.ok(!n.corps.some(c=>c.cities.includes(key)));
  assert.ok(!frontTargets(world,n).includes("ye"));
  assert.throws(()=>covenant(world,n,"yuan","support","ye"));
  const x=covenant(world,s,"yuan","support","ye");
  assert.equal(x.cities.ye.unrest,18);
});

test("each era can settle one court dilemma exactly once and keep the decision on reload",()=>{
  const seen=new Set();
  for(const era of world.scenarios){
    const s=start(era.factions[0].key,era.year);
    seen.add(dilemma(world,s).name);
    for(const i of [0,1]){
      const n=restore(settleDilemma(world,s,i));
      assert.equal(dilemma(world,n),undefined);
      assert.throws(()=>settleDilemma(world,n,1-i));
      assert.equal(assessment(n).gain,0);
    }
    assert.ok(!s.council.annal);
  }
  assert.equal(seen.size,11);
});

test("a local ceiling limits only the governor, within the common national account",()=>{
  const s=govern(world,start("liu",208),"limited");
  const seat=s.cities.jiangxia;
  seat.troops=700;
  s.governors[seat.region].spendingCap=0;
  const held=tick(s);
  assert.equal(held.council.districts[seat.region].coins,0);
  assert.ok(!held.cities.jiangxia.recruitment);
  s.governors[seat.region].spendingCap=22;
  const paid=tick(s);
  assert.equal(paid.council.districts[seat.region].coins,22);
  assert.equal(paid.council.districts[seat.region].grain,16);
  assert.ok(paid.cities.jiangxia.recruitment);
  assert.ok(paid.council.month.coins>=22);
});

test("portable saves reject invalid commands and decrypt only with the original phrase",async()=>{
  const s=govern(world,start(),"full");
  assert.throws(()=>restore({...s,council:{...s.council,operation:{}}}));
  const secret="temporary test passphrase";
  const raw=JSON.stringify(s);
  const blob=await seal(raw,secret);
  assert.ok(!blob.includes('"player":"cao"'));
  assert.equal(await unseal(blob,secret),raw);
  await assert.rejects(()=>unseal(blob,secret+"wrong"));
});
