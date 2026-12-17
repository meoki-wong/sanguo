import {canBuildFort,buildFort,repairFort} from "./systems.js";
import {redirectArmy,checkSupplyLine} from "./engine.js";
import {observable} from "./recon.js";
import {formatCalendar,cityNameV2,edgeDisplayName,FORT_CATALOG,SIEGE_STANCES,TROOP_TYPES,isHostileV2} from "./constants.js";
import {councilBalance,commitments,pickCouncilHeir,issueCouncilPlan} from "./national-council.js";
import {doctrines,regimes,leader,installRegime,charters,assignCharter} from "./dynasty.js";
import {proposals,ratify,terms,activeBid} from "./league.js";
import {edicts,resolveOrder} from "./realm.js";
import {councilSupport} from "./crown.js";
import {agenda,projection,affairs} from "./affairs.js";
import {computeCourtBonuses,computeRegionalGovernorBonus} from "./court.js";
import {computeReformBonuses} from "./reforms.js";
import {provinceOutlook,changeLimit} from "./balance-of-power.js";
import {mandate,routes,renewal} from "./mandates.js";
import {grievance,relieveTown,canAid} from "./unrest.js";
import {fronts,frontTargets,postures,warPlan,commissionFront,commandFront} from "./expeditions.js";
import {countReport,scout,sighting} from "./signals.js";
import {heroPortraitUrl} from "./portraits.js";

const el=(tag,cls="",text)=>{
  const x=document.createElement(tag);x.className=cls;
  if(text!==undefined)x.textContent=text;
  return x;
};
function button(label,id,act,cls=""){
  const b=el("button",cls,label);b.type="button";b.dataset.q=id;b.onclick=act;return b;
}
const names={levies:"征兵",commerce:"商贸军粮",regionalDrill:"州郡操练",governors:"州牧",court:"朝廷",recovery:"接管",reserveGuard:"留防",field:"行军",drill:"军府",hire:"礼聘"};
const navItems=[["map","天下","M3 20V5l6-2 6 2 6-2v15l-6 2-6-2zM9 3v15m6-13v15"],["council","朝议","M3 8h18L12 3zM5 11v7m5-7v7m4-7v7m5-7v7M3 21h18"],["office","百官","M3 8h18v4H3zM7 8V4h10v4M6 12v7l6 2 6-2v-7m-6 0v9"],["history","国史","M4 3h14l3 3v15H4zM8 3v18m3-13h6m-6 4h6m-6 4h4"]];
function icon(path){
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
 const a=document.createElementNS(svg.namespaceURI,"path");a.setAttribute("d",path);svg.append(a);return svg;
}
const delta=n=>(n>0?"+":"")+Math.round(n).toLocaleString();
const near=()=>matchMedia("(max-width: 900px) and (orientation:portrait), (max-width:640px)").matches;

