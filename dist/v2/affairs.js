import {cityByKey,cityNameV2,clamp,hashStr,activeTreaty} from "./constants.js";
import {remember,trust} from "./strategy.js";
import {message} from "./league.js";

// Projects are optional royal appropriations. No governor may spend this money implicitly.
// [title, initial dilemma, cash, grain, outcome, magnitude, midterm risk].
export const affairs=[
  ["沿道置仓","军粮常被雨水阻在半途，能否在沿线存下备粮？",24,12,"reserve",30,"border"],
  ["留民垦荒","灾民愿以工换粮，边郡却想征他们入伍。",12,30,"labor",320,"people"],
  ["招抚水寨","愿降的守将要求保全旧部，不肯交出家属。",32,10,"ties",16,"envoy"],
  ["清理军籍","空饷牵涉几家部曲，清查会打乱营中旧例。",18,8,"drill",12,"officer"],
  ["郡学取士","寒门子弟没有乡望作保，能否凭政绩入仕？",32,8,"mentor",3,"officer"],
  ["储宫听政","让储君在诸臣面前处置积案，失言会损伤名分。",26,6,"right",9,"heir"],
  ["开埠互市","邻郡允开一处粮市，需先垫货与栈租。",22,24,"market",50,"envoy"],
  ["抚恤流民","春耕前迁入的乡民请求借粮过冬。",7,34,"order",14,"people"],
  ["沿江烽堠","边军报信总迟一旬，各郡请立联防烽火。",30,12,"scout",6,"border"],
  ["堤下营田","军民共田可充实国仓，主将却担心荒废校练。",34,12,"harvest",67,"people"],
  ["郡兵轮休","南北两军争着归乡收割，先准一批歇役。",16,22,"rest",16,"people"],
  ["旧将交印","老将愿交出部曲，请准保留旧衔与食禄。",34,4,"balance",19,"office"],
  ["临江水寨","商船常被征作战船，船主请求另设水寨。",30,22,"wall",110,"border"],
  ["军民分屯","战后各县耕地荒废，乡绅请以官牛换劳力。",24,16,"repair",32,"people"],
  ["以礼遣俘","两国军民被困异乡，使团请求护送回籍。",24,12,"ties",13,"envoy"],
  ["秋粮折征","粮价骤跌，粮商愿意用现钱折买陈粟。",10,42,"market",47,"people"],
  ["堰渠分水","上下游争水，若重修分水口，两郡都能受益。",30,16,"harvest",58,"people"],
  ["借种还仓","县吏主张借种，收成后以新谷归还。",10,22,"harvest",44,"people"],
  ["随军医舍","医士请征用驿舍安置伤兵，军需官担心挤占仓位。",17,19,"rest",11,"officer"],
  ["守城器械","营匠建议熔铸旧兵器，修复城楼与悬门。",27,11,"wall",88,"border"],
  ["重整部曲","溃兵不愿再入旧营，换将后可否收编？",22,19,"morale",15,"officer"],
  ["沿边换防","守军家属久盼团聚，若交接得当可少逃亡。",20,16,"drill",9,"border"],
  ["郡县清议","地方豪强包揽征税，百姓要求公开簿册。",22,3,"balance",14,"office"],
  ["典农考课","郡吏请以户口恢复取代催粮作为考绩。",18,14,"mentor",2,"people"],
  ["迁治安户","水患冲毁城郊民居，州府愿以官地安置。",13,29,"labor",260,"people"],
  ["减免徭役","桥梁尚未完工，工户却已错过两次农时。",19,17,"order",16,"people"],
  ["共同护市","两国商人请边军一同清查劫道者。",25,8,"ties",11,"envoy"],
  ["边驿换马","使者请在山口布置快骑，追踪敌军去向。",22,14,"scout",5,"border"],
  ["赈后复业","退水之后，县令请帮工匠重建作坊。",20,21,"repair",25,"people"],
  ["罢斥苛吏","征役过重，民户请求撤换旧吏。",24,10,"order",12,"office"],
  ["功臣定序","功臣争执先后，若按战绩议定可安军心。",28,9,"morale",18,"officer"],
  ["太学授经","诸生请名臣讲授郡县实务，荐举乡里人才。",28,14,"mentor",3,"officer"],
  ["收还郡印","州牧愿让出部分征调之权，要求安置幕僚。",31,7,"balance",22,"office"],
  ["世子巡郡","储君请出巡，借平定民怨赢得郡县拥戴。",24,16,"right",10,"heir"],
  ["军民会盟","各营与乡里约定收割前不扰农时。",17,18,"rest",13,"border"],
  ["宗庙议礼","两派宗亲请朝廷重申继承顺位。",30,9,"right",12,"heir"]
];
const focus={
  "190/jiu":["淮南西望","关中形势反复，汝南能否承担西进的代价？",[0,8,14],"runan"],
  "194/yuan":["河北立嗣","边境、官僚和储位同时需要你的支持。",[3,4,5],"ye"],
  "199/biao":["荆襄分利","通商能养兵，也会养大掌管粮道的人。",[6,7,8],"xiangyang"],
  "208/liu":["江夏孤舟","向邻国借力，安置流民，或闭城自守。",[14,1,19],"jiangxia"],
  "234/shu":["北伐去留","要续运军粮、让军士归家，还是收回旧将兵权？",[9,10,11],"nanzheng"],
  "265/jin":["一江之隔","江东未下，朝中已在争论降将与百姓的去留。",[2,12,13],"jiangzhou"]
};
const pay={reserve:"城粮",labor:"可用民力",ties:"对方信任",drill:"训练",mentor:"主事政务",right:"正统",market:"国库钱",order:"治安",scout:"侦察旬数",harvest:"国粮",rest:"厌战",balance:"州牧权势",wall:"城防",repair:"破坏",morale:"军心"};
const risks={people:"治安至少六十",border:"未被围且守军至少六百",heir:"在朝储君未更换",office:"本州有州牧",envoy:"邻国未灭且互有信任",officer:"主事仍能履职"};
const seat=(s,c)=>c?.owner===s.player;
const fit=(s,o)=>o&&o.faction===s.player&&!o.capturedBy&&!o.retired&&!o.transferringTo&&!o.armyId&&seat(s,s.cities[o.city]);
const manager=(s,c)=>[s.governors[c.region]?.officer,c.governor,...Object.values(s.officers).filter(o=>o.faction===s.player).sort((a,b)=>b.governance-a.governance).map(o=>o.key)].find(k=>fit(s,s.officers[k]));
const term=(s,r)=>Math.floor((s.turn-r.start)/9);
const sign=(k,n)=>pay[k]+(["rest","balance","repair"].includes(k)?" −":" +")+n;
export function agenda(world,s,archive=false){
  const r=s.council.realm,t=term(s,r);
  const places=Object.values(s.cities).filter(c=>seat(s,c)).sort((a,b)=>(b.unrest||0)-(a.unrest||0)||a.publicOrder-b.publicOrder||a.key.localeCompare(b.key));
  if(!places.length)return null;
  const border=places.flatMap(c=>cityByKey(world,c.key).links.filter(k=>!seat(s,s.cities[k])).map(k=>[c,k]));
  const first=t===0&&focus[s.year+"/"+s.player];
  const f=s.factions[s.player],crisis=places[0];
  const recent=new Set((r.decisions||[]).slice(0,4).map(x=>x.id));
  const pressure={
    order:Math.max(0,80-crisis.publicOrder)+(crisis.unrest||0),
    reserve:Math.max(0,75-crisis.foodReserve),labor:Math.floor((crisis.lostLabor||0)/20),
    repair:crisis.devastation||0,market:f.treasury<70?28:0,harvest:f.grain<110?32:0,
    rest:f.fatigue||0,right:s.council.rule.heir?17:0,drill:border.length?12:0,
    balance:Math.max(0,...Object.values(s.governors).map(g=>(g.influence||0)-40)),
    ties:r.leagues.some(a=>a.sides.includes(s.player))?18:0
  };
  const ranked=affairs.map((a,i)=>{
    const limit=(a[2]>f.treasury||a[3]>f.grain||a[6]==="heir"&&!s.council.rule.heir
      ||a[6]==="envoy"&&!border.length||a[6]==="office"&&!places.some(c=>s.governors[c.region]))?100:0;
    return {i,k:a[4],value:(pressure[a[4]]||0)-limit-(recent.has(i)?65:0)
      +Math.abs(hashStr([s.year,s.player,t,r.seed,i].join("/")))%17};
  }).sort((a,b)=>b.value-a.value);
  const ids=first?first[2]:ranked.filter((v,i)=>ranked.findIndex(z=>z.k===v.k)===i).slice(0,3).map(v=>v.i);
  const home=places.find(c=>c.key===first?.[3])||places[0];
  const target=cityNameV2(world,home.key);
  const title=first?.[0]||s.factions[s.player].name+" · "+target+"治议";
  const heading=first?.[1]||target+"治安 "+home.publicOrder+"，"+(border.length?"与"+s.factions[s.cities[border[0][1]].owner].name+"等相接。":"境内已无敌邻。");
  return {title,heading,end:r.start+t*9+9,choices:(archive?affairs.map((_,id)=>id):ids).map(id=>{
    const [name,text,cash,grain,kind,n,risk]=affairs[id];
    const edge=border.find(([x])=>x===home)||border[0];
    const c=(risk==="border"||risk==="envoy")&&edge?edge[0]:risk==="office"?places.find(x=>s.governors[x.region])||home:home;
    const other=edge?s.cities[edge[1]].owner:null;
    const officer=manager(s,c);
    const f=s.factions[s.player];
    const missing=!officer?"缺在任官员":s.sieges[c.key]?"辖城被围":risk==="heir"&&!fit(s,s.officers[s.council.rule.heir])?"请先立储":
      risk==="office"&&!s.governors[c.region]?"本州未任州牧":risk==="envoy"&&!other?"暂无邻国":kind==="scout"&&!edge?"边境已定":
      f.treasury<cash?"缺 "+Math.ceil(cash-f.treasury)+" 钱":f.grain<grain?"缺 "+Math.ceil(grain-f.grain)+" 石":"";
    return {id,name,text,cash,grain,city:c.key,officer,other,edge:edge?.[1],missing,promise:sign(kind,n),risk:risks[risk]};
  })};
}
function record(s,events,x,status){
  const r=s.council.realm;
  r.decisions=[{id:x.id,city:x.city,at:s.turn,status},...(r.decisions||[])].slice(0,24);
  message(s,events,"affair",affairs[x.id][0]+" · "+status);
}
export function authorize(world,s,order){
  const r=s.council.realm,active=r.project,f=s.factions[s.player];
  const q=term(s,r);
  if(order.kind==="project"){
    const x=agenda(world,s,true)?.choices.find(x=>x.id===order.key);
    if(!x||active||r.authorized===q||x.missing)throw Error(x?.missing||"本季诏令已定。");
    f.grain-=x.grain;f.treasury-=x.cash;
    r.authorized=q;
    r.project={id:x.id,city:x.city,other:x.other,edge:x.edge,officer:x.officer,heir:s.council.rule.heir,start:s.turn,end:s.turn+9};
    message(s,null,"affair",x.name+" · "+s.officers[x.officer].name+"受命，拨 "+x.cash+" 钱、"+x.grain+" 石。");
  }else{
    if(!active||s.turn<active.start+3||s.turn>=active.end||active.revised||order.key!==active.id)throw Error("未到复议之时。");
    if(order.kind==="withdraw"){
      const amount=Math.floor(affairs[active.id][2]/3);
      f.treasury+=amount;
      record(s,null,active,"奉诏收回，余款 "+amount+" 钱入库。");
      delete r.project;
    }else{
      if(f.treasury<12)throw Error("增援需要 12 钱。");
      f.treasury-=12;active.revised=true;
      message(s,null,"affair","补拨 12 钱，派中使助办，成效提高四分之一。");
    }
  }
}
function office(s,x){
  const a=affairs[x.id],c=s.cities[x.city],risk=a[6];
  if(!seat(s,c))return "辖城失守";
  if(s.sieges[c.key])return "辖城被围";
  if(!fit(s,s.officers[x.officer]))return "无人接任";
  if(risk==="people"&&c.publicOrder<60&&!x.revised)return "治安不足";
  if(risk==="office"&&!s.governors[c.region])return "州牧离任";
  if(risk==="heir"&&(!fit(s,s.officers[x.heir])||x.heir!==s.council.rule.heir))return "储位变更";
  if(risk==="border"&&c.troops<600)return "守军不足";
  if(a[4]==="scout"&&seat(s,s.cities[x.edge]))return "边境已定";
  if(risk==="envoy"&&(!Object.values(s.cities).some(y=>y.owner===x.other)||(!activeTreaty(s,s.player,x.other)&&trust(s,x.other,s.player)<0)))return "邻国已失地或拒绝来往";
  return "";
}
export function projection(s,x){
  const [name,,,,k,n,risk]=affairs[x.id];
  const amount=Math.floor(n*(x.revised?1.25:1));
  return {name,required:risks[risk],issue:office(s,x),promise:sign(k,k==="scout"?Math.min(6,amount):amount)};
}
export function reviewProjects(world,s,events){
  const r=s.council.realm,x=r.project;
  if(!x)return;
  let c=s.cities[x.city];
  const f=s.factions[s.player],d=s.council.dynasty;
  // A mobile court can move its registers within the province. A warehouse or fort cannot.
  if(seat(s,c)&&s.sieges[c.key]&&["officer","heir"].includes(affairs[x.id][6])&&!x.moved){
    const safe=Object.values(s.cities).filter(y=>seat(s,y)&&y.region===c.region&&!s.sieges[y.key])
      .sort((a,b)=>b.publicOrder-a.publicOrder||b.troops-a.troops||a.key.localeCompare(b.key))[0];
    if(safe){
      x.city=safe.key;x.moved=true;
      message(s,events,"affair",cityNameV2(world,c.key)+"被围，文册转送"+cityNameV2(world,x.city)+"，异地续办。");
      c=safe;
    }
  }
  if(seat(s,c)&&!fit(s,s.officers[x.officer])){
    const next=manager(s,s.cities[x.city]);
    if(next){x.officer=next;message(s,events,"affair",s.officers[next].name+"接奉旧诏。");}
  }
  if(s.turn===x.start+3)message(s,events,"affair",affairs[x.id][0]+"可复议，六旬内可追加拨款或停办。");
  if(s.turn<x.end&&seat(s,c))return;
  const issue=office(s,x);
  delete r.project;
  if(issue){record(s,events,x,issue+"，已投入钱粮无法收回。");return;}
  const o=s.officers[x.officer],governor=s.governors[c.region];
  const [,,,,k,amt]=affairs[x.id];
  const n=Math.floor(amt*(x.revised?1.25:1));
  const add=(obj,key,limit=100,dir=1)=>{
    const was=obj[key]||0;
    obj[key]=clamp(was+n*dir,0,limit);
    return Math.abs(obj[key]-was);
  };
  let change=n;
  switch(k){
    case "market": f.treasury+=n;break;
    case "harvest": f.grain+=n;break;
    case "scout": d.scouts[x.edge]=s.turn+Math.min(n,6);change=Math.min(n,6);break;
    case "right": change=add(d,"legitimacy");break;
    case "rest": change=add(f,"fatigue",100,-1);break;
    case "balance": change=add(governor,"influence",100,-1);break;
    case "drill": change=add(c,"training");break;
    case "reserve": change=add(c,"foodReserve");break;
    case "labor": change=add(c,"manpower",c.manpowerMax);break;
    case "repair": change=add(c,"devastation",100,-1);break;
    case "order": change=add(c,"publicOrder");c.unrest=Math.max(0,(c.unrest||0)-n);break;
    case "wall": change=add(c,"wall",c.wallMax);break;
    case "morale": change=add(c,"morale");break;
    case "mentor": change=add(o,"governance",99);break;
    case "ties": {
      const before=trust(s,x.other,s.player);
      remember(s,x.other,s.player,n,affairs[x.id][0]);change=trust(s,x.other,s.player)-before;
      break;
    }
  }
  o.merit=(o.merit||0)+5;
  o.followers=(o.followers||0)+1;
  record(s,events,x,cityNameV2(world,c.key)+" · "+o.name+"办结，"+sign(k,change)+"，功绩 +5，门望 +1。");
}
export function validProjects(s){
  const r=s.council.realm,x=r.project;
  const known=a=>a&&Number.isInteger(a.id)&&Boolean(affairs[a.id])&&Object.hasOwn(s.cities,a.city);
  return (!r.decisions||Array.isArray(r.decisions)&&r.decisions.length<=24&&r.decisions.every(y=>known(y)&&typeof y.status==="string"))&&
    (!x||known(x)&&Object.hasOwn(s.officers,x.officer)&&Number.isInteger(x.start)&&x.start>=0&&x.start<=s.turn&&x.end===x.start+9&&x.end>s.turn&&
      (x.edge==null||Object.hasOwn(s.cities,x.edge))&&(x.other==null||Object.hasOwn(s.factions,x.other)));
}
