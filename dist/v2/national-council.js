import {transferCrown} from "./crown.js";
import { localIntent } from "./general-staff.js";
import { progress, workOnDikes } from "./chapters.js";
import { population } from "./households.js";
import { acclaimHeir, stripOffices } from "./house.js";
import { remember } from "./strategy.js";
import {
  activeTreaty, campaignMarchGrain, cityByKey, cityNameV2, clamp, computeMarchDekads, createArmyRecord,
  expeditionGarrison, findRoadPath, isHostileV2, returnOfficerHome,
} from "./constants.js";

export const councilPresets = {
  steward: { label: "分任百官", coins: 110, grain: 90, retainCoins: 60, retainGrain: 80, civil: 66, recruits: 400, columns: 3 },
  defend: { label: "守土待机", coins: 36, grain: 78, retainCoins: 32, retainGrain: 45, civil: 24, recruits: 550, columns: 3 },
  restore: { label: "息兵养民", coins: 52, grain: 55, retainCoins: 36, retainGrain: 45, civil: 40, recruits: 350, columns: 2 },
  advance: { label: "夺路拓境", coins: 36, grain: 125, retainCoins: 26, retainGrain: 30, civil: 10, recruits: 850, columns: 4 },
};
export const recoveryPolicies = {
  retain: { label: "留任安抚", coins: 6, grain: 3, order: 7, local: 4, minimum: 300 },
  shared: { label: "地方共治", coins: 3, grain: 5, order: 6, local: 2, minimum: 250 },
  direct: { label: "朝廷接管", coins: 10, grain: 6, order: 3, local: 0, minimum: 700 },
};
export const campaignRoutes = {
  alliance: { label: "结盟守江", text: "支付 16 钱聘援。吴军从柴桑向江夏开拔，在江夏享有 24 旬通行权。援军到达后每月须付 4 粮，累计三次。" },
  defense: { label: "自筹固守", text: "支出 12 钱和 18 粮，在江夏先备足城粮、安抚守军。既有驻军和将领继续守城，每月再用 70 壮丁、5 粮修堤，共七段，每段增加 14 城防。" },
  conserve: { label: "保军议和", text: "部分江夏守军留作军府预备，必要时可以召回。议和后须新增民籍 104 人。减赋或还乡可加快进度。" },
};
export const rivalObjectives = {
  pressure: "争夺边城", reserve: "保境积粮", bargain: "稳住外交",
};
export const councilVersion = 1;
const own = (state, key) => state.cities[key]?.owner === state.player;
const primaryPlot = (state) => state.year === 208 && state.player === "liu";
const held = (state, faction = state.player) => Object.values(state.cities).filter((city) => city.owner === faction);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const plain = (value) => Boolean(value && typeof value === "object" && !Array.isArray(value));
const monthAt = (turn) => Math.floor(Math.max(0, turn - 1) / 3);
const has = (obj, key) => typeof key === "string" && Object.hasOwn(obj, key);
const manpower = (state) => held(state).reduce((sum, { manpower = 0 }) => sum + manpower, 0);

export function enableCouncil(state) {
  if (state.council) return state;
  return { ...state, council: {
    version: councilVersion, opened: state.turn, policy: null, fronts: {}, transitions: {}, factions: {}, rivals: {},
    receipts: [], month: null, crisis: null, aid: null, reserves: 0, stores: {}, rule: { generation: 1, ruler: null, heir: null, stable: 0 },
    opening: { money: state.factions[state.player].treasury, grain: state.factions[state.player].grain },
    initialCities: held(state).length, route: null, victories: [], continued: false,
  } };
}

export function councilPlan(state) {
  return state.council?.policy ?? null;
}

export const mandates = {
  autoDefense: "危城驰援", autoPersonnel: "招贤劝降", autoEconomy: "营建城邑", autoDrill: "边军操练",
};

export function recommendedMandates(objective) {
  if (objective === "steward") return { autoDefense:true, autoPersonnel:true, autoEconomy:true, autoDrill:true };
  return { autoDefense: true, autoPersonnel: objective === "defend",
    autoEconomy: objective === "restore", autoDrill: objective === "advance" };
}

import {respectLimits} from "./balance-of-power.js";
export function issueCouncilPlan(state, objective, overrides = {}, authorization) {
  if (!state.council || state.outcome !== "ongoing" || !has(councilPresets, objective)) throw new Error("请选择可颁布的全国方略。");
  const { label, ...defaults } = councilPresets[objective];
  const policy = { objective, ...Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, overrides[key] ?? value])) };
  if (!validPlan(policy)) throw new Error("请核对月度钱粮额度、民政份额和储备线。");
  const next = structuredClone(state);
  next.council.policy = policy;
  respectLimits(next);
  if(next.council.dynasty)next.council.dynasty.managed=false;
  if (typeof authorization?.autoRecruit === "boolean") next.council.officialLevy = authorization.autoRecruit;
  // A budget change alone never grants the cabinet new powers.
  if (authorization) {
    for (const key of Object.keys(mandates)) {
      if (typeof authorization[key] !== "boolean") throw new Error("请确认各项委任权限。");
      next.autoGovernance[key] = authorization[key];
    }
  }
  return next;
}

