import {sighting} from "./signals.js";
import { cityByKey,cityNameV2,availableOfficersInCity,isHostileV2,activeTreaty,forecastDispatch,expeditionGarrison } from "./constants.js";
import { assessExpedition } from "./expedition.js";
import { columnsAgainst, lineReserve, defensiveFloor, recallColumn, threatsTo } from "./general-staff.js";
import { fundCouncilWork,canDispatchColumn,report,councilBalance } from "./national-council.js";
import { drillCityTroops } from "./warfare.js";

export const postures={cautious:"稳进",concert:"合击",raid:"急袭"};
const troopsAt=(state,key)=>Object.values(state.cities).filter(c=>c.owner===key);
const field=(s,op)=>s.armies.filter(a=>a.faction===s.player&&a.operation===op.id&&a.troops>0);
const serving=(s,c)=>availableOfficersInCity(s,c.key,s.player).filter(o=>o.loyalty>=52)
  .sort((a,b)=>b.command-a.command||b.might-a.might)[0];
function note(s,op,message,events){
  if(op.log.at(-1)?.text===message)return;
  op.log=[...op.log,{turn:s.turn,text:message}].slice(-12);
  if(events)events.push({turn:s.turn,kind:"campaign-step",city:op.city,text:message,faction:s.player});
}
export function frontTargets(world,s) {
  const seen=new Set();
  for(const base of troopsAt(s,s.player))for(const key of cityByKey(world,base.key).links){
    const c=s.cities[key];
    if(isHostileV2(s,s.player,c.owner))seen.add(key);
  }
  return [...seen].sort((a,b)=>sighting(s,s.player,s.cities[a]).number-sighting(s,s.player,s.cities[b]).number);
}

// Preview and execution share the same formation, garrison floor, commanders and provisions.
export function warPlan(world,s,key,style="concert",turn=s.turn+1){
  const t=s.cities[key], own=troopsAt(s,s.player), f=s.factions[s.player];
  if(!t||!Object.hasOwn(postures,style)||!isHostileV2(s,s.player,t.owner))throw Error("须选择与本国交战的边城。");
  const options=[];
  for(const id of cityByKey(world,key).links){
    const c=s.cities[id];
    if(c.owner!==s.player)continue;
    const officer=serving(s,c);
    const keep=style==="raid"?defensiveFloor(world,s,c,key):lineReserve(world,s,c,key);
    const held=s.sieges[id]||columnsAgainst(s,id).length;
    const troops=Math.min(6000,Math.max(0,c.troops-keep));
    const stance=c.troopType==="cavalry"?"heyi":"chongche";
    let issue=held?"本城受敌":!officer?"缺主将":troops<400?"留守不足":"";
    const order={from:id,to:key,troops,officer:officer?.key,formation:stance,troopType:c.troopType,stance:"attack"};
    const forecast=forecastDispatch(world,s,{...order,officer});
    if(!forecast.ok&&!issue)issue=forecast.reason;
    options.push({id,officer,keep,troops,issue,order,eta:forecast.dekads||0,cost:forecast.grainCost||0});
  }
  if(!options.length)throw Error("须先打通相邻城池。");
  options.sort((a,b)=>Number(Boolean(a.issue))-Number(Boolean(b.issue))||b.troops-a.troops);
  const lines=options.filter(x=>!x.issue).slice(0,style==="concert"?2:1);
  const checks=lines.map(a=>assessExpedition(world,s,{...a.order,officer:a.officer,
    jointTroops:lines.filter(x=>x!==a).reduce((n,x)=>n+x.troops,0)}));
  const total=lines.reduce((n,x)=>n+x.troops,0);
  const grain=lines.reduce((n,x,i)=>n+x.cost+(checks[i].reserve||0),0);
  const room=councilBalance(s,s.council.policy,turn);
  const more=threatsTo(s,own)[0];
  const secondary=own.filter(c=>cityByKey(world,c.key).links.some(k=>s.cities[k].owner!==t.owner&&isHostileV2(s,s.player,s.cities[k].owner)))
    .sort((a,b)=>a.troops-b.troops)[0];
  const stop=more?"先救"+cityNameV2(world,more.city.key):s.sieges[key]?"目标已被合围":f.fatigue>=48?"军民疲惫，先休整":
    !lines.length?options[0].issue:checks.find(x=>!x.ready)?.reasons[0]||
    (style==="cautious"&&checks[0].advantage<1.42?"稳进需形成更大优势":
    room&&room.columns<lines.length?"调度支数不足":(room?.grain??f.grain)<grain?"可拨军粮不足":"");
  return {options,lines,grain,total,stop,secondary:secondary?.key,eta:Math.max(0,...lines.map(l=>l.eta)),enemy:t.owner,
    goal:Math.round(sighting(s,s.player,t).number*(style==="cautious"?1.95:1.6)+600)};
}

