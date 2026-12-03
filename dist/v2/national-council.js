import {
  activeTreaty, campaignMarchGrain, cityByKey, cityNameV2, clamp, computeMarchDekads, createArmyRecord,
  expeditionGarrison, findRoadPath, isHostileV2, returnOfficerHome,
} from "./constants.js";

export const councilPresets = {
  defend: { label: "守土待机", coins: 36, grain: 78, retainCoins: 32, retainGrain: 45, civil: 16, recruits: 550, columns: 3 },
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
  defense: { label: "自筹固守", text: "支出 12 钱和 18 粮，在江夏先备足城粮、安抚守军。既有驻军和将领继续守城，后续补给由本方承担。" },
  conserve: { label: "保军议和", text: "停止前移部分江夏守军，留作军府预备。适时可重新入城，府库得以保存；曹军仍会试探江夏。" },
};
export const rivalObjectives = {
  pressure: "争夺边城", reserve: "保境积粮", bargain: "稳住外交",
};
export const councilVersion = 1;
export const preparationDekads = 9;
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
    initialCities: held(state).length, route: null, pressureSent: [], victories: [], continued: false,
  } };
}

export function councilPlan(state) {
  return state.council?.policy ?? null;
}

export function issueCouncilPlan(state, objective, overrides = {}) {
  if (!state.council || state.outcome !== "ongoing" || !has(councilPresets, objective)) throw new Error("请选择可颁布的全国方略。");
  const { label, ...defaults } = councilPresets[objective];
  const policy = { objective, ...Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, overrides[key] ?? value])) };
  if (!validPlan(policy)) throw new Error("请核对月度钱粮额度、民政份额和储备线。");
  const next = structuredClone(state);
  next.council.policy = policy;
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

