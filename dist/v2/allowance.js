import { serviceTypes } from "./seasons.js";
import { councilBalance, commitments } from "./national-council.js";

export const limits = {
  coins: ["每月用钱", "钱", "所有委任合计最多用多少钱。营建、礼聘、征兵和操练共用。"],
  grain: ["每月用粮", "粮", "征兵、操练、出动和在外军队续粮共用。调低可能断粮。"],
  civil: ["其中民政", "钱", "从用钱上限中划出最多这部分，用于营建、招贤、赈济和接管。"],
  retainCoins: ["国库留存", "钱", "委任办事后至少留多少钱。州牧还会遵守本州留备。"],
  retainGrain: ["国粮留存", "粮", "委任不得动用的存粮。日常军饷、口粮、条约和亲令仍会扣款。"],
  recruits: ["每月征募", "人", "全境委任合计新征人数。开始编练即计入，按兵役制度两至五旬入伍。"],
  columns: ["每月调度", "支", "委任新派援军、进军及运输队数量。在途队伍不重复计数。"]
};

export function allowancePanel(state, draft, expanded, permissions, clear, node) {
  const root = node("div",null,"allowance");
  const summary = node("div",null,"allowance-summary");
  summary.setAttribute("aria-live","polite");
  const fields = node("div",null,"allowance-grid");
  const effect = node("p",null,"national-copy");
  const stock = state.factions[state.player];
  const next = state.turn+1;
  const used = state.council.month?.index===Math.floor(state.turn/3) ? state.council.month : null;
  const update = () => {
    summary.replaceChildren();
    const invalid = Object.keys(limits).find(key=>!Number.isInteger(draft[key]) || draft[key]<0 ||
      draft[key]>(key==="recruits"?9999:key==="columns"?20:999));
    if (invalid || draft.civil>draft.coins) {
      effect.textContent = invalid ? "请核对「"+limits[invalid][0]+"」，需填写范围内的整数。" :
        "民政包含在每月用钱中。请把民政调到 "+draft.coins+" 钱以内，或提高每月用钱。";
      return;
    }
    const room = councilBalance(state,draft,next);
    for (const key of ["coins","grain","civil","recruits","columns"]) {
      const [name,unit] = limits[key];
      const tile = node("div");
      const remaining = Math.floor(key==="civil"?Math.min(room.coins,room.civil):room[key]);
      tile.append(node("small",name), node("strong",remaining+" "+unit), node("small","上限 "+draft[key]));
      if (!remaining) tile.className="empty";
      summary.append(tile);
    }
    const floor = Math.floor(stock.treasury-draft.retainCoins);
    const held=commitments(state,next);
    const line = "国库 "+Math.floor(stock.treasury)+" 钱，留 "+draft.retainCoins+" 钱，月额尚余 "
      + Math.max(0,draft.coins-(used?.coins||0))+" 钱，"+(held.coins?"接管预留 "+held.coins+" 钱 "+held.grain+" 粮，扣除后":"取较小值")+"可拨 "+room.coins+" 钱。国粮留 "+draft.retainGrain+"。";
    const service=serviceTypes[state.council.service]||serviceTypes.regular;
    const lots = Math.min(Math.floor(room.coins/(service.goldCost||22)),Math.floor(room.grain/(service.grainCost||16)));
    const levy = !permissions.autoRecruit ? "官员征募已关闭。"
      : !room.recruits ? "委任征募人数已用尽。"
      : !lots ? "可拨钱粮不足以编练一批兵。"
      :  "若全用于"+service.label+"，钱粮最多够 "+lots+" 批，合计还受人数、民籍和防务需求限制。";
    effect.textContent = line + levy;
  };
  if (expanded) for (const [key,[name,unit,help]] of Object.entries(limits)) {
    const label=node("label");
    const input=node("input");
    input.type="number";
    input.inputMode="numeric";
    input.min=0;
    input.max=key==="recruits"?9999:key==="columns"?20:999;
    input.value=draft[key];
    input.dataset.limit=key;
    input.setAttribute("aria-label",name);
    input.oninput = () => { draft[key]=input.valueAsNumber; clear(); update(); };
    label.append(node("strong",name+" · "+unit),input,node("small",help));
    fields.append(label);
  }
  update();
  root.append(node("strong","按现有库存估算下旬可拨"),summary,effect);
  if (expanded) root.append(fields);
  return root;
}