function validPlan(policy) {
  return plain(policy) && has(councilPresets, policy.objective) && integer(policy.coins, 0, 999)
    && integer(policy.grain, 0, 999) && integer(policy.civil, 0, policy.coins)
    && integer(policy.retainCoins, 0, 999) && integer(policy.retainGrain, 0, 999)
    && integer(policy.recruits, 0, 9999) && integer(policy.columns, 0, 20);
}

export function setCouncilFront(state, corpsId, priority) {
  const exists = state.corps?.some(({ id }) => id === corpsId);
  if (!state.council || !exists || !integer(priority, 1, 3)) throw new Error("请选择有效战区与拨付次序。");
  return { ...state, council: { ...state.council, fronts: { ...state.council.fronts, [corpsId]: priority } } };
}

export function orderedFronts(state) {
  return [...(state.corps ?? [])].sort((a, b) => (state.council?.fronts[b.id] ?? 2) - (state.council?.fronts[a.id] ?? 2)
    || String(a.id).localeCompare(String(b.id)));
}

// Commitments consume room, never stock, until the actual month-end transfer.
export function commitments(state,turn=state.turn) {
  const due={coins:0,grain:0,towns:[]};
  for(const [id,r] of Object.entries(state.council?.transitions||{})){
    if(!r.signed||r.finished!=null||!own(state,id)||r.paidAt!=null&&monthAt(r.paidAt)===monthAt(turn))continue;
    const charge=recoveryPolicies[r.policy];
    due.coins+=charge.coins;
    due.grain+=charge.grain;
    due.towns.push(id);
  }
  return due;
}

export function councilBalance(state, policy = councilPlan(state), turn = state.turn, redeem=false) {
  if (!policy) return null;
  const stock = state.factions[state.player];
  const month = state.council.month?.index === monthAt(turn) ? state.council.month : null;
  const hold=redeem?{coins:0,grain:0}:commitments(state,turn);
  return {
    coins: Math.max(0, Math.min(policy.coins - (month?.coins ?? 0), stock.treasury - policy.retainCoins)-hold.coins),
    grain: Math.max(0, Math.min(policy.grain - (month?.grain ?? 0), stock.grain - policy.retainGrain)-hold.grain),
    civil: Math.max(0, policy.civil - (month?.civil ?? 0)-hold.coins),
    recruits: Math.max(0, policy.recruits - (month?.recruits ?? 0)),
    columns: Math.max(0, policy.columns - (month?.columns ?? 0)),
  };
}

export function authorizedRecruitment(state, faction) {
  const window = faction === state.player && state.council?.funding;
  return window ? Math.max(0, window.recruits - Math.max(0, window.manpower - manpower(state))) : Infinity;
}

export function canDispatchColumn(state) {
  const window = state.council?.funding;
  return !window || state.nextArmySeq - window.seq < window.columns;
}

// Expose only the assigned funds while the existing delegated orders settle.
// Protected money stays in the national account and is restored after the order.
export function fundCouncilWork(state, tag, work, { civil = false, coins = Infinity, grain = Infinity, dispatch = false } = {}) {
  const policy = councilPlan(state);
  if (!policy) return work(state) ?? state;
  const monthIndex = monthAt(state.turn);
  const data = state.council;
  if (data.month?.index !== monthIndex) data.month = { index: monthIndex, coins: 0, grain: 0, civil: 0, recruits: 0, columns: 0, lines: {} };
  const room = councilBalance(state,policy,state.turn,tag==='recovery');
  const account = state.factions[state.player];
  const priority=data.dynasty?.managed&&data.dynasty.aim==="scholars"&&["governors","regionalDrill","drill","levies"].includes(tag)
    ?Math.max(0,Math.min(24,data.dynasty.hiring)-(data.month.lines.court?.coins||0)):0;
  const visibleCoins = Math.min(coins, Math.max(0,room.coins-priority), civil ? Math.max(0,room.civil-priority) : Infinity);
  const visibleGrain = Math.min(grain, room.grain);
  const heldCoins = account.treasury - visibleCoins;
  const heldGrain = account.grain - visibleGrain;
  account.treasury = visibleCoins;
  account.grain = visibleGrain;
  const funding = { recruits: room.recruits, columns: room.columns, seq: state.nextArmySeq, manpower: manpower(state) };
  state.council.funding = funding;
  let next;
  try { next = work(state) ?? state; }
  finally {
    account.treasury += heldCoins;
    account.grain += heldGrain;
    delete state.council.funding;
  }
  const faction = next.factions[next.player];
  if (next !== state) {
    faction.treasury += heldCoins;
    faction.grain += heldGrain;
  }
  delete next.council.funding;
  const spentCoins = Math.max(0, visibleCoins + heldCoins - faction.treasury);
  const spentGrain = Math.max(0, visibleGrain + heldGrain - faction.grain);
  const ledger = next.council.month;
  ledger.coins += spentCoins;
  ledger.grain += spentGrain;
  if (tag !== "recovery") ledger.recruits += Math.max(0, funding.manpower - manpower(next));
  ledger.columns += Math.max(0, next.nextArmySeq - funding.seq);
  if (civil) ledger.civil += spentCoins;
  const line = ledger.lines[tag] ??= { coins: 0, grain: 0, constrained: false };
  line.coins += spentCoins;
  line.grain += spentGrain;
  line.constrained ||= room.grain < Math.min(grain, 12) || room.coins < Math.min(coins, 6) || (dispatch && room.columns === 0);
  return next;
}

