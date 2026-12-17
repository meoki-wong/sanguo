// Reproduce the comparisons from the design review, including uncontracted marches.
// Run with Node 22+ from the repository root. No game saves are written.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {enrichWorld} from "../dist/personnel.js";
import {advanceDekad,createGameV2} from "../dist/v2/engine.js";
import {openRealm,resolveOrder,validRealm} from "../dist/v2/realm.js";
import {activeBid,proposals,ratify} from "../dist/v2/league.js";
const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const start=(year,key,seed,aim="balance")=>openRealm(world,createGameV2(world,year,key,{council:true,difficulty:"standard"}),"sovereign",aim,seed);
const step=s=>advanceDekad(world,s,{allowTacticalPrompt:true});
const submit=(s,kind,key)=>resolveOrder(world,s,{turn:s.turn,serial:s.council.realm.serial,kind,key});
const own=s=>Object.values(s.cities).filter(c=>c.owner===s.player);
const forces=s=>own(s).reduce((n,c)=>n+c.troops,0)+s.armies.filter(a=>a.faction===s.player).reduce((n,a)=>n+a.troops,0);
const summary={};
for (const kind of ["attack","cover","relief","wait","accept","decline","recall"]){
  const group=summary[kind]={seeds:0,arrived:0,marches:0,bids:0,decisions:0,resolutions:{},cash:0,grain:0,troops:0};
  for(let seed=0;seed<20;seed++){
    let s=start(199,"biao",seed,"commerce");
    const offer=proposals(world,s)[0];
    if(kind==="relief")s=submit(s,"relief","shangyong");
    else if(kind!=="wait")s=ratify(world,s,offer.id,kind==="cover");
    const deal=s.council.realm.leagues.find(t=>t.sides.includes(s.player));
    if(kind==="recall")s=submit(s,"repudiate",deal.id);
    let marched=false,result,arrived=false,bid=false;
    for(let i=1;i<=36&&s.outcome==="ongoing";i++){
      s=step(s);
      const r=s.council.realm;
      if(i<=18&&s.armies.some(a=>a.faction===offer.buyer&&s.cities[a.targetCity]?.owner===offer.enemy&&a.troops>=400&&["attack","besiege","engaged"].includes(a.stance)))marched=true;
      if(deal){
        if(r.history.some(t=>t.id===deal.trip&&t.result==="履约"))arrived=true;
        const l=r.leagues.find(t=>t.id===deal.id);
        if(l&&!bid&&activeBid(s,l)){
          bid=true;
          if(["accept","decline"].includes(kind)){
            const next=submit(s,kind+"-bid",deal.id);
            assert.equal(next.factions[offer.buyer].grain,s.factions[offer.buyer].grain);
            assert.throws(()=>submit(next,kind+"-bid",deal.id));
            s=next;group.decisions++;
          }
        }
        result??=s.council.realm.history.find(t=>t.id===deal.id)?.result;
      }
      assert.ok(validRealm(s));
    }
    const outcome=deal?result||"尚未到期":"无合同";
    group.resolutions[outcome]=(group.resolutions[outcome]||0)+1;
    group.seeds++;group.bids+=Number(bid);group.arrived+=Number(arrived);group.marches+=Number(marched);
    group.cash+=s.factions.biao.treasury;group.grain+=s.factions.biao.grain;group.troops+=forces(s);
  }
  for(const key of ["cash","grain","troops"])group[key]/=group.seeds;
}
console.log(JSON.stringify({branches:summary}));
const bins=Array(11).fill(0);
let openings=0,survivors=0,full=0,near=0,total=0,sum=0,unrest=0,empty=0;
for(const {year,factions} of world.scenarios)for(const {key} of factions)for(let seed=0;seed<3;seed++){
  openings++;
  let s=start(year,key,seed);
  for(let i=0;i<36&&s.outcome==="ongoing";i++)s=step(s);
  if(s.turn!==36||!own(s).length)continue;
  survivors++;if(!s.factions[key].grain)empty++;
  for(const c of own(s)){
    total++;sum+=c.publicOrder;bins[Math.floor(c.publicOrder/10)]++;
    if(c.publicOrder===100)full++;if(c.publicOrder===99)near++;if(c.unrest>0)unrest++;
  }
}
assert.equal(openings,219);
console.log(JSON.stringify({openings,survivors,total,bins,full,near,mean:sum/total,unrest,noGrain:empty}));