export function createPrivy(world,api){
 const $=id=>document.getElementById(id);
 const root=el("aside","qh"),nav=el("nav","qh-nav"),desk=el("div","qh-desk");
 root.setAttribute("aria-label","御前决策");nav.setAttribute("aria-label","全国指挥");
 const top=el("div","qh-title"),section=el("section","qh-page"),foot=el("div","qh-actions");
 const pager=el("div","qh-pages"),notice=el("div","qh-status");
 notice.setAttribute("role","status");
 const vault=button("国库","vault",()=>go("money"),"qh-vault");
 const time=button("推至要事","run",()=>run(),"qh-run");
 const restore=button("返回","return",()=>back(),"qh-return");
 const date=el("span","qh-date");
 $("v2-topbar").querySelector(".v2-top-left").after(date);
 const current=button("朝议","expand",()=>{folded=false;render();},"qh-mini");
 $("v2-workspace").append(root);
 $("v2-stage").append(current);
 $("v2-topbar").insertBefore(nav,$("v2-topbar").querySelector(".v2-actions"));
 $("v2-topbar").querySelector(".v2-actions").append(time);
 $("v2-topbar").querySelector(".v2-resources").after(vault);
 $("command-back").after(restore);
 root.append(desk);desk.append(top,section,pager,notice,foot);
 let route={page:"council"},stack=[],folded=false,advanced=false,last,info="",running=false;
 const active=()=>!!api.state().council?.realm;
 const qstate=(page,key)=>({page,key,at:0});
 const city=k=>cityNameV2(world,k);
 const open=(page,key)=>{api.pause();api.more(page,key);};

 function select(page,key){
   if(advanced){advanced=false;api.reset();}
   folded=false;info="";route=qstate(page,key);render();
 }
 function go(page,key){
   api.pause();
   if(route.page!==page||route.key!==key)stack.push(route);
   if(stack.length>12)stack.shift();
   select(page,key);
 }
 function back(){
   api.study.mark("back");
   if(advanced){advanced=false;api.reset();render();return;}
   if(!stack.length){folded=true;render();return;}
   route=stack.pop();info="";folded=false;render();
 }
 function home(){stack=[];select("council");}
 function custom(key){
   advanced=true;api.select(key);render();
 }
 function inspect(key){
   if(!active())return false;
   api.pause();go("city",key);api.focus(key);return true;
 }
 for(const [id,label,path] of navItems){
   const b=button(label,id,()=>{
     api.pause();
     if(id==="map"){advanced=false;folded=true;api.reset();api.fit();render();}
     else if(id==="council")home();
     else{stack=[qstate("council")];select(id);}
   });b.prepend(icon(path));nav.append(b);
 }
 function title(small,big){top.replaceChildren(el("small","",small),el("h2","",big));}
 function row(k,v){const x=el("div","qh-row");x.append(el("span","",k),el("strong","",v));section.append(x);}
 function text(t){section.append(el("p","qh-text",t));}
 function link(label,sub,id,act){
   const b=button("",id,act,"qh-link");
   b.append(el("strong","",label),el("span","",sub),el("i","","›"));section.append(b);return b;
 }
 function tabs(items,key,act){
   const g=el("div","qh-options");
   for(const [k,label] of items){const b=button(label,k,()=>{act(k);render();});b.setAttribute("aria-pressed",k===key);g.append(b);}
   section.append(g);
 }
 function pick(label,items,value,set){
   const field=el("label","qh-field"),sel=el("select");
   field.append(el("span","",label),sel);
   for(const [k,v] of items)sel.append(new Option(v,k));
   sel.value=value;sel.onchange=()=>{set(sel.value);render();};section.append(field);
 }
 function action(label,id,act,main=false){
   const b=button(label,id,act,main?"qh-primary":"");foot.append(b);return b;
 }
 async function run(){
   if(running){api.pause();return;}
   const currentRoute=route;
   info="";running=true;time.textContent="停止推进";render();
   try{await api.run();}
   finally{
     running=false;time.textContent="推至要事";
     const s=api.state(),r=s.council.realm;
     if(currentRoute===route&&!folded&&!advanced&&r&&s.outcome==="ongoing"){
       const own=r.leagues.find(l=>l.sides.includes(s.player))||r.history.find(l=>l.sides?.includes(s.player)&&l.closed===s.turn);
       if(r.prologue&&!r.prologue.done&&s.turn>=9)go("season");
       else if(own)go("treaty",own.id);
       else go("council");
     }
     render();
   }
 }
 function refreshLayout(){
   if(root.hidden||!section.clientHeight)return;
   const items=[...section.children];
   for(const child of items)child.hidden=false;
   pager.hidden=true;
   if(section.scrollHeight<=section.clientHeight+1){route.at=0;return;}
   pager.hidden=false;pager.replaceChildren(button("上一页","before",()=>{}),el("span","","1 / 1"));
   const style=getComputedStyle(section),gap=parseFloat(style.rowGap)||0;
   const h=section.clientHeight-parseFloat(style.paddingBlockStart)-parseFloat(style.paddingBlockEnd)-1;
   const pages=[[]];let height=0;
   for(const item of items){
     if(height&&height+gap+item.offsetHeight>h+1){pages.push([]);height=0;}
     pages.at(-1).push(item);height+=item.offsetHeight+gap;
   }
   route.at=Math.min(route.at||0,pages.length-1);
   pages.forEach((set,i)=>set.forEach(b=>b.hidden=route.at!==i));
   const prev=button("上一页","before",()=>{route.at--;refreshLayout();});
   const next=button("下一页","after",()=>{route.at++;refreshLayout();});
   prev.disabled=!route.at;next.disabled=route.at===pages.length-1;
   pager.replaceChildren(prev,el("span","",(route.at+1)+" / "+pages.length),next);
 }
 new ResizeObserver(refreshLayout).observe(root);
 document.addEventListener("keydown",e=>{
   if(!active()||document.querySelector("dialog[open]")||e.key!=="Escape"||document.body.dataset.immersive==="true")return;
   e.stopImmediatePropagation();e.preventDefault();back();
 },true);
 function render(){
   const s=api.state(),d=s.council,r=d?.realm;
   document.body.classList.toggle("quanheng",!!r);
   if(!r){api.line(null);root.hidden=current.hidden=true;return;}
   const p=s.player,f=s.factions[p],h=r.nations[p],law=d.rule,gov=d.dynasty,stock=d.policy;
   if(s!==last){
     info="";last=s;
     if(route.quote&&route.quote!==s){delete route.quote;delete route.draft;info="局势变化，已按现状重算。";}
   }
   const own=Object.values(s.cities).filter(c=>c.owner===p);
   const officer=k=>s.officers[k]?.name||"未任命";
   const nation=k=>s.factions[k]?.name||"故国";
   const office=Object.keys(s.governors).filter(k=>own.some(c=>c.region===k));
   const urgent=d.receipts.filter(m=>m.urgent&&!m.seen);
   const seats=own.slice().sort((a,b)=>(b.unrest||0)-(a.unrest||0)||a.publicOrder-b.publicOrder);
   const pact=r.leagues.find(l=>l.sides.includes(p));
   const lastPact=r.history.find(l=>l.sides?.includes(p));
   const room=councilBalance(s),book=d.books?.at(-1);
   const m=mandate(s),serial=r.serial,turn=s.turn;
   const more=(tab,key)=>()=>open(tab,key);
   const journey=(l)=>l&&[...r.cargo,...r.history].find(t=>t.id===l.trip);
   date.textContent=formatCalendar(s.year,s.turn).short.replace("·"," 年\n");
   const label=leader(s)+"　·　"+regimes[gov.mode];
   const activeTrip=journey(pact);
   const page=route.page;
   const draw=(verb,fn,next,key)=>{
     if(s!==api.state()||serial!==r.serial||turn!==s.turn||running||api.busy()){info="局势已变，请重新核对。";render();return;}
     try{
       const n=fn(s);if(!n?.council?.realm)throw Error("诏令失效。");
       const event={turn:s.turn,id:r.serial,verb,coins:n.factions[p].treasury-f.treasury,grain:n.factions[p].grain-f.grain};
       if(route.page==="edicts"||route.page==="governor")event.delegated=true;
       const nr=n.council.realm;
       if(next==="treaty")event.treaty=typeof key==="function"?key(n):key;
       if(route.page==="city"||route.page==="relief")event.city=route.key;
       if(route.page==="commission")event.city=route.key;
       nr.writs=[event,...(nr.writs||[])].slice(0,32);
       nr.serial=Math.max(nr.serial,serial+1);
       api.commit(n);
       if(route.page==="edicts"||route.page==="governor")api.study.mark("delegate");
       if(next==="campaign"&&route.page==="commission"){stack.pop();select(next,key);}
       else if(next==="council")home();
       else if(next)go(next,typeof key==="function"?key(n):key);
       info=verb+"　·　已记入国史";render();
     }catch(e){info=e.message;render();}
   };
   const order=(verb,kind,id,next,key)=>()=>draw(verb,x=>resolveOrder(world,x,{kind,key:id,turn,serial}),next,key);
   const edit=(k,v)=>{route[k]=v;route.at=0;};
   const shortcut=(a,b,c,k)=>link(a,b,c,()=>go(c,k));
   const redirect=(a,b,c,k)=>link(a,b,"open-"+c,more(c,k));
   document.body.classList.toggle("qh-advanced",advanced);
   document.body.classList.toggle("qh-fold",folded&&!advanced);
   root.hidden=folded||advanced;
   current.hidden=!folded||advanced;
   current.textContent=activeTrip?.due>s.turn?"粮队在途 · 余 "+(activeTrip.due-s.turn)+" 旬":urgent.length?"急奏 "+urgent.length+" 件":"展开军议";
   for(const b of nav.children)b.setAttribute("aria-pressed",b.dataset.q===(advanced||folded?"map":stack[1]?.page||page));
   vault.replaceChildren(el("span","","钱 "+f.treasury),el("span","","粮 "+f.grain),el("span","qh-count",own.length+" 城"));
   vault.setAttribute("aria-label","查国库 "+f.treasury+" 钱 "+f.grain+" 石");
   time.disabled=s.outcome!=="ongoing";
   section.replaceChildren();foot.replaceChildren();
   notice.textContent=info;notice.hidden=!info;
   let line=activeTrip?.due>s.turn?activeTrip:null;
   if(page==="council"){
     title(label+"　/　"+own.length+" 城",doctrines[gov.aim][0]);
     const img=heroPortraitUrl(leader(s));
     if(img){const portrait=el("img","qh-portrait");portrait.alt="";portrait.src=img;top.append(portrait);}
     if(h.captive||h.dispute)redirect("朝局告急","即刻议定","realm","agenda");
     if(activeBid(s,pact))shortcut(nation(pact.enemy)+"来使","以金拆盟 · 余 "+(pact.bid.until-s.turn)+" 旬","counter",pact.id);
     if(urgent.length)redirect("急奏 · "+urgent.length,urgent[0].text,"pending");
     if(r.prologue&&!r.prologue.done&&s.turn>=9)shortcut("荆襄首季","结卷继续","season");
     if(pact||lastPact){
       const l=pact||lastPact,t=journey(l);
       shortcut(nation(l.sides.find(k=>k!==p))+" · 共御"+nation(l.enemy),
         !pact?l.result:t?.due>s.turn?"在途 "+t.size+" 石":t?.result==="履约"?"已到仓 · 查出兵":"核查军约","treaty",l.id);
     }else if(proposals(world,s).length)shortcut("军粮换协防","请战或牵制","deal");
     if(m&&s.turn<r.start+9||r.pursuit)shortcut(m?.title||"三季施政",r.pursuit?routes[r.pursuit.kind][0]:"议定三季","mandate");
     shortcut("本季国事",r.project?affairs[r.project.id][0]:r.authorized===Math.floor((s.turn-r.start)/9)?"已颁令":"中书呈策","project");
     shortcut("本月国用","可拨 "+room.coins+" 钱 "+room.grain+" 石","money");
     shortcut("国家方略",doctrines[gov.aim][0],"policy");
     shortcut("军务与诸侯","战区 · 外交","military");
     action("查看民情","people",more("people"));
     action(fronts(s).length?"统筹战区":"议定战役","campaign",()=>go("campaign"),true);
   }else if(page==="deal"){
     const all=proposals(world,s);
     const available=all.filter((x,i)=>all.findIndex(y=>x.buyer===y.buyer&&x.enemy===y.enemy)===i);
     const offer=all.find(x=>x.id===route.bid)||all[0];
     const kind=route.kind||"attack",amount=kind==="attack"?45:24;
     if(!offer){title("御前会商","暂无可签军约");text("双方需要通商道路、共同敌人和出兵能力。");redirect("处理外交","停战 · 修好","rivals");}
     else{
       title("共御"+nation(offer.enemy)+"　/　十八旬","请"+nation(offer.buyer)+"出兵吗？");
       if(available.length>1)pick("使团",available.map(x=>[x.id,nation(x.buyer)+" · 共御"+nation(x.enemy)]),offer.id,v=>{edit("bid",v);const a=all.find(o=>o.id===v);if(a)api.pair(a.from,a.to);});
       tabs([["attack","请战 45 石"],["cover","牵制 24 石"]],kind,k=>edit("kind",k));
       row("商路",city(offer.from)+" → "+city(offer.to)+" · 三旬");
       row("对方承诺",kind==="attack"?"新派至少 400 兵，持续两旬或接敌":city(offer.base)+"锁兵驻防三旬，保底 1,400");
       if(kind==="attack")row("军府评估",offer.estimate);
       if(kind==="cover"&&s.cities[offer.base].troops<1400)text("驻军尚未足额，须先补兵才能连续守备。");
       row("到仓实收",kind==="attack"?"10 钱":"4 钱");
       row("发粮后",room.grain>=amount?"国粮 "+(f.grain-amount)+" · 可拨 "+(room.grain-amount):"委任尚缺 "+(amount-room.grain)+" 石");
       text(kind==="attack"?"交货后到期未出兵，用盟友库底以上现钱赔付，至多 12 钱。中途撤约不赔，召回损耗 6 石。":"交货与守备分开查验。违约影响下次议价，召回损耗 6 石。");
       line={...offer,preview:true,size:amount};
       action("暂缓","hold",home);
       action("签约并启运","sign",()=>draw("协防军约",x=>ratify(world,x,offer.id,kind==="cover"),"treaty",n=>n.council.realm.leagues.find(l=>l.sides.includes(p))?.id),true).disabled=room.grain<amount;
     }
   }else if(page==="cancel-pact"){
     const bid=pact?.id===route.key&&terms(s,pact);
     title("军粮　/　撤约","召回粮队");
     if(!bid||bid.kind!=="repudiate")text("粮队已经结案，无法撤回。");
     else{
       text(bid.note);
       action("继续交付","keep",back);
       action("确认撤约","repudiate",order("召回粮队","repudiate",pact.id,"treaty",pact.id),true);
     }
   }else if(page==="counter"){
     const bid=route.key===pact?.id&&activeBid(s,pact);
     title("外使　/　临时停战",bid?nation(bid.k)+"请你退盟":"使团已撤回");
     if(bid){
       row("使者候至","第 "+bid.until+" 旬前");
       row("议和","入库 "+bid.cost+" 钱 · 停战 12 旬");
       text("已交军粮不退。"+nation(bid.ally)+"无需再为我出兵，对我信任 −55。拒绝则照旧履约，盟友信任 +4。");
       action("拒绝议和","refuse",order("拒绝议和","decline-bid",pact.id,"treaty",pact.id));
       action("受金退盟","accept",order("受金退盟","accept-bid",pact.id,"treaty",pact.id),true);
     }
   }else if(page==="treaty"){
     const l=[...r.leagues,...r.history].find(t=>t.id===route.key&&t.sides)||pact||lastPact;
     const t=journey(l);
     title("会盟　/　"+(l?.result||"在办"),l?l.sides.map(nation).join(" · ")+"军约":"军约已归档");
     if(l){
       if(activeBid(s,l)&&!l.result)shortcut(nation(l.enemy)+"使者求和","受金或拒绝","counter",l.id);
       const ally=l.roles.find(a=>a.side!==p),proof=ally?.proof;
       if(t){
         line=t;
         row("粮队",city(t.from)+" → "+city(t.to)+" · "+t.size+" 石");
         row("交货",t.result==="履约"?"已入仓 · 实收 "+(t.price-2)+" 钱":t.result||"尚余 "+(t.due-s.turn)+" 旬");
       }
       row(nation(ally.side),proof?city(proof.city)+" · "+proof.men+" 兵 · "+({march:"出征",battle:"接战",hold:"守备",capture:"克城"}[proof.kind]):ally.done?"已履行":ally.task==="cover"?"驻防 "+(ally.streak||0)+" / 3 旬":"尚未出兵");
       if(!ally.done&&ally.dispatch)text(nation(ally.side)+"军报 · "+ally.dispatch);
       if(l.paid!=null)row("失约赔款","实收 "+l.paid+" 钱 · 上限 12");
       if(!l.result)row("共御"+nation(l.enemy),"尚余 "+(l.until-s.turn)+" 旬");
       shortcut("核对收支",book?"查月末结余":"查本月额度","money");
       if(terms(s,l)&&!l.result)shortcut("撤回军粮","查看损失","cancel-pact",l.id);
       if(t)action("定位粮道","locate",()=>api.focus(t.to));
       if(!l.result)action("查国库","ledger",()=>go("money"),true);
       else action("再议军约","deal",()=>go("deal"),true);
     }
   }else if(page==="money"){
     title("户曹　/　"+(gov.managed?"按月调配":"固定额度"),"国库与委任");
     tabs([["now","本月可用"],["book","上月决算"],["spent","经办明细"]],route.period||"now",k=>{
       edit("period",k);
       if(k==="book"&&book)api.study.mark("ledger");
     });
     if(route.period==="book"){
       if(!book)text("首月尚未结束。月末在这里核对实际收入、支出与库存。");
       else{
         row("期初",book.start+" 钱　"+book.grainStart+" 石");
         row("常规净额",delta(book.money-book.start+book.orders-book.other)+" 钱　"+delta(book.grain-book.grainStart+book.transport-book.otherGrain)+" 石");
         row("全部委任","−"+book.orders+" 钱　−"+book.transport+" 石");
         row("亲令及其他",delta(book.other)+" 钱　"+delta(book.otherGrain)+" 石");
         row("期末实存",book.money+" 钱　"+book.grain+" 石");
         text("军粮在启运时计入委任。到仓收到的货款计入其他收入。");
       }
     }else if(route.period==="spent"){
       const rows=Object.entries(d.month?.lines||{}).filter(([,v])=>v.coins||v.grain);
       if(!rows.length)text("尚无经办支出。");
       for(const [id,v] of rows)row(names[id]||s.corps.find(c=>c.id===id)?.name||"军务",v.coins+" 钱　"+v.grain+" 石");
     }else{
       const due=commitments(s,s.turn);
       row("实存",f.treasury+" 钱　"+f.grain+" 石");
       row("委任月额",stock.coins+" 钱　"+stock.grain+" 石");
       row("已支", (d.month?.coins||0)+" 钱　"+(d.month?.grain||0)+" 石");
       row("库底＋预留",(stock.retainCoins+due.coins)+" 钱　"+(stock.retainGrain+due.grain)+" 石");
       row("还可拨",room.coins+" 钱　"+room.grain+" 石");
       if(gov.managed&&gov.adjustment)text("户曹按税收与守备重算。月钱 "+gov.adjustment.was+" → "+stock.coins+"。");
       text("委任受月额与库底双重限制。军饷、口粮与亲令仍会另扣。");
     }
     action("十二月账","annual",more("people"));
     action("设定硬上限","caps",()=>go("limits"),true);
   }else if(page==="limits"){
     title("户曹　/　委任","锁定钱粮额度");
     route.quote=s;
     const draft=route.draft??={...stock};
     for(const [id,label] of Object.entries({coins:"每月用钱",grain:"每月用粮",retainCoins:"留钱底线",retainGrain:"留粮底线",recruits:"每月征兵"})){
       const group=el("label","qh-field"),input=el("input");
       input.type="number";input.min=0;input.max=id==="recruits"?9999:999;input.value=draft[id];
       input.oninput=()=>{draft[id]=input.valueAsNumber;};group.append(label,input);section.append(group);
     }
     text("锁定后重发国策也不能突破上限。已用额度不会退回。恢复自动调配将在下月生效。");
     action("恢复自动","auto",()=>draw("恢复自动预算",x=>changeLimit(x,false),"money"));
     action("锁定额度","lock",()=>draw("锁定委任额度",x=>changeLimit(issueCouncilPlan(changeLimit(x,false),stock.objective,{...draft,civil:Math.min(draft.coins,draft.civil)}),true),"money"),true);
   }else if(page==="office"){
     title("百官　/　"+regimes[gov.mode]+"执政","谁在替你办事？");
     shortcut("州牧与兵权",office.length+" 州在任","governor");
     shortcut("中书授权","商贸 · 招贤 · 接管","edicts");
     shortcut("储君与辅臣",officer(law.heir),"court");
     shortcut("赋役与军备",doctrines[gov.aim][0],"policy");
     redirect("将领与俘虏","招揽 · 调任","house");
     redirect("朝廷职务","任命六卿","offices");
     redirect("军团编组","调兵 · 职权","fronts");
     action("考绩与实支","review",more("realm","ministers"));
     action("核定预算","budget",()=>go("money"),true);
   }else if(page==="edicts"){
     title("中书台　/　权限","交给百官办理");
     for(const [k,label] of Object.entries(edicts)){
       const b=link(label,r.orders[k]?"已授权":"未授权","grant-"+k,order(label,"edict",k));
       b.setAttribute("aria-pressed",r.orders[k]);
     }
     text("启用后由官员代办。互市按批次发粮，人才礼聘每次需 24 钱，优先守新郡会增加留兵。");
     action("军政细则","advanced",more("policy"));
   }else if(page==="governor"){
     title("地方　/　治权与兵权","委任州牧");
     if(!office.length)text("境内暂无州牧，请先任命。");
     else{
       const k=office.includes(route.key)?route.key:office[0],g=s.governors[k],who=s.officers[g.officer];
       const chosen=route.charter||g.charter||"general";
       pick("辖州",office.map(n=>[n,n+" · "+officer(s.governors[n].officer)]),k,v=>{edit("key",v);delete route.charter;});
       row("辖地",own.filter(c=>c.region===k).map(c=>city(c.key)).join("、"));
       row("州牧",officer(g.officer)+" · 忠 "+(who?.loyalty??"—")+" · 势 "+(g.influence||0));
       pick("授权",Object.entries(charters).map(([id,[label]])=>[id,label]),chosen,v=>edit("charter",v));
       const rights=charters[chosen];
       text("可办 "+["营建","征兵","操练"].filter((_,i)=>rights[i+2]).join("、")+"。受全国预算、兵源和留守限制。");
       if(!api.state().council.officialLevy&&rights[3])text("全国征募已关闭。");
       action("改任州牧","replace",more("corps"));
       action("颁发委任","charter",()=>draw("委任"+officer(g.officer)+" · "+rights[0],x=>assignCharter(x,k,chosen)),true);
     }
     if(!office.length)action("任用州牧","replace",more("corps"),true);
   }else if(page==="court"){
     title("宗室　/　第 "+law.generation+" 代",leader(s)+"的继承安排");
     row("储君",officer(law.heir)+" · 辅政 "+officer(h.guardian));
     const candidates=Object.values(s.officers).filter(o=>o.faction===p&&o.key!==law.ruler&&o.loyalty>=60&&!o.armyId&&!o.capturedBy&&!o.retired&&!o.transferringTo&&s.cities[o.city]?.owner===p);
     const o=candidates.find(v=>v.key===(route.person||law.heir))||candidates[0];
     if(o){
       pick("人选",candidates.map(v=>[v.key,v.name+" · 忠 "+v.loyalty+" · 功 "+(v.merit||0)]),o.key,v=>edit("person",v));
       const support=councilSupport(s,o);
       row("支持者",support.backers.map(v=>v.name).join("、")||"暂无");
       text(support.canRebel?"此人有兵有城且有同党，若争位可据地自立。":"担任辅臣增加门望。储君在朝可监国，功绩影响交班争议。");
       const former=s.officers[law.heir];
       if(former&&former.key!==o.key&&former.faction===p&&!former.retired)text("改立将失去原监国声望。"+former.name+"忠诚 −12，正统 −6。");
       if(law.heir)link("储君监国","20 钱 · 每季一次","regency",order("储君监国","school",law.heir));
       action("委任辅政","guardian",order("任命"+o.name+"辅政","guardian",o.key)).disabled=o.key===h.guardian;
       action("立"+o.name+"为储","heir",()=>draw("册立"+o.name,x=>structuredClone(pickCouncilHeir(x,o.key))),true).disabled=law.heir===o.key;
     }
     redirect("宗学、收养与交班","朝局","dynasty","politics");
     if(h.dispute||h.captive)redirect("处置危机","御前","realm","agenda");
   }else if(page==="policy"){
     title("御前　/　"+regimes[gov.mode]+"执政","调整国家方略");
     const aim=route.aim||gov.aim;
     pick("方略",Object.entries(doctrines).map(([id,v])=>[id,v[0]]),aim,v=>edit("aim",v));
     text(doctrines[aim][4]);
     const forecast=installRegime(world,s,gov.mode,aim);
     row("拟授月钱",stock.coins+" → "+forecast.council.policy.coins);
     row("拟授月粮",stock.grain+" → "+forecast.council.policy.grain);
     row("委任征募",forecast.council.officialLevy?"允许":"暂停");
     text((r.caps?"保留锁定的额度。":"月额随税收自动调整。")+"新方略将重设征募、互市及礼聘权限。");
     action("执政方式","mode",more("dynasty","court"));
     action("颁布方略","apply-policy",()=>draw("颁行"+doctrines[aim][0],()=>forecast,"council"),true);
   }else if(page==="military"){
     title("军府　/　"+s.corps.length+" 战区","调度与交涉");
     shortcut("发起战役","选定目标 · 军议","campaign");
     redirect("都督与战区","统兵 · 调度","fronts");
     redirect("侦察与诸侯","塘报 · 外交","rivals");
     redirect("使臣往来","协约 · 离间","embassies");
     redirect("军约与商路","撤约 · 改道","realm","foreign");
     redirect("军令与接管","待决","pending");
     redirect("模型设置","可选 · 缺省由规则决策","model");
     for(const c of seats.slice(0,3))shortcut(city(c.key)+" · "+c.region,"治安 "+c.publicOrder,"city",c.key);
     action("外交谈判","diplomacy",more("foreign"));
     action("发起军议","campaign",()=>go("campaign"),true);
   }else if(page==="campaign"){
     const list=fronts(s),targets=frontTargets(world,s).filter(k=>!list.some(a=>a.city===k||a.scope==="realm"&&a.enemy===s.cities[k].owner));
     const options=list.map((a,i)=>[a.city,(i?"协同":"主战")+" · "+city(a.city)+" · "+a.phase]);
     if(list.length<4)for(const k of targets)options.push([k,city(k)+" · "+nation(s.cities[k].owner)+" · "+countReport(s,s.cities[k])+" 兵"]);
     const k=route.key||options[0]?.[0],c=s.cities[k],op=list.find(a=>a.city===k);
     const style=route.style||"concert",scope=route.scope||"city";
     line=null;
     title("大将军府　/　"+list.length+" 战区",op?city(k)+" · "+(op.paused?"暂缓":op.phase):"议定战役");
     if(options.length)pick("战区",options.some(a=>a[0]===k)?options:[[k,city(k)+" · 无法进军"],...options],k,key=>{
       route=qstate("campaign",key);api.focus(key);
     });
     if(op){
       const change=(name,id)=>()=>draw(name,x=>commandFront(world,x,op.id,id));
       row("军令",postures[op.style]+" · "+(op.scope==="realm"?"平定全境":"夺取一城"));
       row("已调兵粮",op.mobilized+" 人次 · "+op.grain+" 石");
       text(op.log.at(-1)?.text||"等候主将递报");
       for(const a of s.armies.filter(a=>a.operation===op.id))row(officer(a.officer),a.troops+" 兵 · "+(a.supplyCut?"粮道已断":"补给通畅"));
       if(op!==list[0])link("设为主战区","优先拨粮","promote",change("优先拨给","lead"));
       if(d.transitions?.[k]&&!d.transitions[k].finished)redirect("批准接管","战后安置","pending");
       for(const [id,v] of Object.entries(postures))if(id!==op.style)link("改为"+v,"下旬起执行","change-"+id,change("改为"+v,id));
       text("暂缓只停止新调度，在途军团继续行动。撤销会召回外军。");
       action("撤销战役","recall",()=>go("recall",op.id));
       action(op.paused?"恢复调度":"暂缓发兵","pause",change("变更战区调度","pause"),true);
     }else if(c&&targets.includes(k)&&list.length<4){
       const plan=warPlan(world,s,k,style),from=plan.options[0].id;
       const label=plan.stop||"具备出兵条件";
       line={from,to:k,march:true,preview:true,size:plan.total};
       if(route.track!==k){api.pair(from,k);route.track=k;}
       row("军议",label);
       row("调度",plan.total+" 人 · 需粮 "+plan.grain+" 石"+(plan.eta?" · "+plan.eta+" 旬":""));
       tabs(Object.entries(postures),style,v=>edit("style",v));
       tabs([["city","夺取一城"],["realm","平定全境"]],scope,v=>edit("scope",v));
       text(({raid:"减少留守，加快出击",concert:"优先两路合击，必要时单路进兵",cautious:"留足侧翼，只在优势明显时出兵"})[style]+(scope==="realm"?"。接管后转进下一城。":"。战后接管即止。"));
       for(const t of plan.options.slice(0,3))row(city(t.id)+" · "+(t.officer?.name||"待任"),t.issue||"出 "+t.troops+" · 留 "+t.keep);
       if(plan.secondary)text("另须提防 "+city(plan.secondary)+" 防守空虚。");
       if(!sighting(s,p,c).exact)link("探明军情","派斥候 · 10 钱","spy",()=>draw("侦察"+city(k),x=>scout(world,x,k)));
       action("核定军粮","supply",()=>go("money"));
       if(d.mode==="direct")action("开启委任","govern",()=>go("policy"),true);
       else action("复核军令","review-front",()=>{go("commission",k);},true);
     }else{
       text(list.length>=4?"四个战区均已有军令。":!c?"边境没有可进军的敌城。":c.owner===p?"此地归我管辖。":"须有接壤进路，且不受停战或同盟限制。");
       action("回天下图","map-view",()=>{folded=true;render();},true);
     }
   }else if(page==="commission"){
     const prev=stack.at(-1),k=route.key,style=prev?.style||"concert",scope=prev?.scope||"city";
     title("军令　/　最后复核",city(k)+" · "+postures[style]);
     if(!frontTargets(world,s).includes(k)){text("局势已变，须重选目标。");}
     else{
       const plan=warPlan(world,s,k,style);
       line={from:plan.options[0].id,to:k,march:true,preview:true,size:plan.total};
       row("目标",scope==="city"?"夺城并接管":"平定"+nation(plan.enemy)+"全境");
       row("预计调度",plan.total+" 兵 · "+plan.grain+" 石");
       text(plan.stop?"受阻 · "+plan.stop+"。先整备，条件满足后都督自行出兵。":"下一旬复核粮饷与守军，条件允许即出兵。");
       action("再议","revise",back);
       action(plan.stop?"批准备战":"批准出师","authorize",()=>draw("经略"+city(k),x=>commissionFront(world,x,k,style,scope),"campaign",k),true);
     }
   }else if(page==="recall"){
     const op=fronts(s).find(a=>a.id===route.key);
     title("军令　/　撤军",op?city(op.city)+"收兵":"战役已结案");
     if(op){
       text("停止本战区并撤回各路军团。已经消耗的军粮和战损不会恢复。");
       action("取消","cancel-recall",back);
       action("确认撤军","confirm-recall",()=>draw("撤军",x=>commandFront(world,x,op.id,"recall"),"council"),true);
     }
   }else if(page==="group"){
     title("舆图　/　附近 "+route.key.length+" 处","选择目标");
     const index=route.offset||0;
     for(const {page,key} of route.key.slice(index,index+3)){
       if(page==="city")link(city(key),nation(s.cities[key].owner)+(s.sieges[key]?" · 被围":""),"object-"+key,()=>inspect(key));
       if(page==="edge")shortcut(edgeDisplayName(world,...key.split(":")),"关防",page,key);
       if(page==="column"){
         const a=s.armies.find(v=>v.id===key&&observable(s,p,v));
         if(a)shortcut(officer(a.officer),nation(a.faction)+" · "+a.troops+" 兵",page,key);
       }
     }
     if(route.key.length>3)action("换一组","other-targets",()=>{route.offset=index+3>=route.key.length?0:index+3;render();},true);
   }else if(page==="edge"){
     const id=route.key,[a,b]=id.split(":"),fort=s.forts?.[id];
     title("关防　/　"+(fort?nation(fort.faction):"未设防"),edgeDisplayName(world,a,b));
     line={preview:true,inspect:true,edge:id,from:a,to:b};
     if(route.track!==id){api.pair(a,b);route.track=id;}
     row("官道",city(a)+" ↔ "+city(b));
     const passing=s.armies.filter(t=>observable(s,p,t)&&[a,b].includes(t.from)&&[a,b].includes(t.to));
     for(const t of passing)shortcut(nation(t.faction)+" · "+officer(t.officer),t.troops+" 人","column",t.id);
     action("工事详情","inspect-edge",()=>{advanced=true;api.edge(id);render();});
     if(fort){
       row(FORT_CATALOG[fort.kind].name,"耐久 "+fort.hp+" / "+fort.hpMax);
       text(FORT_CATALOG[fort.kind].summary);
       if(fort.faction===p)action("修缮 · 8 钱","repair",()=>draw("抢修"+city(a)+"官道",x=>repairFort(world,x,id)),true).disabled=fort.hp>=fort.hpMax||f.treasury<8;
     }else{
       const list=Object.values(FORT_CATALOG),fc=FORT_CATALOG[route.build]||list[0];
       pick("兴建",list.map(t=>[t.id,t.name+" · "+t.cost+" 钱"]),fc.id,v=>edit("build",v));
       text(fc.summary);
       const check=canBuildFort(world,s,p,a,b,fc.id);
       if(!check.ok)text(check.reason);
       action("修筑 · "+fc.cost+" 钱","build-edge",()=>draw("兴建"+fc.name,x=>buildFort(world,x,a,b,fc.id)),true).disabled=!check.ok;
     }
   }else if(page==="column"){
     const a=s.armies.find(t=>t.id===route.key&&observable(s,p,t));
     line=null;
     if(!a){title("行军","军团已离开");text("部队已归城、撤离或失去踪迹。");}
     else{
       const mine=a.faction===p,vis=s.cities[a.targetCity],owner=nation(a.faction);
       title(owner+"　/　"+(TROOP_TYPES[a.troopType]?.name||"行军"),officer(a.officer)+" · "+a.troops+" 兵");
       line={preview:true,inspect:true,from:a.from,to:a.to};
       if(route.track!==a.to){api.pair(a.from,a.to);route.track=a.to;}
       row("路线",city(a.from)+" → "+city(a.targetCity));
       if(mine){
         row("补给",a.supplyCut?"粮道中断":checkSupplyLine(world,s,a)?"畅通 · 士气 "+a.morale:"本旬有断供风险");
         const op=fronts(s).find(o=>o.id===a.operation);
         if(op)shortcut("所属战区",city(op.city)+" · "+op.phase,"campaign",op.city);
         const targets=Object.values(s.cities).filter(c=>c.key!==a.targetCity&&c.key!==a.from&&(c.owner===p||isHostileV2(s,p,c.owner)));
         if(targets.length){
           const k=targets.find(t=>t.key===route.to)?.key;
           pick("改道",[["","选择增援或进攻目标"],...targets.map(t=>[t.key,city(t.key)+" · "+(t.owner===p?"补防":nation(t.owner))])],k||"",v=>edit("to",v));
           if(k)link("转向"+city(k),"放弃原目标","redirect",()=>draw("改道"+city(k),x=>redirectArmy(world,x,a.id,{targetCity:k})));
         }
         if(vis?.owner!==p){
           const stance=route.stance||a.siegeStance||"surround";
           pick("围城",Object.entries(SIEGE_STANCES).map(([k,v])=>[k,v.name]),stance,v=>edit("stance",v));
           text(SIEGE_STANCES[stance]?.summary);
           if(stance!==a.siegeStance)link("下达围城令",SIEGE_STANCES[stance].name,"stance",()=>draw("变更围城令",x=>redirectArmy(world,x,a.id,{siegeStance:stance})));
         }
         action("班师","retreat",()=>go("retreat",a.id)).disabled=a.stance==="retreat";
       }else if(vis?.owner===p)shortcut("增援目标",city(vis.key),"city",vis.key);
       action("军团详情","inspect-army",()=>{advanced=true;api.column(a.id);render();},true);
     }
   }else if(page==="retreat"){
     const a=s.armies.find(t=>t.id===route.key&&t.faction===p);
     title("撤军　/　复核",a?officer(a.officer)+"撤军":"部队已归营");
     if(a){
       text("撤回 "+a.troops+" 人，放弃前往"+city(a.targetCity)+"。战区仍可能另派军团。");
       action("返回","no-retreat",back);
       action("确认班师","recall-column",()=>draw("班师",x=>redirectArmy(world,x,a.id,{stance:"retreat"}),"council"),true);
     }
   }else if(page==="city"){
     const c=s.cities[route.key];
     const mine=c.owner===p,pledge=activeTrip&&[activeTrip.from,activeTrip.to].includes(c.key);
     title(c.region+"　/　"+nation(c.owner),city(c.key)+(s.sieges[c.key]?" · 围城":""));
     row("守备",countReport(s,c)+" · 城防 "+c.wall);
     if(pledge)shortcut(activeTrip.result?"已结货款":"在途军约",activeTrip.size+" 石","treaty",pact.id);
     if(mine){
       row("州牧",officer(s.governors[c.region]?.officer)+" · "+(charters[s.governors[c.region]?.charter]?.[0]||"中书统筹"));
       const risk=grievance(s,c);
       shortcut("民怨 "+risk.current+" · 治安 "+c.publicOrder,risk.hold||"下月预计 "+risk.predicted,"relief",c.key);
       row("兵源",c.manpower+" · 离田 "+(c.lostLabor||0));
       if(c.recruitment)row("编练",c.recruitment.amount+" 人 · 余 "+c.recruitment.remaining+" 旬");
       link("设疑兵","18 钱","decoy",()=>draw("疑兵",x=>scout(world,x,c.key,true)));
       action("亲自办理","manual",()=>custom(c.key));
       action("委任州牧","assign",()=>go("governor",c.region),true);
     }else{
       text("塘报是估数，斥候可以查明虚实。由都督评估留守、军粮和援军，再决定出兵。");
       redirect("交涉","停战 · 离间","rivals");
       action("侦察 · 10 钱","scout",()=>draw("侦察"+city(c.key),x=>scout(world,x,c.key)));
       action("议定战役","attack",()=>go("campaign",c.key),true);
       link("亲自调兵","选用将领与兵种","manual",()=>custom(c.key));
     }
   }else if(page==="relief"){
     const c=s.cities[route.key],risk=grievance(s,c);
     title("治安 "+c.publicOrder+"　/　民怨 "+risk.current,city(c.key)+"民情");
     row("民怨预计",risk.hold||risk.predicted+" · 月变 "+delta(risk.delta));
     text(risk.rows.map(([k,v])=>k+" "+delta(v)).join("，")||"本月无新增民怨。");
     text("普通城民怨 45 预警，预警满六旬且民怨达 80 才会起义。新郡、围城另计。");
     const service=computeCourtBonuses(s,p).orderBonus+computeRegionalGovernorBonus(s,c).orderBonus+(computeReformBonuses(s,p).orderBonus||0);
     const trend=provinceOutlook(s,c,service);
     row("治安趋向",c.publicOrder+" → "+trend.target+" · 劳力折损 "+trend.losses+"%");
     text(Object.entries(trend.rows).filter(([,v])=>v).map(([k,v])=>k+" "+delta(v)).join("，"));
     text("地方用 12 钱 18 石，减怨 "+Math.min(risk.current,32)+"，治安 +"+Math.min(12,100-c.publicOrder)+"。亲令用 30 石，减怨 "+Math.min(risk.current,22)+"，治安 +"+Math.min(5,100-c.publicOrder)+(s.governors[c.region]?"，州牧权势 +6":"")+"。");
     if(canAid(s,c))text(canAid(s,c));
     action("地方赈济","local",()=>draw("地方赈济",x=>relieveTown(world,x,c.key))).disabled=!!canAid(s,c);
     action("亲令开仓","relieve",order("亲令开仓","relief",c.key),true).disabled=(!risk.current&&c.publicOrder>=100)||c.reliefUntil>=s.turn||s.turn-(c.lastAid??-3)<3||!!s.sieges[c.key]||f.grain<30;
   }else if(page==="mandate"){
     const x=r.pursuit;
     title("三季施政　/　"+city(x?.town||m?.town),m?.title||"施政纪要");
     if(x){
       row(routes[x.kind][0],x.phase===3?"已结案":"距查验 "+(r.start+9*(x.phase+1)-s.turn)+" 旬");
       for(const line of x.results)text(line.text);
       if(x.phase!==3)text("查验条件 · "+routes[x.kind][3]);
       if(x.phase<2){
         const gap=renewal(s,x.kind),v=routes[x.kind];
         row("下季续拨",v[1]+" 钱 "+v[2]+" 石");
         text(gap?"按现库存留足库底后"+gap+"。季末仍有缺口将停止。":"目前留足库底后可续拨，季末再核实。");
         action("查看预算","budget",()=>go("money"),true);
       }
     }else if(m&&s.turn<r.start+9){
       text(m.story);
       const k=route.kind||m.choices[0],v=routes[k];
       tabs(m.choices.map(id=>[id,routes[id][0]]),k,id=>edit("kind",id));
       row("每季支出",v[1]+" 钱 "+v[2]+" 石 · 共三季");
       row("查验",v[3]);row("最高成效",v[4]);
       text("首笔由国库直拨。季末查验后续拨，若触及留存则终止。");
       action("颁行"+v[0],"mandate-start",order(v[0],"mandate",k),true);
     }else text("首季已过，本局未开启这项三季国策。");
   }else if(page==="project"){
     const x=r.project,plan=agenda(world,s,!!route.all);
     if(x){
       const v=projection(s,x);
       title("第 "+x.end+" 旬查验",v.name);
       row("主事",officer(x.officer)+" · "+city(x.city));
       row("预期",v.promise);text(v.issue||v.required);
       if(!x.revised&&s.turn>=x.start+3&&s.turn<x.end){
         action("收回诏令","withdraw",order("收回诏令","withdraw",x.id));
         action("追加 12 钱","reinforce",order("补拨","reinforce",x.id),true);
       }
     }else if(plan&&r.authorized!==Math.floor((s.turn-r.start)/9)){
       const v=plan.choices.find(u=>u.id===route.item)||plan.choices.find(z=>!z.missing)||plan.choices[0];
       title(plan.title,"本季国事");
       pick("议案",plan.choices.map(t=>[t.id,t.name+(t.missing?" · 暂缓":"")]),v.id,n=>edit("item",Number(n)));
       text(v.text);row("经办",officer(v.officer)+" · "+city(v.city));
       row("国库直拨",v.cash+" 钱 "+v.grain+" 石");
       text(v.missing||"九旬后查验，须"+v.risk+"。最多 "+v.promise+"，三旬后可复议。");
       action(route.all?"三项推荐":"全部议案","all",()=>{edit("all",!route.all);render();});
       action("交办"+v.name,"enact",order(v.name,"project",v.id),true).disabled=!!v.missing;
     }else{title("本季已颁诏","国事回报");text(r.decisions?.[0]?.status||"下季再议。");}
   }else if(page==="season"){
     title("第九旬　/　荆襄一季","首季回顾");
     row("城池",own.length+" 城 · 变动 "+delta(own.length-r.prologue.seats));
     row("国库变化",delta(f.treasury-r.prologue.cash)+" 钱 "+delta(f.grain-r.prologue.food)+" 石");
     text(r.decisions?.[0]?.status||"首季未结案的事项将保留。");
     if(pact)shortcut("在办军约","余 "+(pact.until-s.turn)+" 旬","treaty",pact.id);
     action("续写本局","continue",order("续写本局","graduate","tour","council"),true);
   }else if(page==="report-details"){
     const b=s.battleReports?.find(v=>v.id===route.key);
     title("军报　/　"+(b?"第 "+b.turn+" 旬":"已归档"),b?.location||"战况");
     if(b){
       text(b.title);
       row("胜方",nation(b.winnerFaction));
       if(b.occupied)row("接管",nation(b.occupied));
       for(const v of b.factors||[])if(typeof v==="string")text(v);
       for(const a of b.aftermath?.sides||[])row(nation(a.faction),"折损 "+a.losses+" 人 · 抚恤 "+a.paid+"/"+a.due+" 钱");
       if(s.cities[b.locationKey])action("定位城池","locate",()=>inspect(b.locationKey),true);
     }
   }else if(page==="writ"){
     const e=r.writs?.find(x=>x.id===route.key);
     title("国史　/　诏令回执",e?.verb||"该令已归档");
     if(e){
       row("颁令时间",formatCalendar(s.year,e.turn).short);
       row("诏令编号","第 "+e.id+" 号");
       row("即时钱粮",delta(e.coins)+" 钱　"+delta(e.grain)+" 石");
       text(e.delegated?"权限已变更。州府后续办事按月据实拨付，可在经办明细核对。":"此处只列颁令时国库变化。后续支出记入相应月份。");
       action("查账","ledger",()=>go("money"),true);
     }
     action("返回国史","history",back);
   }else if(page==="history"){
     title(formatCalendar(s.year,s.turn).short,"国史与回执");
     tabs([["writ","诏令"],["news","消息"],["report","战报"]],route.kind||"writ",v=>edit("kind",v));
     if(route.kind==="news"){
       for(const l of r.news)row("第 "+l.at+" 旬",l.text);
       if(!r.news.length)text("尚无新使报。");
     }else if(route.kind==="report"){
       redirect("战事纪要","查看往战","journal");
       for(const b of (s.battleReports||[]).slice(0,12))shortcut("第 "+b.turn+" 旬",b.title,"report-details",b.id);
     }else{
       for(const e of r.writs||[]){
         const label="第 "+e.turn+" 旬",value=e.verb+"　"+delta(e.coins)+" 钱 "+delta(e.grain)+" 石";
         if(e.treaty&&[...r.leagues,...r.history].some(t=>t.id===e.treaty&&t.roles))shortcut(label,value,"treaty",e.treaty);
         else if(e.city&&s.cities[e.city])link(label,value,"writ-"+e.id,()=>inspect(e.city));
         else link(label,value,"writ-"+e.id,()=>{
           if(e.delegated)api.study.mark("receipt");
           go("writ",e.id);
         });
       }
       if(!r.writs?.length)text("从此处查阅最近 32 道御前亲令和即时支出。");
       if(r.pursuit)shortcut("三季施政","核对进度","mandate");
     }
     action("王朝纪事","journal",more("journal"));action("军政档案","files",more("archive"));
   }
   const controls=el("div","qh-window");
   if(stack.length)controls.append(button("‹","back",back));
   const hide=button("⌄","hide",()=>{folded=true;render();});hide.setAttribute("aria-label","收起面板");controls.append(hide);
   controls.querySelector("[data-q=back]")?.setAttribute("aria-label","返回上一步");
   top.append(controls);
   if(!foot.children.length)action("返回朝议","home",home,true);
   document.body.dataset.qhPage=page;
   api.line(folded||advanced?null:line);
   if(!root.hidden)refreshLayout();
 }
 return {render,inspect,active,home,
   object:(page,key)=>go(page,key),
   dismiss(){if(!active()||folded||advanced)return;folded=true;render();},
   mark(){advanced=true;api.pause();render();},
   start(){
     stack=[];advanced=false;folded=false;info="";route=qstate("council");
     const s=api.state(),r=s.council?.realm;
     if(r?.prologue&&!r.prologue.done&&s.turn<9){
       const l=r.leagues.find(l=>l.sides.includes(s.player)),x=proposals(world,s)[0];
       if(l||x){stack.push(route);route=l?qstate("treaty",l.id):qstate("deal");if(l)api.focus(journeyTarget(l,r));else api.pair(x.from,x.to);}
     }
     render();
   },
   road(t){if(t.march){go("campaign",t.to);return;}const l=api.state().council.realm.leagues.find(l=>l.trip===t.id);go(l?"treaty":"deal",l?.id);}
 };
}
function journeyTarget(l,r){return r.cargo.find(a=>a.id===l.trip)?.from||l.roles[0].base;}
