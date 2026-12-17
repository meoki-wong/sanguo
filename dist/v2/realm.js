import {cityByKey,cityNameV2,clamp,hashStr} from "./constants.js";
import {enact,reviewMandate,validMandate} from "./mandates.js";
import {authorize,reviewProjects,validProjects} from "./affairs.js";
import {councilSupport,settleHostages,ransomOrder,transferCrown} from "./crown.js";
import {installRegime} from "./dynasty.js";
import {stripOffices} from "./house.js";
import {sampleFrontiers} from "./recon.js";
import {message,diplomacyTick,intervene,answerBid} from "./league.js";
import {enableCouncil,councilBalance,fundCouncilWork,secede} from "./national-council.js";

export const edicts={trade:"商臣可议价互市",divert:"商道受阻自动改道",talent:"参与各国礼聘",guard:"优先护佑新郡"};
const lot=(s,k)=>Math.abs(hashStr(s.council.realm.seed+"|"+k));
const fit=(s,o,k)=>o&&o.faction===k&&!o.retired&&!o.capturedBy&&!o.armyId&&!o.transferringTo&&s.cities[o.city]?.owner===k;
const year=s=>s.year+Math.floor(s.turn/36);
const ageAt=(s,o)=>o?.born!=null?Math.max(16,year(s)-o.born):o?.birthEstimate!=null?year(s)-o.birthEstimate:34;
const leaderKey=(s,k)=>s.council.realm.nations[k]?.ruler;
const title=(s,n)=>s.officers[n.ruler]?.name||n.founder;
const alive=s=>[...new Set(Object.values(s.cities).map(c=>c.owner))].sort();

