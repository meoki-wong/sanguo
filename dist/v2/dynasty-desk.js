import {heroPortraitUrl} from "./portraits.js";
import {grievance} from "./unrest.js";
import {budgets,doctrines,regimes,installRegime,financialPlan,charters,assignCharter,leader,provinces} from "./dynasty.js";
import {foundHouse,audience,blocs,schools,camps,successionGoals,endings,conclude} from "./succession.js";
import {offers,purchase,goods,reconcile,employment} from "./province.js";
import {formatCalendar,cityNameV2} from "./constants.js";
import {commitments,pickCouncilHeir,resumeCouncilCampaign,councilBalance} from "./national-council.js";
import {estimateFactionEconomy} from "./court.js";
import {fronts} from "./expeditions.js";
import {scout} from "./signals.js";
import {nationalCensus} from "./households.js";

const meanings={
  sovereign:"丞相调度、补缺和接管。你定战和与重臣去留。",
  marshal:"军政分任百官，战区目标和接管协议由你亲批。",
  personal:"暂停委任新令。已签协议、在途军队与现有工程照常执行。",
  watch:"允许军府主动开战。可随时换回君主。休养与据守时不主动攻城。"
};
const tabs={court:"国是",money:"国用",local:"州郡",market:"物产",politics:"朝局",years:"国史"};
const ledger={commerce:"商约",hire:"礼聘",recovery:"接管",governors:"营建",regionalDrill:"州训",relief:"赈济",reliefArmy:"救援",court:"中枢",
  levies:"征兵",reserveGuard:"预备军",campaign:"战役",academy:"学宫",field:"军需",royal:"赏赐",drill:"操练",reserve:"备粮",logistics:"运输"};
