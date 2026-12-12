// No network requests, model payloads or save content. Deleting the preference deletes all counters.
export function observations() {
  const key = "jinglue:local-observations";
  const labels = { begin:"开局", restore:"导入", resume:"续玩", policy:"首次颁策", season:"月结", war:"会战", end:"结局", error:"运行异常", storage:"存档异常" };
  let rows;
  try { rows = JSON.parse(localStorage.getItem(key)); } catch { rows=null; }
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
  window.addEventListener("error",()=>hit("error"));
  window.addEventListener("unhandledrejection",()=>hit("error"));
  return { hit, active, toggle(){ rows = rows ? null : {}; sync(); },
    summary:()=>rows ? Object.entries(labels).map(([k,v])=>v+" "+(rows[k] || 0)).join("　") : "" };
}
