// Small isometric settlements are painted in world space, separate from selectable city names.
export function hinterland(ctx,state,positions,zoom,scale,season,overlay) {
  if(!state.council||zoom<1.52||state.lowDetail)return;
  ctx.save();
  ctx.globalAlpha=Math.min(.95,(zoom-1.4)*1.8);
  const unit=Math.min(1.15,1.86/(zoom*scale));
  let index=0;
  for(const c of Object.values(state.cities)){
    const [x,y]=positions.get(c.key), block=state.sieges[c.key]||c.devastation>42;
    const farming=c.buildings.farm,work=c.buildings.market;
    const direction=(index++%2?1:-1);
    ctx.save();
    ctx.translate(x,y);ctx.scale(unit,unit);
    const plot=(x,y,w,h,color)=>{
      ctx.fillStyle=color;ctx.beginPath();
      ctx.moveTo(x,y);ctx.lineTo(x+w,y+w*.42);ctx.lineTo(x+w-h,y+(w+h)*.42);
      ctx.lineTo(x-h,y+h*.42);ctx.closePath();ctx.fill();
    };
    ctx.save();
    ctx.translate(direction*14,12);
    const fields=block?["#7e6449","#675443"]:season==="autumn"?["#c39c4a","#a08543"]:
      season==="winter"?["#b6b0a0","#938d7b"]:["#7e8944","#58683a"];
    for(let i=0;i<Math.min(6,2+farming);i++){
      const dx=i%3*6-Math.floor(i/3)*7,dy=(i%3+Math.floor(i/3))*3;
      plot(dx,dy,5.7,6,fields[i%2]);
      for(let j=0;j<3;j++)plot(dx+j*1.9,dy+j*.798,.35,6,"#eedf9669");
    }
    for(let i=0;i<Math.min(work+1,5);i++){
      const dx=(i%3)*5-9,dy=Math.floor(i/3)*3;
      plot(dx,dy,6,2,"#2a281f70");
      ctx.fillStyle=block?"#795b45":"#d4bb87";
      ctx.fillRect(dx-1,dy-2,3.5,2.3);
      plot(dx-.1,dy-4,4,2.5,block?"#453c35":"#494337");
    }
    ctx.restore();
    if(c.specialty==="shipyard"||c.troopType==="navy"){
      ctx.translate(-direction*18,8);
      for(let i=0;i<2;i++){
        plot(0,i*4,8,2,"#503923");
        ctx.fillStyle="#493a26";ctx.fillRect(3,i*4-4,.55,7);
        ctx.fillStyle="#eee4bd";ctx.beginPath();ctx.moveTo(4,i*4-4);ctx.lineTo(7,i*4+1);ctx.lineTo(4,i*4);ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

export function rampart(ctx,x,H,ratio,t,side){
  ctx.save();
  const gap=Math.max(0,20-ratio*55);
  ctx.fillStyle="#180e0855";
  ctx.fillRect(x-11,45,33,H-83);
  const fill=ctx.createLinearGradient(x-14,0,x+14,0);
  fill.addColorStop(0,"#4d4336");fill.addColorStop(.22,"#83765e");fill.addColorStop(.26,"#b09d78");
  fill.addColorStop(.79,"#897a5f");fill.addColorStop(.83,"#4e4438");fill.addColorStop(1,"#322e26");
  for(let y=44;y<H-42;y+=9){
    if(Math.abs(y-H/2)<gap)continue;
    ctx.fillStyle=fill;ctx.fillRect(x-14,y,28,9);
    ctx.fillStyle="#3b33295e";ctx.fillRect(x-13,y,26,1);
    ctx.fillStyle="#d2bd8f";ctx.fillRect(x+side*11-2,y,5,5);
    ctx.fillStyle="#594b39";ctx.fillRect(x+side*11-2,y+4,5,2);
  }
  for(const y of [48,H/2,H-48]){
    if(!ratio&&y===H/2)continue;
    ctx.fillStyle="#20191299";ctx.fillRect(x-18,y-10,43,28);
    for(let i=0;i<4;i++){
      ctx.fillStyle=["#342b22","#705039","#26292a","#495153"][i];
      ctx.fillRect(x-20+i*3,y-14+i*3,40-i*6,28-i*6);
    }
    ctx.fillStyle="#ad9462";ctx.fillRect(x-16,y-1,32,2);
  }
  if(ratio<.85)for(let i=0;i<13;i++){
    const age=(t*.42+i/13)%1;
    ctx.fillStyle="rgba(39,31,26,"+(.35*(1-age))+")";
    ctx.beginPath();ctx.arc(x+age*age*33,H/2-85*age,5+age*14,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
}

// Each standard is planted behind its formation. Cloth is sampled along the mast,
// with the free end lagging behind the wind. Dust and wakes follow the troop type.
export function unitDetail(ctx,x,y,size,unit,kind,t,remaining){
  const dir=unit.side==="player"?-1:1;
  ctx.save();
  ctx.translate(x,y);ctx.scale(dir*size/60,size/60);
  if(kind==="navy"){
    ctx.strokeStyle="rgba(212,239,225,.49)";
    for(let i=0;i<4;i++){
      const f=(t*1.2+i/4)%1;
      ctx.globalAlpha=1-f;
      ctx.beginPath();ctx.moveTo(4+f*28,4);ctx.lineTo(28+f*30,-1-f*10);ctx.stroke();
    }
  }else{
    for(let i=0;i<8;i++){
      const f=(t*(kind==="cavalry"?1.23:.67)+i*.125+unit.lane*.31)%1;
      ctx.globalAlpha=.23*(1-f)*remaining;
      ctx.fillStyle="#dcc49a";
      ctx.beginPath();ctx.ellipse(8+f*34,4-15*f+i%3*3,3+f*10,3+f*5,-.2,0,Math.PI*2);ctx.fill();
    }
  }
  ctx.globalAlpha=1;
  if(unit.lane===2||unit.elite&&unit.lane===0){
    ctx.translate(12,-8);
    ctx.strokeStyle="#342519";ctx.lineWidth=1.8;
    ctx.beginPath();ctx.moveTo(0,5);ctx.lineTo(0,-58);ctx.stroke();
    ctx.fillStyle="#f5d296";ctx.fillRect(-1.6,-60,3.2,4);
    const edge=(i,low)=>-55+low+(Math.sin(i*.35-t*5)+Math.cos(i*.16-t*2))*i*.09;
    for(let i=0;i<26;i++){
      ctx.fillStyle=unit.color||"#8a4728";
      ctx.fillRect(i,edge(i,0),1.3,15);
      ctx.fillStyle="rgba(14,11,8,"+(.19+.17*Math.sin(i*.35-t*5))+")";
      ctx.fillRect(i,edge(i,0),1.3,15);
      ctx.fillStyle="#ecd399";
      ctx.fillRect(i,edge(i,1),1.1,.8);ctx.fillRect(i,edge(i,14),1.1,.8);
    }
    ctx.translate(8,-47);ctx.rotate(Math.PI/4);ctx.fillRect(-3,-3,6,6);
  }
  ctx.restore();
}

export function riverFleet(ctx,x,y,left,size,clock){
  ctx.save();
  ctx.translate(x,y);ctx.scale((left?-1:1)*size/42,size/42);
  ctx.strokeStyle="#fff7d4aa";ctx.lineWidth=1.25;
  for(let i=0;i<3;i++){
    const p=(clock*.6+i/3)%1;
    ctx.globalAlpha=1-p;
    ctx.beginPath();ctx.moveTo(-5-p*16,-4-p*3);ctx.lineTo(-27-p*10,3+p*3);ctx.stroke();
  }
  ctx.globalAlpha=1;
  const poly=(fill,a)=>{ctx.fillStyle=fill;ctx.beginPath();a.forEach(([u,v])=>ctx.lineTo(u,v));ctx.closePath();ctx.fill();};
  poly("#392a20",[[-20,-9],[13,-7],[22,-13],[16,-2],[-11,0]]);
  poly("#977047",[[-17,-8],[16,-8],[13,-5],[-13,-4]]);
  ctx.fillStyle="#503324";ctx.fillRect(-3,-32,1.6,25);
  poly("#e9cf92",[[-1,-30],[10,-24],[13,-13],[-1,-10]]);
  poly("#bd9d65",[[-4,-25],[-12,-19],[-15,-11],[-4,-11]]);
  poly("#95301e",[[-3,-33],[-16,-32+Math.sin(clock*4)],[-3,-28]]);
  ctx.restore();
}

export function siegeEngine(ctx,size,t){
  ctx.save();
  ctx.scale(size/64,size/64);
  const beam=(x,y,a,b,w)=>{
    for(const [width,fill] of [[w+2,"#201a12"],[w,"#977148"],[w/3,"#d7ac76"]]){
      ctx.strokeStyle=fill;ctx.lineWidth=width;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();
    }
  };
  for(const x of [-18,15]){
    ctx.fillStyle="#30231a";ctx.beginPath();ctx.arc(x,-4,7,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#b7996a";ctx.lineWidth=1.5;ctx.stroke();
    for(let i=0;i<4;i++){
      const a=i*Math.PI*.5;
      beam(x,-4,x+5*Math.cos(a),-4+5*Math.sin(a),.6);
    }
  }
  beam(-26,-10,23,-10,5);beam(-18,-10,-5,-31,3);beam(11,-10,-5,-31,3);
  ctx.translate(-5,-31);
  const phase=(t*.65)%1;
  ctx.rotate(.55+1.3*Math.min(1,phase*6)*(1-phase));
  beam(-30,0,12,0,3);
  ctx.fillStyle="#463529";ctx.fillRect(9,-4,9,8);
  ctx.beginPath();ctx.arc(-30,0,4,0,Math.PI*2);ctx.fill();
  ctx.restore();
}
