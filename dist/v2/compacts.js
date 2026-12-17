import {activeTreaty,cityByKey,cityNameV2,isHostileV2} from "./constants.js";
import {recallColumn} from "./general-staff.js";
import {trust,remember} from "./strategy.js";
import {report,registerCouncilTransfers} from "./national-council.js";

export const treaties={
  trade:["互市",18,"十二个月内双方每月得 5 钱，交战或断路停市。"],
  kin:["缔亲",36,"需停战或同盟。双方互信提升，和约延长一年，维系两家关系。"],
  league:["共御强邻",32,"需同盟。盟友优先反击来犯者，也可指定共同敌人。"],
  support:["资助内应",24,"当地民怨 +18、治安 −6，离间主官。败露损害邦交。"],
  pledge:["交换人质",12,"互派一位闲员为质，获得六个月互不侵犯。期满各自归国。"],
  cede:["割地求和",0,"交出选定的接壤城与驻军，双方退兵，休战一年。"]
};
const border=(world,s,a,b)=>Object.values(s.cities).filter(c=>c.owner===a&&cityByKey(world,c.key).links.some(k=>s.cities[k].owner===b));
const towns=(s,f)=>Object.values(s.cities).filter(c=>c.owner===f);
function surety(s,fk){
  return Object.values(s.officers).filter(o=>o.faction===fk&&o.city&&!o.armyId&&!o.capturedBy&&!o.transferringTo&&o.name!==s.factions[fk].name
    &&o.key!==s.council.rule.ruler&&!s.sieges[o.city]&&s.cities[o.city]?.owner===fk&&![s.cities[o.city].commander,s.cities[o.city].governor].includes(o.key)
    && !Object.values(s.courtOffices?.[fk]||{}).includes(o.key)&&!s.corps.some(c=>c.commanderKey===o.key)
    && !Object.values(s.governors).some(g=>g.officer===o.key)).sort((a,b)=>b.loyalty-a.loyalty)[0];
}
export function covenant(world,s,other,type,key,enemy){
  const p=s.player,n=structuredClone(s),d=n.council,home=n.factions[p];
  if(!Object.hasOwn(treaties,type)||p===other||!towns(n,other).length||s.outcome!=="ongoing")throw Error("请另选尚存的邻国。");
  const [title,cost]=treaties[type];
  if(home.treasury<cost)throw Error("国库不足 "+cost+" 钱。");
  const partner=n.factions[other], agreement=activeTreaty(n,p,other);
  const records=d.compacts??=[];
  if(records.some(x=>x.other===other&&x.type===type&&x.until>n.turn))throw Error("约定尚在生效。");
  const atWar=n.armies.filter(a=>["attack","besiege","engaged"].includes(a.stance)&&
    (a.faction===p&&n.cities[a.targetCity]?.owner===other||a.faction===other&&n.cities[a.targetCity]?.owner===p));
  if(!["support","cede"].includes(type)&&(atWar.length||trust(n,other,p)<-15))throw Error("交战或宿怨未解，请先撤军、遣使修好。");
  const pact={type,other,until:n.turn+36};
  let goodwill=8;
  if(type==="trade"){
    if(!border(world,n,p,other).length)throw Error("双方尚无接壤商路。");
  }else if(type==="kin"){
    if(!agreement)throw Error("先缔结停战或同盟。");
    agreement.expires+=36;
    pact.until=agreement.expires;
    goodwill=27;
  }else if(type==="league"){
    if(agreement?.kind!=="alliance")throw Error("须先会盟。");
    if(enemy && (!towns(n,enemy).length||!isHostileV2(n,other,enemy)||!isHostileV2(n,p,enemy)))throw Error("共同敌人须与双方敌对。");
    pact.enemy=enemy||null;
    pact.until=agreement.expires;
    if(enemy)(d.coalitions??={})[other]={enemy,until:pact.until};
  }else if(type==="support"){
    const c=n.cities[key];
    if(c?.owner!==other||agreement||!border(world,n,other,p).includes(c))throw Error("请选择未缔约敌国的接壤城。");
    c.unrest=Math.min(100,(c.unrest||0)+18);
    c.publicOrder=Math.max(0,c.publicOrder-6);
    const agent=n.officers[c.governor||c.commander];
    if(agent)agent.loyalty=Math.max(0,agent.loyalty-12);
    pact.until=n.turn+9;
    goodwill=-26;
  }else if(type==="pledge"){
    if(agreement)throw Error("已有有效和约，不必重复遣质。");
    const pair=[surety(n,p),surety(n,other)];
    if(pair.some(o=>!o))throw Error("双方各需一名空闲且未任官的将领。");
    pact.until=n.turn+18;
    pact.officers=pair.map(o=>o.key);
    for(const o of pair){o.city=null;o.capturedBy=o.faction===p?other:p;o.pledged=true;}
    n.treaties.push({kind:"truce",sides:[p,other],expires:pact.until});
  }else if(type==="cede"){
    const c=n.cities[key];
    const refuge=towns(n,p).find(t=>t.key!==key&&!n.sieges[t.key]);
    if(!refuge||agreement||!border(world,n,p,other).includes(c)||n.sieges[key]||n.armies.some(a=>a.targetCity===key)
      ||c.recruitment||c.construction||Object.values(n.officers).some(o=>o.transferringTo===key))throw Error("须保留安稳退路，且让出的接壤城没有军队、调迁或工程在途。");
    if(atWar.some(a=>a.stance==="engaged"||!recallColumn(world,n,a,[],"割地议和")))throw Error("两军交锋中或退路已断。");
    for(const o of Object.values(n.officers))if(o.city===key&&o.faction===p)o.city=refuge.key;
    c.governor=c.commander=null;c.owner=other;
    for(const g of n.corps)g.cities=g.cities.filter(k=>k!==key);
    n.corps=n.corps.filter(g=>g.cities.length);
    n.treaties.push({kind:"truce",sides:[p,other],expires:pact.until});
    registerCouncilTransfers(world,s,n,[]);
  }
  home.treasury-=cost;
  remember(n,other,p,goodwill,title);
  remember(n,p,other,Math.floor(goodwill/2),title);
  records.push(pact);
  report(n,null,"compact",towns(n,p)[0].key,title+" · "+partner.name+"，至第 "+pact.until+" 旬。"+(type==="cede"?"交割"+cityNameV2(world,key):""));
  return n;
}

