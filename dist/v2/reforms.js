// 经略三国 7.0 — 四脉国家变法科技树与六大史实王牌特种兵

import { cityByKey, cityNameV2, clamp } from "./constants.js";
import { ensureV4State } from "./court.js";

export const REFORM_BRANCHES_V7 = [
  { id: "economy", name: "农商赋税", icon: "🌾", color: "#7cc98a", desc: "屯田水利、盐铁专卖与漕运商路，厚植大国财赋。" },
  { id: "military", name: "军制精锐", icon: "⚔️", color: "#e68567", desc: "严整军纪、编练史实王牌特种兵与诸兵协同攻坚。" },
  { id: "intrigue", name: "权谋谍网", icon: "🕵️", color: "#b693e6", desc: "设立校事暗探，潜伏敌城火烧粮仓、策动兵变与内应开城。" },
  { id: "imperial", name: "汉室法度", icon: "👑", color: "#e2be68", desc: "九品察举、大都督幕府制与受命于天统御九州藩属。" },
];

export const REFORM_TREE_V7 = {
  // ===== 农商赋税脉 =====
  tuntian_farming: {
    id: "tuntian_farming",
    branch: "economy",
    tier: 1,
    name: "屯田水利",
    icon: "🌾",
    req: null,
    pointCost: 16,
    goldCost: 30,
    summary: "全国军粮月产 +14%，新垦城池兵源上限 +350。",
    effects: { grainMult: 0.14, troopCapFlat: 350 },
  },
  salt_iron_monopoly: {
    id: "salt_iron_monopoly",
    branch: "economy",
    tier: 2,
    name: "盐铁官营",
    icon: "🏮",
    req: "tuntian_farming",
    pointCost: 28,
    goldCost: 52,
    summary: "全国商税月产 +18%，郡国基建工期缩短 1 旬（至少 1 旬）。",
    effects: { treasuryMult: 0.18, buildSpeedBonus: 1 },
  },
  grand_canal_trade: {
    id: "grand_canal_trade",
    branch: "economy",
    tier: 3,
    name: "漕运通商",
    icon: "⛵",
    req: "salt_iron_monopoly",
    pointCost: 42,
    goldCost: 78,
    summary: "全境商税与军粮再 +14%，削减全国腐败率 15%。",
    effects: { treasuryMult: 0.14, grainMult: 0.14, corruptionCut: 0.15 },
  },

  // ===== 军制精锐脉 =====
  strict_drilling: {
    id: "strict_drilling",
    branch: "military",
    tier: 1,
    name: "严明军纪",
    icon: "🥁",
    req: null,
    pointCost: 16,
    goldCost: 30,
    summary: "全军作战战力 +7%，并解锁本势力「专属王牌特种兵」编练资格！",
    effects: { combatMult: 0.07, unlockNativeElite: true },
  },
  elite_guard_charter: {
    id: "elite_guard_charter",
    branch: "military",
    tier: 2,
    name: "王牌精锐营",
    icon: "🐎",
    req: "strict_drilling",
    pointCost: 30,
    goldCost: 58,
    summary: "全面解锁虎豹骑、白毦兵、陷阵营、锦帆水师、无当飞军、先登死士六大王牌特种兵！",
    effects: { combatMult: 0.06, unlockAllElites: true },
  },
  combined_arms: {
    id: "combined_arms",
    branch: "military",
    tier: 3,
    name: "诸兵协同",
    icon: "🔥",
    req: "elite_guard_charter",
    pointCost: 44,
    goldCost: 82,
    summary: "全军野战与会战战力再 +10%，攻城破墙效率 +20%，会战军令恢复加速！",
    effects: { combatMult: 0.1, siegeMult: 0.2, tacticalRegenBonus: 0.25 },
  },

  // ===== 权谋谍网脉 =====
  secret_bureau: {
    id: "secret_bureau",
    branch: "intrigue",
    tier: 1,
    name: "校事暗探",
    icon: "🕵️",
    req: null,
    pointCost: 16,
    goldCost: 28,
    summary: "潜伏暗桩上限 +2（最多同时潜伏 4 城），细作每旬渗透速度 +30%。",
    effects: { spySlots: 2, spySpeedMult: 0.3 },
  },
  supply_sabotage: {
    id: "supply_sabotage",
    branch: "intrigue",
    tier: 2,
    name: "断粮纵火术",
    icon: "🔥",
    req: "secret_bureau",
    pointCost: 28,
    goldCost: 50,
    summary: "暗桩火烧粮仓与策动兵变威力 +35%，奇计火攻/劫粮伤害提升。",
    effects: { spyPowerMult: 0.35, stratagemBonus: 0.2 },
  },
  court_infiltration: {
    id: "court_infiltration",
    branch: "intrigue",
    tier: 3,
    name: "反间离宫",
    icon: "🗡️",
    req: "supply_sabotage",
    pointCost: 42,
    goldCost: 75,
    summary: "暗桩「内应开城」渗透门槛降至 55%，离间与策反敌将成功率显著提高。",
    effects: { spyGateDiscount: 15, spyPowerMult: 0.25, defectionBonus: 12 },
  },

  // ===== 汉室法度脉 =====
  nine_ranks_law: {
    id: "nine_ranks_law",
    branch: "imperial",
    tier: 1,
    name: "九品察举",
    icon: "📜",
    req: null,
    pointCost: 16,
    goldCost: 30,
    summary: "全军将领每月忠义 +2、满意度 +5，全境治安每月 +3。",
    effects: { loyaltyMonthly: 2, orderBonus: 3 },
  },
  corps_staff_hq: {
    id: "corps_staff_hq",
    branch: "imperial",
    tier: 2,
    name: "大都督幕府",
    icon: "🚩",
    req: "nine_ranks_law",
    pointCost: 28,
    goldCost: 54,
    summary: "委任军团出兵调拨速度提升，各城直接与月度征兵速度 +20%。",
    effects: { recruitMult: 0.2, corpsEfficiency: 1 },
  },
  mandate_of_heaven: {
    id: "mandate_of_heaven",
    branch: "imperial",
    tier: 3,
    name: "受命于天",
    icon: "👑",
    req: "corps_staff_hq",
    pointCost: 44,
    goldCost: 84,
    summary: "国家威望 +25%，外交谈判与逼降附庸顺服率 +15%，全军士气底线提至 72。",
    effects: { prestigeMult: 0.25, vassalBonus: 15, moraleFloor: 72 },
  },
};

