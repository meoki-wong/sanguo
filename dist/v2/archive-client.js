import {seal,unseal} from "./cloud-save.js";
const status={401:"登录码无效。",409:"另一台设备已更新，重新登录核对后再上传。",413:"存档过大，请先导出。",503:"托管存储暂不可用。"};
export async function accountProof(code){
  if(!/^[a-f0-9]{64}$/i.test(code))throw Error("请输入发放给你的 64 位登录码。");
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("san-login:"+code.toLowerCase()));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
export function attachAccount(el,world,current,restore,decode){
  const add=(tag,text)=>{
    const a=document.createElement(tag);
    if(text)a.textContent=text;
    el.append(a);return a;
  };
  add("summary","游戏云档 · 受邀账号");
  const line=add("p","本地游客无需登录。展开后可检查托管服务，登录码只在本次菜单内使用。");
  line.setAttribute("role","status");
  const input=add("input");input.type="password";input.placeholder="登录码";input.autocomplete="off";
  input.setAttribute("aria-label","云档登录码");
  const row=add("div");row.className="national-row";
  function action(label,fn){
    const b=document.createElement("button");b.type="button";b.className="v2-btn secondary";b.textContent=label;
    b.onclick=async()=>{
      for(const control of row.children)control.disabled=true;
      input.disabled=true;
      try{await fn();}catch(e){line.textContent=e.message;}
      finally{for(const control of row.children)control.disabled=false;input.disabled=false;}
    };
    row.append(b);return b;
  }
  let proof,preview,revision;
  const request=async(init={})=>{
    const r=await fetch("/api/archive",{cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000),...init});
    if(!r.ok)throw Error(status[r.status]||"暂不能使用云档。");
    return r.json();
  };
  const reset=()=>{input.value="";proof=preview=revision=null;save.hidden=load.hidden=logout.hidden=true;login.hidden=false;};
  const login=action("登录并检查",async()=>{
    const code=input.value.trim().toLowerCase();
    proof=await accountProof(code);
    const data=await request({headers:{Authorization:"Bearer "+proof}});
    preview=data.data?decode(world,await unseal(data.data,code)):null;
    revision=data.revision;
    input.value=code;
    line.textContent=preview?"云端 "+preview.year+" 年 · "+preview.factions[preview.player].name+" · 第 "+preview.turn+" 旬。载入前备份本机进度。":"此账号还没有云档，可绑定本机战局。";
    load.hidden=!preview;
    save.textContent=preview?"以本机覆盖云档":"绑定本机战局";
    login.hidden=true;save.hidden=logout.hidden=false;
  });
  const save=action("绑定本机战局",async()=>{
    const body=await seal(JSON.stringify(current()),input.value);
    const result=await request({method:"PUT",headers:{Authorization:"Bearer "+proof,"If-Match":String(revision)},body});
    reset();line.textContent="已保存第 "+result.revision+" 版，登录码已清除。";
  });
  const load=action("载入并备份本机",()=>{if(preview&&restore(preview)!==false)reset();});
  const logout=action("退出",()=>{reset();line.textContent="已退出云档账号。";});
  input.oninput=()=>{const code=input.value;reset();input.value=code;line.textContent="请输入本次登录码。";};
  reset();
  el.ontoggle=async()=>{
    reset();row.hidden=input.hidden=true;
    if(!el.open)return;
    try{
      const state=await request();
      line.textContent=state.enabled?"请妥善保存登录码，丢失后无法找回。":"本站尚未启用托管存储，可使用个人 WebDAV 或导出存档。";
      input.hidden=row.hidden=!state.enabled;
    }catch{line.textContent="云服务不可用，本机存档仍然可用。";}
  };
}
