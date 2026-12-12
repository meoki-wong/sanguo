import { productivity } from "./households.js";
// 经略三国 8.0 — 兵法经世核心模块：壮丁兵源池 / 部队训练老兵度 / 远征疲惫 / 地形战场宽度 / 士气炸营溃败

import { cityByKey, cityNameV2, clamp } from "./constants.js";
import { CITY_BUILDINGS_V4, cityTierInfo, computeRegionalGovernorBonus } from "./court.js";
import { ELITE_UNITS_V7, ensureV7State } from "./reforms.js";

/**
 * 地形战场展开宽度：险关与江渡严格限制前排接战人数，破除无脑人海战术
 */
export const COMBAT_WIDTH_V8 = {
  plain: { id: "plain", name: "平野开阔", width: 2400, overflowEff: 0.32, desc: "地势平坦利于大兵团展开与骑兵两翼包抄。" },
  river: { id: "river", name: "江渡舟楫", width: 1450, overflowEff: 0.2, desc: "江面狭窄舟船首尾难顾，水师可独占展开优势。" },
  pass: { id: "pass", name: "险关隘道", width: 1100, overflowEff: 0.16, desc: "一夫当关万夫莫开！超出宽度的多余人马拥堵难以前进。" },
};

export const TRAINING_TIERS_V8 = [
  { id: "militia", min: 0, name: "草募新兵", icon: "🌾", mult: 0.72, moraleResist: 0.75, color: "#b59d78" },
  { id: "regular", min: 35, name: "常规战兵", icon: "🛡️", mult: 1.0, moraleResist: 1.0, color: "#8fb7d9" },
  { id: "veteran", min: 65, name: "百战劲旅", icon: "⚔️", mult: 1.24, moraleResist: 1.28, color: "#e8be63" },
  { id: "elite", min: 85, name: "天下精锐", icon: "👑", mult: 1.44, moraleResist: 1.55, color: "#ff8c5a" },
];

export const RECRUIT_MODES_V8 = {
  regular: {
    id: "regular",
    name: "常规募兵",
    icon: "🥁",
    goldCost: 22,
    grainCost: 16,
    orderDrop: 3,
    amountMult: 1.0,
    baseRecruitTraining: 46,
    summary: "依籍征募并经基础编练，耗壮丁稳步补兵，不大幅稀释既有部队训练度。",
  },
  emergency: {
    id: "emergency",
    name: "紧急拉夫",
    icon: "⚡",
    goldCost: 14,
    grainCost: 12,
    orderDrop: 8,
    amountMult: 1.65,
    baseRecruitTraining: 18,
    summary: "危急关头急征大批乡勇救急（兵员 +65%），但大幅拉低训练度与治安（-8），野战遇精锐极易炸营。",
  },
};

export const TACTICAL_STANCES_V8 = {
  fengshi: {
    id: "fengshi",
    name: "锋矢突阵",
    icon: "🔺",
    atkMult: 1.18,
    defMult: 0.9,
    moraleDmgMult: 1.12,
    counters: "heyi",
    desc: "锐士居中锥形凿穿，攻势极猛；克制「鹤翼包抄」，惧怕「方圆铁壁」。",
  },
  heyi: {
    id: "heyi",
    name: "鹤翼包抄",
    icon: "🦅",
    atkMult: 1.05,
    defMult: 1.0,
    moraleDmgMult: 1.24,
    counters: "fangyuan",
    desc: "两翼展开钳制围杀，极擅打击敌军士气；克制「方圆铁壁」，惧怕「锋矢突阵」。",
  },
  fangyuan: {
    id: "fangyuan",
    name: "方圆铁壁",
    icon: "🛡️",
    atkMult: 0.94,
    defMult: 1.24,
    moraleDmgMult: 0.95,
    counters: "fengshi",
    desc: "重盾严密四面固守，承受伤害大减；克制「锋矢突阵」，惧怕「鹤翼包抄」。",
  },
};

export function trainingTierFor(training = 50) {
  const val = clamp(Math.round(Number(training) || 0), 0, 100);
  let chosen = TRAINING_TIERS_V8[0];
  for (const tier of TRAINING_TIERS_V8) {
    if (val >= tier.min) chosen = tier;
  }
  return { ...chosen, value: val };
}

export function fatigueEffectFor(fatigue = 0) {
  const f = clamp(Math.round(Number(fatigue) || 0), 0, 100);
  if (f >= 75) return { fatigue: f, label: "精疲力竭", icon: "🥵", mult: 0.72, moralePenalty: 1.4, color: "#f06e5c" };
  if (f >= 45) return { fatigue: f, label: "长途疲惫", icon: "😓", mult: 0.85, moralePenalty: 1.2, color: "#e8a852" };
  if (f >= 20) return { fatigue: f, label: "微有劳顿", icon: "😮‍💨", mult: 0.94, moralePenalty: 1.06, color: "#d9c28a" };
  return { fatigue: f, label: "以逸待劳", icon: "💪", mult: 1.04, moralePenalty: 0.9, color: "#7be09f" };
}