export const ELITE_UNITS_V7 = {
  hubao: {
    id: "hubao",
    name: "虎豹骑",
    icon: "🐆",
    baseType: "cavalry",
    affinityFactions: ["cao", "wei", "jin"],
    cost: 42,
    atkMult: 1.24,
    defMult: 1.08,
    siegeMult: 1.05,
    moraleFloor: 65,
    badgeColor: "#d99d43",
    summary: "曹魏天下第一重装精骑：野战冲击战力 +24%，追击溃敌杀伤极烈。",
  },
  baier: {
    id: "baier",
    name: "白毦兵",
    icon: "🛡️",
    baseType: "infantry",
    affinityFactions: ["liu", "shu"],
    cost: 40,
    atkMult: 1.14,
    defMult: 1.26,
    siegeMult: 1.1,
    moraleFloor: 72,
    badgeColor: "#4fb983",
    summary: "昭烈御林精锐步军：守城与山地防战 +26%，久战不溃。",
  },
  xianzhen: {
    id: "xianzhen",
    name: "陷阵营",
    icon: "🪓",
    baseType: "siege",
    affinityFactions: ["lvbu", "dong", "ma"],
    cost: 44,
    atkMult: 1.2,
    defMult: 1.18,
    siegeMult: 1.35,
    moraleFloor: 78,
    badgeColor: "#d95b4c",
    summary: "高顺所统死士重甲：攻城破墙 +35%，铁壁突阵誓死不退。",
  },
  jinfan: {
    id: "jinfan",
    name: "锦帆水师",
    icon: "⛵",
    baseType: "navy",
    affinityFactions: ["ce", "wu", "biao"],
    cost: 40,
    atkMult: 1.22,
    defMult: 1.14,
    siegeMult: 1.12,
    moraleFloor: 66,
    badgeColor: "#50a8dc",
    summary: "江东百战楼船精锐：大江水道与跨河奔袭战力 +32%，疾行如飞。",
  },
  wudang: {
    id: "wudang",
    name: "无当飞军",
    icon: "🏹",
    baseType: "archer",
    affinityFactions: ["liu", "shu", "zhang"],
    cost: 38,
    atkMult: 1.2,
    defMult: 1.16,
    siegeMult: 1.08,
    moraleFloor: 66,
    badgeColor: "#78c870",
    summary: "南中精锐山地劲弩：关隘林野齐射 +28%，远距压制无懈可击。",
  },
  xiandeng: {
    id: "xiandeng",
    name: "先登死士",
    icon: "⚔️",
    baseType: "infantry",
    affinityFactions: ["yuan", "gongsun", "biao"],
    cost: 40,
    atkMult: 1.22,
    defMult: 1.18,
    siegeMult: 1.2,
    moraleFloor: 70,
    badgeColor: "#b88be0",
    summary: "河北麴义破骑重步：克制骑兵冲锋，先登夺关攻守兼备。",
  },
};

