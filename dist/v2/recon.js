import {cityByKey,hashStr,roadTerrain,isHostileV2} from "./constants.js";

// Reports are observations at a point in time. Only this sampler sees unobserved defenders.
export function sampleFrontiers(world,s){
  const r=s.council.realm;
  for(const [who,nation] of Object.entries(r.nations)){
    const visible=new Set();
    for(const c of Object.values(s.cities))if(c.owner===who)
      for(const key of cityByKey(world,c.key).links)if(s.cities[key].owner!==who)visible.add(key);
    for(const [k,v] of Object.entries(nation.reports))if(s.cities[k].owner!==v.owner||s.turn-v.at>12)delete nation.reports[k];
    let sent=false;
    for(const k of [...visible].sort()){
      const c=s.cities[k],last=nation.reports[k],f=s.factions[who];
      const scout=who!==s.player&&s.turn%9===1&&nation.objective?.city===k&&f.treasury>=95&&!sent;
      if(scout){f.treasury-=10;sent=true;}
      if(!scout&&last&&(last.until>=s.turn||s.turn%3!==1))continue;
      const planted=c.decoyUntil>=s.turn&&c.decoyOwner===c.owner;
      const noise=(Math.abs(hashStr(who+k+":"+r.seed+":"+Math.floor(s.turn/3)))%3-1)*150;
      const strength=Math.max(200,Math.round(c.troops/500)*500+noise+(planted?850:0));
      nation.reports[k]={owner:c.owner,amount:scout?c.troops:strength,at:s.turn,until:scout?s.turn+5:-1,source:scout?"军府斥候":"边郡塘报"};
    }
  }
}

export function intelligence(s,viewer,c){
  const d=s.council.dynasty,r=s.council.realm;
  const row=r.nations[viewer]?.reports[c.key];
  const field=viewer===s.player&&(d?.scouts?.[c.key]>=s.turn||s.spies?.some(x=>x.cityKey===c.key&&x.infiltration>=30));
  if(viewer===c.owner||field||row?.owner===c.owner&&row.until>=s.turn)
    return {number:c.troops,exact:true,source:field?"密报":"军府",at:s.turn};
  if(!row||row.owner!==c.owner||s.turn-row.at>12)return {number:1850,exact:false,source:"未探明",at:null,spread:1450};
  return {number:row.amount,exact:false,source:row.source,at:row.at,spread:400+(s.turn-row.at)*65};
}

export function observable(s,fk,a){
  if(!s.council?.realm||a.faction===fk)return true;
  return [a.from,a.to,a.targetCity].some(k=>k&&(s.cities[k]?.owner===fk||
    s.council.realm.nations[fk]?.reports[k]?.until>=s.turn||
    fk===s.player&&s.council.dynasty?.scouts?.[k]>=s.turn));
}

export function fieldView(s,who){
  if(!s.council?.realm||s.observer===who)return s;
  const cities={};
  for(const c of Object.values(s.cities)){
    if(c.owner===who){cities[c.key]=c;continue;}
    const intel=intelligence(s,who,c);
    cities[c.key]={key:c.key,region:c.region,owner:c.owner,wall:c.wall,wallMax:c.wallMax,
      troops:intel.number,training:intel.exact?c.training:65,morale:intel.exact?c.morale:68,
      troopType:intel.exact?c.troopType:"infantry",publicOrder:70,foodReserve:50,report:intel};
  }
  const armies=s.armies.filter(a=>observable(s,who,a)).map(a=>a.faction===who?a:{
    faction:a.faction,stance:a.stance,from:a.from,to:a.to,targetCity:a.targetCity,route:[a.from,a.to],
    troops:Math.max(100,Math.round(a.troops/250)*250)});
  return {...s,observer:who,cities,armies};
}

// Compare a two-month attempt with waiting, including a relief column and loss of transport.
export function compareFronts(world,view,fk,options){
  const r=view.council.realm,n=r.nations[fk],f=view.factions[fk];
  const ranked=options.sort((a,b)=>b.score-a.score||a.target.key.localeCompare(b.target.key));
  const limit={casual:2,standard:3,hard:5}[view.difficulty]||3;
  const list=ranked.slice(0,limit);
  const incumbent=ranked.find(o=>o.target.key===n.objective?.city);
  if(incumbent&&!list.includes(incumbent))list.push(incumbent);
  for(const o of list){
    const {base:b,target:c}=o;
    const near=cityByKey(world,c.key).links.map(k=>view.cities[k]);
    const relief=Math.max(0,...near.filter(x=>x.owner===c.owner).map(x=>(x.troops-1100)*.55));
    const exposed=cityByKey(world,b.key).links.filter(k=>view.cities[k].owner!==c.owner&&isHostileV2(view,fk,view.cities[k].owner)).length;
    const road=roadTerrain(b.key,c.key);
    const keep=720+exposed*310;
    const occupation=480+Math.min(600,relief*.25)+Math.floor((c.report?.spread||0)*.25);
    const allies=near.filter(x=>x.key!==b.key&&x.owner===fk).reduce((sum,x)=>sum+Math.max(0,x.troops-1400)*.4,0);
    const force=Math.max(0,b.troops-keep)+allies;
    const freight=Math.ceil(force/130)+(road==="river"&&b.troopType!=="navy"?38:18);
    const risk=limit===5?.65:limit===2?.13:.4;
    const after=Math.floor(force-c.troops*.68-relief*risk-occupation);
    const cost=Math.max(0,freight+45-f.grain)*25+Math.max(0,35-f.treasury)*19;
    const switching=incumbent&&n.objective.until>=view.turn&&incumbent.target.key!==c.key?640:0;
    o.score+=Math.min(800,after*.38)-cost-switching;
    o.reserve={after,freight,occupation:Math.ceil(occupation),exposed,relief:Math.ceil(relief)};
    o.hold=cost>0||after< -1000||n.regent&&f.grain<130;
  }
  const best=list.sort((a,b)=>b.score-a.score)[0];
  if(!best)return null;
  const city=best.target.key;
  const keep=n.objective?.city===city;
  if(!keep||n.objective.until<view.turn){
    n.objective={city,since:view.turn,until:view.turn+17};
  }
  n.review={...best.reserve,turn:view.turn,other:list.find(o=>o.target.key!==city)?.target.key||null,
    order:best.hold?"先补军需与接防兵":"具备经略条件"};
  return best;
}
