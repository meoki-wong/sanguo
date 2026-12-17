import {cityByKey,cityNameV2,clamp,isHostileV2} from "./constants.js";
import {population} from "./households.js";
import {report,secede} from "./national-council.js";
import {remember} from "./strategy.js";
import {provinces} from "./dynasty.js";

export const goods={iron:"铁",timber:"木",salt:"盐",silk:"丝",medicine:"药"};
export function employment(c) {
  const total=population(c),workers=Math.floor(total*.56);
  const traders=Math.floor(workers*(.07+c.buildings.market*.025));
  const craft=Math.floor(workers*(.06+c.buildings.workshop*.02));
  const uprooted=Math.min(workers-traders-craft,Math.floor(workers*(c.devastation||0)/240));
  return {total,traders,craft,uprooted,farm:workers-traders-craft-uprooted,dependents:total-workers};
}
export function product(c){
  if(c.specialty==="arsenal"||/关陇/.test(c.region))return "iron";
  if(c.specialty==="shipyard"||/岭南/.test(c.region))return "timber";
  if(/巴蜀/.test(c.region))return "medicine";
  return /江东|荆襄/.test(c.region)?"silk":"salt";
}
export function reap(world,s,events) {
  const d=s.council.dynasty;
  const cities=Object.values(s.cities);
  for(const f of Object.values(s.factions)){
    const seats=cities.filter(c=>c.owner===f.key&&!s.sieges[c.key]);
    const g=f.goods??={iron:0,timber:0,salt:0,silk:0,medicine:0};
    let earnings=0,healed=0;
    const policy=f.key===s.player?d.aim:"balance";
    for(const c of seats){
      const type=product(c);
      const staffed=employment(c);
      if(c.publicOrder>=45&&staffed.craft>=300&&f.grain>=1){
      g[type]=Math.min(240,g[type]+1+Math.floor(c.buildings.workshop/3));
      if(policy==="fields"&&staffed.farm>=5000&&c.buildings.farm>=2)f.grain++;
      if(g.iron&&c.buildings.workshop&&(c.gear||0)<14){g.iron--;c.gear=(c.gear||0)+1;}
      if(g.timber&&c.wall<c.wallMax){g.timber--;c.wall=Math.min(c.wallMax,c.wall+10);}
      if(g.salt&&c.unrest>=10){g.salt--;c.unrest-=2;}
      if(g.medicine&&f.wounded>0){
        const num=Math.min(f.wounded,50+c.buildings.academy*12);
        g.medicine--; f.wounded-=num;healed+=num;
        c.civilians=population(c)+num;
        c.lostLabor=Math.max(0,(c.lostLabor||0)-num);
      }
      if(g.silk&&c.buildings.market>0&&f.trades>0){g.silk--;earnings+=policy==="commerce"?3:2;}
      }
      if(c.troops>0){
        c.arrears=f.treasury<=0?Math.min(6,(c.arrears||0)+1):Math.max(0,(c.arrears||0)-2);
        if(c.arrears>=2)c.morale=Math.max(10,c.morale-6);
        if(c.arrears===2&&c.owner===s.player)report(s,events,"arrears",c.key,cityNameV2(world,c.key)+"已欠饷两月，军心下降。请补充国库或裁军。",true);
        if(c.arrears>=4&&c.morale<42&&s.council.factions[c.owner]?.city!==c.key&&c.owner!=="local-"+c.key){
          c.arrears=0;
          secede(world,s,c.key,events,"mutiny");
        }
      }
    }
    f.treasury+=earnings;
    if(f.key===s.player)d.market={earnings,healed};
  }
  for(const trip of d.merchants){
    if(trip.due>s.turn)continue;
    const a=s.cities[trip.from],b=s.cities[trip.to];
    const open=a.owner===s.player&&b.owner===trip.other&&!s.sieges[a.key]&&!s.sieges[b.key];
    const f=s.factions[s.player];
    if(open){
      if(trip.type==="grain")f.grain+=trip.size;
      else f.goods[trip.type]+=trip.size;
    }else{
      const other=s.factions[trip.other];
      if(trip.type==="grain")other.grain+=trip.size;
      else other.goods[trip.type]+=trip.size;
    }
    report(s,events,"market",a.key,cityNameV2(world,b.key)+(open?"商队到达，入库 "+trip.size+" "+(goods[trip.type]||"粮"):"商路被截，货物退回卖方，运费损失。"));
  }
  d.merchants=d.merchants.filter(t=>t.due>s.turn);
}
export function purchase(world,s,from,to,type){
  const n=structuredClone(s),a=n.cities[from],b=n.cities[to],d=n.council.dynasty;
  if(!d||s.outcome!=="ongoing"||a?.owner!==s.player||!b||a.owner===b.owner||
    !cityByKey(world,from).links.includes(to)||n.sieges[from]||n.sieges[to]||
    !n.council.compacts?.some(r=>r.type==="trade"&&r.other===b.owner&&r.until>s.turn&&!r.blocked))throw Error("须有接壤通路与生效的互市约。");
  const buyer=n.factions[s.player],seller=n.factions[b.owner];
  if(buyer.treasury<12||d.merchants.length>=3)throw Error("需 12 钱，最多三支商队在途。");
  const food=type==="grain",size=food?24:4;
  if(!food&&!Object.hasOwn(goods,type)||!(food?seller.grain>=84:seller.goods?.[type]>=size))throw Error("对方没有可出口的余货。");
  if(food)seller.grain-=size;else seller.goods[type]-=size;
  buyer.treasury-=12;seller.treasury+=10;
  d.merchants.push({type,size,from,to,other:b.owner,due:s.turn+3});
  remember(n,b.owner,s.player,2,"互通有无");
  return n;
}
export function offers(world,s){
  const list=[];
  for(const c of provinces(s)){
    if(s.sieges[c.key])continue;
    for(const k of cityByKey(world,c.key).links){
      const f=s.factions[s.cities[k].owner];
      if(s.sieges[k]||!s.council.compacts?.some(r=>r.type==="trade"&&r.other===f.key&&r.until>s.turn&&!r.blocked))continue;
      for(const type of ["grain",...Object.keys(goods)])if(type==="grain"?f.grain>=84:f.goods?.[type]>=4)
        list.push({from:c.key,to:k,type,other:f.key});
    }
  }
  return list;
}