export function ensureV7State(state) {
  if (!state) return state;
  ensureV4State(state);
  state.reforms ??= {};
  state.reformPoints ??= {};
  if (state.player && state.reformPoints[state.player] === undefined) {
    state.reformPoints[state.player] = 20;
  }
  state.spies ??= [];
  state.pendingEnvoy ??= null;
  state.envoyCooldown ??= 0;
  state.pendingTacticalBattle ??= null;
  state.tacticalMode ??= "major"; // "major" | "auto"
  if (state.weatherFxEnabled === undefined) state.weatherFxEnabled = true;
  state.directCorpsOrderId ??= null;
  return state;
}

export function hasReform(state, faction, reformId) {
  return Boolean(state?.reforms?.[faction]?.includes(reformId));
}

export function computeReformBonuses(state, faction) {
  const list = state?.reforms?.[faction] || [];
  const out = {
    treasuryMult: 1,
    grainMult: 1,
    troopCapFlat: 0,
    buildSpeedBonus: 0,
    corruptionCut: 0,
    combatMult: 1,
    siegeMult: 1,
    tacticalRegenBonus: 0,
    unlockNativeElite: false,
    unlockAllElites: false,
    spySlots: 0,
    spySpeedMult: 1,
    spyPowerMult: 1,
    spyGateDiscount: 0,
    stratagemBonus: 0,
    defectionBonus: 0,
    loyaltyMonthly: 0,
    orderBonus: 0,
    recruitMult: 1,
    corpsEfficiency: 0,
    prestigeMult: 1,
    vassalBonus: 0,
    moraleFloor: 40,
  };
  for (const id of list) {
    const spec = REFORM_TREE_V7[id];
    if (!spec?.effects) continue;
    const e = spec.effects;
    if (e.treasuryMult) out.treasuryMult += e.treasuryMult;
    if (e.grainMult) out.grainMult += e.grainMult;
    if (e.troopCapFlat) out.troopCapFlat += e.troopCapFlat;
    if (e.buildSpeedBonus) out.buildSpeedBonus += e.buildSpeedBonus;
    if (e.corruptionCut) out.corruptionCut += e.corruptionCut;
    if (e.combatMult) out.combatMult += e.combatMult;
    if (e.siegeMult) out.siegeMult += e.siegeMult;
    if (e.tacticalRegenBonus) out.tacticalRegenBonus += e.tacticalRegenBonus;
    if (e.unlockNativeElite) out.unlockNativeElite = true;
    if (e.unlockAllElites) out.unlockAllElites = true;
    if (e.spySlots) out.spySlots += e.spySlots;
    if (e.spySpeedMult) out.spySpeedMult += e.spySpeedMult;
    if (e.spyPowerMult) out.spyPowerMult += e.spyPowerMult;
    if (e.spyGateDiscount) out.spyGateDiscount += e.spyGateDiscount;
    if (e.stratagemBonus) out.stratagemBonus += e.stratagemBonus;
    if (e.defectionBonus) out.defectionBonus += e.defectionBonus;
    if (e.loyaltyMonthly) out.loyaltyMonthly += e.loyaltyMonthly;
    if (e.orderBonus) out.orderBonus += e.orderBonus;
    if (e.recruitMult) out.recruitMult += e.recruitMult;
    if (e.corpsEfficiency) out.corpsEfficiency += e.corpsEfficiency;
    if (e.prestigeMult) out.prestigeMult += e.prestigeMult;
    if (e.vassalBonus) out.vassalBonus += e.vassalBonus;
    if (e.moraleFloor) out.moraleFloor = Math.max(out.moraleFloor, e.moraleFloor);
  }
  return out;
}

export function nativeEliteForFaction(factionKey) {
  for (const unit of Object.values(ELITE_UNITS_V7)) {
    if (unit.affinityFactions.includes(factionKey)) return unit;
  }
  return ELITE_UNITS_V7.xiandeng;
}