/**
 * 计算城池的壮丁兵源上限与每月恢复量（与农垦田庄、城市规模、治安深度绑定）
 */
export function cityManpowerStats(state, city) {
  if (!city) return { max: 1800, monthlyGain: 220 };
  const b = city.buildings || { farm: 1, market: 1, workshop: 0, academy: 0 };
  const tier = cityTierInfo(city);
  const order = Number.isFinite(city.publicOrder) ? city.publicOrder : 78;
  const max = Math.round(1400 + tier.level * 520 + (b.farm || 0) * 680);
  const orderFactor = clamp(0.45 + order * 0.0075, 0.45, 1.2);
  const regGov = state ? computeRegionalGovernorBonus(state, city) : { recruitMult: 1 };
  const basicGain = state?.council ? 24 + (b.farm || 0) * 13 + tier.level * 8 : 130 + (b.farm || 0) * 78 + tier.level * 36;
  const labor = state?.council ? (city.construction ? .72 : 1) * (state.factions[city.owner]?.taxLevel === "high" ? .75 : 1) : 1;
  const monthlyGain = Math.round(basicGain * labor * (state?.council ? productivity(city) : 1) * orderFactor * (regGov.recruitMult || 1));
  return { max, monthlyGain };
}

/**
 * 保证所有城池与军团都具备 8.0 壮丁池、训练老兵度、疲惫度字段（旧档无缝升级）
 */
export function ensureV8State(state) {
  if (!state) return state;
  ensureV7State(state);
  if (state.cities) {
    for (const c of Object.values(state.cities)) {
      const mp = cityManpowerStats(state, c);
      c.manpowerMax = mp.max;
      if (!Number.isFinite(c.manpower)) {
        c.manpower = Math.round(mp.max * 0.72);
      } else {
        c.manpower = clamp(Math.round(c.manpower), 0, mp.max);
      }
      if (!Number.isFinite(c.training)) {
        const ws = c.buildings?.workshop || 0;
        const eliteBoost = c.eliteUnit ? 26 : 0;
        c.training = clamp(48 + ws * 8 + eliteBoost, 35, 95);
      } else {
        c.training = clamp(Math.round(c.training), 0, 100);
      }
    }
  }
  if (Array.isArray(state.armies)) {
    for (const a of state.armies) {
      if (!Number.isFinite(a.training)) {
        const homeTr = state.cities?.[a.depot || a.from]?.training ?? 52;
        a.training = clamp(Math.round(a.eliteUnit ? Math.max(homeTr, 76) : homeTr), 10, 100);
      }
      if (!Number.isFinite(a.fatigue)) {
        a.fatigue = 0;
      }
    }
  }
  return state;
}

/**
 * 合并新老兵力时的加权训练度（防止无脑爆新兵白嫖精锐）
 */
export function blendTraining(oldTroops, oldTraining, addedTroops, addedTraining) {
  const t1 = Math.max(0, Number(oldTroops) || 0);
  const t2 = Math.max(0, Number(addedTroops) || 0);
  if (t1 + t2 <= 0) return clamp(Math.round(oldTraining || 45), 0, 100);
  const tr1 = clamp(Number(oldTraining) || 45, 0, 100);
  const tr2 = clamp(Number(addedTraining) || 35, 0, 100);
  return clamp(Math.round((t1 * tr1 + t2 * tr2) / (t1 + t2)), 0, 100);
}

/**
 * 计算受地形战场宽度限制后的有效接战兵力
 */
export function effectiveEngagedTroops(troops, terrain = "plain", troopType = "infantry", isDefender = false) {
  const spec = COMBAT_WIDTH_V8[terrain] || COMBAT_WIDTH_V8.plain;
  let width = spec.width;
  if (terrain === "river" && troopType === "navy") {
    // 水师在江渡可多路楼船展开，而陆军只能挤在渡口挨打
    width = Math.round(width * 1.45);
  } else if (terrain === "pass" && isDefender) {
    // 守关方依托关墙地利，展开略占优
    width = Math.round(width * 1.15);
  }
  const t = Math.max(0, Number(troops) || 0);
  if (t <= width) return { effective: t, width, crowded: false, crowdPenaltyPct: 0 };
  const overflow = t - width;
  const eff = Math.round(width + overflow * spec.overflowEff);
  const crowdPenaltyPct = Math.round((1 - eff / t) * 100);
  return { effective: eff, width, crowded: true, crowdPenaltyPct };
}

/**
 * 校场大阅练兵：耗费钱粮显著提升驻军训练老兵度与士气（打磨百战精兵）
 */