export function report(state, events, kind, city, text, urgent = false) {
  const entry = { turn: state.turn, kind, faction: state.player, city, text };
  if (events) events.push(entry);
  else state.events = [...state.events, entry].slice(-80);
  if (!state.council.receipts.some((item) => item.kind === kind && item.city === city && item.turn === state.turn)) {
    state.council.receipts = [...state.council.receipts,
      { ...entry, id: state.turn + "/" + kind + "/" + city, urgent, seen: false }].slice(-60);
  }
}

export function readCouncilReceipt(state, id) {
  if (!state.council?.receipts.some((item) => item.id === id)) return state;
  const receipts = state.council.receipts.map((item) => item.id === id ? { ...item, seen: true } : item);
  return { ...state, council: { ...state.council, receipts } };
}

function paid(state, money, grain, faction = state.player) {
  const stock = state.factions[faction];
  if (!stock || stock.treasury < money || stock.grain < grain) return false;
  stock.treasury -= money;
  stock.grain -= grain;
  return true;
}

function launchAid(world, state, from, route, troops, name) {
  const city = state.cities[from];
  const reserve = campaignMarchGrain(troops, computeMarchDekads(world, route, city.troopType, state.weather), true, state.weather);
  if (city.troops < troops + expeditionGarrison(state, city) || !paid(state, 0, reserve, city.owner)) return null;
  city.troops -= troops;
  const army = createArmyRecord(world, state, { faction: city.owner, from, route, troops, stance: "reinforce",
    escortName: name, troopType: city.troopType });
  state.armies.push(army);
  return army;
}

export function startJiangxiaRoute(world, state, route) {
  if (!primaryPlot(state) || !state.council || state.council.route || !own(state, "jiangxia") || !has(campaignRoutes, route)) {
    throw new Error("江夏当前没有待选的立足方略。");
  }
  let next = structuredClone(state);
  const data = next.council;
  data.route = { kind: route, turn: next.turn, secured: null };
  const city = next.cities.jiangxia;
  data.route.people = population(city);
  if (route === "alliance") {
    const home = next.cities.chaisang;
    if (home.owner !== "wu" || !paid(next, 16, 0)) throw new Error("柴桑已易主或国库不足 16 钱，吴援无法发出。");
    next.factions.wu.treasury += 16;
    next.treaties = next.treaties.filter(({ sides }) => !(sides.includes("wu") && sides.includes("liu")));
    next.treaties.push({ kind: "alliance", sides: ["liu", "wu"], expires: next.turn + 24 });
    const path = findRoadPath(world, next, "wu", "chaisang", "jiangxia", { allowEnemyEnd: false });
    const troops = Math.min(780, home.troops - expeditionGarrison(next, home));
    const army = path && troops >= 350 && launchAid(world, next, "chaisang", path, troops, "柴桑援军");
    if (!army) throw new Error("柴桑缺兵粮或江道阻隔，吴援暂不可调用。");
    data.aid = { partner: "wu", city: "jiangxia", army: army.id, phase: "march", troops, due: null, remaining: 3 };
    report(next, null, "council-aid", "jiangxia", "江东签署通行与偿粮条款。柴桑援军已扣除驻兵、军粮，正沿江驰援。");
  } else if (route === "defense") {
    if (!paid(next, 12, 18)) throw new Error("自筹固守需要 12 钱、18 粮。");
    city.foodReserve = clamp(city.foodReserve + 22, 0, 100);
    city.morale = clamp(city.morale + 9, 0, 100);
    report(next, null, "council-defense", "jiangxia", "江夏接收入仓储粮，守军整备。战备开支已从本方国库支付。");
  } else {
    const reserve = Math.min(500, Math.max(0, city.troops - 850));
    city.troops -= reserve;
    data.reserves = reserve;
    report(next, null, "council-reserve", "jiangxia", "江夏部分守军撤入军府预备，保留其兵籍。必要时可重新调回守城。");
  }
  return next;
}

export function assumeDefense(world,state) {
  if (!["default","failed"].includes(state.council?.aid?.phase) || state.council.route?.kind!=="alliance")
    throw Error("援助仍在履行。");
  const next = structuredClone(state);
  next.council.aid = null;
  next.council.route = null;
  return startJiangxiaRoute(world,next,"defense");
}

export function mobilizeJiangxiaReserve(state) {
  if (!own(state, "jiangxia") || !state.council?.reserves) throw new Error("江夏暂无可召回的预备兵。");
  const next = structuredClone(state);
  next.cities.jiangxia.troops += next.council.reserves;
  next.council.reserves = 0;
  return next;
}

export function jiangxiaPeaceIssue(state) {
  if (!own(state, "jiangxia") || state.council?.route?.kind !== "conserve" || !isHostileV2(state, "liu", "cao")) return "当前无法向曹军议和。";
  const city = state.cities.jiangxia;
  if (state.sieges.jiangxia) return "江夏被围，须先保住防线再谈。";
  if (city.troops < 1000 || city.foodReserve < 25) return "先稳住江夏守备并补足城粮，才有议和筹码。";
  if (state.factions.liu.treasury < 24 || state.factions.liu.grain < 12) return "停战议案需实际交付 24 钱、12 粮。";
  return "";
}

