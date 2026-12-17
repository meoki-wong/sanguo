import {readFileSync} from "node:fs";
import {Worker,isMainThread,workerData,parentPort} from "node:worker_threads";
import {enrichWorld} from "../dist/personnel.js";
import {createGameV2,advanceDekad,deserializeStateV2} from "../dist/v2/engine.js";
import {openRealm,validRealm} from "../dist/v2/realm.js";
import {fronts} from "../dist/v2/expeditions.js";
const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const openings=world.scenarios.flatMap(({year,factions})=>factions.map(f=>[year,f.key]));
export function jobs(matrix){
  const rows=[];
  for(const [year,key] of openings){
    const push=(years,mode="sovereign",difficulty="standard",seed=0)=>rows.push({year,key,years,mode,difficulty,seed});
    if(matrix==="long"){push(10);push(30);if(rows.filter(r=>r.years===100).length<12)push(100);}
    else if(matrix==="full"){
      for(const mode of ["sovereign","marshal","personal","watch"])for(const difficulty of ["casual","standard","hard"])
        for(let seed=0;seed<10;seed++)push(3,mode,difficulty,seed);
    }else{push(3);push(3,"watch","hard");}
  }
  return rows;
}
function simulate(job){
  const {year,key,years,mode,difficulty,seed}=job;
  let s,changes=0,shipments=0,leagues=0,captured=0,flips=0,kept=0,fullPacts=0;
  const previousOwnerChange={},posted=new Set();
  try{
    s=openRealm(world,createGameV2(world,year,key,{council:true,difficulty}),mode,"balance",seed);
    while(s.turn<years*36&&s.outcome==="ongoing"){
      const prev=s;
      s=advanceDekad(world,s,{allowTacticalPrompt:true});
      const d=s.council,r=d.realm,m=d.month,p=d.policy;
      for(const f of Object.values(s.factions))if(!(f.treasury>=0&&f.grain>=0))throw Error("treasury "+f.key);
      for(const c of Object.values(s.cities)){
        if(!(c.troops>=0&&s.factions[c.owner]))throw Error("garrison "+c.key);
        if(prev.cities[c.key].owner!==c.owner){
          changes++;
          if(s.turn-(previousOwnerChange[c.key]??-50)<=9)flips++;
          previousOwnerChange[c.key]=s.turn;
        }else if(s.turn-previousOwnerChange[c.key]===9)kept++;
      }
      for(const t of r.history)if(t.closed===s.turn){
        if(posted.has(t.id))throw Error("duplicate settlement "+t.id);
        posted.add(t.id);
        if(t.type==="league"){leagues++;if(t.result==="履约")fullPacts++;}
        else if(t.result==="履约")shipments++;
      }
      for(const t of prev.council.realm.leagues)if(t.until<=s.turn&&!posted.has(t.id))throw Error("unsettled "+t.id);
      for(const n of Object.values(r.nations))if(n.captive?.at===s.turn)captured++;
      if(m&&(m.coins>p.coins||m.grain>p.grain||m.civil>p.civil))throw Error("monthly cap");
      if(new Set(fronts(s).map(t=>t.city)).size!==fronts(s).length)throw Error("duplicate order");
      if(s.turn%36===0||s.outcome!=="ongoing"){
        if(!validRealm(s))throw Error("realm validation");
        s=deserializeStateV2(world,JSON.stringify(s));
      }
    }
    return {turn:s.turn,changes,shipments,leagues,flips,kept,captured,fullPacts,generation:s.council.rule.generation,finished:s.outcome!=="ongoing"};
  }catch(e){return {job,turn:s?.turn,error:e.stack};}
}
if(isMainThread){
  const tasks=jobs(process.argv[2]),workers=Math.min(18,Number(process.argv[3])||8);
  const start=Date.now(),summary={jobs:tasks.length,completed:0,errors:0,turns:0,changes:0,shipments:0,leagues:0,flips:0,kept:0,captured:0,fullPacts:0,finished:0,successions:0};
  let index=0;
  await Promise.all(Array.from({length:workers},()=>new Promise((ok,no)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:true});
    const next=()=>w.postMessage(tasks[index++]||null);
    w.on("error",no);w.on("exit",code=>code?no(Error("worker "+code)):ok());
    w.on("message",x=>{
      summary.completed++;
      if(x.error){process.exitCode=1;if(++summary.errors<=8)console.error(JSON.stringify(x));}
      else{summary.turns+=x.turn;for(const k of ["changes","shipments","leagues","flips","kept","captured","fullPacts","finished"])summary[k]+=Number(x[k]);summary.successions+=x.generation-1;}
      if(summary.completed%73===0)console.log(summary.completed,"/",tasks.length,summary.errors,"errors",Math.round((Date.now()-start)/1000),"sec");
      next();
    });next();
  })));
  console.log(JSON.stringify(summary));
}else if(workerData)parentPort.on("message",t=>t?parentPort.postMessage(simulate(t)):parentPort.close());
