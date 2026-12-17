import {activeTreaty,cityByKey,cityNameV2,isHostileV2,clamp} from "./constants.js";
import {remember,trust} from "./strategy.js";
import {councilBalance,fundCouncilWork,report} from "./national-council.js";

import {preparePledge,militaryProof} from "./balance-of-power.js";
import {intelligence} from "./recon.js";
import {gatherBehindLine,threatsTo} from "./general-staff.js";
const military=new Set(["attack","besiege","engaged"]);
const name=(s,k)=>s.factions[k].name;
const alive=(s,k)=>Object.values(s.cities).some(c=>c.owner===k);
export function message(s,events,kind,text,urgent=false){
  const r=s.council.realm;
  r.news=[{at:s.turn,kind,text},...r.news].slice(0,20);
  const seat=Object.values(s.cities).find(c=>c.owner===s.player);
  if(seat)report(s,events,kind,seat.key,text,urgent);
}
function roads(world,s,side){
  const out=[];
  for(const c of Object.values(s.cities))if(c.owner===side&&!s.sieges[c.key]){
    for(const dest of cityByKey(world,c.key).links){
      const b=s.cities[dest];
      if(side!==b.owner&&!s.sieges[dest])out.push({from:c.key,to:dest,seller:side,buyer:b.owner});
    }
  }
  return out;
}
function engaged(s,a,b){
  return s.armies.some(x=>military.has(x.stance)&&
    (x.faction===a&&s.cities[x.targetCity].owner===b||x.faction===b&&s.cities[x.targetCity].owner===a));
}
function free(s,k){
  const f=s.factions[k];
  if(k===s.player)return councilBalance(s,s.council.policy,s.turn)??{coins:0,grain:0};
  return {grain:Math.max(0,f.grain-105),coins:Math.max(0,f.treasury-55)};
}
function charge(s,k,grain,coins){
  const a=free(s,k);
  if(a.grain<grain||a.coins<coins)return false;
  function debit(draft){const f=draft.factions[k];f.treasury-=coins;f.grain-=grain;}
  if(k===s.player)fundCouncilWork(s,"commerce",debit);else debit(s);
  return true;
}
function archive(s,record){
  const r=s.council.realm;
  r.history=[{...record,closed:s.turn},...r.history].slice(0,36);
}
function certificate(s,line){
  const r=s.council.realm;
  const old=r.history.find(h=>h.type==="market"&&h.seller===line.seller&&h.buyer===line.buyer&&s.turn-h.closed<9);
  return !old&&!r.cargo.some(h=>h.from===line.from||h.to===line.to);
}

