import {countReport} from "./signals.js";
import { cityNameV2,clamp,hashStr } from "./constants.js";
import { fundCouncilWork,issueCouncilPlan,recommendedMandates,report,chooseRecovery } from "./national-council.js";
import { installAssignments } from "./assignments.js";
import { constituency,handleMinister } from "./house.js";
import { frontTargets } from "./expeditions.js";
import { payAid } from "./unrest.js";

export const modes={direct:"亲政",limited:"有限委任",full:"全权委任"};
export function govern(world,state,mode){
  if(!Object.hasOwn(modes,mode)||state.outcome!=="ongoing")throw Error("无法更改执政方式。");
  let s=structuredClone(state);
  if(mode!=="direct"){
    if(!s.council.policy)s=issueCouncilPlan(s,"steward",{},{...recommendedMandates("steward"),autoRecruit:true});
    s=installAssignments(world,s);
  }
  s.council.mode=mode;
  const d=s.council.dynasty;
  if(d){
    d.mode=mode==="direct"?"personal":mode==="limited"?"marshal":"sovereign";
    if(mode==="direct")d.managed=false;
  }
  return s;
}
export function character(s,o){
  const {side,weight,peers}=constituency(s,o);
  const trait=salt=>25+Math.abs(hashStr(o.name+salt))%66;
  const ambition=trait("志"),honor=trait("义"),greed=trait("财"),bold=trait("勇");
  const trust=clamp(o.loyalty+Math.floor((honor-ambition)/6)-(o.disgraced?10:0),0,100);
  const clout=weight;
  return {ambition,honor,greed,bold,side,trust,peers,clout};
}

export function decree(state,id,act) {
  const s=structuredClone(state);
  const o=s.officers[id],p=s.player,stock=s.factions[p],d=s.council;
  if(!o||o.faction!==p||o.armyId||o.transferringTo||o.capturedBy||s.outcome!=="ongoing"||!s.cities[o.city])throw Error("该臣不在任。");
  const court=character(s,o);
  const fee=act==="patent"?32:act==="audit"?12:act==="mediate"?15:0;
  if(stock.treasury<fee)throw Error("国库不足。");
  const others=Object.values(s.officers).filter(a=>a.key!==o.key&&a.faction===p&&!a.capturedBy&&a.city);
  let summary="";
  if(act==="patent"){
    if(o.rankGrant>=2)throw Error("已至列侯。");
    o.rankGrant=(o.rankGrant||0)+1;
    o.loyalty=Math.min(100,o.loyalty+16);
    for(const x of others.filter(a=>a.merit>o.merit+15&&character(s,a).side!==court.side)){
      x.loyalty=Math.max(0,x.loyalty-4);x.grievance="功高未封";x.rival=id;
    }
    summary="受封"+(o.rankGrant===2?"列侯":"关内侯")+"，权望上升。";
  }else if(act==="audit"){
    if(s.turn-(o.audited??-12)<12)throw Error("十二旬内已查过账。");
    o.audited=s.turn;
    if(o.diverted){
      summary="退还侵占的 "+o.diverted+" 钱，削减门生势力。";
      stock.treasury+=o.diverted;
      o.diverted=0;
      o.followers=0;
      o.disgraced=true;
      o.loyalty=Math.max(0,o.loyalty-9);
    }else{summary="账目无亏，受疑失望，忠诚 −3。";o.loyalty=Math.max(0,o.loyalty-3);}
  }else if(act==="mediate"){
    if(s.turn-(o.mediated??-9)<9)throw Error("一季仅可召见一次。");
    o.mediated=s.turn;
    const rival=s.officers[o.rival];
    if(rival?.faction===p)rival.loyalty=Math.min(100,rival.loyalty+5);
    delete o.rival;
    o.grievance="面陈得解";
    o.loyalty=Math.min(100,o.loyalty+Math.ceil(court.honor/6));
    summary="面陈得解，修复君臣关系。";
  }else if(act==="rotate"){
    if(s.sieges[o.city]||d.rule.ruler===id||o.name===stock.name)throw Error("主君或围城中无法调离。");
    const dest=Object.values(s.cities).filter(c=>c.owner===p&&!s.sieges[c.key]&&c.key!==o.city)
      .sort((a,b)=>b.publicOrder-a.publicOrder)[0];
    if(!dest)throw Error("没有合适的调任地。");
    const n=handleMinister(s,id,"recall");
    const officer=n.officers[id];
    officer.city=dest.key;
    officer.followers=0;
    officer.grievance="外调失势";
    return n;
  }else throw Error("无此诏令。");
  stock.treasury-=fee;
  if(o.loyalty>=45)delete o.warnedAt;
  report(s,null,"decree",o.city,o.name+summary);
  return s;
}

