import {population} from "./households.js";
import {clamp} from "./constants.js";

// A mandate binds the first three seasons. Payment and the test for success
// are deliberately separate so an intervening invasion can change the result.
const stories={
  "190/jiu":["淮南西望","汝南商路暴露，仓吏请在西进前划出三季军粮。","runan","trade","wall"],
  "194/yuan":["河北分权","边将求兵，宗亲希望储君先掌印。","ye","court","train"],
  "199/biao":["荆襄分利","商队要护卫，荆州各郡也在等来年的种粮。","xiangyang","trade","farm"],
  "208/liu":["江夏孤舟","城外流民聚集，城内守军催修江堤。","jiangxia","farm","wall"],
  "234/shu":["北伐去留","汉中征夫久役，军府要求再训一军。","nanzheng","train","rest"],
  "265/jin":["一江之隔","新附各郡未定，江边军营已在备舟。","jiangzhou","rest","train"]
};
export const routes={
 trade:["护送互市",9,6,"有商货入仓","国库 +25，州牧权势 +4"],
 wall:["固城浚壕",14,3,"守住本郡","城防 +65，守备军心 +5"],
 court:["储君摄政",12,4,"有在朝储君","储君功绩 +10，正统 +5"],
 train:["调训边军",8,15,"守住本郡且有 800 兵","训练 +9，民怨 +5"],
 farm:["安置流民",6,18,"治安至少 65","安置 180 人，劳力损失 −80"],
 rest:["轮换休整",10,8,"境内无围城","厌战 −12，民怨 −10"]
};
export function mandate(s){
 const r=s.council.realm,list=stories[s.year+"/"+s.player];
 if(!list||s.turn>=r.start+27)return null;
 const [title,story,key,...choices]=list;
 const town=s.cities[key]?.owner===s.player?key:Object.values(s.cities).find(c=>c.owner===s.player)?.key;
 if(!town)return null;
 return {title,story,town,choices};
}
export function enact(s,kind){
 const m=mandate(s),r=s.council.realm;
 if(!m?.choices.includes(kind)||r.pursuit||s.outcome!=="ongoing"||s.turn>=r.start+9)throw Error("已过立策之时。");
 const f=s.factions[s.player],t=routes[kind];
 if(f.treasury<t[1]||f.grain<t[2])throw Error("国库不足以承担首季支出。");
 f.treasury-=t[1];f.grain-=t[2];
 r.pursuit={kind,at:s.turn,town:m.town,phase:0,results:[]};
}
// Keep the estimate in the draft. A receipt always reports the effective
// change, including partially filled buildings and zero remaining labour loss.
function measures(kind,c,f,g,heir,d){
  return ({
    trade:{国库:f.treasury,...(g?{州牧权势:g.influence||0}:{})},
    wall:{城防:c.wall,军心:c.morale??65},
    court:{储君功绩:heir?.merit||0,正统:d.legitimacy},
    train:{训练:c.training,民怨:c.unrest||0},
    farm:{安置:population(c),劳力损失:c.lostLabor||0},
    rest:{厌战:f.fatigue||0,民怨:c.unrest||0}
  })[kind];
}
export function renewal(s,kind){
 const policy=s.council.policy,cap=s.council.realm.caps||policy;
 const [,cash,grain]=routes[kind],f=s.factions[s.player];
 const coins=Math.max(0,Math.ceil(cash+Math.max(cap.retainCoins,policy.retainCoins)-f.treasury));
 const food=Math.max(0,Math.ceil(grain+Math.max(cap.retainGrain,policy.retainGrain)-f.grain));
 return [coins?"缺 "+coins+" 钱":"",food?"缺 "+food+" 石":""].filter(Boolean).join("、");
}
export function reviewMandate(s,notify){
 const r=s.council.realm,x=r.pursuit;
 if(!x||x.phase>=3||s.turn<r.start+9*(x.phase+1))return;
 const c=s.cities[x.town],f=s.factions[s.player],d=s.council.dynasty;
 const [name,cash,grain,condition]=routes[x.kind];
 const heir=s.officers[s.council.rule.heir],g=s.governors[c.region];
 const since=Math.max(x.at,r.start+x.phase*9);
 const achieved={
   trade:r.history.some(t=>t.seller===s.player&&t.closed>since&&t.result==="履约"),
   wall:true,court:heir?.faction===s.player&&!heir.capturedBy&&!heir.armyId&&!heir.retired&&!heir.transferringTo&&s.cities[heir.city]?.owner===s.player,
   train:c.troops>=800,farm:c.publicOrder>=65,
   rest:!Object.values(s.cities).some(z=>z.owner===s.player&&s.sieges[z.key])
 };
 let report;
 if(c.owner!==s.player)report="辖地已失，后续停止";
 else if(!achieved[x.kind])report="未达到条件 · "+condition;
 else {
   const before=measures(x.kind,c,f,g,heir,d);
   if(x.kind==="trade"){f.treasury+=25;if(g)g.influence=clamp((g.influence||0)+4,0,100);}
   if(x.kind==="wall"){c.wall=Math.min(c.wallMax,c.wall+65);c.morale=Math.min(100,(c.morale??65)+5);}
   if(x.kind==="court"){heir.merit=(heir.merit||0)+10;d.legitimacy=Math.min(100,d.legitimacy+5);}
   if(x.kind==="train"){c.training=Math.min(100,c.training+9);c.unrest=Math.min(100,(c.unrest||0)+5);}
   if(x.kind==="farm"){c.civilians=population(c)+180;c.lostLabor=Math.max(0,(c.lostLabor||0)-80);}
   if(x.kind==="rest"){f.fatigue=Math.max(0,f.fatigue-12);c.unrest=Math.max(0,(c.unrest||0)-10);}
   const after=measures(x.kind,c,f,g,heir,d);
   report=Object.keys(after).map(k=>[k,Number((after[k]-before[k]).toFixed(2))])
     .filter(([,amount])=>amount!==0).map(([k,v])=>k+" "+(v>0?"+":"")+v).join("，")||"已达上限，本季无增减";
 }
 x.phase++;
 if(c.owner!==s.player)x.phase=3;
 if(x.phase<3){
   const gap=renewal(s,x.kind);
   if(!gap){
     f.treasury-=cash;f.grain-=grain;
     report+="，续拨 "+cash+" 钱 "+grain+" 石";
   }else{x.phase=3;report+="，留足库底后"+gap+"，停止续拨";}
 }
 const line={turn:s.turn,text:name+" · "+report};
 x.results.push(line);notify(line.text);
}
export function validMandate(s){
 const {pursuit:x,caps}=s.council.realm;
 const whole=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
 if(caps&&(!["coins","grain","civil","retainCoins","retainGrain"].every(k=>whole(caps[k],999))||!whole(caps.columns,20)||!whole(caps.recruits,9999)))return false;
 return !x||(Object.hasOwn(routes,x.kind)&&Object.hasOwn(s.cities,x.town)&&whole(x.at,s.turn)&&whole(x.phase,3)
   &&Array.isArray(x.results)&&x.results.length<=3&&x.results.every(l=>typeof l?.text==="string"&&whole(l.turn,s.turn)));
}