export function ship(s,line,size,price,events,kind="market"){
  const {seller,buyer,from,to}=line,r=s.council.realm;
  if(!Number.isSafeInteger(size)||size<=0||size>45||!Number.isSafeInteger(price)||price<2||price>16||
    !s.cities[from]||!s.cities[to]||!["market","support"].includes(kind))return false;
  if(s.cities[from].owner!==seller||s.cities[to].owner!==buyer||seller===buyer||engaged(s,seller,buyer)
    ||s.sieges[from]||s.sieges[to]||free(s,seller).grain<size||free(s,buyer).coins<price||r.cargo.length>=12)return false;
  if(!charge(s,seller,size,0)||!charge(s,buyer,0,price))throw Error("商队付款条件改变");
  const trip={type:kind,id:"c"+(r.serial++),seller,buyer,from,to,size,price,sent:s.turn,due:s.turn+3};
  r.cargo.push(trip);
  if(seller===s.player||buyer===s.player){
    message(s,events,"freight",name(s,seller)+"启运 "+size+" 石，付款 "+price+" 钱由商行暂存。");
  }
  return true;
}
function settleCargo(world,s,events){
  const r=s.council.realm;
  const remaining=[];
  for(const trip of r.cargo){
    if(s.turn<trip.due){remaining.push(trip);continue;}
    const {from,to,seller,buyer,price,size}=trip;
    let blocked=s.cities[from].owner!==seller||s.cities[to].owner!==buyer||s.sieges[from]||s.sieges[to]||engaged(s,seller,buyer);
    const involves=[seller,buyer].includes(s.player);
    if(blocked&&!trip.rerouted&&(!involves||r.orders.divert)){
      const alternate=roads(world,s,seller).find(x=>x.buyer===buyer&&(x.from!==from||x.to!==to));
      if(alternate&&!engaged(s,seller,buyer)){
        Object.assign(trip,alternate,{rerouted:true,due:s.turn+2});
        remaining.push(trip);
        if(involves)message(s,events,"reroute","原商道受阻，改由"+cityNameV2(world,trip.from)+"转运，延后两旬。");
        continue;
      }
    }
    if(blocked){
      s.factions[seller].grain+=size;s.factions[buyer].treasury+=price;
    }else{
      s.factions[buyer].grain+=size;s.factions[seller].treasury+=Math.max(0,price-2);
      remember(s,buyer,seller,6,"依约到仓");remember(s,seller,buyer,4,"如数结款");
      if(involves&&trip.type==="support"){
        const n=r.nations[seller];n.prestige=clamp(n.prestige+3,0,100);
      }
    }
    archive(s,{...trip,result:blocked?"退回":"履约"});
    if(involves)message(s,events,"delivered",name(s,seller)+"交"+name(s,buyer)+" "+size+" 石，"+
      (blocked?"道路阻断，钱粮原路退回。":"已入仓，卖方实收 "+Math.max(0,price-2)+" 钱。"),Boolean(blocked));
  }
  r.cargo=remaining;
}
function markets(world,s,events,sides){
  const r=s.council.realm,used=new Set();
  const offers=[];
  for(const side of sides){
    const store=Math.floor(free(s,side).grain);
    if(store<100)continue;
    for(const line of roads(world,s,side)){
      const {seller,buyer}=line;
      if((side===s.player||buyer===s.player)&&(!r.orders.trade||s.council.mode==="direct"))continue;
      const difference=s.factions[seller].grain-s.factions[buyer].grain;
      const ties=trust(s,seller,buyer)+trust(s,buyer,seller);
      if(difference<60||ties< -30||engaged(s,seller,buyer)||!certificate(s,line))continue;
      const price=difference>200?16:12;
      if(free(s,buyer).coins<price)continue;
      offers.push({line,price,rank:difference+ties*2+(activeTreaty(s,seller,buyer)?150:0)});
    }
  }
  for(const {line,price} of offers.sort((a,b)=>b.rank-a.rank||a.line.from.localeCompare(b.line.from))){
    if(used.has(line.seller)||used.has(line.buyer))continue;
    if(ship(s,line,30,price,events)){
      used.add(line.seller);used.add(line.buyer);
      const other=line.seller===s.player?line.buyer:line.seller;
      if(used.has(s.player)&&[line.seller,line.buyer].includes(s.player)){
        const deals=s.council.compacts??=[];
        if(!deals.some(t=>t.other===other&&t.type==="trade"&&t.until>s.turn))deals.push({other,type:"trade",until:s.turn+18});
      }
    }
  }
}
function capability(s,side,target){
  const c=s.cities[target],f=s.factions[side];
  return Boolean(c&&c.owner===side&&!s.sieges[target]&&c.troops>=1200&&f.treasury>=40&&f.grain>=85
    &&(f.fatigue||0)<48&&c.publicOrder>48&&Object.values(s.officers).some(o=>o.faction===side&&o.city===target&&!o.capturedBy&&!o.armyId&&!o.transferringTo));
}
function establish(s,events,roles,enemy){
  const r=s.council.realm,sides=roles.map(x=>x.side);
  const deal={type:"league",id:"l"+(r.serial++),sides,roles,enemy,start:s.turn,until:s.turn+18};
  const [a,b]=sides;
  for(const role of roles)preparePledge(s,role,enemy);
  r.leagues.push(deal);
  s.treaties.push({sides:[...sides],kind:"alliance",expires:deal.until});
  for(const side of sides)(s.council.coalitions??={})[side]={enemy,until:deal.until};
  const summary=roles.map(x=>name(s,x.side)+(x.task==="lead"?"主攻":x.task==="grain"?"出粮":"列兵牵制")).join("，");
  message(s,events,"league",summary+"，约定共拒"+name(s,enemy)+"，期限十八旬。");
  remember(s,a,b,5,"签订协防条款");remember(s,b,a,5,"签订协防条款");
  return deal;
}
function negotiate(world,s,events,sides){
  const r=s.council.realm;
  const candidates=[];
  const available=sides.filter(k=>k!==s.player&&!r.leagues.some(x=>x.sides.includes(k))&&
    !s.treaties.some(t=>t.sides.includes(k)&&t.kind==="alliance"&&t.expires>s.turn));
  const size=k=>Object.values(s.cities).filter(c=>c.owner===k).length;
  for(const k of available){
    const plan=s.council.plans[k];
    if(!plan||plan.standDown||!capability(s,k,plan.base)||plan.kind==="recover"||plan.kind==="relieve")continue;
    const enemy=s.cities[plan.target]?.owner;
    if(!isHostileV2(s,k,enemy)||activeTreaty(s,k,enemy)||size(enemy)<size(k)&&trust(s,k,enemy)>-22)continue;
    for(const ally of available){
      if(k===ally||ally===enemy||activeTreaty(s,k,ally)||!isHostileV2(s,ally,enemy)||engaged(s,k,ally))continue;
      if(Math.min(trust(s,k,ally),trust(s,ally,k))< -12)continue;
      const prev=r.history.find(x=>x.type==="league"&&x.enemy===enemy&&x.sides.includes(k)&&x.sides.includes(ally));
      if(prev&&s.turn-prev.closed<(prev.result==="履约"?9:36))continue;
      const frontier=roads(world,s,ally).find(x=>x.buyer===enemy&&capability(s,ally,x.from));
      const source=roads(world,s,ally).find(x=>x.buyer===k&&free(s,ally).grain>=45&&free(s,k).coins>=12);
      if(!frontier&&!source)continue;
      const score=trust(s,ally,k)+trust(s,k,ally)+size(enemy)*6-size(ally)*2+(frontier?14:0);
      if(score>=12)candidates.push({k,ally,enemy,frontier,source,score,base:plan.base});
    }
  }
  for(const x of candidates.sort((a,b)=>b.score-a.score||a.k.localeCompare(b.k))){
    const {k,ally,enemy,frontier,source,base}=x;
    if(r.leagues.some(q=>q.sides.includes(k)||q.sides.includes(ally)))continue;
    if(!frontier&&!ship(s,source,45,12,events,"support"))continue;
    const pact=establish(s,events,[{side:k,task:"lead",base},{side:ally,task:frontier?"cover":"grain",base:frontier?.from||source.from}],enemy);
    if(!frontier)pact.trip=r.cargo.at(-1).id;
  }
}
function fulfill(world,s,events){
  const r=s.council.realm;
  r.leagues=r.leagues.filter(deal=>{
    const {sides,enemy,roles,until}=deal;
    for(const role of roles){
      const k=role.side;
      if(role.done)continue;
      if(role.task==="grain")role.done=r.history.some(t=>t.id===deal.trip&&t.result==="履约");
      else role.done=militaryProof(world,s,deal,role);
      if(role.done)role.deliveredAt=s.turn;
      if(!role.done&&role.task==="lead"&&sides.includes(s.player)){
        const plan=s.council.plans?.[k];
        const base=s.cities[plan?.base];
        const stage=base?.owner===k&&s.armies.some(a=>a.faction===k&&a.targetCity===base.key&&a.stance==="reinforce");
        role.dispatch=stage&&plan.kind!=="relieve"
          ?(plan.kind==="recover"?"失地整军，调预备队至":"预备队正开赴")+cityNameV2(world,base.key)
          :({relieve:"本土告急，先行回援",recover:"损兵缺粮，休整中",muster:"正在集结",march:"等待出兵条件",balance:"正在权衡多线",trade:"未找到进路"})[plan?.kind]||"尚待军府回报";
      }
    }
    const dissolved=!alive(s,enemy)||sides.some(k=>!alive(s,k));
    if(!dissolved&&s.turn<until&&activeTreaty(s,...sides))return true;
    const broken=!dissolved&&s.turn<until;
    const result=dissolved?"局势变化":broken?"毁约":roles.every(x=>x.done)?"履约":roles.some(x=>x.done)?"部分履行":"未履约";
    for(const role of roles){
      const partner=sides.find(k=>k!==role.side);
      remember(s,partner,role.side,dissolved?0:role.done?12:-16,result);
      if(s.council.coalitions?.[role.side]?.until===until)delete s.council.coalitions[role.side];
    }
    const seller=roles.find(o=>o.task==="grain"&&o.done&&o.side===s.player);
    const debtor=roles.find(o=>o.task==="lead"&&!o.done);
    let detail="";
    if(seller&&debtor&&deal.indemnity&&!dissolved&&!broken){
      const paid=Math.min(deal.indemnity,Math.floor(free(s,debtor.side).coins));
      s.factions[debtor.side].treasury-=paid;
      s.factions[seller.side].treasury+=paid;
      deal.paid=paid;
      detail="未能出兵，"+name(s,debtor.side)+"赔付 "+paid+" 钱。";
    }
    archive(s,{...deal,result});
    message(s,events,"league-end",sides.map(k=>name(s,k)).join("、")+"共御"+name(s,enemy)+" · "+result+"。"+detail);
    return false;
  });
}
export function proposals(world,s){
  const p=s.player,r=s.council.realm;
  if(!r||r.leagues.some(t=>t.sides.includes(p))||s.council.mode==="direct")return [];
  const possible=[],estimates=new Map();
  for(const line of roads(world,s,p)){
    const k=line.buyer;
    if(engaged(s,p,k)||activeTreaty(s,p,k)||trust(s,k,p)<-15||r.leagues.some(t=>t.sides.includes(k)))continue;
    if(free(s,k).coins<12)continue;
    if(!estimates.has(k)){
      const towns=Object.values(s.cities).filter(c=>c.owner===k);
      const busy=threatsTo(s,towns).length||towns.some(c=>c.unrest>=30||c.publicOrder<50)||
        s.armies.some(a=>a.faction===k&&a.supplyCut);
      const bids=new Map();
      for(const edge of roads(world,s,k)){
        const enemy=edge.buyer,base=s.cities[edge.from];
        if(enemy===p||!isHostileV2(s,p,enemy)||!isHostileV2(s,k,enemy)||!capability(s,k,base.key))continue;
        const help=gatherBehindLine(world,s,k,towns,base);
        const strength=intelligence(s,k,s.cities[edge.to]).number;
        const score=base.troops-800+(help?.troops||0)*.85-strength*1.15+Math.min(1300,(towns.length-1)*175)
          -(busy?2600:0)-(s.factions[k].fatigue||0)*34;
        const estimate=busy?"本土告急，回援优先":score< -550?"兵力吃紧，宜选牵制":score<600?"需合兵，出征有风险":"兵源充足，可筹备出兵";
        const prior=bids.get(enemy);
        if(!prior)bids.set(enemy,{enemy,base:base.key,score,estimate});
        else if(score>prior.score)Object.assign(prior,{score,estimate});
      }
      estimates.set(k,[...bids.values()]);
    }
    for(const bid of estimates.get(k))possible.push({...line,...bid,id:[line.from,line.to,bid.base,bid.enemy].join("/")});
  }
  return possible.sort((a,b)=>b.score-a.score);
}
export function ratify(world,s,id,smaller=false){
  const n=structuredClone(s),x=proposals(world,n).find(t=>t.id===id);
  const amount=smaller?24:45;
  if(!x||s.outcome!=="ongoing")throw Error("使团已离开，请重新核对边境。");
  if(smaller&&trust(n,x.buyer,n.player)<0)throw Error("对方拒绝减量，须先修好。");
  if(!ship(n,x,amount,smaller?6:12,null,"support"))throw Error("请核对国库留存、月粮余量与商路。");
  const deal=establish(n,null,[{side:n.player,task:"grain",base:x.from},{side:x.buyer,task:smaller?"cover":"lead",base:x.base}],x.enemy);
  deal.trip=n.council.realm.cargo.at(-1).id;
  if(!smaller)deal.indemnity=12;
  return n;
}