export function authorizeWar(world,s,key,style,scope="city"){
  if(s.outcome!=="ongoing"||s.council.mode==="direct"||!s.council.policy)throw Error("请先颁布方略并开启委任。");
  if(s.council.operation)throw Error("请先结束或撤销现行战役。");
  if(!["city","realm"].includes(scope))throw Error("战役目标无效。");
  const plan=warPlan(world,s,key,style);
  const next=structuredClone(s);
  const op=next.council.operation={id:"march-"+s.turn+"-"+s.nextArmySeq+"-"+key,opening:troopsAt(s,s.player).map(c=>c.key),city:key,first:key,style,scope,enemy:plan.enemy,
    phase:"备战",start:s.turn,grain:0,mobilized:0,captured:[],log:[],axes:[]};
  note(next,op,"奉诏经略"+cityNameV2(world,key)+"，"+postures[style]+"。"+(plan.stop||"各部可以出发。"));
  return next;
}
export function closeWar(world,s,reason="撤军",events=null){
  const op=s.council.operation;
  if(!op)throw Error("当前没有进行中的战役。");
  for(const a of field(s,op))if(["attack","besiege","reinforce"].includes(a.stance))recallColumn(world,s,a,events||[],reason);
  op.phase=reason;
  op.end=s.turn;
  const now=troopsAt(s,s.player).map(c=>c.key);
  op.lost=(op.opening||[]).filter(k=>!now.includes(k));
  op.net=now.length-(op.opening?.length??now.length);
  note(s,op,reason+" · 调动 "+op.mobilized+" 人次，出动耗粮 "+op.grain+" 石",events);
  s.council.wars=[op,...(s.council.wars||[])].slice(0,5);
  delete s.council.operation;
  if(events)report(s,events,"campaign-finish",op.city,cityNameV2(world,op.first)+"战役 · "+reason,true);
  return s;
}
export function changeWar(s,action,world){
  const n=structuredClone(s),op=n.council.operation;
  if(!op)throw Error("该战役已经结束。");
  if(action==="recall")return closeWar(world,n);
  if(action==="pause")op.paused=!op.paused;
  else if(Object.hasOwn(postures,action))op.style=action;
  else throw Error("军令无效。");
  return n;
}

