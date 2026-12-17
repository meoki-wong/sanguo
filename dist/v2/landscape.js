// Rebuild routes on a simulation change. The ambient loop only interpolates the visible convoy sprites.
import {riverFleet} from "./terrain-details.js";
import {observable} from "./recon.js";
export function landscape(positions,edges,redraw) {
  const navy=new Image();
  navy.onload=redraw;
  navy.src=new URL("../assets/battle-formations.webp",import.meta.url);
  const hosts = new Image();
  hosts.onload = redraw;
  hosts.src = new URL("../assets/hosts.webp",import.meta.url);
  let cached, routes=[];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  function update(state) {
    cached=state;
    routes=[];
    const add=(from,to,type)=>{
      const a=positions.get(from), b=positions.get(to);
      if (a && b) routes.push({ a,b,type });
    };
    for(const t of state.council?.dynasty?.merchants||[])add(t.to,t.from,"exchange");
    for (const r of state.council?.migrations || []) add(r.from,r.to,"refugees");
    for (const [from,to] of Object.entries(state.supplyLinks || {})) add(from,to,"supply");
    if(state.council?.tradeRoads){
      for(const [from,to] of state.council.tradeRoads)add(from,to,"trade");
      return;
    }
    const merchants = new Set();
    for (const [a,b,kind] of edges) {
      const source=state.cities[a], dest=state.cities[b];
      if (source.owner!==dest.owner || kind==="river" || merchants.has(source.owner)
        || state.sieges[a] || state.sieges[b] || source.publicOrder<65 || dest.publicOrder<65
        || !source.buildings.market || Math.hypot(positions.get(a)[0]-positions.get(b)[0],positions.get(a)[1]-positions.get(b)[1]) < 43) continue;
      merchants.add(source.owner);
      add(a,b,"trade");
    }
  }
  return (ctx,state,zoom,scale,overlay,interpolate)=>{
    if (!hosts.naturalWidth) return;
    if (cached!==state) update(state);
    const t=state.weatherFxEnabled===false || reduce.matches ? 0 : performance.now() / 1000;
    const pixel=1/(scale*zoom);
    const atlas=(x,y,i,size,left)=>{
      const w=hosts.naturalWidth/2, h=hosts.naturalHeight/2;
      ctx.save();
      ctx.translate(x,y);
      ctx.scale((left?-1:1)*pixel,pixel);
      ctx.drawImage(hosts,(i%2)*w+2,(i>>1)*h+2,w-4,h-4,-size*.5,-size*.85,size,size);
      ctx.restore();
    };
    for(const trip of state.council?.realm?.cargo||[]){
      if(![trip.seller,trip.buyer].includes(state.player))continue;
      const a=positions.get(trip.from),b=positions.get(trip.to);
      if(!a||!b)continue;
      const fraction=Math.max(.12,1-(trip.due-state.turn)/(trip.rerouted?2:3));
      const x=a[0]+fraction*(b[0]-a[0]),y=a[1]+fraction*(b[1]-a[1]);
      ctx.save();
      ctx.lineWidth=4*pixel;ctx.strokeStyle="#31261494";
      ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
      ctx.setLineDash([6*pixel,4*pixel]);ctx.lineDashOffset=-t*8*pixel;
      ctx.strokeStyle=trip.rerouted?"#ffab60":"#fae5a0";ctx.lineWidth=2*pixel;ctx.stroke();ctx.restore();
      if(zoom>1||overlay==="supply"){
        atlas(x,y,3,36,a[0]>b[0]);
        ctx.save();ctx.fillStyle="#162821d9";ctx.fillRect(x-24*pixel,y+6*pixel,48*pixel,17*pixel);
        ctx.font="600 "+12*pixel+"px serif";ctx.fillStyle="#ffe7a5";ctx.textAlign="center";
        ctx.fillText(trip.size+" 石",x,y+19*pixel);ctx.restore();
      }
    }
    for (const [i,{a,b,type}] of routes.entries()) {
      const length = Math.hypot(b[0]-a[0],b[1]-a[1])/pixel;
      if (length<57 || (state.lowDetail&&type==="trade") || (type==="trade" && zoom<1.13 && scale<1)) continue;
      const cycle=(t*.057+i*.317+.25)%1;
      const r=.19+.62*(.5-.5*Math.cos(cycle*Math.PI*2));
      const x=a[0]+r*(b[0]-a[0]), y=a[1]+r*(b[1]-a[1]);
      atlas(x,y,3,Math.min(31,16+zoom*3),(a[0]>b[0]) !== (cycle>.5));
      if(type!=="trade"){
        ctx.save();
        ctx.font="bold "+11*pixel+"px serif";
        ctx.textAlign="center";
        ctx.fillStyle="#27221d";
        ctx.fillText(type==="supply"?"辎重":type==="exchange"?"互市":"流民",x,y+15*pixel);
        ctx.restore();
      }
    }
    if(zoom>=1.24&&!state.lowDetail&&overlay!=="economy")for(const c of Object.values(state.cities)){
      if(!state.sieges[c.key]&&!c.recruitment&&!state.council?.operation?.axes.includes(c.key)&&!state.council?.wings?.some(w=>w.axes.includes(c.key)))continue;
      const [x,y]=positions.get(c.key);
      const xOff=c.troops>1800?35:29;
      atlas(x-xOff*pixel,y+pixel*10,c.troopType==="cavalry"?1:0,Math.min(46,xOff+zoom*2),false);
    }
    for(const army of state.armies) {
      if(army.troops<=0||!observable(state,state.player,army))continue;
      const pos=interpolate(army);
      if(!pos)continue;
      const left=positions.get(army.to)?.[0] < pos[0];
      const size=Math.max(25,Math.min(57,21+zoom*6+army.troops/290));
      const x=pos[0]+(left?1:-1)*pixel*9, y=pos[1]-pixel*(12+Math.sin(t*5)*.8);
      if(army.stance!=="besiege" && t) {
        for(let i=0;i<6;i++){
          const age=(t*1.5+i/6)%1;
          ctx.fillStyle="rgba(206,177,124,"+(.38*(1-age))+")";
          ctx.beginPath();
          ctx.arc(x+(left?1:-1)*(size*.3+age*21)*pixel,y-age*pixel*15, (age*5+2)*pixel,0,Math.PI*2);
          ctx.fill();
        }
      }
      if(army.troopType==="navy"){
        if(navy.naturalWidth){
          ctx.save();ctx.translate(x,y);ctx.scale((left?-1:1)*pixel,pixel);
          ctx.drawImage(navy,7,654,610,503,-size*.6,-size*.75,size*1.2,size);ctx.restore();
        }else riverFleet(ctx,x,y,left,size*pixel,t);
      }
      else {
        const kind=army.troopType==="cavalry"?1:army.troopType==="archer"?2:0;
        if(army.troops>1800 && zoom>1.4)atlas(x+(left?1:-1)*pixel*size*.52,y-size*pixel*.34,kind,size*.75,left);
        atlas(x,y,kind,size,left);
      }
    }
    for (const key of Object.keys(state.sieges)) {
      const pos=positions.get(key);
      if(!pos)continue;
      for(let k=0;k<9;k++){
        const age=(t*.34+k/9)%1;
        ctx.fillStyle="rgba(51,36,24,"+(.45*(1-age))+")";
        ctx.beginPath();
        ctx.arc(pos[0]+age*age*29*pixel,pos[1]-(12+age*50)*pixel,(4+age*9)*pixel,0,Math.PI*2);
        ctx.fill();
      }
    }
  };
}
