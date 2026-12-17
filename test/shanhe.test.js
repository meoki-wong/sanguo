import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {captureCrown,settleHostages,councilSupport} from "../dist/v2/crown.js";
import {handOverCouncil,pickCouncilHeir} from "../dist/v2/national-council.js";
import {enrichWorld} from "../dist/personnel.js";
import {advanceDekad,createGameV2,deserializeStateV2} from "../dist/v2/engine.js";
import {openRealm,resolveOrder,validRealm,finishRealm} from "../dist/v2/realm.js";
import {ratify,proposals,ship,diplomacyTick,terms} from "../dist/v2/league.js";
import {intelligence,fieldView,sampleFrontiers,compareFronts} from "../dist/v2/recon.js";
import {reviewStrategies,remember,trust} from "../dist/v2/strategy.js";
const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const game=(seed=0)=>createGameV2(world,199,"biao",{shanhe:true,seed});
const roundtrip=s=>deserializeStateV2(world,JSON.stringify(s));
const order=(s,kind,key)=>resolveOrder(world,s,{kind,key,turn:s.turn,serial:s.council.realm.serial});
const agree=(s,small)=>ratify(world,s,proposals(world,s)[0].id,small);
const tick=(s,t)=>{s.turn=t;diplomacyTick(world,s,[],false);};
test("classic opt-in preserves local save, cannot reset signed promises",()=>{
  const s=createGameV2(world,199,"biao");
  const current=openRealm(world,s);
  assert.ok(!s.council?.realm);
  const signed=agree(current);
  assert.deepEqual(openRealm(world,signed),signed);
  const bad=structuredClone(signed);
  bad.council.realm.cargo[0].price=-1;
  assert.equal(validRealm(bad),false);
  assert.throws(()=>roundtrip(bad));
  assert.equal(ship(current,proposals(world,current)[0],-40,2,[]),false);
});
for(const small of [false,true])test("one escrow and one settlement across restores, cover="+small,()=>{
  const s=game(),a=agree(s,small),d=a.council.realm.leagues[0],size=small?24:45;
  assert.equal(s.factions.biao.grain-a.factions.biao.grain,size);
  assert.equal(s.factions.cao.treasury-a.factions.cao.treasury,small?6:12);
  assert.throws(()=>agree(a,small));
  const b=roundtrip(a);
  assert.ok(b);
  for(let t=1;t<=3;t++)tick(b,t);
  const x=roundtrip(b);
  tick(x,4);
  assert.equal(x.factions.cao.grain-s.factions.cao.grain,size);
  assert.equal(x.factions.biao.treasury-s.factions.biao.treasury,small?4:10);
  assert.equal(x.council.realm.history.length,1);
  assert.equal(x.council.realm.leagues[0].roles[0].done,true);
  tick(x,d.until);tick(x,d.until+1);
  assert.equal(x.council.realm.leagues.length,0);
  assert.equal(x.council.realm.history.length,2);
  assert.equal(x.council.realm.history[0].id,d.id);
});
for(const divert of [false,true])test("blocked grain caravan, reroute="+divert,()=>{
  const s=game(),a=agree(s),r=a.council.realm;
  r.orders.divert=divert;
  a.sieges[r.cargo[0].from]={};
  tick(a,3);
  if(divert){
    assert.equal(r.cargo[0].rerouted,true);
    assert.equal(r.cargo[0].due,5);
    a.sieges[r.cargo[0].from]={};
    tick(a,5);
  }
  assert.equal(r.cargo.length,0);
  assert.equal(r.history[0].result,"退回");
  assert.equal(a.factions.biao.grain,s.factions.biao.grain);
  assert.equal(a.factions.cao.treasury,s.factions.cao.treasury);
});
test("mandate serial rejects stale changes, cannot farm titles or duplicate relief",()=>{
  const s=game(),a=order(s,"edict","divert");
  assert.throws(()=>resolveOrder(world,a,{kind:"edict",key:"trade",turn:0,serial:1}));
  const b=order(a,"relief","xiangyang");
  assert.equal(a.factions.biao.grain-b.factions.biao.grain,30);
  assert.throws(()=>order(b,"relief","xiangyang"));
  assert.throws(()=>order(b,"relief","ye"));
  const person=Object.values(b.officers).find(o=>o.faction==="biao"&&o.loyalty>=60&&o.key!==s.council.rule.ruler);
  const c=order(b,"guardian",person.key);
  assert.throws(()=>order(c,"guardian",person.key));
  assert.throws(()=>order(c,"guardian",s.council.realm.nations.cao.ruler));
});
test("AI court has one eligible ruler after health collapse and retains previous reign",()=>{
  const s=game(),a=s.council.realm.nations.cao;
  a.age=79;a.health=0;s.turn=36;
  const old=a.ruler;
  finishRealm(world,s,structuredClone(s),[],false);
  assert.notEqual(a.ruler,old);
  assert.equal(a.generation,2);
  assert.ok(s.officers[old].retired);
  assert.equal(a.house.length,1);
  assert.equal(s.officers[a.ruler].faction,"cao");
});
test("saving and resuming gives identical orders, freight and national accounts for a season",()=>{
  let s=agree(game(4)),b=roundtrip(s);
  for(let i=0;i<9;i++){
    s=advanceDekad(world,s);
    b=advanceDekad(world,b);
    assert.deepEqual(JSON.parse(JSON.stringify(s)),JSON.parse(JSON.stringify(b)));
  }
});
test("rival planning cannot distinguish hidden garrisons until scout report",()=>{
  const s=game(),b=structuredClone(s);
  b.cities.ye.troops+=12500;
  reviewStrategies(world,s,[]);reviewStrategies(world,b,[]);
  assert.deepEqual(s.council.plans.cao,b.council.plans.cao);
  for(const x of [s,b]){
    x.turn=1;x.council.realm.nations.cao.objective={city:"ye"};
    x.factions.cao.treasury=100;
    sampleFrontiers(world,x);
    assert.equal(x.factions.cao.treasury,90);
    assert.equal(intelligence(x,"cao",x.cities.ye).number,x.cities.ye.troops);
  }
});