export function conductWar(world,s,events,dispatch){
  let op=s.council?.operation;
  if(!op||!s.council.policy)return s;
  const target=s.cities[op.city],f=s.factions[s.player];
  if(target.owner===s.player){
    if(!op.captured.includes(op.city))op.captured.push(op.city);
    const transition=s.council.transitions[op.city];
    if(transition&&transition.finished==null){
      op.phase="接管";
      if(!transition.signed&&s.council.mode==="full"){
        transition.policy="shared";
        transition.signed=true;
      }
      note(s,op,transition.signed?"维持驻防，按约接管。":"待定战后接管方案。",events);
      return s;
    }
    const remaining=troopsAt(s,op.enemy);
    if(op.scope==="city"||!remaining.length)return closeWar(world,s,"功成",events);
    const next=frontTargets(world,s).find(k=>s.cities[k].owner===op.enemy&&!s.council.wings?.some(w=>w.city===k));
    if(!next)return closeWar(world,s,"战线不再相接",events);
    op.city=next;
    op.attempts=0;
    op.axes=[];
    note(s,op,"转向"+cityNameV2(world,next),events);
    return s;
  }
  if(target.owner!==op.enemy||!isHostileV2(s,s.player,op.enemy))return closeWar(world,s,"目标易主或停战",events);
  const units=field(s,op);
  for(const a of units)if(a.supplyCut && a.grain<=6 && ["attack","besiege"].includes(a.stance))recallColumn(world,s,a,events,"粮道断绝");
  if(units.length){
    op.phase=units.some(a=>a.stance==="retreat")?"退兵":units.some(a=>a.stance==="besiege")?"围攻":units.some(a=>a.stance==="attack")?"进军":"集结";
    return s;
  }
  if(op.paused||s.council.mode==="direct"){op.phase="暂缓";return s;}
  if(!frontTargets(world,s).includes(op.city))return closeWar(world,s,"进路中断",events);
  const plan=warPlan(world,s,op.city,op.style,s.turn);
  op.axes=plan.options.slice(0,op.style==="concert"?2:1).map(l=>l.id);
  op.phase="备战";
  if(op.attempts>=3)return closeWar(world,s,"三次进攻未克，撤回复议",events);
  const result=fundCouncilWork(s,"campaign",state=>{
    const active=state.council.operation;
    if(!plan.stop&&plan.grain<=f.grain&&state.council.funding.columns>=plan.lines.length){
      let move=state;
      const reports=[];
      try{
        for(const l of plan.lines){
          move=dispatch(world,move,l.order);
          const a=move.armies.at(-1);
          a.operation=op.id;
          a.delayDekads=plan.eta-l.eta;
          reports.push(move.lastTurnEvents[0]);
        }
      } catch(error){ note(state,active,error.message,events); return; }
      const record=move.council.operation;
      record.phase="进军";
      record.attempts=(record.attempts||0)+1;
      record.mobilized+=plan.total;
      record.grain+=plan.lines.reduce((n,x)=>n+x.cost,0);
      events.push(...reports);
      note(move,record,"发兵 "+plan.total+" 人，约 "+plan.eta+" 旬同抵"+cityNameV2(world,op.city),events);
      return move;
    }
    note(state,active,plan.stop||"本月调度或拨粮不足",events);
    if(state.turn%3||f.fatigue>=48||threatsTo(state,troopsAt(state,state.player)).length)return;
    const base=state.cities[active.axes[0]];
    if(state.sieges[base.key]||base.owner!==state.player)return;
    if(base.troops<plan.goal && canDispatchColumn(state)){
      const donors=troopsAt(state,state.player).filter(c=>!active.axes.includes(c.key)&&!state.sieges[c.key]&&!columnsAgainst(state,c.key).length)
        .map(c=>({c,spare:Math.min(1800,c.troops-lineReserve(world,state,c,base.key),plan.goal-base.troops)}))
        .filter(x=>x.spare>=400).sort((a,b)=>b.spare-a.spare);
      for(const {c,spare} of donors){
        const officer=serving(state,c);
        if(!officer)continue;
        const order={from:c.key,to:base.key,troops:spare,officer:officer.key,formation:"changshe",stance:"reinforce"};
        const check=forecastDispatch(world,state,{...order,officer});
        if(!check.ok||check.grainCost+12>f.grain||check.route.some(k=>state.sieges[k]))continue;
        const move=dispatch(world,state,order);
        const column=move.armies.at(-1);
        column.operation=op.id;
        column.homeGuard=true;
        const record=move.council.operation;
        record.grain+=check.grainCost;
        record.phase="集结";
        record.mobilized+=spare;
        note(move,record,move.lastTurnEvents[0].text,events);
        return move;
      }
    }
    if(s.autoGovernance.autoDrill && base.troops>=200 && base.training<85 && state.turn-(base.lastDrillTurn??-3)>=3&&f.treasury>=18&&f.grain>=12){
      const move=drillCityTroops(world,state,base.key,{silent:true});
      note(move,move.council.operation,cityNameV2(world,base.key)+"整军操练",events);
      return move;
    }
  },{dispatch:true});
  return result;
}

// Keep the original operation as the lead theatre for legacy saves and callers.
// Every front spends from the same ledger and sees what earlier orders mobilized.
export const fronts=s=>[s.council?.operation,...s.council?.wings||[]].filter(Boolean);
function arrange(s,list) {
  if(list.length)s.council.operation=list[0];
  else delete s.council.operation;
  s.council.wings=list.slice(1);
  return s;
}
export function commissionFront(world,s,key,style,scope="city"){
  const list=fronts(s);
  if(list.length>=4)throw Error("四个战区均已受命，请先结束一处。");
  if(list.some(o=>o.city===key||o.enemy===s.cities[key]?.owner&&(scope==="realm"||o.scope==="realm")))throw Error("进取方向与现有军令重复。");
  if(!list.length)return authorizeWar(world,s,key,style,scope);
  const n=arrange(structuredClone(s),[]);
  const next=authorizeWar(world,n,key,style,scope);
  return arrange(next,[...structuredClone(list),next.council.operation]);
}
export function commandFront(world,s,id,action){
  const n=structuredClone(s),list=fronts(n);
  const i=list.findIndex(o=>o.id===id);
  if(i<0)throw Error("军令已结案。");
  const [current]=list.splice(i,1);
  arrange(n,[current,...list]);
  if(action==="lead")return n;
  const changed=changeWar(n,action,world);
  const all=changed.council.wings||[];
  if(changed.council.operation)all.splice(i,0,changed.council.operation);
  return arrange(changed,all);
}
export function runFronts(world,s,events,dispatch){
  const queue=fronts(s).map(o=>o.id);
  if(queue.length<2)return conductWar(world,s,events,dispatch);
  for(const id of queue){
    const list=fronts(s);
    const i=list.findIndex(o=>o.id===id);
    const [head]=list.splice(i,1);
    arrange(s,[head,...list]);
    s=conductWar(world,s,events,dispatch);
    const others=s.council.wings;
    if(s.council.operation)others.splice(i,0,s.council.operation);
    arrange(s,others);
  }
  return s;
}
