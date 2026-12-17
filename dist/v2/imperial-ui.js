import { cityByKey,cityNameV2,formatCalendar,isHostileV2 } from "./constants.js";
import { heroPortraitUrl } from "./portraits.js";
import { modes,govern,petitions,decide } from "./regency.js";
import {sighting,scout,countReport} from "./signals.js";
import { frontTargets,postures,warPlan,commissionFront,commandFront,fronts } from "./expeditions.js";
import { treaties,covenant } from "./compacts.js";
import { season,serviceTypes } from "./seasons.js";
import { nationalCensus } from "./households.js";

export function imperialDesk(world,{content,mutate,select,button,node,card,group,leave,api,desc,rerender}){
  const label=k=>cityNameV2(world,k);
  let chosen,place,scope="city",style="concert",partner,deal="trade",key,foe,approval;
  function reset(focus){
    chosen=null;place=focus;scope="city";style="concert";deal="trade";key=focus;partner=foe=approval=undefined;
  }
  const locate=k=>button("看地图","locate-"+k,()=>leave(api.locate,k));
  function options(title,rows,value,change){
    const input=node("select");
    input.setAttribute("aria-label",title);
    for(const [k,text] of rows)input.append(new Option(text,k));
    input.value=value;
    input.onchange=()=>{approval=undefined;change(input.value);rerender();};
    const outer=node("label",null,"court-option");
    outer.append(node("span",title),input);
    return outer;
  }
  const switches=(items,value,stem,update)=>group(...Object.entries(items).map(([k,name])=>{
    const control=button(name,stem+k,()=>{approval=undefined;update(k);rerender();});
    control.setAttribute("aria-pressed",String(k===value));
    return control;
  }));
  function heading(top,title,copy,theme="edict"){
    const section=node("section",null,"imperial-heading "+theme);
    section.append(node("small",top),node("h3",title),desc(copy));
    return section;
  }
  function memorial(s){
    const d=s.council,mode=d.mode||"limited";
    const requests=petitions(world,s);
    const unhandled=requests.filter(r=>r.important).length;
    const clerk=s.officers[s.courtOffices[s.player]?.chancellor];
    content.append(heading("中 书 台　 /　"+formatCalendar(s.year,s.turn).short,"御前奏议",
      (clerk?"丞相"+clerk.name+"呈　":"")+unhandled+" 件要务　"+(requests.length-unhandled)+" 件常议"));
    const switchers=group(...Object.entries(modes).map(([k,l])=>{
      const b=button(l,"govern-"+k,()=>mutate(x=>govern(world,x,k),l+"已生效。"));
      b.setAttribute("aria-pressed",String(mode===k&&Boolean(d.policy||d.mode)));
      b.disabled=s.outcome!=="ongoing";
      return b;
    }));
    const meaning={
      limited:"百官按授权办事。出师、接管和重臣赏罚由你定夺。",
      direct:"暂停官员、军团和战役新调度。既有军队、在建工程、接管协议和军需照常执行。",
      full:"每月补缺，代办赏赐、共治接管。开战与割地仍需你下令。"
    };
    content.append(card("治国授权　"+(!d.policy&&mode!=="direct"?"待颁布":modes[mode]),switchers,desc(meaning[mode]),
      ...(!d.policy?[desc("选择有限或全权委任，将颁布分任百官并就地任命。已有国策与任命会保留。")]:[])));
    for(const r of requests){
      const primary=button(r.approve,"accept-"+r.id,()=>{
        if(r.act)mutate(x=>decide(world,x,r.id,true),"已准奏 · "+r.title);
        else {place=r.city;select("campaign");}
      },"primary");
      const item=card(r.title,desc(r.reason),group(primary,
        ...(r.act?[button("改议","amend-"+r.id,()=>select(r.edit,r.city))]:[]),
        button("暂缓","reject-"+r.id,()=>mutate(x=>decide(world,x,r.id,false),"暂缓"+(r.important?"一月":"一季")+"，事态仍会发展。")),locate(r.city)));
      item.classList.add("court-letter");
      const author=node("div",null,"court-author");
      const src=heroPortraitUrl(r.author);
      if(src){const img=node("img");img.src=src;img.alt="";author.append(img);}
      else author.append(node("i",r.author[0]));
      author.append(node("span",r.office+"　"+r.author+"　上奏"),node("strong",r.important?"急奏":"常议"));
      item.prepend(author);
      content.append(item);
    }
    if(!requests.length)content.append(card("暂无新奏",desc("可回地图推进一旬，或查阅军情与国计。")));
    content.append(group(button("详查待决","memorial-pending",()=>select("pending")),button("核定方略","memorial-policy",()=>select("policy"))));
  }
  function campaign(s){
    const d=s.council,list=fronts(s);
    const targets=frontTargets(world,s).filter(k=>!list.some(o=>o.city===k||o.scope==="realm"&&o.enemy===s.cities[k].owner));
    if(chosen==null&&place)chosen=list.find(o=>o.city===place)?.id||(list.length<4&&targets.includes(place)?"new":null);
    const op=chosen==="new"&&list.length<4&&targets.length?null:list.find(o=>o.id===chosen)||list[0];
    const strength=k=>{
      const seen=sighting(s,s.player,s.cities[k]);
      return (seen.exact?"":"约 ")+seen.number;
    };
    if(list.length){
      const items=list.map((o,i)=>[o.id,(i===0?"主战 · ":"协同 · ")+label(o.city)]);
      if(list.length<4&&targets.length)items.push(["new","＋ 开辟战区"]);
      content.append(switches(Object.fromEntries(items),op?.id||"new","theatre-",k=>{chosen=k;place=undefined;scope="city";style="concert";}));
    }
    const status=op?op.phase:"筹划";
    content.append(heading("大 将 军 府　 /　"+status,op?"经略"+label(op.first):"议定战役",op?
      "已调动 "+op.mobilized+" 人次　出动耗粮 "+op.grain+" 石　取城 "+op.captured.length+" 座":
      "军府负责集结、补防与进军。天候与粮饷决定战机。","expedition"));
    if(op){
      const lines=op.log.slice().reverse().map(row=>desc(formatCalendar(s.year,row.turn).short+"　"+row.text));
      const at=s.cities[op.city],tr=d.transitions[op.city];
      const army=s.armies.filter(a=>a.operation===op.id);
      content.append(card((op.paused?"暂缓发兵 · ":"")+postures[op.style]+" · "+(op.scope==="city"?"夺一城":"平定全境"),
        desc("当前目标　"+label(op.city)+" · "+s.factions[at.owner].name+"　驻军 "+strength(op.city)+"　城防 "+at.wall+"/"+at.wallMax),
        ...army.map(a=>desc((s.officers[a.officer]?.name||"行军")+"领 "+a.troops+" 人，"+(a.supplyCut?"粮道被截":"补给通畅"))),
        ...(tr&&!tr.finished?[button(tr.signed?"查看接管":"批准战后接管","op-recovery",()=>select("pending"),"primary")]:[]),
        group(...(op!==list[0]?[button("优先拨给","op-lead",()=>mutate(x=>commandFront(world,x,op.id,"lead"),"已改为主战区。"))]:[]),locate(op.city),button(op.paused?"恢复调度":"暂缓发兵","op-pause",()=>mutate(x=>commandFront(world,x,op.id,"pause"),"已更新。")),
        button("撤销战役","op-recall",()=>mutate(x=>commandFront(world,x,op.id,"recall"),"已下令撤军。"))),
        group(...Object.entries(postures).filter(([k])=>k!==op.style).map(([k,v])=>button("改为"+v,"op-"+k,()=>mutate(x=>commandFront(world,x,op.id,k),"已变更军令。")))),
        desc("暂缓仅阻止新调度。在途部队仍会执行原令。")));
      content.append(card("军府递报",...lines));
    }else if(targets.length&&s.cities[place]&&s.cities[place].owner!==s.player&&!targets.includes(place)){
      const target=s.cities[place];
      const reason=isHostileV2(s,s.player,target.owner)?"尚无接壤进路，请先打通相邻城池。":"当前与该势力没有敌对关系。";
      content.append(card(label(place)+" · 无法进军",desc(reason),locate(place),
        options("改选目标",[["","选择可进军的边城"],...targets.map(k=>[k,label(k)+" · "+s.factions[s.cities[k].owner].name])],"",k=>{if(k)place=k;})));
    }else if(targets.length){
      const focus=s.cities[place];
      place=targets.includes(place)?place:targets.find(k=>focus&&cityByKey(world,focus.key).links.includes(k))||targets[0];
      const plan=warPlan(world,s,place,style);
      const aim=s.factions[plan.enemy].name;
      const bound=!d.policy||d.mode==="direct";
      content.append(card("进取方向",
        options("目标",targets.map(k=>[k,label(k)+" · "+s.factions[s.cities[k].owner].name+" · "+strength(k)+" 兵"]),place,k=>place=k),
        ...(d.dynasty&&!sighting(s,s.player,s.cities[place]).exact?[button("斥候探明 · 10 钱","march-scout",()=>mutate(x=>scout(world,x,place),"六旬内采用实报。"))]:[]),
        switches({city:"夺取一城",realm:"平定"+aim+"全境"},scope,"scope-",x=>scope=x),
        switches(postures,style,"posture-",x=>style=x),
        desc({cautious:"留足侧翼，更有把握时单路进攻。",concert:"优先两路同抵，第二路不足时可单路行动。",raid:"压低留守，争夺战机。后方失守风险更高。"}[style]),
        desc(scope==="realm"?"每次完成接管后，转向同一势力下一座接壤城。":"夺城并完成接管即结案。")));
      const recap=card("军议　"+(plan.stop?"待整备":"可以出师"),
        desc("可调 "+plan.total+" 人　预计需粮 "+plan.grain+" 石　最快合军 "+plan.eta+" 旬"),
        ...plan.options.slice(0,3).map(l=>desc(label(l.id)+" · "+(l.officer?.name||"待任")+"　"+(l.issue||"可出 "+l.troops+" 人 · 留 "+l.keep+" 人 · "+l.eta+" 旬"))),
        desc("风险　"+(plan.stop||"敌援可能改变战局")+(plan.secondary?"。须防另一线的"+label(plan.secondary)+"失守。":"。")),
        group(bound?button("先开启委任","op-govern",()=>select("memorial"),"primary"):
          button(plan.stop?"批准备战":"批准出师","op-authorize",()=>mutate(x=>commissionFront(world,x,place,style,scope),"军令已下。推进一旬执行。",()=>{chosen=null;content.scrollTop=0;}),"primary"),
          locate(place),button("调整预算","op-plan",()=>select("policy"))));
      const dock=recap.lastElementChild;
      dock.classList.add("imperial-march-actions");
      content.append(recap,dock);
    }else content.append(card("暂无接壤敌城",desc("盟约阻止进军，或当前边界已无敌国。")));
    for(const war of d.wars||[])content.append(card(label(war.first)+" · "+war.phase,
      desc("用时 "+(war.end-war.start)+" 旬　动员 "+war.mobilized+" 人次　耗粮 "+war.grain+" 石"),...(war.net!=null?[desc("同时期全国净增 "+war.net+" 城"+(war.lost?.length?"，失去 "+war.lost.map(label).join("、"):"，未失旧境"))]:[]),...war.log.slice(-3).map(x=>desc(x.text))));
  }
  function embassies(s){
    const p=s.player,others=Object.keys(s.factions).filter(k=>k!==p&&Object.values(s.cities).some(c=>c.owner===k));
    if(!others.length){content.append(card("天下已定"));return;}
    const name=k=>s.factions[k].name;
    if(!others.includes(partner))partner=others.includes(s.cities[key]?.owner)?s.cities[key].owner:others[0];
    const [title,fee,explain]=treaties[deal];
    const involved=["cede","support"].includes(deal);
    const seats=Object.values(s.cities).filter(c=>c.owner===(deal==="cede"?p:partner)&&cityByKey(world,c.key).links.some(k=>s.cities[k].owner===(deal==="cede"?partner:p)));
    if(!seats.some(c=>c.key===key))key=seats[0]?.key;
    const candidates=others.filter(k=>k!==partner&&isHostileV2(s,p,k)&&isHostileV2(s,partner,k));
    if(!candidates.includes(foe))foe="";
    const active=s.council.compacts||[];
    content.append(heading("鸿 胪 寺　 /　往来","盟书与密约","国库 "+s.factions[p].treasury+" 钱　生效中 "+active.length+" 项","diplomatic"),
      card("遣使议约",options("对方",others.map(k=>[k,name(k)]),partner,k=>partner=k),
        switches(Object.fromEntries(Object.entries(treaties).map(([k,v])=>[k,v[0]])),deal,"deal-",x=>deal=x),
        desc(explain),...(involved?[options("城池",seats.map(c=>[c.key,label(c.key)+" · 驻 "+countReport(s,c)+" 人"]),key,x=>key=x)]:[]),
        ...(deal==="league"?[options("共敌",[["","防御来敌"],...candidates.map(k=>[k,name(k)])],foe,x=>foe=x)]:[]),
        group(button(approval?"确认交出"+label(key)+"与守军":title+(fee?" · "+fee+" 钱":""),"pact-submit",()=>{
          if(deal==="cede"&&key&&!approval){approval=key;rerender();return;}
          mutate(x=>covenant(world,x,partner,deal,key,foe),"使者复命，约定已生效。",()=>approval=null);
        },"primary"),button("停战与结盟","pact-allies",()=>select("rivals")),button("藩属与合击","pact-subjects",()=>leave(api.foreign)))),
      ...active.map(r=>card(name(r.other)+" · "+treaties[r.type][0],
        desc("余 "+(r.until-s.turn)+" 旬"+(r.blocked?" · 商路中断":"")+(r.officers?"　人质 "+r.officers.map(k=>s.officers[k].name).join("、"):"")))));
  }
  function economy(s){
    const d=s.council,people=nationalCensus(s),next=season(s.turn+1),b=d.books?.at(-1);
    const section=card("农时 · "+next.name,desc("下月粮赋按常月 "+Math.round(next.harvest*100)+"% 估算。三月春耕，六月夏收，九月与十月秋收入仓。"),
      desc("在籍 "+people.people.toLocaleString()+" 人　离田 "+people.missing+"　生产力 "+people.output+"%"),
      desc(b?"上月商税 "+(b.trade||0)+" 钱，灾战损户 "+(b.deaths||0)+" 人，迁徙 "+(d.migrations||[]).reduce((a,m)=>a+m.people,0)+" 人。":"月结后可查商路、迁徙与灾损。"));
    const bars=node("div",null,"harvest-bars");
    for(let i=0;i<12;i++){
      const tile=node("span",String(i+1));
      tile.style.setProperty("--share",season(i*3+1).harvest*29+"px");
      if(i===next.index)tile.className="now";
      bars.append(tile);
    }
    section.append(bars);
    return section;
  }
  function armyLaw(s){
    const service=s.council.service||"regular";
    return card("委任兵役 · "+serviceTypes[service].label,
      group(...Object.entries(serviceTypes).map(([k,v])=>{
        const control=button(v.label,"service-"+k,()=>mutate(x=>({...x,council:{...x.council,service:k}}),"兵役令已单独生效。已编练的批次不变。"));
        control.setAttribute("aria-pressed",String(service===k));
        return control;
      })),desc(serviceTypes[service].summary+"。选择立即生效。亲自征兵、急募仍由地图办理。"));
  }
  return {memorial,campaign,embassies,economy,armyLaw,reset};
}
