// Fixed, read-only scenarios. Workers run different openings and policies.
import {readFileSync} from "node:fs";
import {Worker,isMainThread,workerData,parentPort} from "node:worker_threads";
import {enrichWorld} from "../dist/personnel.js";
import {createGameV2,advanceDekad,deserializeStateV2} from "../dist/v2/engine.js";
import {installRegime,doctrines,provinces} from "../dist/v2/dynasty.js";
import {fronts} from "../dist/v2/expeditions.js";
const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const opening=world.scenarios.flatMap(({year,factions})=>factions.map(({key})=>[year,key]));
const aims=Object.keys(doctrines);
const scenarios=[[10,"personal","balance"],[10,"sovereign","balance"],[20,"sovereign","balance"],[3,"watch","unite"],
  ...Array.from({length:25},(_,i)=>[1,i<10?"sovereign":i<20?"watch":"marshal",aims[i%10],i<10||i>=20?"hard":"standard"])];
if(isMainThread){
  const workers=Number(process.argv[2])||6;
  const batch=process.argv[3]?Number(process.argv[3]):scenarios.length;
  const jobs=scenarios.slice(0,batch).flatMap((config,j)=>opening.map(([y,k])=>[y,k,...config]));
  let current=0,finished=0;
  const results=[];
  await Promise.all(Array.from({length:workers},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:true});
    const send=()=>{if(current===jobs.length){w.postMessage(null);return;}w.postMessage(jobs[current++]);};
    w.on("error",reject);
    w.on("exit",code=>code?reject(Error("worker "+code)):resolve());
    w.on("message",row=>{
      if(row.error){console.error("FAILED",row);process.exitCode=1;}
      results.push(row);
      if(++finished%73===0)console.log("complete",finished,"/",jobs.length);
      send();
    });
    send();
  })));
  for(const years of [1,3,10,20]){
    const rows=results.filter(r=>r.years===years);
    const record={years,total:rows.length,errors:rows.filter(r=>r.error).length,defeats:rows.filter(r=>r.end===0).length,
      turns:rows.reduce((a,r)=>a+(r.turn||0),0),starts:rows.filter(r=>r.fought).length};
    console.log(JSON.stringify(record));
    if(years===10){
      const comparisons=rows.filter(r=>r.mode==='sovereign').map(r=>[r.year+r.key,rows.find(o=>o.year===r.year&&o.key===r.key&&o.mode==='personal')?.end,r.end]);
      console.log('personal, sovereign',comparisons.filter(([k])=>['184yellow','190jian','199yuan','208cao','219liu','234wu','234shu'].includes(k)));
      console.log('better, same, worse',...[-1,0,1].map(v=>comparisons.filter(([,a,b])=>Math.sign(a-b)===v).length));
      console.log('lost ground',comparisons.filter(([,a,b])=>b<a));
      console.log('defeats personal, sovereign',...['personal','sovereign'].map(mode=>rows.filter(r=>r.mode===mode&&r.end===0).length));
    }
  }
}else parentPort.on("message",job=>{
  if(!job){parentPort.close();return;}
  const [year,key,years,mode,aim,difficulty]=job;
  let s;
  try{
    s=installRegime(world,createGameV2(world,year,key,{difficulty:difficulty||"standard",council:true}),mode,aim);
    while(s.turn<years*36&&s.outcome==="ongoing"){
      s=advanceDekad(world,s,{allowTacticalPrompt:true});
      const f=s.factions[key],d=s.council,m=d.month,p=d.policy;
      if(!(f.grain>=0&&f.treasury>=0)||m&&(m.coins>p.coins||m.grain>p.grain||m.civil>p.civil))throw Error("unbalanced monthly appropriation");
      if(new Set(fronts(s).map(o=>o.city)).size!==fronts(s).length)throw Error("duplicate theatre");
      if(s.turn%36===0||s.outcome!=="ongoing")s=deserializeStateV2(world,JSON.stringify(s));
    }
    parentPort.postMessage({year,key,mode,years,turn:s.turn,end:provinces(s).length,fought:!!(s.council.wars?.length||s.council.operation)});
  }catch(e){parentPort.postMessage({year,key,years,mode,aim,difficulty,turn:s?.turn,error:e.stack});}
});