export function reconcile(world,s,id){
  const n=structuredClone(s),c=n.cities[id],r=n.council.factions[c?.owner],f=n.factions[n.player];
  if(!r||n.outcome!=="ongoing"||r.former!==n.player||r.city!==id||n.sieges[id]||n.armies.some(a=>a.faction===c.owner||a.targetCity===id)
     ||Object.values(n.cities).filter(t=>t.owner===c.owner).length!==1||!cityByKey(world,id).links.some(k=>n.cities[k].owner===n.player))
     throw Error("只能招抚接壤、未交战且仅有一城的本国离部。");
  const key=c.owner,local=n.factions[key];
  if(f.treasury<60||f.grain<50||local.morale>80)throw Error("招抚需 60 钱 50 粮，且对方士气不高于 80。");
  f.treasury-=60;f.grain-=50;
  for(const o of Object.values(n.officers))if(o.faction===key&&!o.capturedBy){o.faction=n.player;o.loyalty=55;}
  c.owner=n.player;c.unrest=35;c.publicOrder=55;c.commander=null;c.governor=null;
  delete n.council.factions[key];
  n.council.transitions[id]={at:n.turn,from:key,policy:"shared",progress:0,pressure:40,warned:null,finished:null,signed:true};
  report(n,null,"amnesty",id,cityNameV2(world,id)+"接受招安，承诺地方共治三月。");
  return n;
}
