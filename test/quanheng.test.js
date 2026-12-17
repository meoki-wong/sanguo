import test from "node:test";
import assert from "node:assert/strict";
import {provinceOutlook,changeLimit,guardPledge,militaryProof,diversion} from "../dist/v2/balance-of-power.js";
import {installRegime} from "../dist/v2/dynasty.js";
import {issueCouncilPlan,pickCouncilHeir} from "../dist/v2/national-council.js";
import {autoResolveTacticalSpec} from "../dist/v2/tactical.js";
import {population} from "../dist/v2/households.js";
import {relieveTown} from "../dist/v2/unrest.js";
import {readFileSync} from "node:fs";
import {enrichWorld} from "../dist/personnel.js";
import {advanceDekad,createGameV2,deserializeStateV2,serializeStateV2} from "../dist/v2/engine.js";
import {openRealm,resolveOrder} from "../dist/v2/realm.js";
import {proposals,ratify,activeBid,diplomacyTick} from "../dist/v2/league.js";
import {enact,mandate,reviewMandate,routes} from "../dist/v2/mandates.js";
const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const start=(year=199,key="biao")=>openRealm(world,createGameV2(world,year,key,{council:true,difficulty:"standard"}),"sovereign","commerce",0);
const restore=s=>deserializeStateV2(world,serializeStateV2(s));
const issue=(s,kind,key)=>resolveOrder(world,s,{turn:s.turn,serial:s.council.realm.serial,kind,key});
const sign=(small=false)=>{const s=start();return ratify(world,s,proposals(world,s)[0].id,small);};

