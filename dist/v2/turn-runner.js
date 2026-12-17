// Only a completed turn may replace the state from which it was started.
export function offThread(world,advance){
  let worker,unavailable=false,serial=0;
  return async(state,rivalOrders)=>{
    const local=()=>advance(world,state,{allowTacticalPrompt:true,rivalOrders});
    if(unavailable||!state.council?.realm||typeof Worker==="undefined")return local();
    try{
      if(!worker){
        worker=new Worker(new URL("./turn-worker.js",import.meta.url),{type:"module"});
        worker.postMessage({world});
      }
      const id=++serial;
      return await new Promise((ok,no)=>{
        const alarm=setTimeout(()=>no(Error("结算超时")),5000);
        worker.onmessage=({data})=>{
          if(data.id!==id)return;
          clearTimeout(alarm);
          if(data.error)no(Error(data.error));else ok(data.state);
        };
        worker.onerror=e=>{clearTimeout(alarm);e.preventDefault();no(Error("切换本地结算"));};
        worker.postMessage({id,state,rivalOrders});
      });
    }catch{
      worker?.terminate();unavailable=true;
      return local();
    }
  };
}
