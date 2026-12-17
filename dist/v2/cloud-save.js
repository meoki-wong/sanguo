// Optional personal WebDAV. No relay, account, tokens or key material in the local campaign.
const encoder=new TextEncoder();
const base64=bytes=>{
  let text="";
  for(let n=0;n<bytes.length;n+=8192)text+=String.fromCharCode(...bytes.subarray(n,n+8192));
  return btoa(text);
};
const bytes=raw=>Uint8Array.from(atob(raw),c=>c.charCodeAt(0));
async function derive(passphrase,salt){
  if(passphrase.length<12)throw Error("请用至少 12 个字符的独立存档口令。");
  const key=await crypto.subtle.importKey("raw",encoder.encode(passphrase),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:600000},key,
    {name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export async function seal(raw,password){
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await derive(password,salt);
  const body=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(raw));
  return JSON.stringify({format:"jinglue-1",salt:base64(salt),iv:base64(iv),body:base64(new Uint8Array(body))});
}
export async function unseal(raw,password){
  if(raw.length>8000000)throw Error("云档过大。");
  const data=JSON.parse(raw);
  if(data.format!=="jinglue-1")throw Error("远端不是本游戏的加密存档。");
  const key=await derive(password,bytes(data.salt));
  try{return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(data.iv)},key,bytes(data.body)));}
  catch{throw Error("口令不符或远端文件已损坏。本机战局没有变动。");}
}

export function attachVault(root,world,current,restore,decode){
  const el=(type,txt)=>{const item=document.createElement(type);item.textContent=txt;return item;};
  const field=(label,type="text")=>{
    const line=el("label",label),input=el("input","");
    input.type=type;input.autocomplete="off";input.spellcheck=false;
    input.setAttribute("aria-label",label);
    line.append(input);root.append(line);return input;
  };
  root.append(el("summary","个人云存档 · WebDAV"),el("p","填写你信任的 HTTPS WebDAV 文件地址。服务须允许本站跨域读取和写入。口令用于本机加密，丢失后无法找回。仅点下方按钮时连接。"));
  const endpoint=field("文件地址","url"),account=field("账号"),secret=field("应用密码","password"),key=field("存档口令","password");
  endpoint.placeholder="https://…/san.jl";
  const controls=el("div",""),message=el("p","");
  message.setAttribute("role","status");
  controls.className="national-row";
  root.append(controls,message);
  let preview=null;
  const send=el("button","上传备份"),receive=el("button","检查云档"),open=el("button","载入并备份本机");
  controls.append(send,receive,open);
  for(const btn of [send,receive,open]){btn.type="button";btn.className="v2-btn secondary";}
  function reset(){preview=null;open.hidden=true;message.textContent="";}
  reset();
  root.oninput=reset;
  const perform=async upload=>{
    const fields=[endpoint,account,secret,key,send,receive];
    reset();fields.forEach(e=>e.disabled=true);
    try{
      const url=new URL(endpoint.value);
      if(url.protocol!=="https:"||url.username||url.password||url.hash||url.pathname.endsWith("/"))throw Error("请填写无账号信息的 HTTPS 文件地址。");
      const headers={};
      if(account.value)headers.Authorization="Basic "+base64(encoder.encode(account.value+":"+secret.value));
      const request=(method,extra={})=>fetch(url,{method,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(16000),headers:{...headers,...extra.headers},body:extra.body});
      message.textContent="正在核对远端文件…";
      const check=await request("GET");
      if(!check.ok&&(!upload||check.status!==404))throw Error("无法读取云档 · HTTP "+check.status);
      let old;
      if(check.ok)old=decode(world,await unseal(await check.text(),key.value));
      if(upload){
        const tag=check.headers.get("etag");
        if(old&&!tag)throw Error("服务未提供 ETag，不能安全覆盖。请使用新文件名。");
        if(old&&!confirm("覆盖远端 "+old.factions[old.player].name+" 第 "+old.turn+" 旬的云档？")){reset();return;}
        const body=await seal(JSON.stringify(current()),key.value);
        const write=await request("PUT",{headers:{"Content-Type":"application/octet-stream",...(old?{"If-Match":tag}:{"If-None-Match":"*"})},body});
        if(!write.ok)throw Error(write.status===412?"另一台设备已更新云档，请重新核对。":"上传失败 · HTTP "+write.status);
        message.textContent="已上传加密备份。换设备时填写相同地址与口令后检查云档。";
      }else{
        preview=old;
        message.textContent=old.year+" 年 · "+old.factions[old.player].name+" · 第 "+old.turn+" 旬。确认载入会备份现有战局。";
        open.hidden=false;
      }
    }catch(e){message.textContent=e instanceof TypeError?"无法连接。请检查文件地址、服务跨域设置与网络。":e.message;}
    finally{fields.forEach(e=>e.disabled=false);}
  };
  send.onclick=()=>perform(true);
  receive.onclick=()=>perform(false);
  open.onclick=()=>{if(preview&&restore(preview)!==false){reset();key.value=secret.value="";}};
}