test("recalling aid frees grain, ends alliance, erodes trust and never pays twice",()=>{
  const a=game(),b=agree(a),deal=b.council.realm.leagues[0];
  assert.equal(terms(b,deal).back,39);
  const c=order(b,"repudiate",deal.id);
  assert.equal(c.council.realm.cargo.length,0);
  assert.equal(c.factions.cao.treasury,a.factions.cao.treasury);
  assert.equal(c.factions.biao.grain,a.factions.biao.grain-6);
  assert.equal(trust(c,"cao","biao"),trust(b,"cao","biao")-55);
  assert.equal(c.council.realm.leagues.length,0);
  assert.throws(()=>order(c,"repudiate",deal.id));
  tick(c,3);
  assert.equal(c.factions.cao.grain,a.factions.cao.grain);
  roundtrip(c);
});
test("a third power can split an unfriendly pact only after the prospective defector accepts",()=>{
  const a=agree(game()),deal=a.council.realm.leagues[0];
  a.player=deal.enemy;
  assert.equal(a.player,"yuan");
  assert.throws(()=>order(a,"separate",deal.id));
  remember(a,"cao","yuan",50,"礼遇");
  const t=terms(a,deal);
  assert.equal(t.refusal,false);
  const b=order(a,"separate",deal.id);
  assert.equal(a.factions.yuan.treasury-b.factions.yuan.treasury,t.cost);
  assert.equal(b.factions.cao.treasury-a.factions.cao.treasury,t.cost+12);
  assert.ok(b.treaties.some(x=>x.sides.includes("cao")&&x.sides.includes("yuan")&&x.kind==="truce"));
  assert.equal(b.council.realm.leagues.length,0);
  assert.equal(b.council.realm.cargo.length,0);
  assert.equal(b.council.realm.history[0].result,"离间");
});
test("crown ransom cannot be sold twice and the holder receives exactly what was paid",()=>{
  const a=game(),o=a.officers[a.council.rule.ruler];
  assert.equal(captureCrown(a,o,"cao",1,[]),true);
  assert.equal(captureCrown(a,o,"cao",1,[]),false);
  const house=a.council.realm.nations.biao;
  assert.ok(house.regent);
  assert.throws(()=>order(a,"ransom","biao"));
  a.turn=1;
  const b=order(roundtrip(a),"ransom","biao");
  assert.equal(b.officers[o.key].capturedBy,null);
  assert.equal(b.council.realm.nations.biao.regent,null);
  assert.equal(b.factions.cao.treasury-a.factions.cao.treasury,house.captive.amount);
  assert.equal(a.factions.biao.treasury-b.factions.biao.treasury,house.captive.amount);
  assert.throws(()=>order(b,"ransom","biao"));
  roundtrip(b);
});
test("on the same turn as succession a captive former sovereign retires without a second ransom",()=>{
  const a=game(),house=a.council.realm.nations.cao;
  const old=a.officers[house.ruler];
  a.turn=34;
  captureCrown(a,old,"biao",1,[]);
  house.age=79;
  const cash=a.factions.biao.treasury;
  a.turn=36;
  finishRealm(world,a,structuredClone(a),[],false);
  assert.notEqual(house.ruler,old.key);
  assert.notEqual(house.ruler,house.regent);
  assert.ok(!house.captive);
  assert.equal(old.capturedBy,null);
  assert.ok(old.retired);
  assert.equal(a.factions.biao.treasury,cash);
  roundtrip(a);
});
test("foreign courts can buy back a ruler, exile ends captivity, and a gift yields trust",()=>{
  for(const option of ["gift","ransom","wait"]){
    const a=game(),house=a.council.realm.nations.cao;
    assert.ok(captureCrown(a,a.officers[house.ruler],"biao",1,[]));
    const cash=a.factions.biao.treasury,other=a.factions.cao.treasury;
    a.turn=3;
    if(option==="gift"){
      assert.equal(trust(order(a,"pardon","cao"),"cao","biao"),24);
      continue;
    }
    if(option==="wait"){a.factions.cao.treasury=0;a.turn=18;}
    settleHostages(a,[]);
    assert.equal(a.factions.biao.treasury-cash,option==="wait"?0:other-a.factions.cao.treasury);
    assert.equal(house.captive,undefined);
    roundtrip(a);
  }
});
test("active handover immediately transfers one seal, leaves pledges intact and assesses supporters",()=>{
  let a=game();a.turn=9;
  a.council.rule.stable=3;
  const roster=Object.values(a.officers).filter(o=>o.faction==="biao"&&o.key!==a.council.rule.ruler);
  const [successor,opponent]=roster;
  successor.loyalty=98;
  opponent.merit=500;opponent.loyalty=69;
  a=pickCouncilHeir(agree(a),successor.key);
  const n=handOverCouncil(world,a);
  const house=n.council.realm.nations.biao;
  assert.equal(house.ruler,successor.key);
  assert.equal(house.generation,n.council.rule.generation);
  assert.deepEqual(n.council.realm.cargo,a.council.realm.cargo);
  assert.equal(house.dispute.claimant,opponent.key);
  const problem=n.officers[opponent.key];
  for(const o of Object.values(n.officers))if(o!==problem&&o.faction===n.player)o.loyalty=95;
  assert.equal(councilSupport(n,problem).canRebel,false);
  const paid=order(n,"appease","court");
  assert.equal(paid.council.realm.nations.biao.dispute,undefined);
  roundtrip(paid);
});
// Each pair changes one input. Use the actual planner, not the optional model provider.
function plan(s){
  reviewStrategies(world,s,[]);
  return s.council.plans.cao;
}
function front(s){
  const v=fieldView(s,"cao");
  return compareFronts(world,v,"cao",[{base:v.cities.puyang,target:v.cities.ye,score:0}]);
}
function court(s){
  s.turn=3;
  finishRealm(world,s,structuredClone(s),[],false);
  return s.council.realm.nations.cao;
}
const yesNo=(a,b)=>a===true&&b===false;
const canOffer=s=>proposals(world,s).some(t=>t.buyer==="cao");
const paired=[
  ["grain poverty",s=>s.factions.cao.grain=8,s=>plan(s).kind!=="recover"],
  ["treasury depleted",s=>s.factions.cao.treasury=4,s=>plan(s).kind!=="recover"],
  ["exhaustion",s=>s.factions.cao.fatigue=60,s=>plan(s).kind!=="recover"],
  ["food riot",s=>s.cities.xiapi.unrest=55,s=>plan(s).kind!=="recover"],
  ["breakdown of order",s=>s.cities.puyang.publicOrder=25,s=>plan(s).kind!=="recover"],
  ["siege priority",s=>s.sieges.xiapi={},s=>plan(s).kind!=="relieve"],
  ["column approaching",s=>s.armies.push({stance:"attack",troops:9000,targetCity:"xiapi",faction:"yuan"}),s=>plan(s).kind!=="relieve"],
  ["cut supply",s=>s.armies[0].supplyCut=true,s=>plan(s).kind!=="recover",s=>s.armies.push({stance:"reinforce",targetCity:"ye",troops:1000,faction:"cao"})],
  ["reinforcements sufficient",s=>s.armies.push({stance:"reinforce",targetCity:"xiapi",troops:5000,faction:"cao"}),s=>plan(s).kind==="relieve",s=>s.armies.push({stance:"attack",troops:3000,targetCity:"xiapi",faction:"yuan"})],
  ["strong observed defender",s=>s.cities.ye.troops=17000,s=>!front(s).hold,s=>{s.council.realm.nations.cao.reports.ye.until=5;s.cities.ye.troops=200;}],
  ["relief column at nearby city",s=>s.cities.pingyuan.troops=26000,s=>!front(s).hold,s=>s.council.realm.nations.cao.reports.pingyuan.until=5],
  ["march grain",s=>s.factions.cao.grain=50,s=>!front(s).hold],
  ["scout expense",s=>s.factions.cao.treasury=55,s=>{sampleFrontiers(world,s);return intelligence(s,"cao",s.cities.ye).exact;},s=>{s.turn=1;s.council.realm.nations.cao.objective={city:"ye"};}],
  ["credibility",s=>remember(s,"cao","biao",-30,"失约"),canOffer],
  ["hostile column",s=>s.armies.push({stance:"attack",targetCity:"xiapi",troops:3000,faction:"biao"}),canOffer],
  ["no allied surplus",s=>s.factions.cao.treasury=10,canOffer],
  ["ally unable to mobilize",s=>s.factions.cao.fatigue=55,canOffer],
  ["regency discourages new offensive",s=>s.council.realm.nations.cao.regent="steward",s=>!plan(s).standDown,s=>s.factions.cao.grain=125],
  ["ailing ruler",s=>s.council.realm.nations.cao.health=10,s=>!court(s).regent],
  ["demise",s=>s.council.realm.nations.cao.health=0,s=>court(s).generation===1]
];
for(const [title,change,observe,setup] of paired)test("AI pair x10 · "+title,()=>{
  for(let seed=0;seed<10;seed++){
    const a=game(seed);
    setup?.(a);
    const b=structuredClone(a);
    change(b);
    const before=observe(a),after=observe(b);
    assert.ok(yesNo(before,after),JSON.stringify({seed,before,after}));
  }
});
