import {cityNameV2,cityByKey,isHostileV2} from "./constants.js";
import {findRelief,threatsTo,recallColumn,columnsAgainst} from "./general-staff.js";
import {fundCouncilWork,canDispatchColumn,orderedFronts} from "./national-council.js";

export function commandDefence(world,state,events,dispatch,skipCorps) {
  if(!state.council) return state;
  let next=state;
  const p=state.player;
  // Relief columns must not become an accidental second invasion after a change of flag.
  for(const a of state.armies) if(a.stance==="reinforce" && a.homeGuard &&
    state.cities[a.targetCity].owner!==a.faction) recallColumn(world,state,a,events,"受援城已失");
  if(state.council.mode==="direct") return next;
  const towns=Object.values(state.cities).filter(c=>c.owner===p);
  const fronts=skipCorps?[]:orderedFronts(state);
  const atRisk=threatsTo(state,towns);
  const rank=c=>fronts.findIndex(row=>row.cities.includes(c.key));
  atRisk.sort((a,b)=>Number(b.siege)-Number(a.siege)||(rank(a.city)<0?99:rank(a.city))-(rank(b.city)<0?99:rank(b.city))||b.shortage-a.shortage);
  const lines=[];
  for(const {city} of atRisk){
    const c=next.cities[city.key];
    const governor=next.officers[next.governors[c.region]?.officer];
    const inside=next.governors[c.region]?.charter!=="civil" && governor?.faction===p && !governor.armyId && !governor.transferringTo && !governor.capturedBy && !governor.injuredDekads;
    const corps=fronts.find(r=>r.cities.includes(c.key));
    const central=next.autoGovernance?.autoDefense;
    if(!(inside||corps||central)) continue;
    if(next.armies.some(a=>a.faction===p&&a.targetCity===c.key&&a.stance==="reinforce"))continue;
    const allowed=Object.values(next.cities).filter(t=>t.owner===p&&(central||inside&&t.region===c.region||corps?.cities.includes(t.key)));
    let result="";
    next=fundCouncilWork(next,"reliefArmy",draft=>{
      if(!canDispatchColumn(draft)){result="调度已满，留守原防";return;}
      const choice=findRelief(world,draft,p,allowed,c);
      if(!choice){
        const fallback=cityByKey(world,c.key).links.map(k=>draft.cities[k]).filter(x=>x.owner===p&&!draft.sieges[x.key])
          .sort((a,b)=>b.troops-a.troops)[0];
        result="无可及时抵达且保住后方的援军"+(fallback?"，据守"+cityNameV2(world,fallback.key):"");
        return;
      }
      const {helper,helperOff,troops,eta}=choice;
      try {
        const moved=dispatch(world,draft,{from:helper.key,to:c.key,officer:helperOff.key,troops,formation:"changshe",stance:"reinforce"});
        const army=moved.armies.at(-1);
        army.homeGuard=true;
        moved.cities[c.key].reliefAt=draft.turn;
        moved.cities[c.key].reliefFor=p;
        if(corps?.cities.includes(helper.key))army.corpsId=corps.id;
        result=cityNameV2(world,helper.key)+"派 "+troops+" 人，约 "+eta+" 旬抵达，留守 "+moved.cities[helper.key].troops;
        events.push(moved.lastTurnEvents[0]);
        return moved;
      }catch(e){result=e.message;}
    },{dispatch:true});
    lines.push({city:c.key,text:cityNameV2(world,c.key)+" · "+result});
  }
  if(lines.length) next.council.defence={turn:state.turn,lines};
  return next;
}

// Hold the next line if a loss or a siege has exhausted the realm. A personal order takes precedence.
export function warCabinet(state,events){
  const data=state.council;
  if(!data||data.mode==="direct"||!data.policy||!state.autoGovernance?.autoDefense)return;
  const f=state.factions[state.player];
  if(data.emergencyLaw && f.law!=="relief")delete data.emergencyLaw;
  if(!data.emergencyLaw && (f.fatigue>=36 || f.regroup && f.fatigue>=22) && f.law!=="relief" && state.turn>=(data.lawLock||0)){
    data.emergencyLaw=f.law||"ordinary";
    f.law="relief";
    events.push({turn:state.turn,kind:"cabinet-work",faction:state.player,text:"丞相蠲租休养，安抚军民，疲惫降至 12 后恢复原赋役。"});
  }else if(data.emergencyLaw && f.fatigue<=12){
    f.law=data.emergencyLaw;
    delete data.emergencyLaw;
  }
}

export function exposed(world,state,c){
  return columnsAgainst(state,c.key).length || cityByKey(world,c.key).links.some(k=>isHostileV2(state,c.owner,state.cities[k].owner));
}