// A sealed delivery is the only point at which aid can be called back.
// Counter-offers are priced from public obligations and the recipient's own assessment.
export function terms(s,pact){
  const p=s.player,r=s.council.realm;
  if(!pact||pact.until<=s.turn||!activeTreaty(s,...pact.sides))return null;
  const cart=r.cargo.find(t=>t.id===pact.trip);
  if(cart?.seller===p){
    return {kind:"repudiate",cost:0,back:cart.size-6,partner:cart.buyer,
      label:"撤回在途军粮",note:"国粮收回 "+(cart.size-6)+" 石，途中损耗 6 石。退还对方全款，盟约解除。对方信任 −55，民心 −8。"};
  }
  if(pact.enemy!==p)return null;
  const role=pact.roles.find(x=>!x.done&&x.task==="cover")||pact.roles.find(x=>!x.done&&x.task==="lead");
  if(!role)return null;
  const partner=role.side,ally=pact.sides.find(k=>k!==partner);
  const f=s.factions[partner];
  const leverage=trust(s,partner,p)-trust(s,partner,ally)+(f.fatigue||0)+(f.grain<100?20:0);
  const cost=clamp(58+Math.round((trust(s,partner,ally)-trust(s,partner,p))*.6),36,108);
  const refusal=engaged(s,p,partner)||activeTreaty(s,p,partner)||leverage<5;
  return {kind:"separate",partner,cost,refusal,label:"议和拆盟 · "+cost+" 钱",
    note:name(s,partner)+(refusal?"不肯退出。可先修好，或等其粮尽兵疲。":"愿收 "+cost+" 钱退盟，与我停战 12 旬。原盟友将记恨双方，已交付的军资不退。")};
}
export function intervene(s,order){
  const p=s.player,r=s.council.realm;
  const deal=r.leagues.find(x=>x.id===order.key);
  const proposal=terms(s,deal);
  if(!proposal||proposal.kind!==order.kind||proposal.refusal||proposal.cost>s.factions[p].treasury)throw Error("使团拒绝，或价款不足。");
  const {cost,partner,back}=proposal;
  const leaving=back?p:partner;
  const other=deal.sides.find(k=>k!==leaving);
  const cart=r.cargo.find(t=>t.id===deal.trip);
  if(cart){
    r.cargo=r.cargo.filter(t=>t!==cart);
    s.factions[cart.seller].grain+=back??cart.size;
    s.factions[cart.buyer].treasury+=cart.price;
    archive(s,{...cart,result:back?"召回":"退回"});
  }
  r.leagues=r.leagues.filter(x=>x!==deal);
  s.treaties=s.treaties.filter(t=>!(t.kind==="alliance"&&t.expires===deal.until&&deal.sides.every(k=>t.sides.includes(k))));
  for(const k of deal.sides)if(s.council.coalitions?.[k]?.until===deal.until)delete s.council.coalitions[k];
  remember(s,other,leaving,-55,"违背共御之约");
  if(back){
    s.factions[p].morale=Math.max(0,s.factions[p].morale-8);
  }else{
    s.factions[p].treasury-=cost;s.factions[partner].treasury+=cost;
    s.treaties.push({sides:[p,partner],kind:"truce",expires:s.turn+12});
    remember(s,other,p,-18,"以金拆盟");
    remember(s,partner,p,8,"另议停战");
  }
  const result=back?"毁约":"离间";
  archive(s,{...deal,result,leaving});
  message(s,null,"league-end",name(s,leaving)+"退出共御之约，"+name(s,other)+"对其信任 −55。"+(back?"国粮收回 "+back+" 石。":"停战十二旬，国库支出 "+cost+" 钱。"));
}