function people(s){
  const r=s.council.realm;
  for(const o of Object.values(s.officers)){
    if(o.born==null&&o.birthEstimate==null)o.birthEstimate=year(s)-(o.name===s.factions[o.faction]?.name?34:20)-lot(s,o.key)%25;
  }
  for(const k of alive(s)){
    if(r.nations[k])continue;
    const f=s.factions[k],roster=Object.values(s.officers).filter(o=>fit(s,o,k));
    const sovereign=k===s.player?s.council.rule.ruler:null;
    const king=sovereign||roster.find(o=>o.name===f.name)?.key||null;
    const age=king?ageAt(s,s.officers[king]):34+lot(s,k)%24;
    r.nations[k]={founder:f.name,ruler:king,age,health:92,prestige:55,heir:null,
      generation:k===s.player?s.council.rule.generation:1,reports:{},court:[],interim:false,house:[],since:s.turn};
    if(k===s.player){
      s.council.rule.ruler=king;
      const d=s.council.dynasty;
      d.age=age;d.health=Math.min(100,d.health);
    }
  }
}
export function openRealm(world,state,mode="sovereign",aim="balance",seed=0){
  if(state.council?.realm)return state;
  if(!Number.isSafeInteger(seed)||seed<0)throw Error("无效的战局编号。");
  const s=state.council?.dynasty?structuredClone(state):installRegime(world,state.council?state:enableCouncil(structuredClone(state)),mode,aim);
  s.council.realm={version:1,seed,serial:1,start:s.turn,nations:{},cargo:[],leagues:[],history:[],news:[],
    orders:{trade:["commerce","remote"].includes(s.council.dynasty.aim),divert:true,talent:s.council.dynasty.aim==="scholars",guard:true},
    bids:[],balances:[],logs:[],aftermath:{},decisions:[],births:0};
  people(s);sampleFrontiers(world,s);
  return s;
}
export function beginRealm(world,s){
  if(!s.council?.realm)return;
  people(s);
  sampleFrontiers(world,s);
}
export function resolveOrder(world,state,order){
  const n=structuredClone(state),r=n.council.realm,p=n.player,a=r?.nations[p];
  if(!a||n.outcome!=="ongoing"||order.turn!==n.turn||order.serial!==r.serial)throw Error("诏令已过期，请重新核对。");
  if(order.kind==="edict"&&Object.hasOwn(edicts,order.key)){
    r.orders[order.key]=!r.orders[order.key];
    message(n,null,"edict",edicts[order.key]+(r.orders[order.key]?" · 已授权":" · 已收回"));
  }else if(order.kind==="mandate"){
    enact(n,order.key);
  }else if(["project","reinforce","withdraw"].includes(order.kind)){
    authorize(world,n,order);
  }else if(order.kind==="accept-bid"||order.kind==="decline-bid"){
    answerBid(n,order.key,order.kind==="accept-bid");
  }else if(order.kind==="repudiate"||order.kind==="separate"){
    intervene(n,order);
  }else if(order.kind==="graduate"&&r.prologue&&!r.prologue.done&&n.turn>=9){
    r.prologue.done=true;
    message(n,null,"season","荆襄首季结卷，已续写本局。");
  }else if(order.kind==="ransom"||order.kind==="pardon"){
    ransomOrder(n,order);
  }else if(order.kind==="appease"){
    const crisis=a.dispute,claimant=n.officers[crisis?.claimant];
    if(!crisis||!fit(n,claimant,p)||n.factions[p].treasury<36)throw Error("朝议已变，或国库不足 36 钱。");
    n.factions[p].treasury-=36;claimant.loyalty=clamp(claimant.loyalty+14,0,100);
    claimant.followers=(claimant.followers||0)+2;
    a.guardian=claimant.key;delete a.dispute;
    message(n,null,"court-pact",claimant.name+"受托辅政，支持新君，门望上升。");
  }else if(order.kind==="guardian"){
    const o=n.officers[order.key];
    if(!fit(n,o,p)||o.key===a.ruler||o.loyalty<60)throw Error("辅政人须在境内且忠诚至少 60。");
    if(a.guardian===o.key)throw Error("此人已在辅政。");
    if(a.appointed!=null&&n.turn-a.appointed<9)throw Error("任命辅臣每季一次。");
    a.appointed=n.turn;
    a.guardian=o.key;
    o.followers=(o.followers||0)+1;
    message(n,null,"guardian",o.name+"奉命辅政，门望增加。");
  }else if(order.kind==="school"){
    const o=n.officers[n.council.rule.heir];
    if(!fit(n,o,p)||a.taught!=null&&n.turn-a.taught<9||n.factions[p].treasury<20)throw Error("须册立在朝储君，每季可监国一次，费 20 钱。");
    n.factions[p].treasury-=20;
    a.taught=n.turn;o.merit=(o.merit||0)+8;o.governance=Math.min(99,o.governance+1);
    a.patronage=Math.min(30,(a.patronage||0)+6);
    message(n,null,"guardian",o.name+"代阅奏议，政务与威望提高。");
  }else if(order.kind==="relief"){
    const c=n.cities[order.key],f=n.factions[p];
    if(!c||c.owner!==p||n.sieges[c.key]||f.grain<30||c.reliefUntil>=n.turn||n.turn-(c.lastAid??-3)<3)throw Error("开仓需 30 石，围城或本季已赈不可再拨。");
    const cut=Math.min(22,c.unrest||0),gain=Math.min(5,100-c.publicOrder);
    if(!cut&&!gain)throw Error("此地治安已满，暂无民怨。");
    c.lastAid=n.turn;
    f.grain-=30;c.reliefUntil=n.turn+8;c.unrest=Math.max(0,(c.unrest||0)-22);
    c.publicOrder=Math.min(100,c.publicOrder+5);
    const g=n.governors[c.region];
    if(g)g.influence=clamp((g.influence||0)+6,0,100);
    message(n,null,"relief",cityNameV2(world,c.key)+"开仓，民怨 −"+cut+"，治安 +"+gain+"。"+(g?"州牧权势增加 6。":""));
  }else if(order.kind==="recall"){
    const g=n.governors[order.key];
    if(!g||g.auditUntil>=n.turn||n.factions[p].treasury<24)throw Error("分权需 24 钱，每季一次。");
    n.factions[p].treasury-=24;g.influence=Math.max(0,(g.influence||0)-24);
    g.charter="civil";g.directive="develop";g.auditUntil=n.turn+8;
    const o=n.officers[g.officer];if(o)o.loyalty=Math.max(0,o.loyalty-7);
    message(n,null,"audit",order.key+"改由中枢掌兵，州牧权势 −24、忠诚 −7。");
  }else throw Error("无法执行本诏令。");
  r.serial++;
  return n;
}

