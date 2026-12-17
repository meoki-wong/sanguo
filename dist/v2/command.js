import {doctrines} from "./dynasty.js";
import { chapter } from "./chapters.js";
import { campaignRoutes, councilPresets, mandates } from "./national-council.js";
import { cityNameV2, eraByYearV2, factionNameV2, formatCalendar } from "./constants.js";
import { estimateFactionEconomy } from "./court.js";
import { heroPortraitUrl } from "./portraits.js";

const signed = value => value > 0 ? "+" + value : String(value);

export function nextDecision(state, incoming) {
  const data = state.council;
  const route = data.route;
  const opening = state.year === 208 && state.player === "liu" && !data.continued && state.cities.jiangxia.owner === state.player;
  const campaign=data.operation;
  const urgent = data.receipts.find(note => note.urgent && !note.seen);
  if (incoming) return ["边境告急", "查看来敌、城粮和援军，再决定是否调兵。", "前往城池", "threat"];
  if (Object.values(state.officers).some(o=>o.faction===state.player && o.warnedAt!=null && o.loyalty<45))
    return ["臣心离散","有人打算另投他主，若重臣手握兵权，还可能携城自立。","召见臣属","house"];
  if (urgent) return ["军政待决", urgent.text, "处理急报", "pending"];
  if (opening && !route) return ["江夏立足", "孤城临江。借吴兵会削弱柴桑，独守消耗钱粮，议和要先留出预备兵。", "选择立足方略", "brief"];
  if (opening && route?.kind==="alliance" && ["failed","default"].includes(data.aid?.phase))
    return ["吴援已断","可转为自守，备齐 12 钱、18 粮并调派壮丁修堤。","改定守策","brief"];
  if (opening && route?.kind === "conserve" && !(route.truce > state.turn) && route.secured == null)
    return ["荆襄议和", "在江夏保有至少千人和四分之一城粮，备好 24 钱、12 粮赴曹营议和。", "查看条款", "brief"];
  if(campaign&&!incoming)return ["经略"+state.factions[campaign.enemy].name+" · "+campaign.phase,campaign.log.at(-1)?.text||"筹军中","查阅军令","campaign"];
  if (!data.policy) return ["定国策，授职权", "预演下月收支，决定交给重臣的事务。军团进攻目标由你指定。", "制定国策与委任", "policy"];
  if (opening && route?.secured != null) return ["江夏已稳", "可以结卷并保留战局，也可以继续开疆或安排传位。", "查看战役纪事", "journal"];
  if (opening) {
    const aid = data.aid;
    const status = route.kind === "alliance" ? ({ march: "吴援在途", stationed: "尚欠盟粮 " + aid.remaining * 4,
      fulfilled: "盟约已履行", default: "盟粮违约", failed: "援军失联" })[aid.phase]
      : route.kind === "conserve" ? "停战余 " + (route.truce - state.turn) + " 旬" : "守住江夏";
    const goal = route.kind === "defense" ? "堤防 " + (route.works||0) + "/7 段" : route.kind === "conserve" ? "安置民户" : "按期交粮";
    return [campaignRoutes[route.kind].label, status + "。" + goal + "，连续安定 "
      + Math.min(3, data.rule.stable) + " / 3 月。", "查看战役进展", "brief"];
  }
  const tasks = Object.values(data.transitions).filter(row => row.finished == null && !row.signed);
  if (tasks.length) return ["战后接管", tasks.length + " 座城池等待你确定接管方式。", "选择接管方案", "pending"];
  if (data.chapterAt && !data.continued) return [chapter(state).name+" · 功成","国势已定。可在纪事结卷并保留原战局。","查看纪事","journal"];
  if (!data.continued) return [chapter(state).name, chapter(state).aim, "查看战役进展", "brief"];
  if (state.corps.length) return ["督理战区", "查看各军团的执行情况、受限原因与拨款优先级。", "调配战区资源", "fronts"];
  return ["划分军政辖区", "州牧照管地方，军团负责守备、调运或进取。可从一处边境开始。", "委任都督与州牧", "delegate"];
}

