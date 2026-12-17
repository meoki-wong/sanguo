// One navigation model for the detailed ledgers, the court, and field commands.
// Keep live controls in place. Moving form nodes would invalidate in-progress orders.
const make=(tag,label,cls)=>{
  const n=document.createElement(tag);n.textContent=label;
  if(cls)n.className=cls;
  if(tag==="button")n.type="button";
  return n;
};
const clean=s=>s.replace(/\p{Extended_Pictographic}|\ufe0f/gu,"").trim().replace(/\s+/g," ");
const $$=(n,sel)=>[...n.querySelectorAll(sel)];
const active=()=>document.body.classList.contains("quanheng");
const views={
  "court-dialog":["#court-body","#court-tabs [data-tab]","朝堂"],
  "national-dialog":[".national-body",null,"中书台"],
  "cabinet-dialog":["#cabinet-body",null,"建言"],
  "menu-dialog":["#menu-body","[data-menu]","战局"],
  "v2-inspector":["#inspector-body",null,"亲理"]
};
export function installFolios(){
  for(const [id,[selector,tabs,group]] of Object.entries(views)){
    const box=document.getElementById(id),body=box.querySelector(selector);
    const field=id==="v2-inspector";
    const bar=make("div","","folio-bar"),older=make("button","‹ 上一页"),newer=make("button","下一页 ›");
    const index=make("select","");index.setAttribute("aria-label",group+"内容索引");
    bar.append(older,index,newer);body.after(bar);
    const header=box.querySelector(".v2-dialog-head");
    const menu=make("select","","folio-menu");
    const prior=make("button","‹ 返回","folio-prior");
    let at=0,starts=[],current,trail=[],restoring=false,frame=0,reset=true;
    function tabKey(){
      if(field)return box.querySelector("#command-subject").textContent.split(" · ")[0]+"/"+(box.querySelector("#city-sections [aria-pressed=true]")?.textContent||"");
      if(!tabs)return box.dataset.page||id;
      const selected=$$(box,tabs).find(t=>t.matches('[aria-selected="true"],[aria-pressed="true"],.active,.is-active'));
      return selected?.dataset.tab||selected?.dataset.menu||box.dataset.page||id;
    }
    const list=()=>tabs?$$(box,tabs):$$(box,".national-tabs select option");
    function jump(key){
      if(tabs)list().find(b=>(b.dataset.tab||b.dataset.menu)===key)?.click();
      else {
        const nav=box.querySelector(".national-tabs select");
        if(nav){nav.value=key;nav.dispatchEvent(new Event("change"));}
      }
    }
    if(!field){
      box.classList.add("folio");
      menu.setAttribute("aria-label",group+"事务");
      menu.onchange=()=>jump(menu.value);
      prior.onclick=()=>{
        if(!trail.length){box.close();return;}
        const entry=trail.pop();restoring=true;at=entry.at;jump(entry.key);schedule();
      };
      header.prepend(prior,menu);
      const close=header.querySelector("[data-close],[data-national-close]");
      if(close)close.textContent="返回";
      box.addEventListener("cancel",e=>{
        if(active()&&trail.length){e.preventDefault();prior.click();}
      });
      box.addEventListener("close",()=>{reset=true;trail=[];current=null;at=0;});
    }
    function set(page,move=true){
      at=Math.min(Math.max(0,page),Math.max(0,starts.length-1));
      older.disabled=!at;newer.disabled=at>=starts.length-1;index.selectedIndex=at;
      if(move)body.scrollTop=starts[at]?.top||0;
    }
    older.onclick=()=>set(at-1);newer.onclick=()=>set(at+1);
    index.onchange=()=>set(index.selectedIndex);
    body.addEventListener("scroll",()=>{
      if(!active()||!body.clientHeight||!starts.length||restoring||current!==tabKey()||frame)return;
      set(starts.findLastIndex(x=>x.top<=body.scrollTop+2),false);
    },{passive:true});
    box.addEventListener("keydown",e=>{
      if(!active()||e.target.matches("input,textarea,select")||!["PageDown","PageUp"].includes(e.key))return;
      e.preventDefault();set(at+(e.key==="PageUp"?-1:1));
    });
    function layout(){
      frame=0;
      if(!active()||(!field&&!box.open)||!box.clientWidth||!body.clientHeight)return;
      const key=tabKey(),items=list();
      if(!field){
        const keys=items.map(t=>t.dataset.tab||t.dataset.menu||t.value);
        if(current&&key!==current&&!restoring&&keys.includes(current))trail.push({key:current,at});
        if(trail.length>12)trail.shift();
        menu.hidden=!keys.includes(key);
        if(!menu.hidden){
          menu.replaceChildren(...items.map((t,i)=>new Option(group+"  /  "+clean(t.textContent),keys[i])));
          menu.value=key;
        }
        prior.hidden=!trail.length;
        prior.textContent="‹ 上级";
        const close=header.querySelector("[data-close],[data-national-close]");
        if(close)close.textContent=trail.length?"完成":"返回";
      }
      if(reset||key!==current&&!restoring)at=0;
      reset=restoring=false;current=key;
      for(const el of $$(body,"h2,h3,h4,.v2-card strong,.v2-office-card strong,.v2-list-item strong,.v2-build-card b")){
        for(const child of el.childNodes)if(child.nodeType===Node.TEXT_NODE&&/\p{Extended_Pictographic}/u.test(child.data)){
          const label=clean(child.data);
          if(label)child.data=label;
        }
      }
      // Measure in one pass. Prefer breaks at the start of a complete action or
      // card. Oversized cards are divided between their rows, never through inputs.
      const h=body.clientHeight,limit=body.scrollHeight-h;
      const origin=body.getBoundingClientRect().top-body.scrollTop;
      const candidates=$$(body,"h2,h3,h4,summary,.v2-card,.v2-card-head,.national-card,.v2-list-item,.v2-office-card,button,select,input,textarea,label,p,tr,details,fieldset,.v2-muted");
      const spans=[],titles=[];
      for(const node of candidates){
        const rect=node.getBoundingClientRect();
        if(!rect.height||!rect.width)continue;
        const top=Math.floor(rect.top-origin);
        if(node.matches("h2,h3,h4,summary,.v2-card-head,.v2-office-card")){
          const name=clean(node.querySelector("strong,h3,h4")?.textContent||node.textContent).split(/[（·｜]/)[0].slice(0,12);
          if(name)titles.push({top,name});
        }
        if(rect.height<h*.80)spans.push({top,bottom:top+Math.ceil(rect.height),atomic:node.matches("button,select,input,textarea,summary")});
      }
      starts=[{top:0}];
      let y=0;
      while(y<limit-1){
        const edge=y+h-8;
        let stop=edge;
        for(const span of spans)if(span.top>y+h*.4&&span.top<edge&&span.bottom>edge)stop=Math.min(stop,span.top);
        for(const span of spans)if(span.atomic&&span.top<stop&&span.bottom>stop)stop=Math.min(stop,span.top);
        y=Math.min(limit,Math.max(y+Math.max(1,h*.25),stop-6));
        starts.push({top:y});
      }
      index.replaceChildren(...starts.map(({top},i)=>{
        const title=titles.findLast(t=>t.top<=top+38)?.name||titles.find(t=>t.top>=top)?.name||group;
        return new Option((i+1)+" / "+starts.length+"　"+title,String(i));
      }));
      set(at);
    }
    function schedule(){if(!frame)frame=requestAnimationFrame(layout);}
    const obs=new MutationObserver(schedule);
    obs.observe(body,{childList:true,subtree:true,attributes:true,attributeFilter:["open","hidden","aria-expanded"]});
    obs.observe(box,{attributes:true,attributeFilter:["open","data-page","data-collapsed"]});
    new ResizeObserver(schedule).observe(body);
    body.addEventListener("load",schedule,true);
  }
}
