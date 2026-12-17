// Aggregate user-exported, consented reports offline. No upload, network or identity lookup.
import {readFileSync,readdirSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

export function aggregate(rows){
  const unique=new Map();
  for(const row of rows){
    if(row?.study!=="qh-field-1"||!/^\d{1,10}-\d{1,10}-\d{1,10}$/.test(row.code)||
       !["new","veteran","device"].includes(row.mode)||!["touch","precise"].includes(row.input)||
       !Number.isInteger(row.days)||row.days<0||typeof row.started!=="boolean"||typeof row.graduated!=="boolean"||
       !Number.isInteger(row.activeMinutes)||row.activeMinutes<0||
       (row.graduated&&(!Number.isInteger(row.observedDays)||row.observedDays<0||row.observedDays>row.days||!row.started))||
       !row.counts||!row.seconds)throw Error("不认识的报告或时间异常，请核对原件");
    const previous=unique.get(row.code);
    if(previous&&(row.mode!==previous.mode||row.input!==previous.input))throw Error("同一编号的体验组或输入方式发生冲突");
    if(!previous||previous.days<row.days||previous.days===row.days&&previous.activeMinutes<=row.activeMinutes)unique.set(row.code,row);
  }
  const all=[...unique.values()],human=all.filter(r=>r.mode!=="device");
  const newUsers=human.filter(r=>r.mode==="new");
  const done=human.filter(r=>r.graduated);
  const group=(group,key)=>({denominator:group.length,count:group.filter(r=>r[key]===true).length});
  const visits=days=>done.filter(r=>r.observedDays>days);
  return {
    files:rows.length,unique:all.length,deviceReports:all.length-human.length,
    optIns:human.length,started:human.filter(r=>r.started).length,graduated:done.length,
    pendingSevenDays:done.length-visits(7).length,
    nextDay:group(visits(1),"nextDay"),seventhDay:group(visits(7),"seventhDay"),
    continuedMonth:group(visits(7),"anotherMonth"),
    firstTime:Object.fromEntries(["touch","precise"].map(input=>{
      const users=newUsers.filter(r=>r.input===input);
      const within=users.filter(r=>["delegate","advance","ledger","receipt"].every(k=>
        Number.isInteger(r.seconds[k])&&r.seconds[k]>=0&&r.seconds[k]<=600));
      return [input,{total:users.length,withinTenMinutes:within.length}];
    })),
    errors:all.filter(r=>r.counts.storage||r.counts.error).length,
    note:"仅统计自愿回传文件。不会推断独立人数、实体设备或无提示完成，需核对主持人记录和未回传人数。"
  };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const dir=process.argv[2];
  if(!dir)throw Error("请指定导出的试玩报告目录");
  const files=readdirSync(dir).filter(n=>/^jinglue-trial-.*\.json$/.test(n));
  console.log(JSON.stringify(aggregate(files.map(n=>JSON.parse(readFileSync(resolve(dir,n),"utf8")))),null,2));
}
