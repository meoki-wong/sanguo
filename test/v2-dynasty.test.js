import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {enrichWorld} from "../dist/personnel.js";
import {advanceDekad,createGameV2,deserializeStateV2} from "../dist/v2/engine.js";
import {govern} from "../dist/v2/regency.js";
import {authorizeWar} from "../dist/v2/expeditions.js";
import {issueCouncilPlan,recommendedMandates} from "../dist/v2/national-council.js";
const world=enrichWorld(JSON.parse(readFileSync("dist/assets/world.json")));
const fresh=(year=199,k="cao")=>createGameV2(world,year,k,{council:true});
const load=s=>deserializeStateV2(world,JSON.stringify(s));
const run=(s,n,skipAi=true)=>{
  for(let t=0;t<n;t++)s=advanceDekad(world,s,{skipAi});
  return load(s);
};

test("199: a signed settlement has first claim on the next monthly appropriation, including after save/load",()=>{
  const stock=issueCouncilPlan(fresh(),"defend",{},{...recommendedMandates("defend"),autoRecruit:true});
  const start=run(authorizeWar(world,govern(world,stock,"full"),"ye","concert"),15,false);
  assert.equal(start.cities.ye.owner,"cao");
  for(const limit of [36,39,54]){
    let s=load(start);
    s.council.policy.coins=limit;
    for(let i=1;i<=3;i++){
      s=run(s,3,false);
      const m=s.council.month;
      assert.equal(s.council.transitions.ye.progress,i);
      assert.equal(m.lines.recovery.coins,3);
      assert.equal(m.lines.recovery.grain,5);
      assert.ok(m.coins<=limit&&m.grain<=78);
    }
    assert.ok(s.council.transitions.ye.finished);
  }
});

import {commandFront,commissionFront,fronts,frontTargets} from "../dist/v2/expeditions.js";
import {assignCharter,installRegime,openMonth,provinces} from "../dist/v2/dynasty.js";
import {camps,conclude,reign,audience} from "../dist/v2/succession.js";
import {employment,reap,offers,purchase,reconcile} from "../dist/v2/province.js";
import {sighting,scout} from "../dist/v2/signals.js";
import {pickCouncilHeir,resumeCouncilCampaign,secede} from "../dist/v2/national-council.js";
import {archiveService} from "../api/archive.js";
import {createHash} from "node:crypto";
import {accountProof} from "../dist/v2/archive-client.js";
import {seal,unseal} from "../dist/v2/cloud-save.js";
const realm=()=>installRegime(world,fresh(),"sovereign");

test("four simultaneous fronts keep independent orders and cannot duplicate an axis or overspend",()=>{
  let s=realm();
  const goals=frontTargets(world,s).slice(0,5);
  assert.equal(goals.length,5);
  for(const key of goals.slice(0,4))s=commissionFront(world,s,key,"concert");
  assert.throws(()=>commissionFront(world,s,goals[4],"concert"));
  const keys=fronts(s).map(o=>o.id);
  s=commandFront(world,s,keys[2],"lead");
  s=commandFront(world,s,keys[1],"pause");
  assert.equal(s.council.operation.id,keys[2]);
  assert.ok(fronts(s).find(o=>o.id===keys[1]).paused);
  s=run(s,2);
  assert.ok(s.council.month.columns<=s.council.policy.columns);
  assert.ok(s.council.month.grain<=s.council.policy.grain);
  s=commandFront(world,s,keys[2],"recall");
  assert.equal(fronts(s).length,3);
  assert.throws(()=>commissionFront(world,s,goals[1],"concert"));
  assert.equal(load(s).council.operation.id,keys[0]);
});

test("personal oversight cancels autonomous offensives and manual quotas persist",()=>{
  let s=installRegime(world,fresh(),"watch","unite");
  s=govern(world,s,"direct");
  assert.equal(s.council.dynasty.mode,"personal");
  s=issueCouncilPlan(s,"restore",{coins:41});
  s.turn=4;openMonth(s);
  assert.equal(s.council.policy.coins,41);
  assert.equal(run(s,5).council.operation,undefined);
});

