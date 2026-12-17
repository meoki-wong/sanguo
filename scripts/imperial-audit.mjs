// Fixed openings compare the same starting position, with and without delegation.
// Read-only. "lost" counts repeated losses, "end" counts the remaining cities.
import { readFileSync } from "node:fs";
import { enrichWorld } from "../dist/personnel.js";
import { advanceDekad,createGameV2,deserializeStateV2 } from "../dist/v2/engine.js";
import { installAssignments } from "../dist/v2/assignments.js";
import { issueCouncilPlan,recommendedMandates } from "../dist/v2/national-council.js";
const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const modes=["idle","delegated"];
const years=process.argv.includes("--long")?[3,6,10]:[3];
const buckets=years.map(()=>[]);
const arg=process.argv.find(a=>a.startsWith("--part="))?.slice(7).split("/").map(Number);
let index=0;
for(const {year,factions} of world.scenarios)for(const {key:k} of factions){
  if(arg&&index++%arg[1]!==arg[0])continue;
  const start=createGameV2(world,year,k,{council:true,difficulty:process.argv.includes("--hard")?"hard":"standard"});
  const own=s=>Object.values(s.cities).filter(c=>c.owner===k);
  const states=[start,installAssignments(world,issueCouncilPlan(start,"steward",{},{...recommendedMandates("steward"),autoRecruit:true}))];
  const rows=years.map(()=>({year,k,size:own(start).length}));
  for(const [idx,initial] of states.entries()){
    let s=initial,lost=0,attacked=false,aid=0;
    for(const [n,duration] of years.entries()){
      while(s.turn<duration*36&&s.outcome==="ongoing"){
        const b=s;
        try {
          s=advanceDekad(world,s,{allowTacticalPrompt:true});
          if(s.turn%36===0||s.outcome!=="ongoing")s=deserializeStateV2(world,JSON.stringify(s));
        }catch(err){console.error(year,k,modes[idx],s.turn);throw err;}
        lost+=own(b).filter(c=>s.cities[c.key].owner!==k).length;
        aid+=s.armies.filter(a=>a.faction===k&&a.stance==="reinforce"&&!b.armies.some(x=>a.id===x.id)).length;
        if(s.armies.some(a=>a.faction!==k&&["attack","besiege","engaged"].includes(a.stance)&&s.cities[a.targetCity]?.owner===k))attacked=true;
      }
      rows[n][modes[idx]]={end:own(s).length,lost,attacked,aid,turn:s.turn};
    }
  }
  rows.forEach((r,n)=>buckets[n].push(r));
}
for(const [n,rows] of buckets.entries()){
  const result={years:years[n],count:rows.length};
  for(const mode of modes) {
    const v=rows.map(r=>r[mode]);
    result[mode]={defeat:v.filter(x=>x.end===0).length,lost:v.reduce((a,b)=>a+b.lost,0),end:v.reduce((a,b)=>a+b.end,0),
      aid:v.reduce((a,b)=>a+b.aid,0),oneCityAttacked:rows.filter(r=>r.size===1&&r[mode].attacked).length};
  }
  result.better=rows.filter(r=>r.delegated.end>r.idle.end).length;
  result.worse=rows.filter(r=>r.delegated.end<r.idle.end).length;
  result.yuan=rows.find(r=>r.year===199&&r.k==="yuan");
  console.log(JSON.stringify(result));
  if(process.argv.includes("--detail"))console.table(rows.map(r=>({year:r.year,k:r.k,start:r.size,idle:r.idle.end,delegated:r.delegated.end})));
}