export function supervise(world,s,events) {
  const p=s.player,d=s.council;
  if(!d||s.turn%3)return s;
  const f=s.factions[p];
  if(d.mode==="full"){
    s=installAssignments(world,s);
  }
  const inspector=s.officers[s.courtOffices[p]?.imperial_censor];
  const officials=Object.values(s.officers).filter(o=>o.faction===p&&o.city&&s.cities[o.city]?.owner===p&&!o.capturedBy&&!o.armyId&&!o.transferringTo);
  for(const o of officials){
    const c=s.cities[o.city];
    if(o.key!==c.governor&&o.key!==c.commander)continue;
    if(s.turn%9===0){
      const a=character(s,o);
      if(a.ambition>a.honor && a.clout>=40&&o.loyalty<70)o.followers=Math.min(6,(o.followers||0)+1);
      if(s.governors[c.region]?.charter!=="clean"&&a.greed>=74&&a.trust<66&&f.treasury>40&&s.turn-(o.audited??-12)>=12){
        const amount=Math.min(6,2+Math.floor(a.clout/24));
        s.factions[p].treasury-=amount;
        o.diverted=(o.diverted||0)+amount;
        if(inspector&&inspector!==o&&!inspector.capturedBy&&!inspector.armyId)report(s,events,"graft",o.city,inspector.name+"察觉"+o.name+"治下账目短缺 "+o.diverted+" 钱。");
      }
      if(o.followers>=2&&o.loyalty<55){
        for(const x of officials.filter(t=>t.city===o.city&&t.key!==o.key&&t.loyalty<70)){
          x.loyalty=Math.max(0,x.loyalty-4);x.patron=o.key;x.grievance="依附"+o.name;
        }
      }
    }
  }
  if(d.mode!=="full")return s;
  const priority=officials.filter(o=>o.loyalty<55&&s.turn-(o.lastHonour??-6)>=6)
    .sort((a,b)=>a.loyalty-b.loyalty)[0];
  if(priority)s=fundCouncilWork(s,"royal",draft=>{
    if(draft.factions[p].treasury<18)return;
    const n=handleMinister(draft,priority.key,"honour");
    report(n,events,"royal",priority.city,"丞相褒奖"+priority.name+"，支出 18 钱。");
    return n;
  },{civil:true});
  return s;
}