test("a scout replaces a false troop estimate only within its observation window",()=>{
  const s=realm();
  s.cities.ye.decoyUntil=9;s.cities.ye.decoyOwner="yuan";
  const seen=sighting(s,"cao",s.cities.ye);
  assert.equal(seen.exact,false);
  const n=scout(world,s,"ye");
  assert.equal(sighting(n,"cao",n.cities.ye).number,n.cities.ye.troops);
  assert.equal(n.factions.cao.treasury,s.factions.cao.treasury-10);
  n.turn=6;assert.equal(sighting(n,"cao",n.cities.ye).exact,false);
});
test("trade is paid at origin, travels for three dekads, and uses only actual stocks",()=>{
  const s=run(realm(),3);
  s.council.compacts=[{type:"trade",other:"yuan",until:39}];
  const m=offers(world,s).find(t=>t.type==="grain");
  const n=purchase(world,s,m.from,m.to,m.type);
  assert.equal(n.factions.yuan.grain,s.factions.yuan.grain-24);
  assert.equal(n.factions.cao.grain,s.factions.cao.grain);
  n.turn+=3;reap(world,n,[]);
  assert.equal(n.factions.cao.grain,s.factions.cao.grain+24);
  assert.equal(load(n).council.dynasty.merchants.length,0);
  const t=employment(n.cities.xu);
  assert.equal(t.farm+t.traders+t.craft+t.dependents+t.uprooted,t.total);
});
test("reconciliation restores an isolated revolt with a binding local agreement",()=>{
  const s=realm();secede(world,s,"xu",[],"popular");
  const n=reconcile(world,s,"xu");
  assert.equal(n.cities.xu.owner,"cao");
  assert.equal(n.factions.cao.treasury,s.factions.cao.treasury-60);
  assert.equal(n.council.transitions.xu.signed,true);
  assert.throws(()=>reconcile(world,n,"xu"));
  load(n);
});
test("schools, blocs, succession, annual snapshots and endings remain playable across save boundaries",()=>{
  let s=realm();
  const party=Object.keys(camps(s))[0],p=camps(s)[party][0];
  s=audience(s,party);
  assert.throws(()=>audience(s,party));
  s=pickCouncilHeir(s,p.key);
  s.council.dynasty.health=1;s.turn=36;reign(world,s,[]);
  assert.equal(s.council.rule.ruler,p.key);
  assert.equal(load(s).council.dynasty.history.length,1);
  assert.throws(()=>conclude(s,"peaceful"));
  s.council.dynasty.streak=36;
  const n=load(conclude(s,"peaceful"));
  assert.equal(n.outcome,"victory");
  assert.equal(resumeCouncilCampaign(n).outcome,"ongoing");
  assert.throws(()=>conclude(resumeCouncilCampaign(n),"peaceful"));
  const g=Object.keys(s.governors)[0];
  assert.equal(assignCharter(s,g,"civil").governors[g].charter,"civil");
  assert.ok(provinces(s).length>=5);
});
test("invalid dynasty records never replace a playable campaign",()=>{
  const s=realm();s.council.dynasty.history=[{turn:99}];
  assert.throws(()=>load(s));
  const n=realm();n.council.dynasty.merchants=[{type:"iron",size:999}];
  assert.throws(()=>load(n));
});

test("account archive defaults off, enforces identity and a revision check on encrypted saves",async()=>{
  const code="b".repeat(64),proof=await accountProof(code);
  const cfg={SAN_ARCHIVE_KEYS:createHash("sha256").update(proof).digest("hex"),
    SAN_ARCHIVE_REDIS_URL:"https://storage.invalid",SAN_ARCHIVE_REDIS_TOKEN:"fixture"};
  const url="https://game.invalid/api/archive";
  assert.equal((await (await archiveService({})(new Request(url))).json()).enabled,false);
  let rev=0,record=null;
  const serve=archiveService(cfg,async (_,init)=>{
    const a=JSON.parse(init.body);
    if(a[0]==="HMGET")return Response.json({result:[String(rev),record]});
    if(Number(a[4])!==rev)return Response.json({result:-1});
    record=a[5];return Response.json({result:++rev});
  });
  const data=await seal(JSON.stringify(fresh()),code);
  const put=(id,r)=>serve(new Request(url,{method:"PUT",headers:{Authorization:"Bearer "+id,"If-Match":String(r)},body:data}));
  assert.equal((await put("a".repeat(64),0)).status,401);
  assert.equal((await put(proof,0)).status,200);
  assert.equal((await put(proof,0)).status,409);
  const other=await serve(new Request(url,{headers:{Authorization:"Bearer "+proof}}));
  const value=await other.json();
  assert.equal(deserializeStateV2(world,await unseal(value.data,code)).player,"cao");
  assert.equal(value.revision,1);
});