// A public delivery exposes the alliance. An interested court can buy out
// the sponsor, but cannot undo a shipment or reimburse itself with new grain.
function counterTerms(s,l){
  const r=s.council.realm,p=s.player;
  if(!l?.sides.includes(p)||!l.roles.some(v=>v.side===p&&v.task==="grain"&&v.done)||
    !l.roles.some(v=>v.task==="lead"&&!v.done)||!activeTreaty(s,...l.sides)||
    !r.history.some(t=>t.id===l.trip&&t.result==="履约")||l.until<=s.turn)return;
  const k=l.enemy,ally=l.sides.find(v=>v!==p),f=s.factions[k];
  if(engaged(s,k,p)||activeTreaty(s,k,p)||!alive(s,k)||!alive(s,ally)||!alive(s,p))return;
  const cost=clamp(25+Math.floor((f.fatigue||0)/3)-Math.floor(trust(s,k,p)/5),18,52);
  if(free(s,k).coins<cost||f.grain<85)return;
  return {cost,k,ally};
}
export function activeBid(s,l){
  if(!l?.bid||l.bid.refused||l.bid.until<=s.turn)return;
  const x=counterTerms(s,l);
  if(x&&free(s,x.k).coins>=l.bid.cost)return {...x,cost:l.bid.cost,until:l.bid.until};
}
function contest(world,s,events){
  for(const l of s.council.realm.leagues){
    if(l.bid)continue;
    const x=counterTerms(s,l);
    if(!x||!roads(world,s,x.k).some(v=>v.buyer===x.ally))continue;
    l.bid={cost:x.cost,until:Math.min(l.until,s.turn+3)};
    message(s,events,"counter",name(s,x.k)+"愿付 "+x.cost+" 钱换取退盟并停战十二旬，限第 "+l.bid.until+" 旬前答复。");
  }
}
export function answerBid(s,id,accept){
  const r=s.council.realm,p=s.player,l=r.leagues.find(t=>t.id===id);
  const x=activeBid(s,l);
  if(!x)throw Error("使团已离开，或前线形势已变。");
  const {k,ally,cost}=x;
  if(!accept){
    l.bid.refused=true;
    remember(s,ally,p,4,"拒绝另议停战");
    message(s,null,"counter","拒绝"+name(s,k)+"的条件，继续与"+name(s,ally)+"共御。");
    return;
  }
  if(!charge(s,k,0,cost))throw Error("对方无力付款。");
  s.factions[p].treasury+=cost;
  s.treaties=s.treaties.filter(t=>!(t.kind==="alliance"&&t.expires===l.until&&l.sides.every(a=>t.sides.includes(a))));
  s.treaties.push({sides:[p,k],kind:"truce",expires:s.turn+12});
  r.leagues=r.leagues.filter(t=>t!==l);
  for(const side of l.sides)if(s.council.coalitions?.[side]?.until===l.until)delete s.council.coalitions[side];
  remember(s,ally,p,-55,"受金退盟");remember(s,ally,k,-18,"出金破盟");remember(s,k,p,6,"议和");
  archive(s,{...l,result:"受金退盟",leaving:p});
  message(s,null,"league-end","收 "+name(s,k)+" "+cost+" 钱，停战十二旬。"+name(s,ally)+"对我信任 −55，已交粮不退。");
}

export function diplomacyTick(world,s,events,ai){
  const r=s.council.realm;
  settleCargo(world,s,events);
  fulfill(world,s,events);
  if(!ai||s.turn%3)return;
  const sides=[...new Set(Object.values(s.cities).map(c=>c.owner))].sort();
  contest(world,s,events);
  if(s.turn%9===3)negotiate(world,s,events,sides);
  markets(world,s,events,sides);
}
