// No network requests, model payloads or save content. Deleting the preference deletes all counters.
export function observations() {
  const key = "jinglue:local-observations";
  const labels = { begin:"开局", restore:"导入", resume:"续玩", policy:"首次颁策", season:"月结", war:"会战", end:"结局", error:"运行异常", storage:"存档异常",tour:"开始序章",graduate:"完成序章",quarter:"完成首季" };
  let rows;
  try { rows = JSON.parse(localStorage.getItem(key)); } catch { rows=null; }
  if(!rows||typeof rows!=="object"||Array.isArray(rows))rows=null;
  const active = () => !!rows;
  const sync = () => {
    try { rows ? localStorage.setItem(key, JSON.stringify(rows)) : localStorage.removeItem(key); }
    catch { rows = null; }
  };
  const hit = name => {
    if (!rows || !Object.hasOwn(labels,name)) return;
    rows[name] = (Number(rows[name]) || 0) + 1;
    sync();
  };
  const sample=(type,elapsed)=>{
    if(!rows||!Number.isFinite(elapsed)||elapsed<0)return;
    const values=Array.isArray(rows[type])?rows[type]:[];
    rows[type]=[...values.slice(-119),Math.round(elapsed)];
    sync();
  };
  const digest=type=>{
    const values=Array.isArray(rows?.[type])?rows[type].filter(x=>Number.isFinite(x)&&x>=0).sort((a,b)=>a-b):[];
    return {samples:values.length,p95ms:values.length?values[Math.ceil(values.length*.95)-1]:null};
  };
  const diagnostics=()=>{
    if(!rows)return;
    const result={edition:"山河与人心",schema:1,input:matchMedia("(pointer:coarse)").matches?"touch":"precise",
      counts:Object.fromEntries(Object.keys(labels).map(k=>[k,Number(rows[k])||0])),
      ordinary:digest("ordinary"),combat:digest("combat")};
    const a=document.createElement("a");
    const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}));
    a.download="jinglue-diagnostics.json";a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  };
  window.addEventListener("error",()=>hit("error"));
  window.addEventListener("unhandledrejection",()=>hit("error"));
  return { hit, active, sample, diagnostics, toggle(){ rows = rows ? null : {}; sync(); },
    summary:()=>rows ? Object.entries(labels).map(([k,v])=>v+" "+(rows[k] || 0)).join("　") : "" };
}