export function settlePacts(world,s,events){
  const data=s.council,p=s.player;
  if(!data?.compacts)return;
  data.compacts=data.compacts.filter(pact=>{
    const b=pact.other;
    const live=pact.until>s.turn&&towns(s,b).length&&towns(s,p).length;
    if(!live){
      for(const k of pact.officers||[]){
        const o=s.officers[k];
        if(!o?.pledged)continue;
        delete o.pledged;
        o.capturedBy=null;
        o.city=towns(s,o.faction)[0]?.key||null;
      }
      if(towns(s,p).length)report(s,events,"pact-expiry",towns(s,p)[0].key,s.factions[b].name+" · "+treaties[pact.type][0]+"期满。");
      return false;
    }
    if(pact.type==="trade"&&s.turn%3===0){
      const lane=border(world,s,p,b).find(c=>!s.sieges[c.key]&&cityByKey(world,c.key).links.some(k=>s.cities[k].owner===b&&!s.sieges[k]));
      const raided=s.armies.some(a=>[p,b].includes(a.faction)&&["attack","besiege","engaged"].includes(a.stance)&&
        [p,b].includes(s.cities[a.targetCity]?.owner)&&s.cities[a.targetCity].owner!==a.faction);
      pact.blocked=!lane||raided;
      if(!pact.blocked)for(const f of [s.factions[b],s.factions[p]])f.trades=(f.trades||0)+5;
    }
    if(pact.type==="league"&&activeTreaty(s,p,b)?.kind==="alliance"){
      const threat=s.armies.find(a=>s.cities[a.targetCity]?.owner===p&&isHostileV2(s,b,a.faction)&&isHostileV2(s,p,a.faction)&&["attack","besiege"].includes(a.stance));
      if(threat)(data.coalitions??={})[b]={enemy:threat.faction,until:pact.until};
    }
    return true;
  });
}