const signed=x=>(x>0?"+":"")+x.toLocaleString();
export function dynastyDesk(world,{content,node,group,card,button,select,desc,mutate,leave,api,rerender}){
  let tab,mode,aim,profile,region,seat,heir,annual;
  const label=k=>cityNameV2(world,k);
  function reset(city,section="court"){
    tab=section;seat=city;
    mode=aim=profile=region=heir=annual=undefined;
  }
  function refresh(){rerender();content.scrollTop=0;}
  function choices(name,rows,value,action){
    const label=node("label",null,"court-option");
    const input=node("select");
    input.setAttribute("aria-label",name);
    for(const [k,x] of rows)input.append(new Option(x,k));
    input.value=value;
    input.onchange=()=>{action(input.value);rerender();};
    label.append(node("span",name),input);
    return label;
  }
  const toggles=(items,selected,stem,fn)=>{
    const row=group(...Object.entries(items).map(([k,v])=>{
      const b=button(v,"dyn-"+stem+"-"+k,()=>fn(k));
      b.setAttribute("aria-pressed",String(k===selected));return b;
    }));
    row.classList.add("dyn-switch");return row;
  };
  function stats(rows){
    const row=node("div",null,"dyn-values");
    for(const [k,v] of rows){const e=node("div");e.append(node("small",k),node("strong",String(v)));row.append(e);}
    return row;
  }
  const jump=(word,view)=>button(word,"dyn-open-"+view,()=>select(view));
  function dynasty(s){
    const data=s.council,d=data.dynasty,own=provinces(s),f=s.factions[s.player],econ=estimateFactionEconomy(s,s.player);
    const name=leader(s);
    tab??="court";mode??=d?.mode||"sovereign";aim??=d?.aim||"balance";profile??=d?.profile||doctrines[aim][1];
    const banner=node("div",null,"dyn-cover dyn-"+tab);
    banner.append(node("small",formatCalendar(s.year,s.turn).short+"　｜　第 "+data.rule.generation+" 代"),
      node("h3",name+" · "+(d?doctrines[d.aim][0]:"议定国是")),
      node("p",d?regimes[d.mode]+"执政　正统 "+d.legitimacy+"　"+own.length+" 郡　"+fronts(s).length+" 路用兵":"设国策，授州牧，定进退。"));
    const portrait=heroPortraitUrl(name);
    if(portrait){
      const art=node("img",null,"dyn-face");
      art.src=portrait;art.alt=name;banner.append(art);
    }
    const nav=toggles(tabs,tab,"tab",v=>{tab=v;refresh();}); nav.classList.add("dyn-nav");
    content.append(banner,nav);
    const plans=financialPlan(s,profile),p=plans.limits;
    if(tab==="court"){
      const agenda=card("执政方式",toggles(regimes,mode,"mode",v=>{mode=v;rerender();}),desc(meanings[mode]),
        choices("国家战略",Object.entries(doctrines).map(([k,r])=>[k,r[0]]),aim,v=>{aim=v;profile=doctrines[v][1];}),
        desc(doctrines[aim][4]));
      const enact=button(mode==="watch"?"授权自主出兵":"颁行国策","dyn-enact",()=>mutate(x=>installRegime(world,x,mode,aim,profile),
        regimes[mode]+" · "+doctrines[aim][0]+"已颁行。",()=>{tab="court";content.scrollTop=0;}),"primary");
      enact.disabled=s.outcome!=="ongoing";
      const treasury=card("丞相拟议",choices("财政方案",Object.entries(budgets).map(([k,r])=>[k,r[0]]),profile,v=>profile=v),
        stats([["月钱上限",p.coins],["月粮上限",p.grain],["钱 / 粮留存",p.retainCoins+" / "+p.retainGrain]]),
        desc("颁行会重设方略、兵役和委任权限。"+(mode==="personal"?"官员暂停新调度。":"丞相按月重算额度。自行改方略会停止自动调额。")),
        group(enact,jump("朝议","realm"),jump("御前奏议","memorial"),jump("军府","campaign"),
          ...(d?[button("至月末","dyn-month",()=>leave(api.month))]:[])));
      const panels=node("div",null,"dyn-panels");panels.append(agenda,treasury);content.append(panels);
      if(d){
        const crises=data.receipts.filter(r=>r.urgent&&!r.seen);
        const wars=fronts(s);
        const stalled=Object.entries(data.transitions).filter(([,r])=>r.finished==null&&r.blocked);
        if(stalled.length)content.append(card("接管受阻",...stalled.map(([k,r])=>desc(label(k)+" · "+r.blocked+"　压力 "+r.pressure+"/92")),
          group(jump("核对账目","policy"),jump("处置地方","pending"))));
        content.append(card("今日要务　"+crises.length+" 件",
          ...crises.slice(0,2).map(r=>desc(r.text)),
          ...wars.map(o=>desc(label(o.city)+" · "+o.phase+"　"+(o.log.at(-1)?.text||""))),
          ...(!crises.length&&!wars.length?[desc("暂无急奏。可回地图推进，或点敌城拟定战役。")]:[]),
          group(jump("详查待决","pending"),jump("自主方略","policy"),jump("全国统筹","brief"))));
      }
      const guide=node("details",null,"dyn-guide");
      guide.append(node("summary","治国手册　·　委任、战争与民变"),
        desc("每三旬为一月。君主与统帅模式下，由你点敌城选择「经略此地」。可同时下达四路军令，主战区优先。改派主攻不会召回在途部队。"),
        desc("月额是百官可用的上限。国库留存、每月已拨和接管承诺会减少可用额度。兵员不足时先看方略是否允许征募，再查战区考绩。"),
        desc("接管压力 52 开始预警，预警满六旬且压力达 92 可能起兵。普通民怨达到 45 预警，满六旬且达 80 可能起义。围城与接管期间另行处理。"),
        desc("打开州郡看民怨原因，朝局可选储君。国史中可按年回看疆域、查看各项功业要求并结卷。"));
      content.append(guide);
      return;
    }
    if(tab==="money"){
      const due=commitments(s,s.turn+1),room=councilBalance(s,data.policy,s.turn+1);
      const cash=econ.netTreasury-due.coins,grain=econ.netGrain-due.grain;
      content.append(card("国库 · "+(d?.managed?"丞相按月调额":data.policy?"手定额度":"尚未颁策"),
        stats([["现钱",f.treasury],["国粮",f.grain],["月收支",signed(cash)]]),
        desc("常月进钱 "+econ.grossTreasury+"，扣除俸饷、行政等 "+(econ.grossTreasury-econ.netTreasury)+"。接管另留 "+due.coins+" 钱 "+due.grain+" 粮。"),
        desc("以当前收支不变估算，三个月后约 "+Math.round(f.treasury+cash*3)+" 钱、"+Math.round(f.grain+grain*3)+" 粮。未计新军令、工程和季节变化。"),
        desc(room?"按当前方略扣除留存、已用与接管预留，下旬还可拨 "+room.coins+" 钱、"+room.grain+" 粮。":"请先在国是颁行国策。"),
        group(jump("细调方略","policy"),jump("民生","people"))));
      const chart=node("div",null,"dyn-bar");
      for(const v of budgets[profile].slice(1)){const item=node("i");item.style.flex=String(v);chart.append(item);}
      const entries=Object.entries(data.month?.lines||{}).filter(([,l])=>l.coins||l.grain);
      content.append(card("月度账目　"+(data.month?.coins||0)+" 钱 / "+(data.month?.grain||0)+" 粮",
        ...entries.map(([key,line])=>desc((ledger[key]||s.corps.find(c=>c.id===key)?.name||"军需调度")+"　"+line.coins+" 钱　"+line.grain+" 粮")),
        ...Object.entries(data.transitions).filter(([,r])=>r.finished==null).map(([k,r])=>desc(label(k)+"接管 · 已履约 "+r.progress+" 月　"+(r.blocked||"等待月结"))),
        desc("拟议分配 · "+budgets[profile][0]),chart,desc(["民政","军事","人才","储备"].map((v,i)=>v+" "+budgets[profile][i+1]+"%").join("　"))));
      return;
    }
    if(!d||!own.length){
      content.append(card("尚未开府",desc("在国是里选定执政方式并颁行，之后可查看治下详情。"),
        button("议定国是","dyn-setup",()=>{tab="court";refresh();},"primary")));return;
    }
    if(tab==="local"){
      const districts=[...new Set(own.map(c=>c.region))];
      if(!districts.includes(region))region=own.find(c=>c.key===seat)?.region||districts[0];
      const seats=own.filter(c=>c.region===region);
      if(!seats.some(c=>c.key===seat))seat=seats[0].key;
      const g=s.governors[region],office=s.officers[g?.officer],c=s.cities[seat],r=data.districts?.[region];
      const causes=grievance(s,c);
      content.append(card("州牧 · "+(office?.name||"待任命"),
        choices("辖区",districts.map(k=>[k,k]),region,v=>region=v),
        ...(office?[choices("地方职权",Object.entries(charters).map(([k,row])=>[k,row[0]]),g.charter||"general",
          k=>mutate(x=>assignCharter(x,region,k),"地方委任已更新。")),
          desc("地方权势 "+(g.influence||0)+"　忠诚 "+office.loyalty+"　权势达 60 且忠诚低于 50 时，州牧可能自立。"),
          desc("民政禁地方征训与驰援，发展禁征训，边防禁营建，清廉禁营建操练并削弱地方势力。中枢和军团另行授权。")]:[]),
        desc(r?"上次月结办妥 "+r.handled+" 项，延后 "+r.delayed+" 项，实拨 "+r.coins+" 钱、"+r.grain+" 粮。":"尚无考绩。"),
        group(jump("州牧月额","fronts"),jump("任免","house"))),
        card("郡县防务",choices("城池",seats.map(t=>[t.key,label(t.key)]),seat,v=>seat=v),
          stats([["城防",c.wall],["兵力",c.troops],["欠饷",(c.arrears||0)+" 月"]]),
          desc("民怨 "+causes.current+" → "+causes.predicted+"　"+(causes.hold||causes.rows.map(([why,n])=>why+signed(n)).join("、")||"暂无增减")),
          group(jump("蠲租与赈济","people"),button("布疑兵 · 18 钱","dyn-decoy",()=>mutate(x=>scout(world,x,seat,true),"疑兵已设，九旬内迷惑敌方军议。")),
            button("定位","dyn-locate",()=>leave(api.locate,seat))),
          desc("连欠四月且士气不足 42 有哗变风险。疑兵会影响敌军对守备的估计。")));
      for(const [k,r] of Object.entries(data.factions))if(s.cities[r.city]?.owner===k&&r.former===s.player)
        content.append(card(s.factions[k].name,desc("复归后实行地方共治。须接壤且未交战。"),
          button("招安 · 60 钱 50 粮","dyn-reconcile-"+k,()=>mutate(x=>reconcile(world,x,r.city),"对方接受招抚。"))));
      return;
    }
    if(tab==="market"){
      const sum=own.map(employment).reduce((a,x)=>{for(const k in x)a[k]=(a[k]||0)+x[k];return a;},{});
      const pop=nationalCensus(s);
      content.append(card("户籍与生产",stats([["在籍",pop.people.toLocaleString()],["离田",pop.missing],["伤卒",f.wounded||0]]),
        desc("农户 "+sum.farm+"　商户 "+sum.traders+"　工匠 "+sum.craft+"　流离 "+sum.uprooted+"　老幼 "+sum.dependents),
        desc("上月以药材救治 "+(d.market?.healed||0)+" 名伤卒返乡，丝贸得 "+(d.market?.earnings||0)+" 钱。")),
        card("郡国物产",stats(Object.entries(goods).map(([k,v])=>[v,f.goods?.[k]||0])),
          desc("铁补器械，木修城墙，盐平民怨，丝可互市，药材救治伤兵。被围的城暂停生产。")));
      const sale=offers(world,s);
      content.append(card("边境采购",desc("每批 12 钱，含 2 钱运费，三旬后抵达并在月结入库。遇围城或易主将退货，已付款不退。"),
        ...d.merchants.map(t=>desc(label(t.to)+" → "+label(t.from)+"　"+(goods[t.type]||"粮")+" "+t.size+"　余 "+Math.max(0,t.due-s.turn)+" 旬")),
        ...sale.filter((r,i)=>sale.findIndex(a=>a.other===r.other&&a.type===r.type)===i).map(r=>
          button(label(r.to)+" · "+(goods[r.type]||"粮")+" × "+(r.type==="grain"?24:4),"dyn-buy-"+r.to+r.type,()=>mutate(x=>purchase(world,x,r.from,r.to,r.type),"商队已启程。"))),
        ...(!sale.length?[desc("暂无余货。需与接壤势力缔结互市约。")]:[]),jump("遣使互市","embassies")));
      return;
    }

if(tab==="politics"){
      const groups=camps(s),r=data.rule;
      const allied=data.compacts?.find(x=>x.type==="kin"&&x.until>s.turn)?.other;
      const child=d.ward;
      const candidates=Object.values(s.officers).filter(o=>o.faction===s.player&&o.city&&!o.capturedBy&&!o.retired&&o.key!==r.ruler);
      heir??=r.heir||"";
      content.append(card("宗庙 · "+name,
        stats([["推演年龄",d.age],["康健",d.health],["正统",d.legitimacy]]),
        choices("立储人选",[["","尚未指定"],...candidates.map(o=>[o.key,o.name+" · 忠 "+o.loyalty])],heir,v=>heir=v),
        group(button("册立储君","dyn-heir",()=>mutate(x=>pickCouncilHeir(x,heir),"已册立继任者。"),"primary"),jump("交班与纪事","journal")),
        desc("健康耗尽或满八十岁时继位。储君须在境内、未出征、忠诚达 60，否则群臣改推新主，正统 −18。")),
        card("宗学与姻亲",
          desc(child?child.name+" · "+(child.officer?"已入仕，可立储":child.age+" 岁，十六岁出仕"):
          "本代可收养一名十岁宗亲。已缔亲可迎十三岁子侄入学。入学时按下方学宫方向培养。"),
          ...(!child||child.officer&&child.generation!==r.generation?[group(
            button("收养宗嗣 · 36 钱","dyn-family",()=>mutate(x=>foundHouse(x),"已入宗学。")),
            allied?button("迎"+s.factions[allied].name+"子侄","dyn-kin",()=>mutate(x=>foundHouse(x,allied),"已入宗学。")):jump("遣使缔亲","embassies"))]:[])),
        card("朝议 · 一季一次",stats(Object.entries(blocs).map(([k,title])=>[title,d.loyalties[k]])),
          desc("花 20 钱召议一派，支持 +18，其余各 −4。支持低于 38，每季损失 3 忠诚。"),
          group(...Object.entries(blocs).map(([k,title])=>button("召"+title+" "+(groups[k]?.length||0)+" 人","dyn-meet-"+k,()=>mutate(x=>audience(x,k),"已召议。"))))),
        card("学宫　已荐 "+(d.graduates||0)+" 人",
          choices("选才",Object.entries(schools),d.education,v=>mutate(x=>{const n=structuredClone(x);n.council.dynasty.education=v;return n;},"举才方向已定。")),
          desc("需启用招贤且有学宫、导师和年末民政余额 24 钱。师徒同朝时每年增加一点评定能力，上限 90。"),
          ...candidates.filter(o=>o.mentor).slice(-3).map(o=>desc(o.name+" · 师从 "+(s.officers[o.mentor]?.name||"佚名")+"　统 "+o.command+"　政 "+o.governance))));
      return;
    }
    const goals=successionGoals(s);
    const records=card("王朝纪年",desc("每年冬末记录疆域、户籍与钱粮。盛世要求各城治安 75、民怨低于 30、无围城，厌战低于 24，钱粮各达 80。"));
    if(d.history.length){
      const latest=d.history.at(annual??-1);
      const previous=(annual??d.history.length-1)-1;
      const prior=previous<0?world.cities.filter(c=>world.scenarios.find(e=>e.year===s.year).ownership[c.key]===s.player).map(c=>c.key):d.history[previous].towns;
      records.append(choices("纪年",d.history.map((r,i)=>[i,(s.year+r.turn/36-1)+" 年 · "+r.name]),annual??d.history.length-1,v=>annual=Number(v)),
        stats([["领土",latest.towns.length+" 城"],["在籍",latest.population.toLocaleString()],["钱 / 粮",latest.cash+" / "+latest.grain]]),
        dominionChart(world,latest,prior),desc("与"+(previous<0?"开局":"上年")+"相比　金色守土　绿色新取　朱色丢失"),desc(latest.towns.map(label).join("、")));
    }
    content.append(records,card("问鼎天下",...Object.entries(goals).map(([k,[ok,line]])=>{
      const b=button(endings[k],"dyn-end-"+k,()=>mutate(x=>conclude(x,k),"功业已载入国史。"),ok?"primary":"secondary");
      b.disabled=!ok||s.outcome!=="ongoing"||data.victories.some(v=>v.kind===k);
      return group(b,desc(line));
    }),...(s.outcome==="victory"?[button("继续治国","dyn-continue",()=>mutate(resumeCouncilCampaign,"继续本局。"))]:[]),jump("历代功业","journal")));
  }
  return {dynasty,reset};
}

