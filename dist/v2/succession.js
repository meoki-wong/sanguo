import {cityNameV2,hashStr,clamp} from "./constants.js";
import {report,secede,commitments} from "./national-council.js";
import {acclaimHeir,stripOffices} from "./house.js";
import {provinces,leader} from "./dynasty.js";
import {population} from "./households.js";

export const blocs={civil:"文臣",military:"武勋",local:"州郡"};
export const schools={mixed:"文武兼修",civil:"察举治才",military:"校场武举"};
export const endings={empire:"开国称帝",restoreHan:"匡扶汉室",league:"诸侯霸主",peaceful:"太平盛世",lineage:"王朝传承"};
const present=(s,o)=>o.faction===s.player&&!o.capturedBy&&!o.retired;
const members=s=>Object.values(s.officers).filter(o=>present(s,o));
export function camps(s){
  const locals=new Set(Object.values(s.governors).map(g=>g.officer));
  return Object.groupBy(members(s),o=>locals.has(o.key)?"local":o.command>o.governance?"military":"civil");
}
export function audience(s,group){
  const n=structuredClone(s),d=n.council.dynasty,f=n.factions[s.player];
  if(!d||!Object.hasOwn(blocs,group)||s.outcome!=="ongoing")throw Error("无法召议。");
  if(f.treasury<20||d.session!=null&&s.turn-d.session<9)throw Error("每季可召议一次，需 20 钱。");
  const groups=camps(n);
  if(!groups[group]?.length)throw Error("目前无人出席。");
  f.treasury-=20;d.session=s.turn;
  for(const key of Object.keys(blocs)){
    d.loyalties[key]=clamp(d.loyalties[key]+(group===key?18:-4),0,100);
    for(const o of groups[key]||[])o.loyalty=clamp(o.loyalty+(key===group?5:-1),0,100);
  }
  report(n,null,"audience",groups[group][0].city,blocs[group]+"入朝议政，同僚忠诚 +5，其他派系忠诚 −1。");
  return n;
}
export function successionGoals(s){
  const d=s.council.dynasty,r=s.council.rule;
  const home=provinces(s).length,realm=home+Object.values(s.cities).filter(c=>s.vassals?.[c.owner]?.overlord===s.player).length;
  const han=s.cities[s.emperorCity]?.owner===s.player;
  return {
    empire:[home>=22&&d.legitimacy>=80&&r.stable>=9,"领土 "+home+"/22 · 正统 "+d.legitimacy+"/80 · 安定 "+r.stable+"/9 月"],
    restoreHan:[han&&home>=15&&d.aim==="han"&&d.legitimacy>=75&&r.stable>=9,
      "奉迎天子 · "+(han?"天子在境":"尚未迎驾")+" · "+home+"/15 城 · 正统 "+d.legitimacy+"/75 · 安定 "+r.stable+"/9 月"],
    league:[realm>=30&&realm>home&&r.stable>=6,"含藩属 "+realm+"/30 城 · 至少一城归藩 · 安定 "+r.stable+"/6 月"],
    peaceful:[d.streak>=36&&home>=5,"安民富庶 "+d.streak+"/36 月 · "+home+"/5 城"],
    lineage:[r.generation>=3&&r.stable>=12&&d.history.length>=5,"传位至第 "+r.generation+"/3 代 · 安定 "+r.stable+"/12 月 · 纪年 "+d.history.length+"/5"]
  };
}
export function conclude(s,kind){
  const n=structuredClone(s);
  if(n.outcome!=="ongoing"||!Object.hasOwn(endings,kind)||!successionGoals(n)[kind][0])throw Error("功业未成。");
  const d=n.council;
  if(d.victories.some(v=>v.kind===kind))throw Error("此项功业已记入史册。");
  d.conclusion=kind;n.outcome="victory";
  d.victories=[...d.victories,{kind,turn:n.turn,generation:d.rule.generation,cities:provinces(n).length,hero:leader(n),merit:d.dynasty.legitimacy,people:provinces(n).reduce((a,c)=>a+population(c),0),money:n.factions[n.player].treasury,grain:n.factions[n.player].grain}].slice(-12);
  return n;
}