test("a hard ceiling survives policy replacement, the next month and disk",()=>{
  const base=start();
  let s=changeLimit(issueCouncilPlan(base,base.council.policy.objective,{coins:139,civil:100,retainGrain:87}),true);
  s=issueCouncilPlan(s,s.council.policy.objective,{coins:210,civil:176,retainGrain:5});
  assert.equal(s.council.policy.coins,139);
  for(const aim of ["north","peace","commerce"]){
    s=installRegime(world,s,"sovereign",aim);
    for(let j=0;j<3;j++)s=restore(advanceDekad(world,s));
    assert.ok(s.council.policy.coins<=139&&s.council.policy.retainGrain>=87);
    assert.ok(s.council.month.coins<=139);
  }
  assert.equal(changeLimit(s,false).council.realm.caps,undefined);
});
test("real withdrawals and wartime shortages change public order, both aid orders share a lock",()=>{
  const a=start(),c=a.cities.shangyong,base=provinceOutlook(a,c);
  c.lostLabor=1100;c.unrest=22;
  assert.ok(base.target>provinceOutlook(a,c).target);
  assert.throws(()=>issue(relieveTown(world,a,c.key),"relief",c.key));
  assert.throws(()=>relieveTown(world,issue(a,"relief",c.key),c.key));
  c.publicOrder=100;c.unrest=0;
  assert.throws(()=>issue(a,"relief",c.key));
});
test("mobilisation needs distinct sources and commanders and must pay for both fronts",()=>{
  const s=start(),f=s.factions.cao;
  s.council.plans={cao:{enemy:"yuan"}};
  Object.assign(f,{grain:400,treasury:135,fatigue:14});
  const flank=k=>({from:{key:k,publicOrder:71,training:66},to:{owner:"yuan",key:k+"x"},off:{key:k},forecast:{grainCost:80},score:.99,reserve:65});
  const a=flank("a"),b=flank("b");
  assert.equal(diversion(s,"cao",a,[a,b],2),b);
  f.grain=350;
  assert.equal(diversion(s,"cao",a,[a,b],2),undefined);
  f.grain=400;b.off=a.off;
  assert.equal(diversion(s,"cao",a,[a,b],2),undefined);
});
test("old columns and cut supply cannot satisfy a new offensive",()=>{
  const s=sign(),l=s.council.realm.leagues[0],o=l.roles[1];
  const a={id:1,stance:"attack",targetCity:"ye",faction:o.side,troops:2200};
  s.armies.push(a);o.existing=[1];
  const check=()=>militaryProof(world,s,l,o);
  assert.equal(check(),false);
  a.id=2;a.supplyCut=true;s.turn++;assert.equal(check(),false);
  delete a.supplyCut;s.turn++;assert.equal(check(),false);
  s.turn++;assert.equal(check(),true);
  assert.equal(o.proof.army,2);
});
test("a garrison really stays for three distinct consecutive turns",()=>{
  const s=sign(true),l=s.council.realm.leagues[0],o=l.roles[1],c=s.cities[o.base];
  assert.equal(guardPledge(s,c),o.pledged);
  const check=()=>militaryProof(world,s,l,o);
  s.turn=1;assert.equal(check(),false);assert.equal(check(),false);
  c.troops--;s.turn++;assert.equal(check(),false);
  c.troops=o.pledged;s.turn++;assert.equal(check(),false);s.turn++;assert.equal(check(),false);
  s.turn++;assert.equal(check(),true);
  assert.equal(o.proof.kind,"hold");
});
test("public delivery lets Yuan buy out the pact once, without reversing the warehouse receipt",()=>{
  let s=sign();
  const l=()=>s.council.realm.leagues.find(x=>x.sides.includes("biao"));
  for(let i=1;i<=3;i++){
    s=restore(advanceDekad(world,s));if(i<3)assert.equal(activeBid(s,l()),undefined);
  }
  const bid=activeBid(s,l()),id=l().id;
  assert.ok(bid);
  const declined=issue(s,"decline-bid",id);
  assert.throws(()=>issue(declined,"accept-bid",id));
  assert.equal(declined.factions.biao.treasury,s.factions.biao.treasury);
  const accepted=restore(issue(s,"accept-bid",id));
  assert.equal(accepted.factions.biao.treasury,s.factions.biao.treasury+bid.cost);
  assert.equal(accepted.factions.yuan.treasury,s.factions.yuan.treasury-bid.cost);
  assert.equal(accepted.factions.cao.grain,s.factions.cao.grain);
  assert.equal(accepted.council.realm.history.find(x=>x.id===l().trip).result,"履约");
  assert.throws(()=>issue(accepted,"accept-bid",id));
  s.turn=bid.until;assert.throws(()=>issue(s,"accept-bid",id));
});
test("an unfulfilled offensive pays only unreserved money, once, after delivery",()=>{
  for(const [cash,expected] of [[160,12],[58,3],[4,0]]){
    const s=sign(),l=s.council.realm.leagues[0];
    s.turn=3;diplomacyTick(world,s,[],false);
    s.factions.cao.treasury=cash;
    const opening=s.factions.biao.treasury;
    s.turn=l.until;
    diplomacyTick(world,s,[],false);diplomacyTick(world,s,[],false);
    assert.equal(s.factions.biao.treasury,opening+expected);
    assert.equal(s.factions.cao.treasury,cash-expected);
    assert.equal(s.council.realm.history[0].paid,expected);
  }
});
test("interruption cannot turn a returned shipment into a deed of arms",()=>{
  const s=sign();s.turn=3;
  const r=s.council.realm,l=r.leagues[0];
  s.cities[r.cargo[0].from].owner=l.enemy;r.orders.divert=false;
  diplomacyTick(world,s,[],false);
  assert.equal(r.history.find(x=>x.id===l.trip).result,"退回");
  assert.equal(l.roles[0].done,false);
  assert.equal(activeBid(s,l),undefined);
});
test("an heir loses personal patronage when replaced, without altering the original save",()=>{
  let s=start();
  const [a,b]=Object.values(s.officers).filter(o=>o.faction===s.player&&o.key!==s.council.rule.ruler&&o.loyalty>=60);
  s=issue(pickCouncilHeir(s,a.key),"school",a.key);
  const n=restore(pickCouncilHeir(s,b.key));
  assert.equal(n.council.dynasty.legitimacy,s.council.dynasty.legitimacy-6);
  assert.equal(n.officers[a.key].loyalty,s.officers[a.key].loyalty-12);
  assert.equal(n.council.realm.nations.biao.patronage,undefined);
  assert.ok(s.council.realm.nations.biao.patronage);
});
for(const [year,k] of [[190,"jiu"],[194,"yuan"],[199,"biao"],[208,"liu"],[234,"shu"],[265,"jin"]]){
  test("both mandates, three reviews and continuation costs "+year+" "+k,()=>{
    const opening=start(year,k),m=mandate(opening);
    assert.equal(new Set(m.choices).size,2);
    for(const choice of m.choices){
      let s=issue(opening,"mandate",choice);
      assert.equal(opening.factions[k].grain-s.factions[k].grain,routes[choice][2]);
      assert.throws(()=>enact(s,choice));
      for(let j=1;j<=27;j++)s=restore(advanceDekad(world,s));
      const x=s.council.realm.pursuit;
      assert.equal(x.phase,3);
      assert.ok(x.results.length>=1);
      assert.deepEqual(x.results.map(v=>v.turn),[9,18,27].slice(0,x.results.length));
    }
  });
}
test("first settlement does not erase a town without a census",()=>{
  const s=start(),m=mandate(s),c=s.cities[m.town],before=population(c);
  enact(s,"farm");s.turn=9;
  reviewMandate(s,()=>{});
  assert.equal(population(c),before+180);
  const line=s.council.realm.pursuit.results[0].text;
  assert.match(line,/安置 \+180/);
  assert.doesNotMatch(line,/劳力损失/);
});
test("malformed writs and malicious counter prices are refused",()=>{
  const s=sign();
  s.council.realm.writs={turn:1};assert.throws(()=>restore(s));
  delete s.council.realm.writs;
  s.council.realm.leagues[0].bid={cost:52000,until:5};assert.throws(()=>restore(s));
});
test("headless battle resolution is stable when a command tape is replayed",()=>{
  const side={troops:2400,troopType:"infantry",command:80,training:72,fatigue:10,stance:"heyi",morale:80};
  const spec={kind:"field",terrain:"plain",weather:{id:"clear"},playerSide:{...side},enemySide:{...side}};
  const fired=autoResolveTacticalSpec(spec,[{tick:40,id:"fire_attack"}]);
  assert.deepEqual(fired,autoResolveTacticalSpec(structuredClone(spec),[{tick:40,id:"fire_attack"}]));
  assert.notDeepEqual(fired,autoResolveTacticalSpec(spec));
});
for(const terrain of ["plain","river","pass","siege"]){
  test("field plan and exact dispatch record survive replay in "+terrain,()=>{
    const side={troops:3600,troopType:terrain==="river"?"navy":"infantry",command:79,training:73,fatigue:10,stance:"heyi",morale:75};
    const spec={kind:terrain==="siege"?"siege":"field",terrain:terrain==="siege"?"plain":terrain,wall:180,wallMax:230,weather:{id:"clear"},playerSide:{...side,role:"attacker"},enemySide:{...side,troops:5100}};
    const r=autoResolveTacticalSpec({...spec,battlePlan:"reserve"},[{tick:39,id:"fire_attack"}]);
    assert.deepEqual(r,autoResolveTacticalSpec({...spec,battlePlan:"reserve"},r.timeline));
    assert.ok(r.moments.some(x=>x.text==="后军投入"));
    assert.ok(r.playerTroopsLeft<=side.troops);
    const retreat=autoResolveTacticalSpec({...spec,battlePlan:"preserve"});
    assert.ok(retreat.withdrawn&&!retreat.playerWon);
    assert.ok(retreat.playerTroopsLeft>side.troops*.49);
  });
}