export function negotiateJiangxiaPeace(state) {
  const issue = jiangxiaPeaceIssue(state);
  if (issue) throw new Error(issue);
  const next = structuredClone(state);
  if (!paid(next, 24, 12)) throw new Error("停战议案需实际交付 24 钱、12 粮。");
  next.factions.cao.treasury += 24;
  next.factions.cao.grain += 12;
  const until = state.turn + 24;
  next.treaties.push({ kind: "truce", sides: ["cao", "liu"], expires: until });
  next.council.route.truce = until;
  report(next, null, "council-peace", "jiangxia", "荆襄前线签下二十四旬停战，24 钱与 12 粮已经交付。");
  return next;
}

export function councilEmergencySupply(world, state, events) {
  if (!state.council?.policy || state.council.policy.objective !== "defend") return state;
  const stores = state.council.stores;
  const threatened = held(state).filter(({ key, foodReserve }) => state.sieges[key] && foodReserve < 48)
    .sort((a, b) => a.foodReserve - b.foodReserve)[0];
  if (threatened && stores[threatened.key] >= 10) {
    stores[threatened.key] -= 10;
    threatened.foodReserve = clamp(threatened.foodReserve + 26, 0, 100);
    report(state, events, "council-provisions", threatened.key, cityNameV2(world, threatened.key) + "启用预储在城内的 10 粮。");
  }
  const borderStock = primaryPlot(state) && cityByKey(world, "jiangxia")?.links.some((key) =>
    isHostileV2(state, state.player, state.cities[key]?.owner));
  const staging = held(state).filter(({ key }) => !state.sieges[key] && (stores[key] ?? 0) < 30
    && ((borderStock && key === "jiangxia") || state.armies.some(({ targetCity, faction, stance }) =>
      targetCity === key && isHostileV2(state, state.player, faction) && stance !== "retreat")))
    .sort((a, b) => a.foodReserve - b.foodReserve)[0];
  if (!staging) return state;
  return fundCouncilWork(state, "reserve", (draft) => {
    const key = staging.key;
    if (paid(draft, 0, 10)) {
      stores[key] = (stores[key] ?? 0) + 10;
      report(draft, events, "council-provisions-stock", key, "按国策从国仓拨 10 粮，存入" + cityNameV2(world, key) + "战备仓。");
    } else if (!draft.council.receipts.some((note) => note.kind === "council-provisions-held" && note.city === key && note.turn >= state.turn - 3)) {
      report(draft, events, "council-provisions-held", key, cityNameV2(world, key) + "军粮告急，全国储备线或额度挡下本旬拨粮。", true);
    }
  }, { grain: 10 });
}

export function councilArrival(state, army, destination, events) {
  const aid = state.council?.aid;
  if (!aid || aid.army !== army.id || aid.phase !== "march" || destination.key !== aid.city || !own(state, destination.key)) return false;
  if (army.troops > 0) {
    destination.troops += army.troops;
    aid.phase = "stationed";
    aid.troops = army.troops;
    aid.due = state.turn + 3;
    report(state, events, "council-aid-arrived", destination.key, "柴桑援军 " + army.troops + " 人已并入江夏守军。三旬后开始付还盟粮。");
  }
  army.troops = 0;
  return true;
}

export function recordCouncilOffensive(world, state, army, events) {
  if (!state.council || !own(state, army.targetCity)) return;
  report(state, events, "council-invasion", army.targetCity, state.factions[army.faction].name + "从"
    + cityNameV2(world, army.from) + "发兵 " + army.troops + " 人，正赶往" + cityNameV2(world, army.targetCity) + "。", true);
}

export function registerCouncilTransfers(world, before, next, events) {
  if (!next.council) return;
  for (const town of Object.values(next.cities)) {
    const prior = before.cities[town.key];
    if (!prior || prior.owner === town.owner) continue;
    town.unrest = 0;
    delete town.warnedUnrest;
    delete town.commission;
    if (town.owner !== next.player) {
      delete next.council.transitions[town.key];
      if (prior.owner === next.player) {
        next.factions[town.owner].grain += next.council.stores[town.key] ?? 0;
        delete next.council.stores[town.key];
        next.council.crisis ??= { turn: next.turn, city: town.key, floor: held(next).length, resolved: null };
        report(next, events, "council-city-lost", town.key, cityNameV2(world, town.key) + "失守，须重新核定治理和前线供给。", true);
      }
      continue;
    }
    next.council.transitions[town.key] = { at: next.turn, from: prior.owner, policy: "retain", progress: 0, pressure: 24,
      warned: null, finished: null, signed: false };
    report(next, events, "council-occupation", town.key, cityNameV2(world, town.key) + "已交割。留任安抚、地方共治或朝廷接管将使用不同的驻军和钱粮。", true);
  }
}

export function chooseRecovery(state, city, policy) {
  if (!state.council?.transitions[city] || !own(state, city) || !has(recoveryPolicies, policy)) throw new Error("请选择正在接管的本方城池。");
  const next = structuredClone(state);
  Object.assign(next.council.transitions[city], { policy, signed: true });
  return next;
}

