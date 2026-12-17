import {cityNameV2,formatCalendar} from "./constants.js";
import {councilBalance,commitments} from "./national-council.js";
import {proposals,ratify,terms} from "./league.js";
import {edicts,openRealm,resolveOrder} from "./realm.js";
import {estimateFactionEconomy} from "./court.js";
import {doctrines,regimes,leader} from "./dynasty.js";
import {heroPortraitUrl} from "./portraits.js";
import {trust} from "./strategy.js";
import {councilSupport} from "./crown.js";
import {affairs,agenda,projection} from "./affairs.js";
import {chapter} from "./chapters.js";

const chosen={lead:"限期出兵",cover:"列兵牵制",grain:"运粮入仓"};
const expenses={levies:"编练新军",commerce:"互市与军粮",regionalDrill:"州郡操练",governors:"州牧施政",court:"朝廷理政",recovery:"新郡接管",reserveGuard:"预备军",logistics:"调拨粮草",field:"行军与补给",drill:"军府训练",hire:"延揽人才"};
const pageNames={agenda:"朝议",affairs:"国事",ministers:"授权",foreign:"会盟",line:"宗室",news:"纪要"};
const amount=n=>Math.floor(n).toLocaleString("zh-CN");
export function sovereignDesk(world,{content,node,group,button,card,desc,api,mutate,select,leave,render}){
  let page,option,partner,selected,tutor,place;
  function reset(city,initial="agenda"){page=initial;option="full";partner=selected=tutor=undefined;place=city;}
  reset();
  function rerender(){render();content.scrollTop=0;}
  function choose(label,items,current,act){
    const row=node("label",null,"sh-pick"),input=node("select");
    input.setAttribute("aria-label",label);
    for(const [k,v] of items)input.append(new Option(v,k));
    input.value=current;
    input.onchange=()=>{act(input.value);render();};
    row.append(node("span",label),input);
    return row;
  }
  const goto=(k)=>{page=k;rerender();};
  function tabs(data,current,cb){
    const line=group(...Object.entries(data).map(([k,v])=>{
      const b=button(v,"sh-"+k,()=>cb(k));
      b.setAttribute("aria-pressed",String(k===current));return b;
    }));
    line.classList.add("sh-tabs");return line;
  }
  const jump=(name,key)=>button(name,"sh-go-"+key,()=>select(key));
  function appropriation(s,room,due){
    const d=s.council,used=d.month||{};
    const panel=card("本月委任 · 额度与实支",
      desc("额度是每月最多能用的钱粮。只在百官办事时扣除。国库留存与承诺支出先行保留。"));
    const table=node("table",null,"sh-budget");
    const row=(...values)=>{
      const tr=table.insertRow();
      for(const v of values)tr.insertCell().textContent=v;
    };
    row("项目","钱","粮");
    row("国库存量",amount(s.factions[s.player].treasury),amount(s.factions[s.player].grain));
    row("月额",d.policy.coins,d.policy.grain);
    row("已用",used.coins||0,used.grain||0);
    row("留存底线",d.policy.retainCoins,d.policy.retainGrain);
    row("接管预留",due.coins,due.grain);
    row("还可拨",amount(room.coins),amount(room.grain));
    panel.append(table);
    const details=node("div",null,"sh-payments");
    for(const [k,v] of Object.entries(used.lines||{})){
      if(!v.coins&&!v.grain)continue;
      const line=node("div");
      line.append(node("span",expenses[k]||s.corps.find(c=>c.id===k)?.name||"军事调度"),node("span",v.coins+" 钱　"+v.grain+" 石"));
      details.append(line);
    }
    if(details.children.length)panel.append(node("strong","本月支出去向"),details);
    const book=d.books?.at(-1);
    if(book)panel.append(desc("上次月结　钱 "+amount(book.start)+" → "+amount(book.money)+"　粮 "+amount(book.grainStart)+" → "+amount(book.grain)+"。"));
    panel.append(group(jump("改额度","policy"),jump("十二月收支","people")));
    return panel;
  }
  function decisions(s){
    const d=s.council,r=d.realm,p=s.player,house=r?.nations[p],f=s.factions[p],rule=d.rule;
    if(!r){
      content.append(card("山河与人心",desc("开启各国军情、独立朝廷、贸易运输与履约系统。旧档先备份，未颁国策时采用君主与富国强兵。"),
        button("备份并启用","sh-enable",()=>mutate(x=>{if(!api.backup())throw Error("备份空间不足，未改变旧档。");return openRealm(world,x);},"新政已生效。"),"primary")));
      return;
    }
    const room=councilBalance(s),due=commitments(s,s.turn),cal=formatCalendar(s.year,s.turn);
    const cities=Object.values(s.cities).filter(c=>c.owner===p);
    const seat=k=>cityNameV2(world,k);
    const name=k=>s.factions[k]?.name||"旧部";
    const officer=k=>s.officers[k]?.name||"未定";
    const court=Object.values(s.officers).filter(o=>o.faction===p&&!o.capturedBy&&!o.retired&&!o.armyId&&!o.transferringTo&&o.city&&s.cities[o.city]?.owner===p&&o.key!==rule.ruler&&o.loyalty>=60);
    const orders=(label,kind,key,status,primary="secondary")=>button(label,"sh-"+kind+"-"+key,()=>mutate(x=>resolveOrder(world,x,{kind,key,serial:r.serial,turn:s.turn}),status),primary);
    const header=node("section",null,"sh-hero");
    header.append(node("small",cal.short+"　／　"+regimes[d.dynasty.mode]+"执政　·　"+cities.length+" 城"),
      node("h3",leader(s)+"　"+doctrines[d.dynasty.aim][0]),
      node("div","国库 "+amount(f.treasury)+" 钱　粮秣 "+amount(f.grain)+" 石"));
    const url=heroPortraitUrl(leader(s));
    if(url){const pic=node("img");pic.alt="";pic.src=url;header.append(pic);}
    const tour=r.prologue&&!r.prologue.done&&s.outcome==="ongoing"?r.prologue:null;
    const nav=tabs(pageNames,page,goto);nav.classList.add("sh-nav");
    const shell=node("section",null,"sh-scroll");
    content.append(header,nav,shell);
    const act=group(jump("定国策","dynasty"),jump("阅急奏","pending"),
      button("推至要事","sh-run",()=>leave(api.important),"primary"));
    act.classList.add("sh-foot");
    if(s.outcome==="ongoing")content.append(act);
    if(page==="agenda"&&tour&&s.turn>=9){
      const diff=n=>(n>0?"+":"")+Math.round(n);
      const fulfilled=r.history.filter(h=>h.type==="support"&&h.seller===p&&h.result==="履约");
      const stable=cities.filter(c=>c.publicOrder>=60&&!s.sieges[c.key]);
      const panel=node("section",null,"sh-case");
      panel.append(node("small","荆襄一季　·　结卷"),node("h3",stable.length>=tour.seats?"八郡安定":"边境未靖"),
        desc("自接掌荆州，城池 "+diff(cities.length-tour.seats)+"，钱 "+diff(f.treasury-tour.cash)+"，粮 "+diff(f.grain-tour.food)+"。"),
        desc("治安达六十且未受围 "+stable.length+" 城。协防粮已交 "+fulfilled.reduce((n,x)=>n+x.size,0)+" 石。"),
        desc(r.decisions[0]?.status||"本季未有国事结案。"),
        orders("续写本局","graduate","tour","已续写本局。","primary"));
      shell.append(panel,card("可以再试一次",desc("续写后军约、储君与未完政务照常保留。也可回到主菜单，从荆襄一季再选一条路。"),jump("核对账本","people")));
      return;
    }
    if(page==="agenda"){
      const pending=d.receipts.filter(e=>e.urgent&&!e.seen);
      const issues=cities.slice().sort((a,b)=>(b.unrest||0)-(a.unrest||0));
      const target=issues.find(t=>t.key===place)||issues[0];
      const possible=proposals(world,s);
      const unique=possible.filter((q,i)=>possible.findIndex(x=>x.buyer===q.buyer&&x.enemy===q.enemy)===i);
      const deal=unique.find(t=>t.id===partner)||unique[0];
      const box=node("section",null,"sh-case");
      if(tour)box.append(desc((s.turn===0?"先选一件大事。可与邻国签约，也可到「国事」议定民生。":"到「会盟」看交付，在「国事」查看进度。")+"点「推至要事」，余 "+(9-s.turn)+" 旬结卷。"));
      if(house.captive){
        const x=house.captive;
        const pay=orders("赎回君主 · "+x.amount+" 钱","ransom",p,"已迎君主归朝。","primary");
        pay.disabled=s.turn<=x.at||f.treasury<x.amount;
        box.append(node("h3",leader(s)+"兵败被俘"),desc(name(x.by)+"索赎金 "+x.amount+" 钱。由"+(house.regent?officer(house.regent):"中书")+"暂理国事。"),
          desc("次旬起可迎归。若不付款，至第 "+(x.at+18)+" 旬获释。期间不能主动交班。"),pay);
      }else if(house.dispute){
        const claimant=s.officers[house.dispute.claimant];
        const allies=claimant&&councilSupport(s,claimant);
        box.append(node("h3",officer(house.dispute.claimant)+"质疑新君继位"),
          desc("支持者 "+(allies?.backers.map(o=>o.name).join("、")||"暂无")+"　"+(allies?.canRebel?"已掌兵，具备割据条件":"尚不足以举兵")),
          desc("尚有 "+(house.dispute.deadline-s.turn)+" 旬。请议辅政，或召见使其忠诚回升至 75。掌兵者可能拥城自立。"),
          group(orders("赐金托孤 · 36 钱","appease","court","托孤诏已颁。","primary"),jump("面见重臣","house")));
      }else if(target&&s.outcome==="ongoing"){
        const ask=option==="local"?30:option==="full"?45:24;
        const local=option==="local"||!deal;
        const debit=local?30:ask;
        const diff=local?Math.floor(f.grain-debit):Math.floor(room.grain-debit);
        const refusal=deal&&option==="less"&&trust(s,deal.buyer,p)<0;
        const present=local?"拨粮 "+debit+" 石给"+seat(target.key):
          "从"+seat(deal.from)+"运 "+ask+" 石到"+seat(deal.to);
        box.append(node("small",deal?"边境会商　·　军粮换协防":"内府议事　·　赈济"),
          node("h3",deal?"以粮换兵，还是留粮安民？":"如何安定"+seat(target.key)+"的民心？"));
        if(deal)box.append(choose("会商",unique.map(t=>[t.id,name(t.buyer)+" · 共御"+name(t.enemy)]),deal.id,v=>{partner=v;}),
          tabs({full:"协粮出兵",less:"减量牵制",local:"留粮安民"},option,v=>{option=v;render();}));
        if(local)box.append(choose("赈济",issues.map(t=>[t.key,seat(t.key)+" · 民怨 "+(t.unrest||0)]),target.key,v=>{place=v;}));
        const facts=node("dl",null,"sh-cost");
        const fact=(label,text)=>facts.append(node("dt",label),node("dd",text));
        fact("执行",present+"。");
        fact("回报",local?"民怨最多减 22，治安最多加 5，州牧权势增加 6。":
          name(deal.buyer)+(option==="full"?"承诺十八旬内出兵，货到后实收 10 钱。":"承诺连守边境三旬，货到后实收 4 钱。"));
        fact("风险",local?"亲令直接动用国库，本季不能重复赈济。":
          "商队三旬到仓。道路受阻可改道，失败退还钱粮。盟友违约会损害互信。");
        fact(local?"国粮余量":"当月可拨",refusal?"对方不接受减量，须先修好。":diff<0?"仍缺 "+(-diff)+" 石。":amount(diff)+" 石");
        const apply=local?orders("亲令开仓","relief",target.key,"已下令开仓。","primary"):
          button("签约并启运","sh-sign",()=>mutate(x=>ratify(world,x,deal.id,option==="less"),"协防约已签，商队启运。",()=>{page="foreign";}),"primary");
        apply.disabled=diff<0||Boolean(refusal)||Boolean(local&&(s.sieges[target.key]||target.reliefUntil>=s.turn));
        box.append(facts,group(apply,jump(local?"民生与赋役":"其他盟约",local?"people":"embassies")));
      }else box.append(node("h3","此局已结"),jump("查看国史","journal"));
      const econ=estimateFactionEconomy(s,p);
      const brief=card(pending.length?"急奏 "+pending.length+" 件":"当朝要务",
        ...pending.slice(0,2).map(e=>desc(e.text)),
        desc(chapter(s).aim),
        button(r.project?affairs[r.project.id][0]+" · "+(r.project.end-s.turn)+" 旬后查验":(agenda(world,s)?.title||"本季国事")+"　议策","sh-court",()=>goto("affairs")),
        group(jump("阅奏议","memorial"),jump("战区","campaign")));
      const cash=card("本月可拨 "+amount(room.coins)+" 钱 · "+amount(room.grain)+" 石",
        desc("月额 "+d.policy.coins+" 钱，实付 "+(d.month?.coins||0)+"，接管预留 "+due.coins+"，国库保留 "+d.policy.retainCoins+"。"),
        desc("常月净收 "+Math.round(econ.netTreasury)+" 钱、"+Math.round(econ.netGrain)+" 石。新军令与意外损失另计。"),
        button("核对实支明细","sh-audit",()=>goto("budget")));
      const aside=node("aside");aside.append(brief,cash);
      shell.append(box,aside);
    }else if(page==="affairs"){
      const x=r.project,agendaData=agenda(world,s);
      const note=node("section",null,"sh-case");
      if(x){
        const {name,issue,required,promise}=projection(s,x);
        note.append(node("small","有司承办　·　尚余 "+(x.end-s.turn)+" 旬"),node("h3",name),
          desc(seat(x.city)+"　"+officer(x.officer)+"经办。"+required+"方可办成。"),
          desc("预计最多 "+promise+"。经办人功绩 +5，门望 +1。"),
          node("strong",issue?"当前风险 · "+issue:"各项条件齐备"));
        if(s.turn<x.start+3)note.append(desc("第 "+(x.start+3)+" 旬起可复议。届时可追拨或停办。"));
        else if(!x.revised)note.append(desc("派中使可放宽治安要求，成效提高四分之一，仍受上限约束。停办可退回三分之一的钱。"),
          group(orders("派中使 · 12 钱","reinforce",x.id,"已命中使前往。"),orders("收回旧诏","withdraw",x.id,"余款入库。")));
        else note.append(desc("朝廷已派中使，事成后据实核销。"));
      }else if(!agendaData||s.outcome!=="ongoing"||r.authorized===Math.floor((s.turn-r.start)/9)){
        note.append(node("h3","本季已议毕"),desc("下季再议，暂无待办。"));
      }else{
        const {title,heading,end,choices}=agendaData;
        const choice=choices.find(t=>t.id===selected)||choices.find(t=>!t.missing)||choices[0];
        note.append(node("small","本季任选一策　·　余 "+(end-s.turn)+" 旬"),
          node("h3",title),desc(heading),
          choose("廷议",choices.map(t=>[String(t.id),t.name+(t.missing?" · 待备":"")]),String(choice.id),v=>{selected=Number(v);}),
          desc(choice.text),
          desc(seat(choice.city)+" · "+officer(choice.officer)+"承办，九旬后查验，须"+choice.risk+"。"),
          desc("直接动用国库 "+choice.cash+" 钱、"+choice.grain+" 石。办成最多 "+choice.promise+"，经办人功绩 +5、门望 +1。"),
          desc("失城或届时条件不符，所拨钱粮不退。第三旬起可复议。"));
        if(choice.missing)note.append(node("strong",choice.missing));
        const apply=orders("颁行"+choice.name,"project",choice.id,"诏书已发，三旬后可复议。","primary");
        apply.disabled=!!choice.missing;
        note.append(group(apply,button("回朝议","sh-back",()=>goto("agenda"))));
      }
      const hist=card("诏令始末",...(r.decisions?.length?r.decisions.map(y=>desc("第 "+y.at+" 旬　"+affairs[y.id][0]+" · "+y.status)):[desc("中书每季呈三策，可留中不发。此处将记录落地成效与停办缘由。")]));
      shell.append(note,hist);
    }else if(page==="budget"){
      const log=card("用度与政令",...(d.officeReports||[]).slice(0,6).map(x=>desc(x.text)),button("查看现行授权","sh-cabinet",()=>goto("ministers")));
      if(!d.officeReports?.length)log.append(desc("首批施政回报将在官员办事后汇总。"));
      shell.append(appropriation(s,room,due),log);
    }else if(page==="ministers"){
      const rules=card("中书授权 · "+regimes[d.dynasty.mode],
        desc(d.mode==="direct"?"亲政暂停自动新令。":"自动支出遵守委任额度和留存。重颁国策会重设贸易、礼聘授权。"));
      for(const [key,label] of Object.entries(edicts)){
        const b=orders(label+"　"+(r.orders[key]?"已准":"未准"),"edict",key,"已更新诏令。");
        b.setAttribute("aria-pressed",String(r.orders[key]));rules.append(b);
      }
      rules.append(desc("商臣每批 30 石，按余粮与邻国需求议价。招贤需要人事权限及 24 钱民政额度。优先护郡会增加新占城的预备军需求。"),jump("全国额度与兵役","policy"));
      const officials=card("地方与荐举",jump("州额与辖区","fronts"));
      for(const [region,g] of Object.entries(s.governors)){
        const person=s.officers[g.officer];
        if(person?.faction!==p)continue;
        officials.append(desc(region+" · "+person.name+"　忠诚 "+person.loyalty+"　权势 "+(g.influence||0)),
          orders("分权 · 24 钱 · 忠诚 −7","recall",region,"收回地方征训权，权势下降 24。"));
      }
      for(const hire of r.bids.slice(0,4))officials.append(desc(hire.name+"在 "+hire.offers+" 份邀约中选择"+name(hire.side)+"。"));
      const assigned=card("朝廷与地方 · 办事回报");
      const office=s.courtOffices[p]||{};
      for(const [key,role] of Object.entries({chancellor:"丞相",grand_general:"大将军",grand_minister_agri:"大司农",grand_minister_comm:"大司徒",imperial_censor:"御史大夫"})){
        const o=s.officers[office[key]];
        assigned.append(node("span",role+"　"+(!o||o.retired||o.faction!==p?"空缺":o.name+(o.capturedBy?"被俘":o.armyId?"在军中":"　忠 "+o.loyalty))));
      }
      for(const z of (d.officeReports||[]).slice(0,4))assigned.append(desc(z.text));
      const aside=node("aside");aside.append(officials,assigned);
      const left=node("aside");left.append(rules,appropriation(s,room,due));
      shell.append(left,aside);
    }else if(page==="foreign"){
      const promises=card("诸侯军约",jump("遣使与缔亲","embassies"));
      if(!r.leagues.length)promises.append(desc("暂无共御军约。可在朝议查看接壤诸侯的协防条件。"));
      for(const pact of r.leagues){
        promises.append(node("strong",pact.sides.map(name).join(" · ")+" 共拒"+name(pact.enemy)),
          desc("余 "+Math.max(0,pact.until-s.turn)+" 旬　"+pact.roles.map(x=>name(x.side)+" · "+chosen[x.task]+(x.done?" ✓":" 待履行")).join("　")));
        const option=terms(s,pact);
        if(option){
          promises.append(desc(option.note));
          if(!option.refusal){
            const apply=orders(option.label,option.kind,pact.id,"已重新议约，旧约归档。");
            apply.disabled=f.treasury<option.cost;
            promises.append(apply);
          }
        }
      }
      const cargo=card("商路与交割",jump("诸侯动向","rivals"));
      const ours=t=>t.sides?.includes(p)||[t.seller,t.buyer].includes(p);
      const goods=r.cargo.filter(ours);
      for(const t of goods)cargo.append(desc(seat(t.from)+" → "+seat(t.to)+"　"+t.size+" 石 · "+(t.rerouted?"已改道 · ":"")+"还有 "+(t.due-s.turn)+" 旬"),button("查看商道起点","sh-trip-"+t.id,()=>leave(api.locate,t.from)));
      if(!goods.length)cargo.append(desc("暂无本国在途商队。"));
      for(const h of r.history.filter(ours).slice(0,6))cargo.append(desc("第 "+h.closed+" 旬　"+(h.type==="league"?h.sides.map(name).join(" · "):seat(h.from)+" → "+seat(h.to)+" "+h.size+" 石")+" · "+h.result));
      shell.append(promises,cargo);
    }else if(page==="line"){
      const family=card("当朝 · 第 "+rule.generation+" 代",node("strong",leader(s)+"　年 "+d.dynasty.age+" · 康健 "+d.dynasty.health),
        desc("储君 "+officer(rule.heir)+"　辅政 "+officer(house.guardian)+"　"+(house.regent?officer(house.regent)+"摄政":"亲掌朝政")),
        desc("继承人以此处册立为准。朝堂太傅只负责安抚军心。推演年龄含架空设定。健康低落或主君被俘时有合适人选即可摄政。任命每季一次，提升其门望。"));
      tutor=court.some(o=>o.key===tutor)?tutor:court[0]?.key;
      if(tutor)family.append(choose("托孤",court.map(o=>[o.key,o.name+" · 忠 "+o.loyalty]),tutor,v=>{tutor=v;}),
        group(orders("授辅政权","guardian",tutor,"托孤人已任命。"),orders("储君监国 · 20 钱","school","heir","储君政务与威望提升。")));
      family.append(button("宗学与立储","sh-politics",()=>select("dynasty",null,"politics")),jump("交班","journal"));
      const others=card("列国世系",...house.house.slice(0,4).map(z=>desc(z.name+" · 第 "+z.term+" 至 "+z.end+" 旬在位")));
      const living=new Set(Object.values(s.cities).map(c=>c.owner));
      for(const [k,a] of Object.entries(r.nations))if(k!==p&&living.has(k))others.append(desc(name(k)+"　"+(s.officers[a.ruler]?.name||a.founder)+" · 第 "+a.generation+" 代"+(a.regent?" · 摄政":"")));
      for(const [k,a] of Object.entries(r.nations))if(a.captive?.by===p){
        const b=orders("义释"+officer(a.ruler)+" · 信任 +24","pardon",k,"已遣使送还。");
        b.disabled=a.captive.at>=s.turn;
        others.append(desc(name(k)+"若有余款，三旬后可付 "+a.captive.amount+" 钱迎归国主。"),b);
      }
      shell.append(family,others);
    }else{
      shell.append(card("中书纪要",...r.news.slice(0,10).map(x=>desc("第 "+x.at+" 旬　"+x.text)),...(!r.news.length?[desc("本朝尚无纪要。")]:[])),
        card("月末实存",...r.balances.map(b=>desc("第 "+b.turn+" 旬　"+amount(b.cash)+" 钱　"+amount(b.grain)+" 石")),jump("往年功业","journal")));
    }
  }
  return {decisions,reset};
}
