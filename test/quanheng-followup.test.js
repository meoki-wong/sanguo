import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {beginStudy,markStudy,summary,trackTurn} from "../dist/v2/field-study.js";
import {aggregate} from "../scripts/trial-results.mjs";
import {drill,volleys} from "../dist/v2/formation-motion.js";
import {autoResolveTacticalSpec} from "../dist/v2/tactical.js";
import {HERO_PORTRAIT_FILES} from "../dist/v2/portraits.js";
import {enrichWorld} from "../dist/personnel.js";
import {createGameV2,advanceDekad} from "../dist/v2/engine.js";
import {openRealm} from "../dist/v2/realm.js";
import {ratify,proposals} from "../dist/v2/league.js";
import {owedCampaign} from "../dist/v2/balance-of-power.js";
const dist=new URL("../dist/",import.meta.url);
const world=enrichWorld(JSON.parse(readFileSync(new URL("assets/world.json",dist))));
const start=seed=>openRealm(world,createGameV2(world,199,"biao",{council:true,difficulty:"standard"}),"sovereign","commerce",seed);
const step=s=>advanceDekad(world,s,{allowTacticalPrompt:true});
test("a promise requires delivered grain, a valid alliance and a new supplied army",()=>{
  let s=start(5);
  const offer=proposals(world,s)[0];
  s=ratify(world,s,offer.id);
  assert.equal(owedCampaign(s,"cao"),undefined);
  s=step(step(step(s)));
  const pact=owedCampaign(s,"cao");
  assert.equal(pact.enemy,"yuan");
  const a={id:"before",faction:"cao",stance:"attack",targetCity:"ye",troops:900};
  s.armies.push(a);
  pact.roles[1].existing.push("before");
  assert.ok(owedCampaign(s,"cao"));
  a.id="new";a.supplyCut=true;
  assert.ok(owedCampaign(s,"cao"));
  a.supplyCut=false;
  assert.equal(owedCampaign(s,"cao"),undefined);
  s.armies.pop();s.treaties=[];
  assert.equal(owedCampaign(s,"cao"),undefined);
});
test("a supplied expedition can remuster after defending home, without guaranteeing success",()=>{
  let success=0,paid=0;
  for(let i=0;i<20;i++){
    let s=start(i);
    const offer=proposals(world,s)[0];
    assert.equal(offer.enemy,"yuan");assert.equal(offer.buyer,"cao");
    s=ratify(world,s,offer.id);
    const pact=s.council.realm.leagues.find(l=>l.sides.includes("biao"));
    let relieved=false;
    for(let n=0;n<18;n++){
      s=step(s);
      relieved||=s.armies.some(a=>a.faction==="cao"&&a.targetCity==="shouchun"&&a.stance==="reinforce");
    }
    const end=s.council.realm.history.find(l=>l.id===pact.id);
    if(i===5){assert.ok(relieved);assert.ok(end.roles[1].proof);}
    if(end.result==="履约"){
      assert.ok(end.roles[1].proof);assert.equal(end.paid,undefined);success++;
    }else{
      assert.equal(end.result,"部分履行");assert.ok(end.paid>=0&&end.paid<=12);paid++;
    }
  }
  assert.ok(success>=17);assert.ok(paid>0);
});
test("cover pledges never requisition a second attack column",()=>{
  let s=start(0);
  s=ratify(world,s,proposals(world,s)[0].id,true);
  for(let i=0;i<9;i++){s=step(s);assert.equal(owedCampaign(s,"cao"),undefined);}
});
test("battle atlases, portrait mapping and published material have verifiable hashes",()=>{
  const registry=JSON.parse(readFileSync(new URL("asset-records.json",dist)));
  const root=new URL("assets/",dist);
  const paths=readdirSync(root,{recursive:true,withFileTypes:true}).filter(x=>x.isFile());
  assert.equal(paths.length,Object.keys(registry).length);
  for(const [path,entry] of Object.entries(registry)){
    assert.ok(entry.source);
    assert.equal(createHash("sha256").update(readFileSync(new URL(path,root))).digest("hex"),entry.sha256,path);
    if(path.endsWith(".webp")&&path!=="relief.webp"){
      assert.equal(entry.source,"ImageGen");
      assert.match(entry.originalSha256,/^[a-f0-9]{64}$/);
    }
  }
  for(const file of Object.values(HERO_PORTRAIT_FILES))assert.ok(registry["portraits/"+file]?.original);
  assert.equal(paths.some(f=>f.name.endsWith(".jpg")),false);
});
test("release phases match arrows, oars and engines, melee ranks don't fire arrows",()=>{
  const squads=["infantry","cavalry","navy","archer","siege"].flatMap((type,lane)=>["player","enemy"].map(side=>({side,type,lane,x:side==="player"?145:600,y:lane*30})));
  const sim={squads,projectiles:[],wall:0};
  for(let i=1;i<=120;i++)volleys(sim,i,false,true,"plain");
  assert.ok(sim.projectiles.some(x=>x.stone));
  assert.ok(sim.projectiles.some(x=>!x.stone));
  assert.ok(sim.projectiles.every(x=>x.y>30));
  assert.notDeepEqual(drill("cavalry",2,true,40),drill("infantry",2,true,40));
});
for(const [place,type] of [["river","navy"],["pass","archer"],["plain","cavalry"],["siege","siege"]]){
  test(place+" rendering preserves exact simulated outcome and command clock",()=>{
    const side={troops:4000,troopType:type,command:83,training:77,fatigue:7,stance:"heyi",morale:90};
    const spec={kind:place==="siege"?"siege":"field",terrain:place==="siege"?"plain":place,
      wall:280,wallMax:380,weather:{key:"rain"},playerSide:{...side,role:"attacker"},enemySide:{...side,troopType:"infantry",troops:3600}};
    const r=autoResolveTacticalSpec(spec,[{tick:17,id:"fire_attack"}]);
    assert.ok(r.timeline.length);
    assert.deepEqual(autoResolveTacticalSpec(spec,r.timeline),r);
  });
}
const today=Date.UTC(2026,11,17,4),day=86400000;
function scenario(){
  const row=beginStudy("123-456-789","new","touch",today);
  row.run="private";
  markStudy(row,"start",today);
  for(const key of ["delegate","advance","ledger","receipt"])markStudy(row,key,today+100000);
  markStudy(row,"graduate",today+400000);row.baseline=15;
  return row;
}
test("cross-day evidence requires three new turns from the same save and never exports the run marker",()=>{
  const row=scenario();
  trackTurn(row,"wrong",25,today+day);
  trackTurn(row,row.run,17,today+day);
  assert.ok(!row.continued);
  trackTurn(row,row.run,18,today+day);
  const r=summary(row,today+day);
  assert.ok(r.anotherMonth);assert.ok(!JSON.stringify(r).includes("private"));
});
test("retention deduplicates opt-in records, excludes device trials and right-censored reports",()=>{
  const row=scenario();
  markStudy(row,"return",today+day);
  markStudy(row,"return",today+7*day);
  const final=summary(row,today+8*day);
  const unfinished=summary(scenario(),today+day*5);
  const result=aggregate([final,final,{...unfinished,code:"33-44-55"},{...final,code:"1-2-3",mode:"device"}]);
  assert.equal(result.optIns,2);
  assert.deepEqual(result.seventhDay,{denominator:1,count:1});
  assert.equal(result.pendingSevenDays,1);
  assert.equal(result.firstTime.touch.withinTenMinutes,2);
  assert.throws(()=>aggregate([{}]));
  assert.equal(aggregate([]).nextDay.denominator,0);
});