export function secede(world, state, city, events, cause = "occupation") {
  const place = state.cities[city];
  const former = place.owner;
  const yours = former === state.player;
  const key = "local-" + city;
  if (former === key) return;
  const name = cityNameV2(world, city) + (cause === "minister" ? "军府" : cause==="mutiny"?"哗变军":"义军");
  const local = state.factions[key] ??= { key, name, trait: "地方自治", treasury: 0, grain: 0, morale: 62 };
  const old = state.factions[former];
  const treasury = Math.min(10, old.treasury);
  const grain = Math.min(12, old.grain);
  old.treasury -= treasury;
  old.grain -= grain;
  local.treasury += treasury;
  local.grain += grain + (state.council.stores[city] ?? 0);
  delete state.council.stores[city];
  place.owner = key;
  place.unrest = 0;
  delete place.warnedUnrest;
  delete place.commission;
  const leader = state.officers[place.governor ?? place.commander];
  let chief;
  for (const off of Object.values(state.officers)) {
    if (off.city !== city || off.faction !== former || off.armyId || off.capturedBy) continue;
    if ((off === leader && cause !== "popular") || off.loyalty < 59) {
      stripOffices(state,off.key,former);
      off.faction = key;
      off.loyalty = 70;
      delete off.warnedAt;
      if (!chief || off === leader) chief = off;
    } else returnOfficerHome(state,off.key,null);
  }
  // A revolt needs a real commander even when all the old officials fled.
  if (!chief) {
    let id = key + "-" + state.turn;
    while (state.officers[id]) id += "-1";
    chief = state.officers[id] = {
      key:id, faction:key, name:cityNameV2(world,city)+"义军首领", command:67, governance:58,
      might:64, intellect:54, traits:[], city, loyalty:80, armyId:null, capturedBy:null,
      transferringTo:null, injuredDekads:0, merit:0, wins:0, defenses:0, captures:0
    };
  }
  place.commander = chief.key;
  place.governor = null;
  if (yours) {
    for (const corps of state.corps) corps.cities = corps.cities.filter(item => item !== city);
    state.corps = state.corps.filter(c=>c.cities.length);
    state.council.crisis = { turn: state.turn, city, floor: held(state).length, resolved: null };
  }
  // The shock travels to neighbours. Each town still receives a warning and its full grace period.
  for(const k of cityByKey(world,city).links){
    const c=state.cities[k];
    if(c.owner!==former)continue;
    c.unrest=Math.min(100,(c.unrest||0)+(cause==="popular"?18:9));
    const head=state.officers[c.governor||c.commander];
    if(cause==="minister" && head&&head.faction===former&&(head.patron===leader?.key&&head.patron||head.loyalty<55)){
      head.loyalty=Math.max(0,head.loyalty-10);
      head.grievance="邻郡邀约自立";
    }
  }
  state.council.factions[key] = { city, at: state.turn, cause, former };
  delete state.council.transitions[city];
  const text = name + (cause==="mutiny"?"因连月欠饷哗变":cause === "popular" ? "因民怨积重起兵" : cause === "minister" ? "因主官离心自立" : "因接管失信起兵")
    + "，" + chief.name + "统领当地 " + place.troops + " 名守军。";
  if (yours) report(state, events, "council-secession", city, text, true);
  else events.push({turn:state.turn, faction:key, city, kind:"revolt", text});
}

export function settleCouncilAdministration(world, state, events) {
  if (!state.council || state.turn % 3) return state;
  let civil = councilBalance(state,councilPlan(state),state.turn,true)?.civil ?? Infinity;
  const breaks = [];
  fundCouncilWork(state, "recovery", () => {
    const transitions = Object.entries(state.council.transitions).sort((a, b) => b[1].pressure - a[1].pressure);
    const ministry = state.factions[state.player];
    for (const [key, row] of transitions) {
      if (row.finished !== null || !own(state, key) || row.paidAt===state.turn) continue;
      const city = state.cities[key];
      const terms = recoveryPolicies[row.policy];
      const canWork = row.signed && !state.sieges[key] && city.troops >= terms.minimum && civil >= terms.coins
        && ministry.treasury >= terms.coins && ministry.grain >= terms.grain;
      if (canWork && paid(state, terms.coins, terms.grain)) {
        civil -= terms.coins;
        row.paidAt=state.turn;
        delete row.blocked;
        city.publicOrder = clamp(city.publicOrder + terms.order, 0, 100);
        city.foodReserve = clamp(city.foodReserve + Math.max(terms.local, terms.grain - 1), 0, 100);
        row.pressure = Math.max(0, row.pressure - (row.policy === "direct" ? 5 : 12));
        if (++row.progress >= (row.policy === "direct" ? 4 : 3)) {
          row.finished = state.turn;
          report(state, events, "council-integrated", key, cityNameV2(world, key) + "履行完接管协议，当地税粮恢复常额。");
        }
      } else {
        row.blocked=!row.signed?"尚未签署":state.sieges[key]?"城池被围":city.troops<terms.minimum?"缺驻军 "+(terms.minimum-city.troops)+" 人":
          civil<terms.coins?"民政月额不足":ministry.treasury<terms.coins?"可用钱不足":"可用粮不足";
        row.pressure = Math.min(100, row.pressure + (city.publicOrder < 52 ? 19 : 11));
        if (row.pressure >= 52 && row.warned === null) {
          row.warned = state.turn;
          report(state, events, "council-discontent", key, cityNameV2(world, key) + "接管受阻，"+row.blocked+"。再拖延可能拒缴或起兵。", true);
        }
        if (row.pressure >= 92 && state.turn - row.warned >= 6 && !state.sieges[key]) breaks.push(key);
      }
    }
  }, { civil: true });
  // Losses to an independent garrison are not voluntary government expenditure.
  for (const key of breaks) secede(world, state, key, events);
  return state;
}