export function availableEliteUnits(state, faction = state?.player) {
  const b = computeReformBonuses(state, faction);
  if (b.unlockAllElites) return Object.values(ELITE_UNITS_V7);
  if (b.unlockNativeElite) return [nativeEliteForFaction(faction)];
  return [];
}

export function tickReformPointsMonthly(state) {
  ensureV7State(state);
  const player = state.player;
  const ownCities = Object.values(state.cities || {}).filter((c) => c.owner === player);
  const academies = ownCities.reduce((s, c) => s + (c.buildings?.academy || 0), 0);
  const gain = clamp(8 + Math.round(ownCities.length * 1.1) + academies * 3, 8, 42);
  state.reformPoints[player] = clamp((state.reformPoints[player] || 0) + gain, 0, 999);
  return gain;
}

export function adoptReform(world, state, reformId) {
  const spec = REFORM_TREE_V7[reformId];
  if (!spec) throw new Error("未知的国家变法条目。");
  const next = ensureV7State(structuredClone(state));
  const actor = next.player;
  const list = (next.reforms[actor] ??= []);
  if (list.includes(reformId)) throw new Error(`我朝已推行变法「${spec.name}」。`);
  if (spec.req && !list.includes(spec.req)) {
    const reqSpec = REFORM_TREE_V7[spec.req];
    throw new Error(`推行「${spec.name}」须先完成前置变法「${reqSpec?.name || spec.req}」。`);
  }
  const pts = next.reformPoints[actor] || 0;
  if (pts < spec.pointCost) {
    throw new Error(`推行「${spec.name}」需变法点 ${spec.pointCost}（当前 ${pts}，每月由城池与郡学积累）。`);
  }
  const fac = next.factions[actor];
  if (!fac || fac.treasury < spec.goldCost) {
    throw new Error(`推行「${spec.name}」需国库 ${spec.goldCost} 钱。`);
  }

  next.reformPoints[actor] = pts - spec.pointCost;
  fac.treasury -= spec.goldCost;
  list.push(reformId);

  if (spec.effects?.moraleFloor) {
    fac.morale = Math.max(fac.morale, spec.effects.moraleFloor);
  }

  let extra = "";
  if (spec.effects?.unlockNativeElite) {
    const nat = nativeEliteForFaction(actor);
    extra = ` 解锁本势力王牌特种兵【${nat.icon}${nat.name}】！`;
  } else if (spec.effects?.unlockAllElites) {
    extra = " 天下六大史实王牌特种兵全面解锁，可于城池面板换装编练！";
  }

  const ev = {
    turn: next.turn,
    kind: "doctrine",
    faction: actor,
    text: `📜 推行国家变法【${spec.icon} ${spec.name}】— ${spec.summary}${extra}`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

export function assignCityEliteUnit(world, state, cityKey, eliteId) {
  const next = ensureV7State(structuredClone(state));
  const actor = next.player;
  const city = next.cities?.[cityKey];
  if (!city || city.owner !== actor) throw new Error("仅可为己方城池编练王牌特种兵。");
  if (!eliteId) {
    city.eliteUnit = null;
    return next;
  }
  const unlocked = availableEliteUnits(next, actor);
  const unit = unlocked.find((u) => u.id === eliteId);
  if (!unit) throw new Error("尚未通过「军制精锐」变法解锁该王牌特种兵。");
  if (city.eliteUnit === eliteId) throw new Error(`「${cityNameV2(world, cityKey)}」已编练「${unit.name}」。`);
  const fac = next.factions[actor];
  if ((fac?.treasury ?? 0) < unit.cost) {
    throw new Error(`编练「${unit.name}」需国库 ${unit.cost} 钱整备军械。`);
  }

  fac.treasury -= unit.cost;
  city.eliteUnit = unit.id;
  city.troopType = unit.baseType;
  city.morale = Math.max(city.morale || 80, unit.moraleFloor);
  city.training = Math.max(city.training || 50, 76);

  const ev = {
    turn: next.turn,
    kind: "order",
    faction: actor,
    city: cityKey,
    pos: cityByKey(world, cityKey)?.position,
    text: `${unit.icon} 王牌成军！「${cityNameV2(world, cityKey)}」已整编精锐【${unit.name}】，此后由此出征皆享特种兵战力加成！`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}