// The inspector is a single, replaceable surface. No extra modal is needed to read the campaign.
export function renderCommand(body, world, state, actions) {
  const data = state.council;
  const name = factionNameV2(world, state, state.player);
  const ruler = state.officers[data.rule.ruler]?.name || name;
  const art = heroPortraitUrl(ruler);
  const economy = estimateFactionEconomy(state, state.player);
  const [title, note, caption, action] = nextDecision(state, actions.incoming);
  const assigned = Object.keys(mandates).filter(k => state.autoGovernance?.[k]);
  const current = data.dynasty?.managed?doctrines[data.dynasty.aim][0]:data.policy ? councilPresets[data.policy.objective].label : "尚未颁策";
  const lastOrder = state.events.findLast(item => item.kind === "cabinet-work");
  const last = lastOrder && state.turn - lastOrder.turn < 3 ? lastOrder
    : data.receipts.at(-1);
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const button = (cls, text, fn) => {
    const el = node("button", cls, text);
    el.type = "button";
    el.onclick = fn;
    return el;
  };
  const hero = node("header", "cmd-hero");
  const profile = node("div", "cmd-name");
  profile.append(node("small", "", state.year + "  ·  " + eraByYearV2(world, state.year).title),
    node("h2", "", ruler), button("cmd-switch", "改选剧本与势力  ›", actions.menu));
  hero.append(profile);
  if (art) {
    const img = node("img", "");
    img.src = art;
    img.alt = ruler;
    hero.append(img);
  }
  const lead = node("section", "cmd-decision");
  lead.append(node("small", "", actions.incoming ? "紧 急 军 情" : "当 前 要 务"), node("h3", "", title),
    node("p", "", note), button("v2-btn primary", caption + "    ›", () => actions.open(action)));
  const rule = node("section", "cmd-rule");
  const label = node("div", "cmd-title");
  label.append(node("h3", "", current), button("cmd-switch", data.dynasty?"中书大政  ›":"预算与委任  ›", () => actions.open(data.dynasty?"dynasty":"policy")));
  const economyRow = node("div", "cmd-economy");
  for (const [desc, n] of [["月净钱", economy.netTreasury], ["月净粮", economy.netGrain], ["治安", economy.avgOrder]]) {
    const num = node("b", n < 0 ? "loss" : "", desc === "治安" ? String(n) : signed(n));
    const cell = node("span", "", desc);
    cell.append(num);
    economyRow.append(cell);
  }
  const delegated = assigned.map(key => mandates[key]).join(" · ");
  const month = data.month;
  rule.append(label, economyRow, node("p", "", delegated || "未委任月末事务"),
    node("p", "cmd-cost", "本月实拨  " + (month?.coins ?? 0) + " 钱  /  " + (month?.grain ?? 0) + " 粮"
      + "      战备仓  " + Object.entries(data.stores).reduce((n,[key,v]) => n + (state.cities[key]?.owner === state.player ? v : 0),0) + " 粮"));
  const receipt = button("cmd-receipt", "", () => actions.open(last?.kind === "cabinet-work" ? "log" : "pending"));
  receipt.append(node("small", "", (last ? formatCalendar(state.year, last.turn).short + "  ·  " : "") + "执行回报  ›"),
    node("span", "", last?.text?.replace("军机自动理政 · ", "") || "委任事务按月执行。点此查看军政待决。"));
  const quick = node("div", "cmd-tools");
  for (const [title, handler] of [["辖城 " + economy.cityCount, actions.cities], ["战区 " + state.corps.length, () => actions.open("fronts")],
    ["民生", () => actions.open("people")], ["诸侯", () => actions.open("rivals")]]) quick.append(button("v2-btn quiet", title, handler));
  const shortcuts=node("div","cmd-orders");
  for(const [key,title] of [["memorial","批阅奏议"],["campaign","战役"],["embassies","盟约"]])
    shortcuts.append(button("v2-btn quiet",title,()=>actions.open(key)));
  body.replaceChildren(hero,shortcuts,lead,rule,receipt,quick);
  return name + "  ·  " + current + "  ·  " + (actions.incoming ? cityNameV2(world, actions.incoming.to) + "告急" : title);
}
