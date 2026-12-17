// Render-only motion follows the fixed battle clock. No game RNG or combat state.
const TAU=Math.PI*2;
const period={infantry:36,cavalry:49,archer:63,navy:78,siege:108};
const stroke=(g,x,y,X,Y,col,w=1)=>{
  g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.strokeStyle=col;g.lineWidth=w;g.stroke();
};
const blot=(g,x,y,w,h,col)=>{
  g.beginPath();g.ellipse(x,y,w,h,0,0,TAU);g.fillStyle=col;g.fill();
};
export function drill(type,lane,enemy,tick){
  const length=period[type]||36;
  const phase=(tick+lane*13+(enemy?23:0))%length;
  const t=phase/length;
  const release=Math.round(length*.6);
  const reach=Math.max(0,1-Math.abs(t-.6)*6);
  return {t,strike:reach,release:phase===release,pull:Math.min(1,t/.57)*Math.max(0,1-(t-.6)*8)};
}

export function volleys(sim,tick,siege,attack,terrain){
  for(const sq of sim.squads){
    const enemy=sq.side==="enemy",dir=enemy?-1:1;
    const wall=siege&&sim.wall>0;
    const defend=wall&&attack===enemy;
    const ship=!siege&&terrain==="river";
    const engine=wall&&!defend&&(sq.lane===2||sq.type==="siege");
    const type=defend?"archer":engine?"siege":ship?"navy":sq.type==="navy"?"archer":sq.type;
    if(!["archer","siege","navy"].includes(type)||!drill(type,sq.lane,enemy,tick).release)continue;
    const target=sim.squads.find(x=>x.lane===sq.lane&&x.side!==sq.side);
    const tower=attack?556:164;
    const x=defend?tower:sq.x;
    const tx=wall&&!defend?tower:target.x;
    const stone=type==="siege";
    if(stone&&Math.abs(x-tx)<80)continue;
    const count=stone?1:ship?3:5;
    for(let j=0;j<count;j++){
      sim.projectiles.push({x:x+dir*(9-j*3),y:sq.y-(defend?38:stone?32:20)-j,
        tx:tx+dir*(j-2)*6,ty:wall&&!defend?target.y-27:target.y-8+j*2,
        p:0,stone,arc:Math.min(stone?340:215,Math.abs(x-tx)*.6+52)+j*8,
        color:enemy?"#ffc093":"#fff4ce"});
    }
  }
}

export function environment(g,terrain,weather,time){
  g.save();
  if(terrain==="river"){
    for(let i=0;i<100;i++){
      const x=(i*157+time*(6+i%4))%760-26,y=78+(i*19)%266;
      g.globalAlpha=.065+.065*Math.sin(time*2+i);
      stroke(g,x,y,x+10+i%19,y-.6,"#e8fbff");
    }
  }
  if(terrain==="pass"||weather==="fog"){
    for(let j=0;j<3;j++){
      const x=360+240*Math.sin(time*.18+j*3);
      const y=105+j*75;
      g.save();g.translate(x,y);g.scale(1,.21);
      const fog=g.createRadialGradient(0,0,1,0,0,320);
      fog.addColorStop(0,"#d1dbd637");fog.addColorStop(1,"#cdd6d100");
      g.fillStyle=fog;g.fillRect(-320,-320,640,640);g.restore();
    }
  }
  const snow=weather==="snow",wet=weather==="rain"||weather==="flood";
  if(snow||wet){
    g.fillStyle=snow?"#ddeaf42e":"#0e243738";g.fillRect(0,0,720,360);
    for(let j=0;j<146;j++){
      const x=(j*317+time*(snow?11:85))%740-10,y=(j*143+time*(snow?24:236)*(1+(j%7)*.08))%380-10;
      if(snow)blot(g,x+Math.sin(j+time)*4,y,.8+j%3*.3,1.2,"#f9fdfcb0");
      else stroke(g,x,y,x+3,y+10,"#c5dbe83c",.8);
    }
  }
  g.restore();
}

// Draw articulated foreground weapons in the same coordinates as the leading rank.
export function motion(g,type,cycle,size,moving,contact,enemy,lane,clock){
  const {strike,pull,t}=cycle,angle=t*TAU;
  const scale=size/70;
  g.save();g.scale(scale,scale);g.lineCap="round";
  if(type==="navy"){
    for(let j=0;j<6;j++){
      const x=-24+7.2*j,dx=Math.cos(angle)*5;
      const y=1+Math.sin(angle)*2.4-j*.28;
      stroke(g,x,-11,x+dx-4,y,"#ab8960",1.1);
      stroke(g,x+dx-4,y,x+dx-6,y+1,"#392d1e",1.8);
      if(Math.sin(angle)>0)stroke(g,x+dx-9,y+1,x+dx-4,y+1,"#f8fbeca9");
    }
    for(let n=0;n<4;n++){
      const p=(t+n*.25)%1;
      g.globalAlpha=(1-p)*.58;
      stroke(g,-20-46*p,-5-4*p,-9-30*p,-4+p,"#d8eef1",1.6);
      stroke(g,12-55*p,-10+p*8,22-20*p,-8,"#d8eef1");
    }
  }else if(type==="siege"){
    if(enemy){
      const a=-.35+pull*1.25;
      const x=2+31*Math.cos(a),y=-35-31*Math.sin(a);
      stroke(g,-9,-14,x,y,"#322518",3.6);
      stroke(g,-9,-15,x,y-1,"#b4935b",1.2);
      if(pull>.16)blot(g,x,y,4,3,"#4f4a3e");
    }else{
      stroke(g,0,-18,29+strike*12,-18,"#472b17",5);
      stroke(g,29+strike*12,-18,32+strike*12,-18,"#bca67d",6);
    }
    for(let i=0;i<3;i++){
      const x=-17+i*14,a=moving?clock*6+i:0;
      stroke(g,x-Math.cos(a)*3,-9-Math.sin(a)*3,x+Math.cos(a)*3,-9+Math.sin(a)*3,"#cfab75",.85);
    }
  }else if(type==="archer"){
    for(let i=0;i<3;i++){
      const x=20-i*13,y=-23+i%2*5;
      g.beginPath();g.moveTo(x,y-10);g.quadraticCurveTo(x+9,y,x+3,y+10);
      g.strokeStyle="#55341b";g.lineWidth=1.4;g.stroke();
      const hand=x-8*pull;
      stroke(g,x,y-10,hand,y,"#edd8b6a8",.65);stroke(g,hand,y,x+3,y+10,"#edd8b6a8",.65);
      if(pull>.12)stroke(g,hand,y,x+12,y-5,"#ebc28d",.85);
    }
  }else{
    const horse=type==="cavalry";
    for(let j=0;j<3;j++){
      const y=-17-j*5+(horse?-5:0);
      const thrust=contact?strike*(horse?16:11):0;
      const lift=contact?5-strike*5:12+Math.cos(angle+j)*3;
      const x=12-j*5+thrust;
      stroke(g,x-8,y+4,x+22,y-lift,"#452d1e",1.9);
      stroke(g,x+19,y-lift+1,x+25,y-lift-1,"#e4dbbc",1.25);
    }
    if(moving||horse&&contact)for(let i=0;i<6;i++){
      const v=(clock*(horse?1.4:.9)+i*.17+lane*.39)%1;
      g.globalAlpha=.25*(1-v);blot(g,5-i*6-v*25,-4-v*(i%3+1)*4,5+v*14,1+v*6,"#d9bd91");
    }
  }
  g.restore();
}
