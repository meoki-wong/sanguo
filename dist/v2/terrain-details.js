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
