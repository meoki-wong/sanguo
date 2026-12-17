// Optional, device-local trial. Do not put a participant code or study data in a save.
export const trialKey="jinglue:quanheng:trial:1";
const day=ms=>Math.floor((ms+8*3600000)/86400000);
const flags=["back","guide","restore","hidden","visible","offline","online","rotate","battle","error","storage"];
const goals=["delegate","advance","ledger","receipt"];
const validId=value=>typeof value==="string"&&/^\d{1,10}-\d{1,10}-\d{1,10}$/.test(value);
const nonNegative=n=>Number.isFinite(n)&&n>=0;
const counters=r=>r&&typeof r==="object"&&!Array.isArray(r)&&Object.values(r).every(nonNegative);
export function beginStudy(code,mode,input,now){
  return {code,mode,input,created:now,counts:{},steps:{},activeMs:0};
}
export function markStudy(row,event,now){
  if(!row||now<row.created)return;
  if(flags.includes(event))row.counts[event]=(row.counts[event]||0)+1;
  if(event==="start")row.start??=now;
  if(!row.start)return;
  if(goals.includes(event))row.steps[event]??=Math.floor((now-row.start)/1000);
  if(event==="graduate")row.graduated??=now;
  if(event==="return"&&row.graduated!=null){
    const gap=day(now)-day(row.graduated);
    if(gap===1)row.d1=true;
    if(gap===7)row.d7=true;
  }
}
export function trackTurn(row,token,turn,now){
  if(!row||!token||token!==row.run||!row.graduated)return;
  const gap=day(now)-day(row.graduated);
  if(gap<1||gap>7)return;
  row.high=Math.max(row.high||9,turn);
  if(row.high-(row.baseline??row.high)>=3)row.continued=true;
}
export function summary(row,now){
  const gap=row.graduated?day(now)-day(row.graduated):null;
  return {
    study:"qh-field-1",code:row.code,mode:row.mode,input:row.input,
    days:day(now)-day(row.created),activeMinutes:Math.floor(row.activeMs/60000),
    counts:Object.fromEntries(flags.map(k=>[k,row.counts[k]||0])),
    seconds:Object.fromEntries(goals.map(k=>[k,row.steps[k]??null])),
    started:!!row.start,graduated:!!row.graduated,observedDays:gap,
    nextDay:!!row.d1,seventhDay:!!row.d7,anotherMonth:!!row.continued
  };
}

export function fieldStudy(){
  let row,last=performance.now(),inGame=false;
  const uid=()=>crypto.getRandomValues(new Uint32Array(3)).join("-");
  const read=()=>{try{return JSON.parse(localStorage.getItem(trialKey));}catch{return null;}};
  const restore=()=>{
    const r=read();
    row=validId(r?.code)&&counters(r.steps)&&counters(r.counts)&&nonNegative(r.created)&&nonNegative(r.activeMs)
      &&["new","veteran","device"].includes(r.mode)&&["touch","precise"].includes(r.input)
      &&(!r.run||validId(r.run))&&(!r.start||nonNegative(r.start))&&(!r.graduated||nonNegative(r.graduated))?r:null;
  };
  restore();
  function persist(){
    if(!row)return;
    try{
      if(read()?.code!==row.code){restore();return;}
      localStorage.setItem(trialKey,JSON.stringify(row));
    }catch{row=null;}
  }
  function clock(){
    const n=performance.now();
    if(inGame&&row&&document.visibilityState==="visible")row.activeMs+=Math.min(30000,n-last);
    last=n;
  }
  function mark(event){
    if(!row)return;
    clock();markStudy(row,event,Date.now());persist();
  }
  window.addEventListener("storage",e=>{if(e.key===trialKey||e.key===null)restore();});
  window.addEventListener("pagehide",()=>{clock();persist();});
  window.addEventListener("pageshow",e=>{if(e.persisted&&inGame)mark("return");});
  document.addEventListener("visibilitychange",()=>{
    if(!row)return;
    last=performance.now();
    mark(document.hidden?"hidden":"visible");
    if(inGame&&!document.hidden)mark("return");
  });
  for(const event of ["online","offline","error"])window.addEventListener(event,()=>mark(event));
  window.addEventListener("unhandledrejection",()=>mark("error"));
  matchMedia("(orientation: landscape)").addEventListener("change",()=>mark("rotate"));
  setInterval(()=>{if(row&&inGame&&!document.hidden){clock();persist();}},10000);
  return {
    active:()=>!!row,
    report:()=>{clock();return row?summary(row,Date.now()):null;},
    mark,
    toggle(mode){
      if(row){
        try{localStorage.removeItem(trialKey);row=null;}catch{throw Error("浏览器阻止清除记录，请检查站点权限。");}
      }else{
        const next=beginStudy(uid(),mode,matchMedia("(pointer: coarse)").matches?"touch":"precise",Date.now());
        try{localStorage.setItem(trialKey,JSON.stringify(next));row=next;last=performance.now();}
        catch{throw Error("本机空间或权限不足，记录未开启。");}
      }
    },
    leave(){clock();inGame=false;persist();},
    enter(game,what){
      last=performance.now();inGame=true;
      if(!row)return;
      mark("start");
      const tour=game.council?.realm?.prologue;
      if(what==="begin"&&tour&&!row.graduated){
        // An opaque campaign marker, separate from the study code, survives a reload.
        tour.run=uid();row.run=tour.run;
      }
      if(what==="resume"||what==="restore")mark("restore");
      mark("return");persist();
    },
    update(before,after){
      if(!row||!inGame)return;
      const tour=after.council?.realm?.prologue,old=before.council?.realm?.prologue;
      if(after.turn!==before.turn+1){
        if(tour?.run&&tour.run===row.run&&old?.run===tour.run&&tour.done&&!old.done&&after.turn>=9){
          mark("graduate");row.baseline=after.turn;persist();
        }
        return;
      }
      if(after.battleReports?.[0]?.id!==before.battleReports?.[0]?.id)mark("battle");
      mark("advance");mark("return");
      if(tour?.run&&tour.run===row.run&&tour.done){
        if(day(Date.now())===day(row.graduated))row.baseline=Math.max(row.baseline||9,after.turn);
        else trackTurn(row,tour.run,after.turn,Date.now());
        persist();
      }
    }
  };
}