export function councilYield(state, key) {
  const row = state.council?.transitions[key];
  if (!row || row.finished !== null) return 1;
  if (row.pressure >= 62) return .48;
  return row.signed ? .82 : .65;
}

export function pickCouncilHeir(state, key) {
  const person = state.officers[key];
  if (!state.council || person?.faction !== state.player || person.capturedBy || person.retired || state.council.rule.ruler === key) {
    throw new Error("请指定本方可接任的官员。");
  }
  const next=structuredClone(state),d=next.council,old=next.officers[d.rule.heir];
  if(d.realm){
    if(state.outcome!=="ongoing"||person.loyalty<60||person.armyId||person.transferringTo||state.cities[person.city]?.owner!==state.player)
      throw Error("须在境内，未出征，且忠诚至少 60。");
    if(old&&old.key!==key&&old.faction===state.player&&!old.retired){
      old.loyalty=Math.max(0,old.loyalty-12);
      old.grievance="功高未获推举";
      d.dynasty.legitimacy=Math.max(0,d.dynasty.legitimacy-6);
      delete d.realm.nations[state.player].patronage;
    }
  }
  d.rule.heir=key;
  return next;
}

export function handOverCouncil(world, state) {
  const data = state.council;
  const person = state.officers[data?.rule.heir];
  if(data?.realm?.nations[state.player]?.captive||state.outcome!=="ongoing")throw Error("君主未归或战局已结束，不能交班。");
  if(data?.realm&&(person?.armyId||person?.transferringTo||person?.retired||state.cities[person?.city]?.owner!==state.player))throw Error("请先让储君回到境内。");
  if (!data || data.rule.stable < 3 || person?.faction !== state.player || person.capturedBy || person.loyalty < 60
    || state.turn - (data.rule.handedAt ?? 0) < 9) throw new Error("须保持三个月安定，并指定忠诚达 60 的本方继任者。");
  const next = structuredClone(state);
  acclaimHeir(next, person);
  next.council.rule = { generation: data.rule.generation + 1, ruler: person.key, heir: null, stable: 0, handedAt: state.turn };
  if(data.realm){
    const a=next.council.realm.nations[state.player];
    transferCrown(next,a,person.key);
    if(a.dispute)report(next,null,"succession",held(next)[0].key,next.officers[a.dispute.claimant].name+"不服新君，须在九旬内处理。",true);
  }
  const seat = held(next)[0].key;
  report(next, null, "council-handover", seat, person.name + "继任，原有军令、钱粮、州郡册任与条约一并交割。");
  return next;
}

export function settleCouncilStory(world, state, events) {
  const data = state.council;
  if (!data) return;
  const aid = data.aid;
  if (aid?.phase === "march" && (!own(state, aid.city) || !state.armies.some(({ id, troops }) => id === aid.army && troops > 0))) {
    aid.phase = "failed";
    report(state, events, "council-aid-lost", aid.city, "地方已易手或援军在途中解散，原定驻军援助无法履行。", true);
  }
  if (aid?.phase === "stationed" && aid.due <= state.turn) {
    if (!own(state, aid.city) || !activeTreaty(state, state.player, aid.partner) || !paid(state, 0, 4)) {
      aid.phase = "default";
      remember(state, aid.partner, state.player, -60, "拖欠盟粮");
      state.treaties = state.treaties.filter(({ sides }) => !(sides.includes(state.player) && sides.includes(aid.partner)));
      report(state, events, "council-aid-default", aid.city, "约定盟粮未能交割，江东终止通行与军援条约。", true);
    } else {
      state.factions[aid.partner].grain += 4;
      aid.remaining--;
      remember(state, aid.partner, state.player, 9, "交付盟粮");
      aid.due += 3;
      if (!aid.remaining) aid.phase = "fulfilled";
      report(state, events, "council-aid-paid", aid.city, "依盟约支付 4 粮，尚余 " + aid.remaining + " 次。");
    }
  }
  for (const army of state.armies) if (army.faction === state.player && army.supplyCut && army.troops > 0) {
    const key = army.to || army.from;
    if (!data.receipts.some((row) => row.kind === "council-supply" && row.city === key && row.turn >= state.turn - 3)) {
      report(state, events, "council-supply", key, cityNameV2(world, key) + "方向军团补给中断，请在地图查看改道、撤回或驰援。", true);
    }
  }
  if (state.turn % 3) return;
  const cities = held(state);
  const stock = state.factions[state.player];
  const supplied = cities.filter(({ foodReserve, publicOrder, key }) => foodReserve >= 35 && publicOrder >= 57 && !state.sieges[key]).length;
  data.rule.stable = stock.grain >= (data.policy?.retainGrain ?? 20) && stock.treasury >= (data.policy?.retainCoins ?? 20)
    && cities.length > 0 && supplied >= Math.ceil(cities.length * .55) ? Math.min(18, data.rule.stable + 1) : 0;
  workOnDikes(state);
  if (!data.chapterAt && progress(world,state).ready && !data.continued) data.chapterAt = state.turn;
  if (data.route && data.route.secured === null && data.chapterAt && own(state, "jiangxia")) {
    data.route.secured = state.turn;
    report(state, events, "council-secured", "jiangxia", "江夏据点已稳。可继续安排交班、扩张，或从纪事结卷。");
  }
  if (data.crisis && data.crisis.resolved === null && own(state, data.crisis.city) && data.rule.stable >= 3
    && data.transitions[data.crisis.city]?.finished != null) data.crisis.resolved = state.turn;
}