export function drillCityTroops(world, state, cityKey, { actorFaction = state.player, silent = false } = {}) {
  const next = ensureV8State(structuredClone(state));
  const city = next.cities?.[cityKey];
  if (!city || city.owner !== actorFaction) throw new Error("仅可于己方城池校场练兵。");
  if (next.sieges?.[cityKey]) throw new Error("城池正遭围困，无法从容演武练兵。");
  if ((city.troops || 0) < 200) throw new Error("城中驻军不足 200 人，无需大阅练兵。");
  if ((city.training || 0) >= 98) throw new Error("本城将士已臻「天下精锐」化境，无需再训。");
  if (state.council && state.turn - (city.lastDrillTurn ?? -3) < 3) throw new Error("驻军每三旬只能安排一次校场练兵。");

  const goldCost = 18;
  const grainCost = 12;
  const fac = next.factions?.[actorFaction];
  if (!fac || fac.treasury < goldCost || fac.grain < grainCost) {
    throw new Error(`校场大阅练兵需国库 ${goldCost} 钱、军粮 ${grainCost} 石。`);
  }

  fac.treasury -= goldCost;
  fac.grain -= grainCost;
  const ws = city.buildings?.workshop || 0;
  const cmd = city.commander ? next.officers?.[city.commander] : null;
  const cmdBonus = cmd ? Math.round(Math.max(0, (cmd.command - 65) * 0.18)) : 0;
  const gain = state.council ? clamp(4 + ws + Math.round(cmdBonus / 2), 4, 12) : clamp(12 + ws * 2 + cmdBonus, 10, 22);
  city.training = clamp((city.training || 45) + gain, 0, 100);
  city.morale = clamp((city.morale || 75) + (state.council ? 4 : 8), 20, 100);
  if (state.council) city.lastDrillTurn = state.turn;

  if (!silent && actorFaction === next.player) {
    const tier = trainingTierFor(city.training);
    const ev = {
      turn: next.turn,
      kind: "order",
      faction: actorFaction,
      city: cityKey,
      pos: cityByKey(world, cityKey)?.position,
      text: `🥁 校场大阅：「${cityNameV2(world, cityKey)}」三军苦练阵法，训练度 +${gain} 升至 ${city.training}（${tier.icon}${tier.name}）！`,
    };
    next.events = [...(next.events || []), ev].slice(-80);
    next.lastTurnEvents = [ev];
  }
  return next;
}

/**
 * 战前阵型克制倍率计算（锋矢 > 鹤翼 > 方圆 > 锋矢）
 */
export function tacticalStanceBonus(myStanceId, enemyStanceId) {
  const mine = TACTICAL_STANCES_V8[myStanceId] || TACTICAL_STANCES_V8.heyi;
  const foe = TACTICAL_STANCES_V8[enemyStanceId] || TACTICAL_STANCES_V8.heyi;
  if (mine.counters === foe.id) {
    return { atkMult: mine.atkMult * 1.18, defMult: mine.defMult * 1.1, moraleDmgMult: mine.moraleDmgMult * 1.2, relation: "counter", label: `${mine.name}大克${foe.name}` };
  }
  if (foe.counters === mine.id) {
    return { atkMult: mine.atkMult * 0.86, defMult: mine.defMult * 0.92, moraleDmgMult: mine.moraleDmgMult * 0.85, relation: "countered", label: `遭${foe.name}克制` };
  }
  return { atkMult: mine.atkMult, defMult: mine.defMult, moraleDmgMult: mine.moraleDmgMult, relation: "even", label: `${mine.name}正面相持` };
}

/**
 * 城池每月自然恢复壮丁与随工坊/整军方针自动演武
 */
export function tickCityManpowerAndTrainingMonthly(state, city) {
  const mp = cityManpowerStats(state, city);
  city.manpowerMax = mp.max;
  city.manpower = clamp((Number.isFinite(city.manpower) ? city.manpower : Math.round(mp.max * 0.7)) + mp.monthlyGain, 0, mp.max);

  const ws = city.buildings?.workshop || 0;
  const pol = city.policy || "balanced";
  const regGov = computeRegionalGovernorBonus(state, city);
  const eliteFloor = city.eliteUnit && ELITE_UNITS_V7[city.eliteUnit] ? 74 : 0;
  const drillGain = (pol === "barracks" ? 6 : 1) + ws * 2 + (regGov.recruitMult > 1.1 ? 3 : 0);
  const softCap = Math.min(92, 56 + ws * 8 + (pol === "barracks" ? 12 : 0) + (city.eliteUnit ? 14 : 0));
  const curTr = Number.isFinite(city.training) ? city.training : 50;
  if (curTr < Math.max(softCap, eliteFloor)) {
    city.training = clamp(Math.min(Math.max(softCap, eliteFloor), curTr + drillGain), 0, 100);
  }
}
