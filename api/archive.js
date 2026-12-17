// Private beta. Only pre-issued random keys are admitted. No plaintext saves, passwords
// or account identifiers are accepted. Requests never choose the storage host or Redis key.
import { createHash } from "node:crypto";
const digest=x=>createHash("sha256").update(x).digest("hex");
const answer=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const write=`
local current=redis.call('hget',KEYS[1],'revision') or '0'
if current~=ARGV[1] then return -1 end
local new=tostring(tonumber(current)+1)
redis.call('hset',KEYS[1],'data',ARGV[2],'revision',new)
return tonumber(new)`;

export function archiveService(env,requestStore=fetch){
  const endpoint=env.SAN_ARCHIVE_REDIS_URL;
  const token=env.SAN_ARCHIVE_REDIS_TOKEN;
  const accounts=new Set((env.SAN_ARCHIVE_KEYS||"").split(",").map(s=>s.trim()).filter(v=>/^[a-f0-9]{64}$/.test(v)));
  const enabled=Boolean(endpoint?.startsWith("https://")&&token&&accounts.size);
  const store=async (...command)=>{
    const res=await requestStore(endpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(command)});
    if(!res.ok)throw Error("storage");
    const value=await res.json();
    if(value.error)throw Error("storage");
    return value.result;
  };
  return async req=>{
    const origin=req.headers.get("origin");
    if(origin&&new URL(req.url).origin!==origin)return answer({error:"origin"},403);
    if(req.method==="GET"&&!req.headers.has("authorization"))return answer({enabled});
    if(!enabled)return answer({error:"disabled"},503);
    const proof=req.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if(!proof||!accounts.has(digest(proof)))return answer({error:"denied"},401);
    const key="san:archive:v1:"+digest(proof);
    try{
      if(req.method==="GET"){
        const [revision,data]=await store("HMGET",key,"revision","data");
        return answer({revision:Number(revision||0),data:data||null});
      }
      if(req.method!=="PUT")return answer({error:"method"},405);
      const rev=req.headers.get("if-match");
      if(!/^(0|[1-9][0-9]{0,9})$/.test(rev||""))return answer({error:"revision"},428);
      if(Number(req.headers.get("content-length"))>2500000)return answer({error:"size"},413);
      const data=await req.text();
      if(data.length>2500000)return answer({error:"size"},413);
      let payload;
      try{payload=JSON.parse(data);}catch{return answer({error:"format"},400);}
      if(!payload||payload.format!=="jinglue-1"||Object.keys(payload).length!==4||
        !["iv","salt","body"].every(k=>typeof payload[k]==="string"&&/^[A-Za-z0-9+/]+={0,2}$/.test(payload[k]))||
        payload.iv.length!==16||payload.salt.length!==24||payload.body.length<24)return answer({error:"format"},400);
      const result=await store("EVAL",write,"1",key,rev,data);
      if(result===-1)return answer({error:"conflict"},409);
      return answer({revision:result});
    }catch{return answer({error:"unavailable"},503);}
  };
}
export default {fetch:archiveService(process.env)};