export function recordCouncilEnding(state, kind) {
  const data = state.council;
  const established = held(state).length >= data?.initialCities + 3 && Object.values(data?.transitions ?? {}).filter((item) => item.finished !== null).length >= 2;
  const routes = { chapter: Boolean(data?.chapterAt && !data.route && !data.continued), security: data?.route?.secured != null, conquest: established && data?.rule.stable >= 3,
    reunite: data?.crisis?.resolved != null, handover: Boolean(data?.rule.handedAt) && data?.rule.stable >= 3 };
  if (!data || !routes[kind] || state.outcome !== "ongoing") throw new Error("本章条件尚未达成。");
  const account=state.factions[state.player];
  const hero=Object.values(state.officers).filter(o=>o.faction===state.player && !o.capturedBy)
    .sort((a,b)=>b.merit-a.merit || b.governance-a.governance)[0];
  const victory = { kind, turn:state.turn, generation:data.rule.generation, route:data.route?.kind ?? null,
    people:held(state).reduce((sum,c)=>sum+population(c),0), cities:held(state).length, money:account.treasury,
    grain:account.grain, hero:hero?.name ?? null, merit:hero?.merit ?? 0 };
  return { ...state, outcome: "victory", council: { ...data,
    victories: [...data.victories, victory].slice(-12), conclusion: kind } };
}

export function resumeCouncilCampaign(state) {
  if (state.outcome !== "victory" || !state.council) throw new Error("本章尚未结卷。");
  const next = structuredClone(state);
  next.outcome = "ongoing";
  delete next.council.conclusion;
  next.council.continued = true;
  next.council.rule.stable = 0;
  if (next.council.route) next.council.route = null;
  delete next.council.chapterAt;
  return next;
}

export function eligibleCouncilRivals(state) {
  return Object.keys(state.factions).filter((key) => key !== state.player && held(state, key).length
    && (state.council?.rivals[key]?.through ?? -1) <= state.turn);
}

export function setCouncilRivals(state, choices, world) {
  if (!state.council) return;
  for (const key of eligibleCouncilRivals(state)) {
    const pick = choices?.[key];
    const selected = has(rivalObjectives, pick?.choice);
    const fallback = selected ? null : localIntent(world,state,key,held(state,key));
    state.council.rivals[key] = { choice: selected ? pick.choice : fallback.choice, through: state.turn + 3,
      focus: selected ? (pick.focus !== key && Object.hasOwn(state.factions, pick.focus) ? pick.focus : null) : fallback.focus,
      reason: selected ? (typeof pick.reason === "string" ? pick.reason.slice(0,60) : "") : fallback.reason,
      source: selected ? "model" : pick?.source === "fallback" ? "fallback" : "rules" };
  }
}

