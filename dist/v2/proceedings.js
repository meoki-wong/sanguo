import {sighting} from "./signals.js";
import {character,decree} from "./regency.js";
import { canAid, grievance, relieveTown } from "./unrest.js";
import { nationalCensus, changeLaw, civilLaws, resettleVeterans } from "./households.js";
import { intentions, trust } from "./strategy.js";
import { handleMinister, constituency } from "./house.js";
import { progress, repairTies } from "./chapters.js";
import { activeTreaty, cityNameV2, formatCalendar } from "./constants.js";
import { estimateFactionEconomy } from "./court.js";
import { executeDiplomacy } from "./engine.js";

const signed = n => (n > 0 ? "+" : "") + n;

export function proceedings(world, { content, desc, group, card, button, mutate, select, api, leave, node }) {
  let minister, period, confirmation;
  const reset = () => { minister = period = confirmation = null; };
  function goals(state) {
    const page = progress(world,state);
    const done = state.council.chapterAt || state.council.route?.secured;
    const items = page.rows.map(([title,n,max])=>{
      const li=node("li",title + "　"+n+" / "+max);
      const bar=node("progress");
      bar.max=max;
      bar.value=Math.max(0,n);
      li.append(bar);
      return li;
    });
    const goals=node("ul",null,"chapter-goals");
    goals.append(...items);
    const route = state.council.route;
    const hints = {alliance:"交粮三次后，柴桑须仍属吴方，或将江夏训练提至 70。",
      defense:"每段消耗 70 壮丁、5 粮，城防增加 14。围城或壮丁少于 160 时停工。",
      conserve:"新增在籍百姓 104 人。蠲租或余兵还乡可加快进度，和约到期后可再议。"};
    return card(page.name + (done ? " · 已达成" : " · 战役目标"),
      desc(done ? "本章已载入史册。可结卷，或继续经营。" : hints[route?.kind] || page.aim), goals,
      group(button(done ? "前往结卷" : "赋役与收支", "goals-main",()=>select(done?"journal":"people")),
        button("观诸侯", "goals-ai",()=>select("rivals")),button("察群臣","goals-politics",()=>select("house"))));
  }

  function unrest(state, preferred) {
    const choices = Object.values(state.cities).filter(c=>c.owner===state.player)
      .sort((a,b)=>(b.unrest||0)-(a.unrest||0) || a.publicOrder-b.publicOrder);
    if (!choices.length) return card("暂无辖城");
    const selector=node("select");
    selector.setAttribute("aria-label","查看民怨");
    for (const c of choices) selector.append(new Option(cityNameV2(world,c.key)+"　民怨 "+(c.unrest||0)+" · 治安 "+c.publicOrder,c.key));
    if (choices.some(c=>c.key===preferred)) selector.value=preferred;
    const detail=node("div",null,"unrest-detail");
    const refresh=()=>{
      const c=state.cities[selector.value];
      const risk=grievance(state,c);
      const status=risk.hold || (c.warnedUnrest!=null ? "已预警 · 距可起义尚有 "+Math.max(0,c.warnedUnrest+6-state.turn)+" 旬" : "民怨达 45 预警");
      const bar=node("progress");
      bar.max=100;
      bar.value=risk.current;
      bar.setAttribute("aria-label","民怨 "+risk.current);
      const issue=canAid(state,c);
      const aid=button("赈济 · 12 钱 18 粮","aid-"+c.key,
        ()=>mutate(s=>relieveTown(world,s,c.key),cityNameV2(world,c.key)+"已赈济。民怨最多降低 32。"));
      aid.disabled=Boolean(issue);
      detail.replaceChildren(node("strong",status),bar,
        desc("民怨 "+risk.current+" → "+(risk.hold==="按新郡接管处理" ? "另计" : risk.predicted)+"　按当前条件估算月结，含治安变化前的各项影响。"),
        desc(risk.rows.map(([k,n])=>k+" "+signed(n)).join("　")),
        group(aid,button("定位","unrest-map",()=>leave(api.locate,c.key))),
        desc(issue || "亲令直接扣国库，民怨 −32、治安 +12、城粮 +10。同城三旬内不可重复。"));
    };
    selector.onchange=refresh;
    refresh();
    const more=node("details");
    more.append(node("summary","起义、接管与重臣自立有何区别？"),
      desc("普通辖城按月积累民怨。达 45 预警，满六旬且民怨达 80 并未受围，守军易帜。降到 45 以下解除预警。"),
      desc("新占城按接管协议计算压力。未落实每月 +11，治安低于 52 时 +19。达 52 预警，满六旬且压力达 92 时可能自立。"),
      desc("在职官员忠诚低于 45，预警满六旬仍未恢复，掌城主官权望达 40 或当地治安低于 50，可能携城自立。其他人可能投敌。围城期间暂缓。"));
    return card("民怨与起义　"+choices.filter(c=>c.warnedUnrest!=null).length+" 城预警",selector,detail,more);
  }

  function people(state, preferred) {
    content.append(unrest(state,preferred));
    const f=state.factions[state.player];
    const census=nationalCensus(state);
    const eco=estimateFactionEconomy(state,state.player);
    const laws=Object.entries(civilLaws).map(([key,law])=>{
      const act=button(law.name,"law-"+key,()=>mutate(s=>changeLaw(s,key),law.name+"已生效。"));
      act.setAttribute("aria-pressed",String((f.law || "ordinary")===key));
      act.title=law.text;
      return act;
    });
    let discharge;
    try {discharge = nationalCensus(resettleVeterans(state)).people - census.people;} catch {discharge=0}
    const dischargeAct=button(confirmation==="veterans" ? "确认让 "+discharge+" 人还乡" : "余兵还乡 · "+discharge+" 人","retire",()=>{
      if (confirmation!=="veterans") {confirmation="veterans";content.replaceChildren();people(state);return}
      mutate(resettleVeterans,"余兵已转入民籍，不再领军饷。",reset);
    });
    dischargeAct.disabled=!discharge;
    content.append(card("全国民籍　"+census.people.toLocaleString()+" 人",
      desc("可征壮丁 "+census.workers.toLocaleString()+" · 缺工 "+census.missing+" · 生产力 "+census.output+"% · 厌战 "+census.fatigue+"/100"),
      desc("按现状月净 "+signed(eco.netTreasury)+" 钱 / "+signed(eco.netGrain)+" 粮。出征推高军费，辖地越多转运越贵，粮食超仓后每月损失超额的 12%。"),
      group(...laws),...Object.entries(civilLaws).map(([key,l])=>desc(l.name+"　"+l.text)),
      group(dischargeAct),desc("每城最多退伍 250 人，留下至少 1800 守军。编练和围城中暂停。")));
    const books = state.council.books || [];
    if (!books.length) {content.append(card("收支簿",desc("每月下旬结算后，可核对各项钱粮与结余。")));return}
    const line=books.find(b=>b.turn===period)||books.at(-1);
    const switcher=node("select");
    switcher.setAttribute("aria-label","账期");
    for (const row of [...books].reverse()) switcher.append(new Option(formatCalendar(state.year,row.turn-1).short,row.turn));
    switcher.value=line.turn;
    switcher.onchange=()=>{period=Number(switcher.value);content.replaceChildren();people(state)};
    const table=node("table",null,"book-lines");
    for (const row of [["科目","钱","粮"],["上期结余",line.start,line.grainStart],["赋税与收成",line.taxes,line.harvest],
      ["军饷与口粮",-line.wages,-line.rations],["郡县与转运",-(line.administration||0),-(line.distribution||0)],["吏耗与霉损",-line.waste,-(line.spoilage||0)],["全国委任",-line.orders,-line.transport],
      ["手令、条约及其他净额",line.other,line.otherGrain],["期末实存",line.money,line.grain]]) {
      const tr=table.insertRow();
      for(const value of row) tr.insertCell().textContent=value;
    }
    content.append(card("近十二月收支",switcher,table));
    for (const m of state.council.migrations || []) if ([m.from,m.to].some(k=>state.cities[k].owner===state.player))
      content.append(desc(cityNameV2(world,m.from)+" → "+cityNameV2(world,m.to)+"　迁徙 "+m.people+" 人"));
  }

  function rivals(state) {
    const entries = Object.keys(state.factions).filter(k=>k!==state.player && Object.values(state.cities).some(c=>c.owner===k))
      .sort((a,b)=>trust(state,a,state.player)-trust(state,b,state.player));
    for (const k of entries) {
      const plan=state.council.plans?.[k];
      const known=!state.council.realm||plan?.base&&sighting(state,state.player,state.cities[plan.base]).exact;
      const p=known?plan:null;
      const memory=state.council.relations?.[k]?.[state.player];
      const treaty=activeTreaty(state,state.player,k);
      const intent=known?state.council.rivals[k]:null;
      const courier=known&&state.officerTransfers.find(t => state.officers[t.officerKey]?.faction===k);
      const condition = treaty ? (treaty.kind==="truce"?"停战":"同盟")+"余 "+(treaty.expires-state.turn)+" 旬" : "无约";
      const terms=["truce","alliance"].filter(kind=>!treaty||kind==="alliance"&&treaty.kind==="truce").map(kind=>
        button(kind==="truce"?"停战 · 15 钱":"结盟 · 28 钱",kind+"-"+k,
          ()=>mutate(s=>executeDiplomacy(world,s,k,kind),"条约已签。")));
      content.append(card(state.factions[k].name+"　"+condition+"　信任 "+signed(memory?.trust??0),
        desc(p ? (p.before && p.before!==p.kind ? intentions[p.before]+" → ":"")+intentions[p.kind]+" · "+p.reason
          +(p.target && !["recover","trade"].includes(p.kind) ? " · "+cityNameV2(world,p.target)+"方向" : "")
          +" · 已执行 "+(state.turn-p.since+1)+" 旬" : state.council.realm?"军议未明，可遣斥候侦察边城。":"首旬将有新的情报。"),
        ...(courier ? [desc("调防　"+state.officers[courier.officerKey].name+"赴"+cityNameV2(world,courier.toCity)+"，尚需 "+courier.etaDekads+" 旬")] : []),
        ...(memory ? [desc("对我方的记忆　"+memory.cause+" · "+formatCalendar(state.year,memory.turn).short)] : []),
        ...(intent?.reason ? [desc((intent.source==="model"?"使者转述　":"自主研判　")+intent.reason)] : []),
        ...(p?.support ? [desc("合兵准备　"+cityNameV2(world,p.base)+"、"+cityNameV2(world,p.support))] : []),
        ...(p?.action ? [desc("本旬调度　"+p.action)] : []),
        group(...terms,button("修好 · 20 钱","gift-"+k,()=>mutate(s=>repairTies(world,s,k),"使者已交付礼金，信任提高 20。")))));
    }
  }

  function house(state) {
    const list=Object.values(state.officers).filter(o=>o.faction===state.player && !o.capturedBy)
      .sort((a,b)=>a.loyalty-b.loyalty||b.merit-a.merit);
    if (!list.length) {content.append(desc("当前无可用臣属。"));return}
    const o=list.find(v=>v.key===minister) || list[0];
    const chooser=node("select");chooser.setAttribute("aria-label","召见臣属");
    for (const v of list) chooser.append(new Option(v.name+" · 忠 "+v.loyalty+" · 功 "+v.merit,v.key));
    chooser.value=o.key;
    chooser.onchange=()=>{minister=chooser.value;confirmation=null;content.replaceChildren();house(state)};
    const {peers,side,weight,posts,town}=constituency(state,o);
    const profile=character(state,o);
    const recall=button(confirmation===o.key?"确认免职并撤销所领军团":"收回职权","recall",()=>{
      if(confirmation!==o.key){confirmation=o.key;content.replaceChildren();house(state);return}
      mutate(s=>handleMinister(s,o.key,"recall"),"职权已收回。",reset);
    });
    recall.disabled=!posts.length || Boolean(o.armyId);
    content.append(card("君臣与门第　"+list.filter(v=>v.warnedAt!=null).length+" 人离心",chooser,
      desc(o.name+" · "+side+" · "+(posts.join("、") || "待用")+" · 权望 "+weight+" · "+(town ? cityNameV2(world,town.key) : "在外")),
      desc("亲族　"+(peers.map(v=>v.name).join("、")||"无在朝亲族")+"　近况　"+(o.grievance||"无怨言")),
      ...(o.warnedAt!=null ? [desc("忠诚低于 45，余 "+Math.max(0,o.warnedAt+6-state.turn)+" 旬。权重的地方主官可能据城自立，失意者可能投敌。")] : []),
      group(button("褒奖 · 18 钱","honour",()=>{minister=o.key;mutate(s=>handleMinister(s,o.key,"honour"),"已颁褒奖。")}),recall),
      desc("褒奖提高本人忠诚 18、在朝亲族 4。异派功高者可能不满。免职使其失去职权和所领军团，忠诚降低 9。"),
      group(button("任免百官","appointments",()=>leave(api.offices)),button("指定继任者","inherit",()=>select("journal")))));
    content.append(card("察人 · "+o.name+"　"+(["未封","关内侯","列侯"][o.rankGrant||0]),
      desc("野心 "+profile.ambition+"　忠义 "+profile.honor+"　贪欲 "+profile.greed+"　胆略 "+profile.bold+"　信任 "+profile.trust),
      desc("门生 "+(o.followers||0)+"　账目亏空 "+(o.diverted||0)+" 钱　不睦 "+(state.officers[o.rival]?.name||"无")+"　依附 "+(state.officers[o.patron]?.name||"无")),
      group(...Object.entries({patent:"封侯 · 32 钱",audit:"查账 · 12 钱",mediate:"召见 · 15 钱",rotate:"免职外调"}).map(([k,text])=>
        button(confirmation===k?"确认免职并外调":text,"court-"+k,()=>{
          if(k==="rotate"&&confirmation!==k){confirmation=k;content.replaceChildren();house(state);return;}
          mutate(x=>decree(x,o.key,k),"已降诏令。",()=>{minister=o.key;confirmation=null;});
        }))),
      desc("封侯增忠 16、权望 10，可能招致异派不满。查账可追缴侵占款项，错疑会降忠。外调收回职权与军团，清除门生。")));
  }
  return { people, rivals, house, goals, reset, unrest };
}
