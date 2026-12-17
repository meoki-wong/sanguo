import {advanceDekad} from "./engine.js";
let world;
self.onmessage=({data})=>{
  if(data.world){world=data.world;return;}
  try{
    const state=advanceDekad(world,data.state,{allowTacticalPrompt:true,rivalOrders:data.rivalOrders});
    self.postMessage({id:data.id,state});
  }catch(error){self.postMessage({id:data.id,error:error.message});}
};