import {foundHouse} from "../dist/v2/succession.js";
import {fundCouncilWork,commitments,settleCouncilAdministration} from "../dist/v2/national-council.js";
test("a ward comes of age, takes office and succeeds without duplicating the dynasty",()=>{
  let s=foundHouse(realm());
  assert.throws(()=>foundHouse(s));
  for(let i=1;i<=6;i++){s.turn=i*36;reign(world,s,[]);s=load(s);}
  const child=s.council.dynasty.ward.officer;
  assert.equal(s.officers[child].royal,true);
  s=pickCouncilHeir(s,child);
  s.turn+=36;s.council.dynasty.health=0;
  reign(world,s,[]);
  assert.equal(load(s).council.rule.ruler,child);
  assert.equal(s.council.rule.generation,2);
});
test("joint commitments protect both cities; repeated month close cannot pay twice",()=>{
  const s=realm();s.turn=3;
  for(const k of ["xu","wan"])s.council.transitions[k]={signed:true,policy:"shared",at:1,progress:0,pressure:44,finished:null,from:"yuan",warned:null};
  s.council.policy.coins=12;s.council.policy.civil=12;
  assert.equal(commitments(s).coins,6);
  fundCouncilWork(s,"governors",draft=>{draft.factions.cao.treasury=0;},{civil:true});
  assert.equal(s.council.month.coins,6);
  settleCouncilAdministration(world,s,[]);
  settleCouncilAdministration(world,s,[]);
  assert.equal(s.council.month.coins,12);
  assert.equal(s.council.month.lines.recovery.coins,6);
  assert.equal(commitments(s).coins,0);
  assert.equal(commitments(load(s),4).coins,6);
});
test("an unpaid garrison gives notice before mutiny, unlike peasant revolt",()=>{
  const s=realm(),c=s.cities.xu;
  s.factions.cao.treasury=0;c.morale=50;
  for(let i=1;i<=3;i++){s.turn=i*3;reap(world,s,[]);}
  assert.equal(c.owner,"cao");
  assert.ok(s.council.receipts.some(r=>r.kind==="arrears"&&r.city==="xu"));
  s.turn=12;reap(world,s,[]);
  assert.equal(s.council.factions[c.owner].cause,"mutiny");
  load(s);
});
test("a disloyal military governor must first issue an ultimatum, then can form a breakaway province",()=>{
  const base=realm();
  const region=Object.keys(base.governors).find(key=>provinces(base).filter(c=>c.region===key).length>=2);
  const s=assignCharter(base,region,"military");
  const seats=provinces(s).filter(c=>c.region===region);
  const g=s.governors[region];g.influence=66;
  s.officers[g.officer].loyalty=43;
  for(const c of seats)c.publicOrder=50;
  s.turn=9;reign(world,s,[]);
  assert.equal(g.ultimatum,9);
  assert.equal(seats[0].owner,"cao");
  s.turn=18;reign(world,s,[]);
  assert.notEqual(seats[0].owner,"cao");
  assert.equal(seats[0].owner,seats[1].owner);
  load(s);
});

test("reserve troops do not shuttle between two exposed borders while a third city is under attack",()=>{
  let s=installRegime(world,fresh(199,"yuan"),"sovereign");
  const marches=[];
  for(let t=1;t<=54;t++){
    s=advanceDekad(world,s);
    for(const e of s.lastTurnEvents.filter(e=>e.kind==="reserve-march")){
      assert.ok(!marches.some(r=>r.turn>=t-6&&e.text.startsWith(cityNameV2(world,r.city))&&r.text.startsWith(cityNameV2(world,e.city))));
      marches.push(e);
    }
  }
  assert.ok(provinces(s).length>=4);
});
import {cityNameV2} from "../dist/v2/constants.js";
