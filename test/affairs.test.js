import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {enrichWorld} from "../dist/personnel.js";
import {advanceDekad,createGameV2,deserializeStateV2} from "../dist/v2/engine.js";
import {resolveOrder} from "../dist/v2/realm.js";
import {affairs,agenda,projection,reviewProjects} from "../dist/v2/affairs.js";
const world=enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json",import.meta.url))));
const newGame=(y=199,p="biao")=>createGameV2(world,y,p,{shanhe:true});
const send=(s,key,kind="project")=>resolveOrder(world,s,{turn:s.turn,serial:s.council.realm.serial,key,kind});
const restore=s=>deserializeStateV2(world,JSON.stringify(s));

test("all scenario seats have a real agenda and a way to act",()=>{
  let openings=0;
  for(const sc of world.scenarios)for(const side of sc.factions){
    const s=newGame(sc.year,side.key),a=agenda(world,s);
    assert.equal(a.choices.length,3);
    assert.ok(a.choices.some(x=>!x.missing),sc.year+side.key+" "+a.choices.map(x=>x.missing));
    openings++;
  }
  assert.equal(openings,73);
});
for(const [year,side] of [[190,"jiu"],[194,"yuan"],[199,"biao"],[208,"liu"],[234,"shu"],[265,"jin"]]){
  test("two playable nine-turn routes from "+year+" "+side,()=>{
    let completed=0;
    const s=newGame(year,side);
    for(const {missing,id} of agenda(world,s).choices){
      if(missing)continue;
      let a=send(s,id);
      assert.throws(()=>send(a,id));
      for(let i=0;i<9&&a.outcome==="ongoing";i++)a=advanceDekad(world,restore(a));
      assert.equal(a.council.realm.decisions.length,1);
      assert.equal(a.council.realm.decisions[0].id,id);
      assert.equal(a.council.realm.project,undefined);
      if(a.council.realm.decisions[0].status.includes("办结"))completed++;
      restore(a);
    }
    assert.ok(completed>=2,year+":"+completed);
  });
}
test("36 appropriations with a named official, a real review window and exactly one verdict",()=>{
  const seen=new Set();
  // Recommendations now depend on the situation. All 36 remain available for direct petitions.
  for(let i=1;i<=12;i++){
    let s=newGame();
    s.turn=9*i;
    s.council.rule.heir=Object.values(s.officers).find(o=>o.faction==="biao"&&o.key!==s.council.rule.ruler).key;
    for(const {id} of agenda(world,s,true).choices){
      seen.add(id);
      const a=send(s,id);
      const [, ,cash,grain]=affairs[id];
      assert.equal(a.factions.biao.grain,s.factions.biao.grain-grain);
      assert.equal(a.factions.biao.treasury,s.factions.biao.treasury-cash);
      assert.throws(()=>send(a,id,"reinforce"));
      a.turn+=3;
      const b=send(a,id,"reinforce");
      assert.throws(()=>send(b,id,"reinforce"));
      assert.equal(projection(b,b.council.realm.project).issue,"");
      b.turn+=6;reviewProjects(world,b,[]);reviewProjects(world,b,[]);
      assert.equal(b.council.realm.decisions.length,1);
      assert.match(b.council.realm.decisions[0].status,/办结/);
      restore(b);
    }
  }
  assert.equal(seen.size,36);
});
test("withdrawal is final, displaced officers are replaced, an occupation cancels old orders",()=>{
  const s=send(newGame(),6),x=s.council.realm.project;
  s.turn=3;
  const b=send(s,6,"withdraw");
  assert.equal(b.factions.biao.treasury,s.factions.biao.treasury+7);
  assert.throws(()=>send(b,6,"withdraw"));
  assert.throws(()=>send(b,6));
  const c=structuredClone(s);
  c.officers[x.officer].retired=true;
  reviewProjects(world,c,[]);
  assert.notEqual(c.council.realm.project.officer,x.officer);
  c.cities[x.city].owner="cao";
  reviewProjects(world,c,[]);
  assert.match(c.council.realm.decisions[0].status,/失守/);
  assert.equal(c.factions.biao.treasury,s.factions.biao.treasury);
});
