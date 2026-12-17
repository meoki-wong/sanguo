// Compare the same seeds on any checkout. Grade contracts by actual proof, not the turn's strategy.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const root=resolve(process.argv[2]||".","dist");
const load=path=>import(pathToFileURL(resolve(root,path)));
const {enrichWorld}=await load("personnel.js");
const {advanceDekad,createGameV2}=await load("v2/engine.js");
const {openRealm,validRealm}=await load("v2/realm.js");
const {proposals,ratify}=await load("v2/league.js");
const world=enrichWorld(JSON.parse(readFileSync(resolve(root,"assets/world.json"))));
function compare(year,key,seed,results){
  const start=openRealm(world,createGameV2(world,year,key,{council:true,difficulty:"standard"}),"sovereign","commerce",seed);
  let s,offer;
  for(const x of proposals(world,start)){
    try{s=ratify(world,start,x.id);offer=x;break;}catch(e){if(!/国库/.test(e.message))throw e;}
  }
  if(!offer)return;
  const deal=s.council.realm.leagues.find(x=>x.sides.includes(key));
  let end;
  while(!end&&s.turn<deal.until&&s.outcome==="ongoing"){
    s=advanceDekad(world,s,{allowTacticalPrompt:true});
    assert.ok(validRealm(s));
    end=s.council.realm.history.find(x=>x.id===deal.id);
  }
  const lead=end?.roles.find(x=>x.task==="lead");
  results.signed++;
  if(end?.result==="履约"){
    assert.ok(lead?.proof?.city&&["march","battle","capture"].includes(lead.proof.kind));
    assert.ok(lead.proof.turn<=deal.until);
    results.kept++;
  }
  if(end?.paid!=null){
    assert.ok(!lead.done&&end.paid>=0&&end.paid<=12);
    results.damages++;
  }
  if(end?.result==="局势变化"||!end)results.interrupted++;
}
for(const [label,count] of [["original",20],["additional",100],["scenarios",3]]){
  const stats={signed:0,kept:0,damages:0,interrupted:0};
  for(let i=0;i<count;i++){
    if(label==="scenarios"){
      for(const scene of world.scenarios)for(const {key} of scene.factions)compare(scene.year,key,200+i,stats);
    }else compare(199,"biao",label==="original"?i:20+i,stats);
  }
  console.log(label,JSON.stringify(stats));
}