export function councilBalance(state) {
  const policy = councilPlan(state);
  if (!policy) return null;
  const stock = state.factions[state.player];
  const month = state.council.month?.index === monthAt(state.turn) ? state.council.month : null;
  return {
    coins: Math.max(0, Math.min(policy.coins - (month?.coins ?? 0), stock.treasury - policy.retainCoins)),
    grain: Math.max(0, Math.min(policy.grain - (month?.grain ?? 0), stock.grain - policy.retainGrain)),
    civil: Math.max(0, policy.civil - (month?.civil ?? 0)),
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
  const room = councilBalance(state);
  const account = state.factions[state.player];
  const visibleCoins = Math.min(coins, room.coins, civil ? room.civil : Infinity);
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

function report(state, events, kind, city, text, urgent = false) {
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

function launch(world, state, from, route, troops, stance, name) {
  const city = state.cities[from];
  const reserve = campaignMarchGrain(troops, computeMarchDekads(world, route, city.troopType, state.weather), stance === "reinforce");
  if (city.troops < troops + expeditionGarrison(state, city) || !paid(state, 0, reserve, city.owner)) return null;
  city.troops -= troops;
  const army = createArmyRecord(world, state, { faction: city.owner, from, route, troops, stance,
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
  if (route === "alliance") {
    const home = next.cities.chaisang;
    if (home.owner !== "wu" || !paid(next, 16, 0)) throw new Error("柴桑已易主或国库不足 16 钱，吴援无法发出。");
    next.factions.wu.treasury += 16;
    next.treaties = next.treaties.filter(({ sides }) => !(sides.includes("wu") && sides.includes("liu")));
    next.treaties.push({ kind: "alliance", sides: ["liu", "wu"], expires: next.turn + 24 });
    const path = findRoadPath(world, next, "wu", "chaisang", "jiangxia", { allowEnemyEnd: false });
    const troops = Math.min(780, home.troops - expeditionGarrison(next, home));
    const army = path && troops >= 350 && launch(world, next, "chaisang", path, troops, "reinforce", "柴桑援军");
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

export function mobilizeJiangxiaReserve(state) {
  if (!own(state, "jiangxia") || !state.council?.reserves) throw new Error("江夏暂无可召回的预备兵。");
  const next = structuredClone(state);
  next.cities.jiangxia.troops += next.council.reserves;
  next.council.reserves = 0;
  return next;
}

export function negotiateJiangxiaPeace(state) {
  if (!own(state, "jiangxia") || state.council?.route?.kind !== "conserve" || state.turn < state.council.route.turn + 6
    || state.sieges.jiangxia || !isHostileV2(state, "liu", "cao")) {
    throw new Error("先在江夏稳住六旬，解围后方可遣使议和。");
  }
  const next = structuredClone(state);
  if (!paid(next, 24, 12)) throw new Error("停战议案需实际交付 24 钱、12 粮。");
  next.factions.cao.treasury += 24;
  next.factions.cao.grain += 12;
  const until = state.turn + 18;
  next.treaties.push({ kind: "truce", sides: ["cao", "liu"], expires: until });
  next.council.route.truce = until;
  report(next, null, "council-peace", "jiangxia", "荆襄前线签下十八旬停战，24 钱与 12 粮已经交付。");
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
  const openingStock = primaryPlot(state) && state.turn <= preparationDekads && state.turn % 3 === 0;
  const staging = held(state).filter(({ key }) => !state.sieges[key] && (stores[key] ?? 0) < 30
    && ((openingStock && key === "jiangxia") || state.armies.some(({ targetCity, faction, stance }) =>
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

export function prepareCouncilCampaign(world, state, events) {
  if (!state.council || !primaryPlot(state) || !own(state, "jiangxia") || !isHostileV2(state, "cao", "liu")) return;
  if (state.turn === 3) {
    report(state, events, "council-mobilizing", "jiangxia", "荆襄传来整军消息。江夏尚有六旬可备粮、募兵或议和。");
  }
  if (state.turn <= preparationDekads || state.turn > 23) return;
  const episode = state.turn < 18 ? 1 : 2;
  if (state.council.pressureSent.includes(episode) || !isHostileV2(state, "cao", "liu")) return;
  const approaching = state.armies.some((army) => army.faction === "cao" && army.targetCity === "jiangxia" && army.troops > 450);
  if (approaching) return;
  const bases = ["jiangling", "xiangyang", "xinye"].filter((key) => state.cities[key]?.owner === "cao");
  for (const key of bases) {
    const path = findRoadPath(world, state, "cao", key, "jiangxia");
    const troops = Math.min(episode === 1 ? 880 : 1170, state.cities[key].troops - expeditionGarrison(state, state.cities[key]));
    if (!path || troops < 450) continue;
    if (!launch(world, state, key, path, troops, "attack", "荆襄前军")) continue;
    state.council.pressureSent.push(episode);
    report(state, events, "council-invasion", "jiangxia", "荆襄军从" + cityNameV2(world, key) + "出兵，沿官道逼近江夏。", true);
    break;
  }
}

export function allowCaoOffensive(state, faction, target) {
  // The two mobile detachments in this opening are dispatched by the campaign.
  // Other theatres continue to follow ordinary faction AI.
  return !(state.council && primaryPlot(state) && faction === "cao" && target === "jiangxia" && state.turn <= 24);
}

export function registerCouncilTransfers(world, before, next, events) {
  if (!next.council) return;
  for (const town of Object.values(next.cities)) {
    const prior = before.cities[town.key];
    if (!prior || prior.owner === town.owner) continue;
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

function secede(world, state, city, events) {
  const place = state.cities[city];
  const key = "local-" + city;
  const name = cityNameV2(world, city) + "义军";
  state.factions[key] ??= { key, name, trait: "地方自治", treasury: 0, grain: 0, morale: 62 };
  const treasury = Math.min(10, state.factions[state.player].treasury);
  const grain = Math.min(12, state.factions[state.player].grain);
  paid(state, treasury, grain);
  state.factions[key].treasury += treasury;
  state.factions[key].grain += grain;
  state.factions[key].grain += state.council.stores[city] ?? 0;
  delete state.council.stores[city];
  place.owner = key;
  const leader = state.officers[place.governor ?? place.commander];
  for (const officer of Object.values(state.officers)) {
    if (officer.city !== city || officer.faction !== state.player || officer.armyId) continue;
    if (officer === leader || officer.loyalty < 59) officer.faction = key;
    else returnOfficerHome(state, officer.key, null);
  }
  place.governor = state.officers[place.governor]?.faction === key ? place.governor : null;
  place.commander = state.officers[place.commander]?.faction === key ? place.commander : null;
  for (const corps of state.corps ?? []) corps.cities = corps.cities.filter((item) => item !== city);
  state.council.factions[key] = { city, at: state.turn };
  state.council.crisis = { turn: state.turn, city, floor: held(state).length, resolved: null };
  delete state.council.transitions[city];
  report(state, events, "council-secession", city, name + "自立。当地守军与留任官员归入新势力，朝廷可重谈或重新接管。", true);
}

export function settleCouncilAdministration(world, state, events) {
  if (!state.council || state.turn % 3) return state;
  let civil = councilBalance(state)?.civil ?? Infinity;
  return fundCouncilWork(state, "recovery", () => {
    const transitions = Object.entries(state.council.transitions).sort((a, b) => b[1].pressure - a[1].pressure);
    const ministry = state.factions[state.player];
    for (const [key, row] of transitions) {
      if (row.finished !== null || !own(state, key)) continue;
      const city = state.cities[key];
      const terms = recoveryPolicies[row.policy];
      const canWork = row.signed && !state.sieges[key] && city.troops >= terms.minimum && civil >= terms.coins
        && ministry.treasury >= terms.coins && ministry.grain >= terms.grain;
      if (canWork && paid(state, terms.coins, terms.grain)) {
        civil -= terms.coins;
        city.publicOrder = clamp(city.publicOrder + terms.order, 0, 100);
        city.foodReserve = clamp(city.foodReserve + Math.max(terms.local, terms.grain - 1), 0, 100);
        row.pressure = Math.max(0, row.pressure - (row.policy === "direct" ? 5 : 12));
        if (++row.progress >= (row.policy === "direct" ? 4 : 3)) {
          row.finished = state.turn;
          report(state, events, "council-integrated", key, cityNameV2(world, key) + "履行完接管协议，当地税粮恢复常额。");
        }
      } else {
        row.pressure = Math.min(100, row.pressure + (city.publicOrder < 52 ? 19 : 11));
        if (row.pressure >= 52 && row.warned === null) {
          row.warned = state.turn;
          report(state, events, "council-discontent", key, cityNameV2(world, key) + "接管承诺未落实，再拖延可能拒缴或起兵。", true);
        }
        if (row.pressure >= 92 && state.turn - row.warned >= 6 && !state.sieges[key]) secede(world, state, key, events);
      }
    }
  }, { civil: true });
}

export function councilYield(state, key) {
  const row = state.council?.transitions[key];
  if (!row || row.finished !== null) return 1;
  if (row.pressure >= 62) return .48;
  return row.signed ? .82 : .65;
}

export function pickCouncilHeir(state, key) {
  const person = state.officers[key];
  if (!state.council || person?.faction !== state.player || person.capturedBy || state.council.rule.ruler === key) {
    throw new Error("请指定本方可接任的官员。");
  }
  return { ...state, council: { ...state.council, rule: { ...state.council.rule, heir: key } } };
}

export function handOverCouncil(world, state) {
  const data = state.council;
  const person = state.officers[data?.rule.heir];
  if (!data || data.rule.stable < 3 || person?.faction !== state.player || person.capturedBy || person.loyalty < 60
    || state.turn - (data.rule.handedAt ?? 0) < 9) throw new Error("须保持三个月安定，并指定忠诚达 60 的本方继任者。");
  const next = structuredClone(state);
  next.council.rule = { generation: data.rule.generation + 1, ruler: person.key, heir: null, stable: 0, handedAt: state.turn };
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
      state.treaties = state.treaties.filter(({ sides }) => !(sides.includes(state.player) && sides.includes(aid.partner)));
      report(state, events, "council-aid-default", aid.city, "约定盟粮未能交割，江东终止通行与军援条约。", true);
    } else {
      state.factions[aid.partner].grain += 4;
      aid.remaining--;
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
  if (data.route && data.route.secured === null && own(state, "jiangxia") && state.turn - data.route.turn >= 18
    && data.rule.stable >= 3 && (data.route.kind !== "alliance" || aid?.phase === "fulfilled")
    && (data.route.kind !== "conserve" || data.route.truce > state.turn)) {
    data.route.secured = state.turn;
    report(state, events, "council-secured", "jiangxia", "江夏据点已稳。可继续安排交班、扩张，或从纪事结卷。");
  }
  if (data.crisis && data.crisis.resolved === null && own(state, data.crisis.city) && data.rule.stable >= 3
    && data.transitions[data.crisis.city]?.finished != null) data.crisis.resolved = state.turn;
}

export function recordCouncilEnding(state, kind) {
  const data = state.council;
  const established = held(state).length >= data?.initialCities + 3 && Object.values(data?.transitions ?? {}).filter((item) => item.finished !== null).length >= 2;
  const routes = { security: data?.route?.secured != null, conquest: established && data?.rule.stable >= 3,
    reunite: data?.crisis?.resolved != null, handover: Boolean(data?.rule.handedAt) && data?.rule.stable >= 3 };
  if (!data || !routes[kind] || state.outcome !== "ongoing") throw new Error("本章条件尚未达成。");
  return { ...state, outcome: "victory", council: { ...data,
    victories: [...data.victories, { kind, turn: state.turn, generation: data.rule.generation }].slice(-12), conclusion: kind } };
}

export function resumeCouncilCampaign(state) {
  if (state.outcome !== "victory" || !state.council) throw new Error("本章尚未结卷。");
  const next = structuredClone(state);
  next.outcome = "ongoing";
  delete next.council.conclusion;
  next.council.continued = true;
  next.council.rule.stable = 0;
  if (next.council.route) next.council.route = null;
  return next;
}

export function eligibleCouncilRivals(state) {
  return Object.keys(state.factions).filter((key) => key !== state.player && held(state, key).length
    && (state.council?.rivals[key]?.through ?? -1) <= state.turn);
}

export function setCouncilRivals(state, choices) {
  if (!state.council) return;
  for (const key of eligibleCouncilRivals(state)) {
    const faction = state.factions[key];
    const pick = choices?.[key];
    const selected = has(rivalObjectives, pick?.choice);
    const fallback = faction.grain < 45 ? "reserve" : held(state, key).length <= 2 ? "bargain" : "pressure";
    state.council.rivals[key] = { choice: selected ? pick.choice : fallback, through: state.turn + 3,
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
    || !Array.isArray(row.pressureSent) || !row.pressureSent.every((value) => [1, 2].includes(value))
    || !Array.isArray(row.receipts) || row.receipts.length > 60 || !Array.isArray(row.victories) || row.victories.length > 12) return false;
  const city = (key) => has(state.cities, key);
  const faction = (key) => has(state.factions, key);
  const date = (turn) => integer(turn, row.opened, state.turn);
  const clearOrDate = (turn) => turn === null || date(turn);
  return Object.values(row.fronts).every((priority) => integer(priority, 1, 3))
    && Object.entries(row.stores).every(([key, stock]) => city(key) && integer(stock, 0, 30))
    && Object.entries(row.transitions).every(([key, work]) => city(key) && plain(work) && has(recoveryPolicies, work.policy)
      && date(work.at) && faction(work.from) && integer(work.progress, 0, 4) && integer(work.pressure, 0, 100)
      && clearOrDate(work.warned) && clearOrDate(work.finished) && typeof work.signed === "boolean")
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
