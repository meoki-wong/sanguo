import {returnOfficerHome,hashStr} from "./constants.js";
import {stripOffices,constituency} from "./house.js";
import {remember,trust} from "./strategy.js";
import {message} from "./league.js";

const home=(s,k)=>Object.values(s.cities).find(c=>c.owner===k);
const fit=(s,o,k)=>o?.faction===k&&!o.capturedBy&&!o.armyId&&!o.retired&&!o.transferringTo&&s.cities[o.city]?.owner===k;
export function councilSupport(s,claimant){
  const k=claimant.faction,r=s.council.realm.nations[k];
  const {peers,posts}=constituency(s,claimant);
  const army=posts.some(p=>["都督","太守","州牧","守将"].includes(p));
  const backers=Object.values(s.officers).filter(o=>o!==claimant&&o.key!==r.ruler&&fit(s,o,k)&&o.loyalty<78&&
    (peers.includes(o)||o.mentor===claimant.key||o.city===claimant.city||o.grievance==="功高未获推举"));
  const c=s.cities[claimant.city];
  return {army,backers,canRebel:army&&backers.length>0&&c?.troops>=800&&s.officers[r.ruler]?.city!==c.key&&!s.sieges[c.key]};
}

export function transferCrown(s,a,key){
  const rule=s.council.rule,d=s.council.dynasty;
  const old=s.officers[a.ruler],o=s.officers[key];
  const age=Math.max(16,s.year+Math.floor(s.turn/36)-(o?.born??o?.birthEstimate??s.year-32));
  a.house=[{name:old?.name||a.founder,end:s.turn,term:a.since},...a.house].slice(0,12);
  const rival=Object.values(s.officers).filter(v=>fit(s,v,s.player)&&![key,a.ruler,a.guardian].includes(v.key)&&v.loyalty<75&&
      (v.merit||0)>(o?.merit||0)+(a.patronage||0)).sort((x,y)=>y.merit-x.merit)[0];
  a.since=s.turn;a.generation=rule.generation;a.ruler=key;a.heir=null;a.regent=null;
  if(a.guardian===key)delete a.guardian;
  delete a.dispute;delete a.patronage;delete a.regencyEnd;
  d.age=a.age=age;d.health=a.health=90;d.generation=a.generation;
  if(rival)a.dispute={claimant:rival.key,deadline:s.turn+9};
}
export function captureCrown(s,o,victor,chance,events){
  const realm=s.council?.realm,k=o.faction;
  const a=realm?.nations[k];
  if(!a||a.ruler!==o.key||o.capturedBy||o.retired||!home(s,k)||victor===k||!s.factions[victor])return false;
  const roll=Math.abs(hashStr([realm.seed,s.turn,o.key,victor,"royal"].join("|")))%1000;
  if(roll>=chance*1000)return false;
  stripOffices(s,o.key,k);
  o.armyId=null;o.transferringTo=null;o.city=null;o.capturedBy=victor;
  const officer=Object.values(s.officers).filter(v=>fit(s,v,k)).sort((v,b)=>b.loyalty-v.loyalty||b.governance-v.governance);
  const deputy=officer.find(v=>v.key===a.guardian)||officer.find(v=>v.key===a.heir)||officer[0];
  a.regent=deputy?.key??null;
  const amount=trust(s,victor,k)<-20?84:60;
  a.captive={officer:o.key,at:s.turn,by:victor,amount};
  message(s,events,"royal-capture",o.name+"兵败被"+s.factions[victor].name+"所执。"+(deputy?.name||"中书")+"暂摄国政，索赎金 "+amount+" 钱。",[k,victor].includes(s.player));
  return true;
}
function release(s,k,events,price){
  const a=s.council.realm.nations[k],x=a.captive,o=s.officers[x.officer];
  if(price){
    if(s.factions[k].treasury<price)throw Error("赎金不足。");
    s.factions[k].treasury-=price;s.factions[x.by].treasury+=price;
    remember(s,k,x.by,5,"依约归还国主");
  }
  delete a.captive;
  if(!o)return;
  o.capturedBy=null;
  const incumbent=o.key===a.ruler&&home(s,k);
  if(incumbent){
    returnOfficerHome(s,o.key);
    if(a.health>20&&!(a.regencyEnd>s.turn))a.regent=null;
  }else{o.retired=true;o.city=null;}
  message(s,events,"royal-release",o.name+(incumbent?"归国":"退出继位之争")+(price?"，实付 "+price+" 钱。":"，未付赎金。"),k===s.player);
}
export function ransomOrder(s,order){
  const k=order.key,a=s.council.realm.nations[k],x=a?.captive;
  if(!x||![x.by,k].includes(s.player)||s.turn<=x.at)throw Error("使者未到或人质已归。");
  if(order.kind==="ransom"&&k===s.player)release(s,k,null,x.amount);
  else if(order.kind==="pardon"&&x.by===s.player){
    remember(s,k,s.player,24,"无偿释还国主");
    release(s,k,null,0);
  }else throw Error("无权处置。");
}
export function settleHostages(s,events){
  for(const [k,a] of Object.entries(s.council.realm.nations)){
    const x=a.captive;
    if(!x)continue;
    const elapsed=s.turn-x.at;
    if(x.officer!==a.ruler||!home(s,k)||!home(s,x.by))release(s,k,events,0);
    else if(k!==s.player&&elapsed>=3&&s.factions[k].treasury>=x.amount+32)release(s,k,events,x.amount);
    else if(elapsed>=18)release(s,k,events,0);
  }
}