function accession(s,events,reason){
  const r=s.council.rule,d=s.council.dynasty;
  const old=s.officers[r.ruler],name=leader(s);
  const candidates=members(s).filter(o=>o.key!==r.ruler&&!o.armyId&&!o.transferringTo&&o.city&&s.cities[o.city].owner===s.player);
  const named=candidates.find(o=>o.key===r.heir&&o.loyalty>=60);
  const heir=named||candidates.sort((a,b)=>b.merit-a.merit||b.loyalty-a.loyalty||b.governance-a.governance)[0];
  if(!heir){d.age=Math.min(d.age,80);d.health=10;report(s,events,"caretaker",provinces(s)[0].key,"无合适继任者，中书代政一年。",true);return;}
  if(old&&!old.armyId&&!old.capturedBy&&!old.transferringTo){
    stripOffices(s,old.key);old.retired=true;old.city=null;
  }
  acclaimHeir(s,heir);
  if(!named)for(const o of candidates)if(o!==heir)o.loyalty=Math.max(0,o.loyalty-8);
  d.legitimacy=clamp(d.legitimacy+(named?6:-18),0,100);
  r.ruler=heir.key;r.heir=null;r.generation++;r.stable=0;r.handedAt=s.turn;
  d.generation=r.generation;d.age=heir.born!=null?Math.max(18,s.year+Math.floor(s.turn/36)-heir.born):heir.birthEstimate!=null?s.year+Math.floor(s.turn/36)-heir.birthEstimate:32;
  d.health=90;
  report(s,events,"dynasty",heir.city,name+reason+"，"+(named?"储君":"群臣推举")+heir.name+"继位。"+(named?"正统 +6。":"未有可即位储君，正统 −18，诸臣忠诚 −8。"),true);
}
function examination(world,s,seats,d,events){
  const stock=s.factions[s.player],due=commitments(s,s.turn+1);
  const where=seats.filter(c=>!s.sieges[c.key]&&c.buildings.academy>=1).sort((a,b)=>b.buildings.academy-a.buildings.academy)[0];
  if(!where||!s.autoGovernance.autoPersonnel||s.council.mode==="direct"||!s.council.policy||d.graduates>=24)return;
  const mentor=members(s).filter(o=>o.city&&!o.armyId&&!o.transferringTo)
    .sort((a,b)=>b.intellect+b.command-a.intellect-a.command)[0];
  if(!mentor||stock.treasury<40+due.coins+s.council.policy.retainCoins)return;
  const seed=Math.abs(hashStr(s.player+s.turn+where.key));
  const key="school-"+s.turn+"-"+s.player;
  const name="沈钟陆姚贺顾何苏方江陶朱"[seed%12]+"承宁澄玄策朗舟峻宣靖".at(Math.floor(seed/13)%10)+"安平文远之".at(Math.floor(seed/101)%5);
  const military=d.education==="military"||d.education==="mixed"&&seed%2;
  // The scholarship is part of the same delegated civil budget as other hiring.
  const m=s.council.month,p=s.council.policy;
  if(!m||p.coins-m.coins<24||p.civil-m.civil<24)return;
  m.coins+=24;m.civil+=24;m.lines.academy={coins:24,grain:0,constrained:false};
  stock.treasury-=24;
  const value=58+where.buildings.academy*3+seed%13;
  s.officers[key]={key,name,seal:name[0],faction:s.player,city:where.key,born:s.year+Math.floor(s.turn/36)-19,
    governance:military?52:value,command:military?value:55,might:military?value:46,intellect:military?56:value,traits:[],mentor:mentor.key,
    title:military?"武举":"察举",loyalty:78,merit:0,wins:0,defenses:0,captures:0,armyId:null,capturedBy:null,injuredDekads:0,transferringTo:null};
  d.graduates=(d.graduates||0)+1;
  report(s,events,"school",where.key,cityNameV2(world,where.key)+"学宫荐 "+name+" 入仕，师从"+mentor.name+"。");
}
export function reign(world,s,events){
  const d=s.council.dynasty,f=s.factions[s.player],r=s.council.rule;
  let seats=provinces(s);
  if(!seats.length)return;
  if(r.generation!==d.generation){d.age=32;d.health=90;d.generation=r.generation;}
  const happy=seats.every(c=>!s.sieges[c.key]&&c.publicOrder>=75&&c.unrest<30)&&f.fatigue<24&&f.treasury>=80&&f.grain>=80;
  d.streak=happy?d.streak+1:0;
  if(s.turn%9)return;
  const groups=camps(s);
  for(const [k,os] of Object.entries(groups)){
    const popular=Math.floor(os.reduce((a,o)=>a+o.loyalty,0)/os.length);
    const law=k==="military"&&d.profile==="war"||k==="civil"&&d.profile==="seek"||k==="local"&&d.profile==="growth";
    d.loyalties[k]=clamp(d.loyalties[k]+Math.round((popular-d.loyalties[k])/5)+(law?2:-1),0,100);
    if(d.loyalties[k]<38){
      for(const o of os){o.loyalty=Math.max(0,o.loyalty-3);o.grievance=blocs[k]+"失势";}
      report(s,events,"party",seats[0].key,blocs[k]+"支持低于 38，成员忠诚 −3。可召议安抚。",true);
    }
  }
  for(const [region,g] of Object.entries(s.governors)){
    const o=s.officers[g.officer];
    if(!o||!present(s,o)||o.armyId||o.transferringTo||o.key===r.ruler)continue;
    const local=seats.filter(c=>c.region===region&&!s.sieges[c.key]&&c.owner===s.player);
    g.influence=clamp((g.influence||0)+(g.charter==="clean"?-6:["military","general"].includes(g.charter)?5:1),0,100);
    if(o.loyalty>=50||g.influence<60||!local.length){delete g.ultimatum;continue;}
    if(g.ultimatum==null){
      g.ultimatum=s.turn;
      report(s,events,"ultimatum",local[0].key,region+"州牧"+o.name+"拥兵，下一季前须安抚至忠诚 50 或收权。",true);
    }else if(s.turn-g.ultimatum>=9){
      const capital=local.find(c=>c.key===o.city)||local[0];
      if(capital.key===o.city)capital.governor=o.key;
      secede(world,s,capital.key,events,"minister");
      const rebel=capital.owner;
      for(const c of local.filter(c=>c!==capital&&c.publicOrder<60)){
        secede(world,s,c.key,events,"minister");
        const original=c.owner;
        for(const off of Object.values(s.officers))if(off.faction===original&&off.city===c.key)off.faction=rebel;
        c.owner=rebel;
        const a=s.factions[original],b=s.factions[rebel];
        b.grain+=a.grain;b.treasury+=a.treasury;a.grain=a.treasury=0;
        delete s.council.factions[original];
      }
      delete s.governors[region];
    }
  }
  seats=provinces(s);
  if(!seats.length)return;
  d.legitimacy=clamp(d.legitimacy+(r.stable>=3?2:-2)+(s.cities[s.emperorCity]?.owner===s.player&&d.aim==="han"?3:0),0,100);
  if(s.turn%36!==0)return;
  schoolFamily(s,d,seats,events);
  d.age++;
  d.health=clamp(d.health-(d.age>=60?9:d.age>=50?4:1)-(f.fatigue>45?5:0),0,100);
  if(d.health<=25)report(s,events,"succession",seats[0].key,"君主体弱，务请立储，继任者须在境内且忠诚不低于 60。",true);
  if(!d.health||d.age>=80)accession(s,events,"病逝");
  for(const o of members(s)){
    if(!o.mentor||!present(s,s.officers[o.mentor]||{}))continue;
    const skill=o.governance>o.command?"governance":"command";
    if(o[skill]<90)o[skill]++;
  }
  examination(world,s,seats,d,events);
  d.history=[...d.history,{turn:s.turn,name:leader(s),age:d.age,generation:r.generation,
    towns:seats.map(c=>c.key),population:seats.reduce((a,c)=>a+population(c),0),cash:f.treasury,grain:f.grain,
    loyalty:d.legitimacy}].slice(-100);
}