export function petitions(world,s){
  const p=s.player,d=s.council,f=s.factions[p];
  const requests=[];
  const add=(id,job,office,city,title,reason,approve,act,edit,important=false)=>{
    if((d.dismissals?.[id]??-1)>s.turn)return;
    const o=s.officers[s.courtOffices[p]?.[job]];
    requests.push({id,office,author:o?.name||"属官",city,title,reason,approve,act,edit,important});
  };
  for(const [k,r] of Object.entries(d.transitions)){
    if(!r.signed&&r.finished==null&&s.cities[k].owner===p)add("occupation-"+k,"chancellor","丞相",k,"接管"+cityNameV2(world,k),
      "压力 "+r.pressure+"，共治需留守 250 人，每月 3 钱 5 粮，履约三个月。","准予共治",x=>chooseRecovery(x,k,"shared"),"pending",true);
  }
  const dissent=Object.values(s.officers).filter(o=>o.faction===p&&!o.capturedBy&&o.city&&s.cities[o.city]?.owner===p&&(o.loyalty<50||o.diverted>=6))
    .sort((a,b)=>a.loyalty-b.loyalty);
  for(const o of dissent.slice(0,3)){
    const audit=o.loyalty>=50;
    add("review-"+o.key,"imperial_censor","御史",o.city,audit?o.name+"治下短账":o.name+"心怀不满",
      audit?"账面少 "+o.diverted+" 钱。查实将追缴赃款，削弱门生。":"忠诚 "+o.loyalty+" · "+(o.grievance||"人心浮动")+"。褒奖提高 18 点忠诚。",
      audit?"查账 · 12 钱":"褒奖 · 18 钱",x=>audit?decree(x,o.key,"audit"):handleMinister(x,o.key,"honour"),"house",true);
  }
  const towns=Object.values(s.cities).filter(c=>c.owner===p);
  for(const t of towns.filter(c=>c.unrest>=30&&!s.sieges[c.key]).sort((a,b)=>b.unrest-a.unrest).slice(0,2)){
    add("aid-"+t.key,"grand_minister_agri","大司农",t.key,cityNameV2(world,t.key)+"民情不稳","民怨 "+t.unrest+"。拨粮可降低 32 点，耗 12 钱 18 粮。",
      "开仓",x=>{const n=structuredClone(x);payAid(n,n.cities[t.key]);return n;},"people",true);
  }
  const first=towns[0]?.key;
  if(!first||s.outcome!=="ongoing")return [];
  if(!d.policy||!Object.keys(s.governors).length&&d.mode!=="direct")add("seats","chancellor","丞相",first,"分任地方军政",
    "按治政与统率选任州牧、都督。保留原职与现行预算，若尚未颁策则采用分任百官。","按荐任命",x=>govern(world,x,"limited"),"fronts");
  if(f.fatigue>=30&&f.law!=="relief")add("tax","chancellor","丞相",first,"息兵减赋","厌战 "+f.fatigue+"。蠲租可减轻疲惫，钱税减少两成，粮赋减少一成。","准予蠲租",x=>{
    const n=structuredClone(x);n.factions[p].law="relief";return n;
  },"people");
  const town=towns.find(t=>t.buildings.farm<3&&!s.sieges[t.key]&&!(t.waterworks>=s.turn));
  if(town)add("canal-"+town.key,"grand_minister_agri","大司农",town.key,"修"+cityNameV2(world,town.key)+"水利",
    "耗费 18 钱，三年内防范夏汛。当地治安提高 4 点。","兴修 · 18 钱",x=>{
      const n=structuredClone(x);
      if(n.factions[p].treasury<18)throw Error("国库不足。");
      n.factions[p].treasury-=18;
      const c=n.cities[town.key];c.waterworks=n.turn+108;c.publicOrder=Math.min(100,c.publicOrder+4);return n;
    },"people");
  const frontier=!d.operation&&frontTargets(world,s)[0];
  if(frontier)add("attack-"+frontier,"grand_general","大将军",frontier,"议取"+cityNameV2(world,frontier),
    "敌城现有 "+countReport(s,s.cities[frontier])+" 守军。可先核对出师条件、进路和粮秣。","拟定军令",null,"campaign");
  return requests;
}

export function decide(world,s,id,accept) {
  const row=petitions(world,s).find(r=>r.id===id);
  if(!row||s.outcome!=="ongoing")throw Error("局势已变，奏议失效。");
  const n=accept?row.act(s):structuredClone(s);
  (n.council.dismissals??={})[id]=s.turn+(row.important?3:9);
  report(n,null,"memorial",row.city,(accept?"准奏 · ":"暂缓 · ")+row.title);
  return n;
}