export function validateCouncil(state) {
  const row = state.council;
  if (row === undefined) return true;
  if (!plain(row) || row.version !== councilVersion || !integer(row.opened, 0, state.turn)
    || row.policy !== null && !validPlan(row.policy) || !plain(row.fronts) || !plain(row.transitions) || !plain(row.rivals)
    || !plain(row.factions) || !plain(row.rule) || !plain(row.stores) || !integer(row.rule.generation, 1, 1000) || !integer(row.rule.stable, 0, 18)
    || !integer(row.initialCities, 1, Object.keys(state.cities).length) || !integer(row.reserves, 0, 500)
    || !Array.isArray(row.receipts) || row.receipts.length > 60 || !Array.isArray(row.victories) || row.victories.length > 12) return false;
  const city = (key) => has(state.cities, key);
  const faction = (key) => has(state.factions, key);
  const date = (turn) => integer(turn, row.opened, state.turn);
  const clearOrDate = (turn) => turn === null || date(turn);
  if(Object.values(state.governors||{}).some(g=>!plain(g)||g.spendingCap!=null&&!integer(g.spendingCap,0,999)))return false;
  if (row.mode!=null&&!["direct","limited","full"].includes(row.mode)
    || row.service!=null&&!["regular","levy","farm","household"].includes(row.service))return false;
  const validWar=o=>plain(o)&&typeof o.id==='string'&&[o.opening,o.lost].every(a=>a==null||Array.isArray(a)&&a.length<=44&&a.every(city))&&city(o.city)&&city(o.first)&&faction(o.enemy)&&date(o.start)&&
    ["cautious","concert","raid"].includes(o.style)&&["city","realm"].includes(o.scope)
    && Array.isArray(o.axes)&&o.axes.length<=2&&o.axes.every(city)&&Array.isArray(o.captured)&&o.captured.every(city)
    && integer(o.grain,0,1e9)&&integer(o.mobilized,0,1e9)&&typeof o.phase==="string"
    && Array.isArray(o.log)&&o.log.length<=12&&o.log.every(e=>plain(e)&&date(e.turn)&&typeof e.text==="string");
  if(row.wings!=null&&(!Array.isArray(row.wings)||row.wings.length>3||!row.wings.every(validWar)||
    (row.wings.length&&!row.operation)||new Set([row.operation,...row.wings].filter(Boolean).map(o=>o.city)).size!==row.wings.length+Number(!!row.operation)))return false;
  if(row.annal!=null&&(!plain(row.annal)||!date(row.annal.turn)||!city(row.annal.city)||typeof row.annal.name!=="string"||typeof row.annal.choice!=="string"))return false;
  if(row.operation!=null&&!validWar(row.operation)||row.wars!=null&&(!Array.isArray(row.wars)||row.wars.length>5||!row.wars.every(validWar)))return false;
  if(row.compacts!=null&&(!Array.isArray(row.compacts)||row.compacts.some(r=>!plain(r)||!faction(r.other)
    ||!["kin","trade","league","support","pledge","cede"].includes(r.type)||!integer(r.until,0,1e9)
    ||r.officers!=null&&(!Array.isArray(r.officers)||r.officers.some(k=>!has(state.officers,k))))))return false;
  if(row.defence!=null&&(!date(row.defence.turn)||!Array.isArray(row.defence.lines)||row.defence.lines.some(l=>!city(l?.city)||typeof l.text!=="string")))return false;
  if(row.tradeRoads!=null&&(!Array.isArray(row.tradeRoads)||row.tradeRoads.length>44||row.tradeRoads.some(r=>!Array.isArray(r)||!city(r[0])||!city(r[1]))))return false;
  if (row.officialLevy != null && typeof row.officialLevy !== "boolean") return false;
  if (row.officeReports != null && (!Array.isArray(row.officeReports) || row.officeReports.length>400
    || row.officeReports.some(r=>!r || !city(r.city) || !date(r.turn) || typeof r.done!=="boolean" || typeof r.text!=="string" || r.text.length>500))) return false;
  if (row.books != null && (!Array.isArray(row.books) || row.books.length>12
    || row.books.some(b=>!plain(b) || !date(b.turn) || !["start","grainStart","money","grain","taxes","harvest","wages","rations","orders","transport","other","otherGrain"].every(k=>Number.isFinite(b[k]))))) return false;
  if (row.migrations != null && (!Array.isArray(row.migrations) || row.migrations.length>44
    || row.migrations.some(m=>!plain(m)||!city(m.from)||!city(m.to)||!integer(m.people,1,310)))) return false;
  if (row.plans != null && (!plain(row.plans) || !Object.entries(row.plans).every(([k,p])=>faction(k) && plain(p)
    && (p.target===null || city(p.target)) && date(p.since) && typeof p.reason==="string"))) return false;
  if (row.relations != null && (!plain(row.relations) || !Object.entries(row.relations).every(([k,r])=>faction(k) && plain(r)
    && Object.entries(r).every(([to,m])=>faction(to)&&plain(m)&&date(m.turn)&&integer(m.trust,-100,100)&&typeof m.cause==="string")))) return false;
  if (row.chapterAt != null && !date(row.chapterAt)) return false;
  return Object.values(row.fronts).every((priority) => integer(priority, 1, 3))
    && Object.entries(row.stores).every(([key, stock]) => city(key) && integer(stock, 0, 30))
    && Object.entries(row.transitions).every(([key, work]) => city(key) && plain(work) && has(recoveryPolicies, work.policy)
      && date(work.at) && faction(work.from) && integer(work.progress, 0, 4) && integer(work.pressure, 0, 100)
      && (work.paidAt==null||date(work.paidAt)) && clearOrDate(work.warned) && clearOrDate(work.finished) && typeof work.signed === "boolean")
    && Object.entries(row.rivals).every(([key, aim]) => faction(key) && plain(aim) && has(rivalObjectives, aim.choice)
      && integer(aim.through, row.opened, state.turn + 3) && ["model", "rules", "fallback"].includes(aim.source))
    && Object.entries(row.factions).every(([key, entry]) => faction(key) && plain(entry) && city(entry.city) && date(entry.at))
    && row.receipts.every((item) => plain(item) && typeof item.id === "string" && city(item.city)
      && date(item.turn) && typeof item.text === "string" && item.text.length <= 240 && typeof item.urgent === "boolean" && typeof item.seen === "boolean")
    && (row.route === null || plain(row.route) && has(campaignRoutes, row.route.kind) && date(row.route.turn) && clearOrDate(row.route.secured))
    && (row.aid === null || plain(row.aid) && faction(row.aid.partner) && city(row.aid.city)
      && ["march", "stationed", "failed", "default", "fulfilled"].includes(row.aid.phase) && integer(row.aid.remaining, 0, 3)
      && (row.aid.due === null || integer(row.aid.due, row.opened, state.turn + 3)))
    && (row.crisis === null || plain(row.crisis) && city(row.crisis.city) && date(row.crisis.turn) && clearOrDate(row.crisis.resolved))
    && (row.month === null || plain(row.month) && integer(row.month.index, 0, monthAt(state.turn))
      && ["coins", "grain", "civil", "recruits", "columns"].every((key) => integer(row.month[key], 0, 99999)) && plain(row.month.lines));
}