function dominionChart(world,r,prior){
  const canvas=document.createElement("canvas");
  canvas.className="dyn-map";
  canvas.width=world.view[0];canvas.height=world.view[1];
  canvas.setAttribute("aria-label","疆域变化 · 金色守土，绿色新取，朱色丢失");
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#102927";ctx.fillRect(0,0,...world.view);
  ctx.fillStyle="#344238";ctx.fill(new Path2D(world.land));
  ctx.strokeStyle="#548481";ctx.lineWidth=1.7;ctx.stroke(new Path2D(world.rivers.major));
  const now=new Set(r.towns),past=new Set(prior);
  for(const c of world.cities){
    for(const k of c.links){
      if(k<c.key)continue;
      const current=now.has(k)&&now.has(c.key);
      ctx.beginPath();ctx.moveTo(...c.position);ctx.lineTo(...world.cities.find(x=>x.key===k).position);
      ctx.strokeStyle=current?"#e6b658aa":"#bfb49340";ctx.lineWidth=current?3:1;ctx.stroke();
    }
  }
  for(const c of world.cities){
    const held=now.has(c.key),old=past.has(c.key);
    const paint=held?(old?"#f6d085":"#8dedad"):(old?"#ff7455":"#a49a80");
    ctx.beginPath();ctx.arc(...c.position,old||held?7:3.5,0,Math.PI*2);ctx.fillStyle=paint;ctx.fill();
    ctx.strokeStyle="#152c25";ctx.lineWidth=2;ctx.stroke();
    if(old!==held){ctx.font="bold 18px serif";ctx.fillText(c.name,c.position[0]+9,c.position[1]+5);}
  }
  return canvas;
}