function holdCourt(world,s,k,events){
  const r=s.council.realm,a=r.nations[k],f=s.factions[k],own=k===s.player;
  const rule=s.council.rule,d=s.council.dynasty;
  const ruler=s.officers[own?rule.ruler:a.ruler];
  const candidates=Object.values(s.officers).filter(o=>fit(s,o,k)&&o!==ruler);
  const score=o=>o.loyalty+(o.merit||0)*.35+o.governance*.3+o.command*.2+
    (o.name[0]===title(s,a)[0]?22:0)+(o.royal?30:0)+(o.mentor===a.ruler?10:0);
  candidates.sort((x,y)=>score(y)-score(x)||x.key.localeCompare(y.key));
  if(own){
    if(rule.generation!==a.generation||rule.ruler!==a.ruler){
      transferCrown(s,a,rule.ruler);
      if(a.dispute)message(s,events,"succession",s.officers[a.dispute.claimant].name+"不服继位，九旬内请议辅政或安抚至忠诚 75。",true);
    }
    a.heir=rule.heir;a.age=d.age;a.health=d.health;a.prestige=d.legitimacy;
  }else{
    if(!fit(s,s.officers[a.heir],k)||a.heir===a.ruler)a.heir=candidates.find(o=>o.loyalty>=62)?.key??null;
    if(s.turn%36===0){
      a.age++;
      a.health=Math.max(0,a.health-(a.age>=60?9:a.age>=48?4:1)-(f.fatigue>=48?4:0));
    }
  }
  if(own&&a.dispute){
    const o=s.officers[a.dispute.claimant];
    if(!fit(s,o,k)||o.loyalty>=75)delete a.dispute;
    else if(s.turn>=a.dispute.deadline){
      const seat=s.cities[o.city];
      if(councilSupport(s,o).canRebel){
        seat.governor=o.key;secede(world,s,o.city,events,"minister");
      }else{
        d.legitimacy=Math.max(0,d.legitimacy-12);o.loyalty=Math.max(0,o.loyalty-12);
        message(s,events,"court-crisis",o.name+"质疑传位名分，正统下降 12。",true);
      }
      delete a.dispute;
    }
  }
  const incapacity=Boolean(ruler&&(ruler.capturedBy||ruler.retired||ruler.faction!==k))||a.health<=20;
  const guardian=candidates.find(o=>o.key===a.guardian)||candidates.find(o=>o.key!==a.heir)||candidates[0];
  const active=incapacity||a.regencyEnd>s.turn;
  if(active&&!a.regent&&guardian)message(s,events,"regency",f.name+"由"+guardian.name+"摄政，暂缓冒险远征。",own);
  a.regent=active?guardian?.key??null:null;
  if(!own&&(a.health<=0||a.age>=80||a.interim)){
    const next=candidates.find(o=>o.key===a.heir)||candidates[0];
    if(!next){a.interim=true;a.health=10;a.age=Math.min(a.age,80);return;}
    const old=title(s,a);
    a.house=[{name:old,end:s.turn,term:a.since},...a.house].slice(0,12);
    if(ruler&&fit(s,ruler,k)){stripOffices(s,ruler.key,k);ruler.retired=true;ruler.city=null;}
    a.ruler=next.key;a.generation++;a.age=ageAt(s,next);a.health=90;a.since=s.turn;
    a.heir=null;a.interim=false;a.regencyEnd=next.loyalty<65?s.turn+18:s.turn;
    a.regent=a.regencyEnd>s.turn?candidates.find(o=>o.key!==next.key)?.key??null:null;
    if(a.captive)settleHostages(s,events);
    a.objective=null;f.fatigue=clamp((f.fatigue||0)+8,0,100);
    message(s,events,"foreign-heir",f.name+"易主，"+next.name+"继"+old+"之位，旧约继续有效。");
  }
  if(own&&d.ward&&!d.ward.officer&&a.since===s.turn&&a.generation>1){
    a.regencyEnd=s.turn+Math.max(0,16-d.ward.age)*36;
  }
  if(s.turn%9===0){
    a.court=candidates.slice(0,4).map(o=>o.key);
    if(!own){
      const governor=candidates.filter(o=>o.city&&s.cities[o.city].governor===o.key).sort((a,b)=>a.loyalty-b.loyalty)[0];
      if(governor&&governor.loyalty<42&&s.cities[governor.city].publicOrder<52&&k!=="local-"+governor.city){
        if(f.treasury>=30){f.treasury-=30;governor.loyalty+=14;}
        else if(governor.ultimatum!=null&&s.turn-governor.ultimatum>=9)secede(world,s,governor.city,events,"minister");
        else governor.ultimatum=s.turn;
      }
    }
  }
}
function compete(world,s,events){
  const r=s.council.realm;
  if(s.turn%9!==0)return;
  for(const h of [...s.wanderingOfficers].sort((a,b)=>a.id.localeCompare(b.id))){
    const contact=[h.city,...cityByKey(world,h.city).links].map(k=>s.cities[k]).filter(c=>!s.sieges[c.key]);
    const bids=[];
    for(const side of new Set(contact.map(c=>c.owner))){
      const f=s.factions[side],me=side===s.player,town=contact.find(c=>c.owner===side);
      if(me&&(!r.orders.talent||s.council.mode==="direct"||!s.autoGovernance.autoPersonnel||councilBalance(s).civil<24||councilBalance(s).coins<24))continue;
      if(!me&&f.treasury<90||f.fatigue>=55||f.taxLevel==="high"&&h.governance>=80)continue;
      const priority=town.publicOrder+Math.min(20,Math.floor(f.treasury/30))+(town.key===h.city?15:0)+
        (town.buildings.academy||0)*4+(me&&s.council.dynasty.aim==="scholars"?12:0)+lot(s,h.id+side)%15;
      bids.push({side,priority,city:town.key});
    }
    if(!bids.length)continue;
    const {side,city}=bids.sort((a,b)=>b.priority-a.priority||a.side.localeCompare(b.side))[0];
    const cost=24;
    if(side===s.player)fundCouncilWork(s,"hire",d=>{d.factions[side].treasury-=cost;},{civil:true});
    else s.factions[side].treasury-=cost;
    const key="guest-"+h.id+"-"+s.turn;
    s.officers[key]={key,name:h.name,faction:side,city,traits:h.traits||[],title:"延揽",seal:h.name[0],
      command:h.command,might:h.might,governance:h.governance,intellect:Math.max(65,h.governance),merit:0,loyalty:80,
      wins:0,defenses:0,captures:0,armyId:null,transferringTo:null,capturedBy:null,injuredDekads:0};
    s.wanderingOfficers=s.wanderingOfficers.filter(o=>o.id!==h.id);
    r.bids=[{at:s.turn,name:h.name,side,city,offers:bids.length},...r.bids].slice(0,10);
    if(bids.some(x=>x.side===s.player))message(s,events,"hiring",h.name+"权衡乡里、治安与学宫，在 "+bids.length+" 份邀约中选择了"+s.factions[side].name+"。");
    break;
  }
}
function rebuild(world,s,before,events){
  const r=s.council.realm;
  for(const c of Object.values(s.cities)){
    const prev=before.cities[c.key].owner;
    if(prev!==c.owner){
      r.aftermath[c.key]={since:s.turn,owner:c.owner,paid:0};
      for(const t of r.leagues)if(t.enemy===prev)for(const role of t.roles){
        if(!role.done&&role.task==="lead"&&role.side===c.owner&&before.armies.some(a=>a.faction===c.owner&&a.targetCity===c.key&&!role.existing?.includes(a.id))){
          role.done=true;role.deliveredAt=s.turn;
          role.proof={kind:"capture",city:c.key,turn:s.turn,men:c.troops};
        }
      }
    }
    const g=r.aftermath[c.key];
    if(!g||s.turn%3||s.turn===g.since)continue;
    if(c.owner!==g.owner||c.owner===s.player||s.turn-g.since>36){delete r.aftermath[c.key];continue;}
    const f=s.factions[c.owner];
    if(!s.sieges[c.key]&&c.troops>=250&&f.treasury>=10&&f.grain>=15){
      f.treasury-=4;f.grain-=7;g.paid++;
      c.publicOrder=Math.min(100,c.publicOrder+5);c.devastation=Math.max(0,(c.devastation||0)-6);
      if(g.paid>=3)delete r.aftermath[c.key];
    }else{c.unrest=clamp((c.unrest||0)+6,0,100);c.morale=Math.max(10,c.morale-4);}
  }
}
export function finishRealm(world,s,before,events,ai){
  if(!s.council?.realm)return;
  const r=s.council.realm;
  people(s);
  rebuild(world,s,before,events);
  settleHostages(s,events);
  diplomacyTick(world,s,events,ai);
  reviewMandate(s,text=>message(s,events,"mandate",text));
  if(r.project)reviewProjects(world,s,events);
  if(s.turn%3===0){
    for(const k of alive(s))holdCourt(world,s,k,events);
    if(r.nations[s.player]?.captive?.officer&&r.nations[s.player].ruler!==r.nations[s.player].captive.officer)settleHostages(s,events);
    if(ai)compete(world,s,events);
    const f=s.factions[s.player];
    r.balances=[{turn:s.turn,grain:f.grain,cash:f.treasury},...r.balances].slice(0,12);
  }
}
export function validRealm(s){
  const r=s.council?.realm;
  if(r===undefined)return true;
  const num=n=>Number.isSafeInteger(n)&&n>=0;
  const array=(a,n)=>Array.isArray(a)&&a.length<=n;
  const faction=k=>Object.hasOwn(s.factions,k),city=k=>Object.hasOwn(s.cities,k);
  return !!(r&&s.council.dynasty&&r.version===1&&num(r.seed)&&num(r.start)&&r.start<=s.turn&&num(r.serial)&&
    r.orders&&Object.keys(edicts).every(k=>typeof r.orders[k]==="boolean")&&r.nations&&r.nations[s.player]&&
    Object.entries(r.nations).every(([k,v])=>faction(k)&&v&&num(v.generation)&&num(v.age)&&num(v.health)&&v.health<=100&&
      (!v.captive||faction(v.captive.by)&&v.captive.by!==k&&v.captive.officer===v.ruler&&s.officers[v.ruler]?.capturedBy===v.captive.by&&num(v.captive.at)&&v.captive.at<=s.turn&&[60,84].includes(v.captive.amount))&&
      v.reports&&Object.entries(v.reports).every(([id,z])=>city(id)&&z&&faction(z.owner)&&num(z.amount)&&num(z.at)&&z.at<=s.turn)&&array(v.house,12)&&array(v.court,4))&&
    array(r.cargo,12)&&new Set(r.cargo.map(t=>t?.id)).size===r.cargo.length&&r.cargo.every(t=>t&&city(t.from)&&city(t.to)&&
      faction(t.seller)&&faction(t.buyer)&&t.seller!==t.buyer&&num(t.size)&&num(t.price)&&t.size<=45&&t.price<=16&&num(t.due)&&t.due>s.turn&&t.due<=s.turn+3)&&
    (r.writs===undefined||array(r.writs,32)&&r.writs.every(v=>v&&num(v.turn)&&v.turn<=s.turn&&num(v.id)&&typeof v.verb==="string"&&v.verb.length<=120&&Number.isFinite(v.coins)&&Number.isFinite(v.grain)&&
      (v.delegated===undefined||typeof v.delegated==="boolean")))&&
    array(r.leagues,44)&&r.leagues.every(t=>t&&array(t.roles,2)&&t.roles.length===2&&array(t.sides,2)&&t.sides.length===2&&
      t.sides.every(faction)&&faction(t.enemy)&&num(t.until)&&(t.indemnity===undefined||t.indemnity===12)&&(!t.bid||num(t.bid.until)&&t.bid.until<=t.until&&num(t.bid.cost)&&t.bid.cost>=18&&t.bid.cost<=52)&&
      t.roles.every(o=>o&&t.sides.includes(o.side)&&city(o.base)&&["lead","cover","grain"].includes(o.task)&&
        (o.existing==null||Array.isArray(o.existing))&&(o.pledged==null||num(o.pledged)&&o.pledged<=2000)))&&
    (r.prologue==null||num(r.prologue.cash)&&num(r.prologue.food)&&num(r.prologue.seats)&&(r.prologue.done==null||typeof r.prologue.done==="boolean")&&
      (r.prologue.run==null||typeof r.prologue.run==="string"&&/^\d{1,10}-\d{1,10}-\d{1,10}$/.test(r.prologue.run)))&&
    validMandate(s)&&validProjects(s)&&array(r.news,20)&&array(r.bids,10)&&array(r.balances,12)&&array(r.history,36)&&r.aftermath&&typeof r.aftermath==="object");
}