// A household can name a younger relation, or receive a ward through an alliance.
// The ward competes for offices only after coming of age.
export function foundHouse(s,ally=null){
  const n=structuredClone(s),d=n.council.dynasty,f=n.factions[n.player],r=n.council.rule;
  if(!d||s.outcome!=="ongoing"||d.ward&&(!d.ward.officer||d.ward.generation===r.generation))throw Error("本代已有宗嗣。");
  if(ally&&!n.council.compacts?.some(x=>x.type==="kin"&&x.other===ally&&x.until>n.turn))throw Error("须先与对方缔亲。");
  if(f.treasury<36)throw Error("宗学礼需 36 钱。");
  f.treasury-=36;
  const family=leader(n).slice(0,1);
  const seed=Math.abs(hashStr(n.year+"-"+n.player+"-"+r.generation));
  const name=family+"延景承彦仲"[seed%5]+"仪和佑望昭"[Math.floor(seed/5)%5];
  d.ward={name,age:ally?13:10,generation:r.generation,ally,track:d.education};
  report(n,null,"line",provinces(n)[0].key,name+(ally?"随姻亲入宗学。":"入继宗庙，在宗学读书。"));
  return n;
}
function schoolFamily(s,d,seats,events){
  const ward=d.ward;
  if(!ward||ward.officer)return;
  ward.age++;
  if(ward.age<16)return;
  const id="line-"+s.player+"-"+s.turn;
  const home=seats.find(c=>!s.sieges[c.key]);
  if(!home)return;
  const military=ward.track==="military";
  const o=s.officers[id]={key:id,name:ward.name,seal:ward.name[0],city:home.key,faction:s.player,
    born:s.year+Math.floor(s.turn/36)-ward.age,royal:true,title:"宗嗣",loyalty:95,merit:0,
    governance:military?65:82,command:military?84:67,might:military?81:62,intellect:76,traits:[],
    wins:0,defenses:0,captures:0,armyId:null,capturedBy:null,injuredDekads:0,transferringTo:null};
  ward.officer=id;
  report(s,events,"coming-age",home.key,o.name+"学成，可授官或立为储君。",true);
}
