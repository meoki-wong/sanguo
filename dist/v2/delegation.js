import { population, registerDraft } from "./households.js";
// 经略三国 5.0 — 军团都督委任 / 地方州牧委任 / 极简一键出征 / 地方直接征兵

import {
  CITY_POLICIES, FORMATIONS_V2, MIN_DISPATCH_TROOPS, NATIONAL_DECREES_V2, campaignMarchGrain, expeditionGarrison,
  activeTreaty, availableOfficersInCity, cityByKey, cityNameV2, clamp,
  computeMarchDekads, createArmyRecord, factionNameV2, findRoadPath, forecastDispatch, isHostileV2,
} from "./constants.js";
import { authorizedRecruitment, canDispatchColumn } from "./national-council.js";
import { assessExpedition } from "./expedition.js";
import {
  CITY_BUILDINGS_V4, buildingBuildDekads, buildingUpgradeCost, cityTierInfo,
  computeCourtBonuses, computeRegionalGovernorBonus, ensureV4State, upgradeCityBuilding,
} from "./court.js";
import {
  RECRUIT_MODES_V8, blendTraining, cityManpowerStats, drillCityTroops, ensureV8State, trainingTierFor,
} from "./warfare.js";
import { computeReformBonuses } from "./reforms.js";

export const CORPS_MISSIONS = {
  conquer_city: {
    id: "conquer_city",
    name: "攻略名城",
    icon: "🎯",
    summary: "集结本军团兵马与将领，自动整编出征并围攻指定敌城；克城后自动纳入本军团镇守。",
  },
  conquer_faction: {
    id: "conquer_faction",
    name: "征讨敌藩",
    icon: "⚔️",
    summary: "都督自主研判敌情，择机攻打指定敌对势力的前沿城池并协防反击。",
  },
  defend: {
    id: "defend",
    name: "固守防线",
    icon: "🛡️",
    summary: "专责守御辖区：优先调兵补防前线、自动驰援辖区受围城池，不贸然跨界进攻。",
  },
  logistics: {
    id: "logistics",
    name: "后勤蓄力",
    icon: "🚚",
    summary: "专注休养整备，每月初自动从辖区富余城池向指定重镇或前线输送兵员补给。",
  },
};

export const GOVERNOR_DIRECTIVES = {
  develop: {
    id: "develop",
    name: "劝课农商",
    icon: "🌾",
    summary: "优先扩建农垦田庄、市肆盐铁与郡学，统调农商方针，厚植一州财赋与治安。",
  },
  recruit: {
    id: "recruit",
    name: "练兵蓄锐",
    icon: "⚔️",
    summary: "优先扩建军械工坊与直接募兵，为前线军团源源不断输送强兵。",
  },
  balanced: {
    id: "balanced",
    name: "文武兼修",
    icon: "⚖️",
    summary: "兼顾农商基建、治安维护与稳步征兵，全面壮大州郡根基。",
  },
};

export const AUTO_PAUSE_MODES = {
  major: {
    id: "major",
    name: "重大战报(默认)",
    summary: "仅在我方城池被围、城池易手或历史抉择时自动暂停，野战/战法不打断推演。",
  },
  never: {
    id: "never",
    name: "连续推演",
    summary: "仅在重大抉择弹窗或战局结束时暂停，适合宏观全托管看大势。",
  },
  all: {
    id: "all",
    name: "遇战即停",
    summary: "所有涉及我军的野战、围城、战法与断粮事件均暂停提示。",
  },
};

function clearOfficerCityRole(state, officerKey) {
  for (const c of Object.values(state.cities || {})) {
    if (c.governor === officerKey) c.governor = null;
    if (c.commander === officerKey) c.commander = null;
  }
}

function relocateIdleOfficer(state, officerKey, destCityKey, { makeCommanderIfEmpty = false } = {}) {
  const off = state.officers?.[officerKey];
  const dest = state.cities?.[destCityKey];
  if (!off || !dest || off.armyId || off.capturedBy) return false;
  clearOfficerCityRole(state, officerKey);
  off.transferringTo = null;
  off.transferEta = 0;
  off.city = destCityKey;
  if (makeCommanderIfEmpty && !dest.commander) {
    dest.commander = officerKey;
  }
  return true;
}

/**
 * 预览征募的数量、耗费和编练期限，委任使用同一套规则。
 */
import {serviceTypes,equip,reduceGroups} from "./seasons.js";
export function previewCityRecruit(state, cityKey, actorFaction = state?.player, { mode = "regular" } = {}) {
  if (actorFaction===state?.player && mode==="regular" && state?.council?.funding) mode=state.council.service||"regular";
  const alt=state?.council && Object.hasOwn(serviceTypes,mode) && serviceTypes[mode].time;
  const mSpec = alt?{...serviceTypes[mode],id:mode,name:serviceTypes[mode].label}:RECRUIT_MODES_V8[mode] || RECRUIT_MODES_V8.regular;
  const city = state?.cities?.[cityKey];
  const campaign = Boolean(state?.council);
  const emergency = mSpec.id === "emergency";
  const dekads = campaign ? (emergency ? 1 : alt||3) : 0;
  const goldCost = campaign && emergency ? 25 : mSpec.goldCost;
  const grainCost = campaign && emergency ? 21 : mSpec.grainCost;
  const orderDrop = campaign && emergency ? 14 : mSpec.orderDrop;
  if (!city || city.owner !== actorFaction) {
    return { ok: false, reason: "仅可于己方城池征募新兵。", goldCost, grainCost, amount: 0, cap: 0, manpower: 0, newTraining: 50 };
  }
  const b = city.buildings || { farm: 1, market: 1, workshop: 0, academy: 0 };
  const tier = cityTierInfo(city);
  const cap = 2400 + tier.level * 480 + (b.farm || 0) * CITY_BUILDINGS_V4.farm.troopCapPerLv;
  const mpStats = cityManpowerStats(state, city);
  const curManpower = Number.isFinite(city.manpower) ? city.manpower : Math.round(mpStats.max * 0.72);
  const curTraining = Number.isFinite(city.training) ? city.training : 50;
  const blocked = (reason) => ({ ok: false, reason, goldCost, grainCost, amount: 0, cap, manpower: curManpower, newTraining: curTraining });

  if (state.sieges?.[cityKey]) {
    return { ok: false, reason: "城池正遭敌军围困，无法开营募兵。", goldCost, grainCost, amount: 0, cap, manpower: curManpower, newTraining: curTraining };
  }
  if (campaign && population(city) < 4500) return blocked("民户不足，先安置流民或让余兵还乡。");
  if (campaign && city.recruitment) return blocked("本城已有一批新兵在编练。");
  if (campaign && city.construction) return blocked("本城正在施工，待竣工后方可重新征募。");
  if (campaign && emergency) {
    if (state.turn - (city.emergencyRecruitAt ?? -12) < 12) return blocked("本城急募后须休养十二旬。");
    const threatened = state.armies.some((army) => army.targetCity === cityKey && army.troops > 0
      && ["attack", "besiege", "engaged"].includes(army.stance) && isHostileV2(state, actorFaction, army.faction));
    if (!threatened) return blocked("急募仅在敌军已向本城出动时开放。");
  }
  const missing = Math.max(0, cap - (city.troops || 0));
  if (missing <= 0) {
    return { ok: false, reason: "本城兵力已达兵源上限（可扩建农垦提升上限）。", goldCost, grainCost, amount: 0, cap, manpower: curManpower, newTraining: curTraining };
  }
  if (curManpower < 80) {
    return { ok: false, reason: "本城可征壮丁枯竭（<80），须先扩建「农垦田庄」或休养生息恢复人口。", goldCost, grainCost, amount: 0, cap, manpower: curManpower, newTraining: curTraining };
  }
  const order = Number.isFinite(city.publicOrder) ? city.publicOrder : 78;
  if (order < (campaign ? (emergency ? 55 : 42) : (emergency ? 20 : 30))) {
    return { ok: false, reason: "本城治安过低，强行征兵恐生民变。", goldCost, grainCost, amount: 0, cap, manpower: curManpower, newTraining: curTraining };
  }
  const gov = city.governor ? state.officers?.[city.governor] : null;
  const govBonus = 1 + ((gov?.governance ?? 55) - 55) * 0.004;
  const court = computeCourtBonuses(state, actorFaction);
  const regGov = computeRegionalGovernorBonus(state, city);
  const standingArmy = state.decrees?.[actorFaction]?.includes("standing_army") ? 1 + NATIONAL_DECREES_V2.standing_army.recruitMult : 1;
  const policy = CITY_POLICIES[city.policy] ?? CITY_POLICIES.balanced;
  const capacity = campaign ? Math.min(1, order / 78) * (1 + (policy.recruitRate - 1) * .3)
    * standingArmy * computeReformBonuses(state, actorFaction).recruitMult : 1;
  const rawAmt = Math.round(
    (campaign ? 145 + (b.workshop || 0) * 22 + (tier.level - 1) * 24 : 340 + (b.workshop || 0) * 65 + (tier.level - 1) * 45)
    * mSpec.amountMult * govBonus * court.recruitMult * regGov.recruitMult * capacity,
  );
  const amount = Math.min(missing, curManpower, Math.max(80, rawAmt), authorizedRecruitment(state, actorFaction));
  if (amount <= 0) return { ok: false, reason: "本月委任征募额度已用完。", goldCost, grainCost, amount, cap, manpower: curManpower, newTraining: curTraining };
  const recruitTraining = clamp(mSpec.baseRecruitTraining + (b.workshop || 0) * (mode === "regular" ? 6 : 2), 12, 78);
  const newTraining = blendTraining(city.troops || 0, curTraining, amount, recruitTraining);
  const fac = state.factions?.[actorFaction];
  if (!fac || fac.treasury < goldCost || fac.grain < grainCost) {
    return { ok: false, reason: `${mSpec.name}需国库 ${goldCost} 钱、军粮 ${grainCost} 石。`, goldCost, grainCost, amount, cap, manpower: curManpower, newTraining };
  }
  return { ok: true, reason: "", mode: mSpec.id, goldCost, grainCost, orderDrop, amount, cap, manpower: curManpower, recruitTraining, newTraining, dekads };
}

export function applyCityRecruitment(state, city, prev) {
  const fac = state.factions[city.owner];
  if (state.council) registerDraft(city, prev.amount);
  fac.treasury -= prev.goldCost;
  fac.grain -= prev.grainCost;
  city.manpower = Math.max(0, (city.manpower ?? prev.manpower) - prev.amount);
  city.publicOrder = clamp((city.publicOrder ?? 78) - prev.orderDrop, 0, 100);
  if (prev.dekads > 0) {
    if(prev.mode==="levy") city.unrest=Math.min(100,(city.unrest||0)+8);
    city.recruitment = { mode:prev.mode, faction: city.owner, amount: prev.amount, training: prev.recruitTraining, cap: prev.cap, orderedAt: state.turn, remaining: prev.dekads };
    if (prev.mode === "emergency") city.emergencyRecruitAt = state.turn;
  } else {
    city.training = prev.newTraining;
    city.troops += prev.amount;
  }
}

export function tickCityRecruitment(world, state, events) {
  for (const city of Object.values(state.cities)) {
    const levy = city.recruitment;
    if (!levy) continue;
    if (city.owner !== levy.faction) {
      delete city.recruitment;
      if (levy.faction === state.player) events.push({ turn: state.turn, kind: "order", city: city.key, faction: levy.faction,
        text: cityNameV2(world, city.key) + "易手，在编新兵散去。" });
      continue;
    }
    if (state.turn <= levy.orderedAt || state.sieges[city.key]) continue;
    levy.remaining -= 1;
    if (levy.remaining > 0) continue;
    delete city.recruitment;
    const joined = Math.min(levy.amount, Math.max(0, levy.cap - city.troops));
    if (joined<levy.amount && state.council) {
      city.civilians=population(city)+levy.amount-joined;
      city.lostLabor=Math.max(0,(city.lostLabor||0)-levy.amount+joined);
    }
    city.manpower = Math.min(city.manpowerMax, city.manpower + levy.amount - joined);
    city.training = blendTraining(city.troops, city.training, joined, levy.training);
    city.troops += joined;
    if(levy.mode==="household")city.household=(city.household||0)+joined;
    if(levy.mode==="farm")city.farmGuard=(city.farmGuard||0)+joined;
    if (city.owner === state.player) events.push({ turn: state.turn, kind: "order", city: city.key, faction: city.owner,
      text: cityNameV2(world, city.key) + "完成编练，" + joined + " 人入伍" + (joined < levy.amount ? "，其余壮丁归籍。" : "。") });
  }
}

/**
 * 城池直接耗费壮丁与钱粮立即募兵（常规募兵保训练 / 紧急拉夫爆兵稀释训练与治安）
 */
export function recruitCityTroops(world, state, cityKey, { actorFaction = state.player, silent = false, mode = "regular" } = {}) {
  const next = ensureV8State(structuredClone(state));
  const prev = previewCityRecruit(next, cityKey, actorFaction, { mode });
  if (!prev.ok) throw new Error(prev.reason);

  const city = next.cities[cityKey];
  const mSpec = RECRUIT_MODES_V8[mode] || RECRUIT_MODES_V8.regular;
  applyCityRecruitment(next, city, prev);

  if (!silent && actorFaction === next.player) {
    const trTier = trainingTierFor(city.training);
    const ev = {
      turn: next.turn,
      kind: "order",
      faction: actorFaction,
      city: cityKey,
      pos: cityByKey(world, cityKey)?.position,
      text: prev.dekads ? `${cityNameV2(world, cityKey)}征募 ${prev.amount} 人，${prev.dekads} 旬后编入守军，治安 −${prev.orderDrop}。`
        : `${mSpec.icon} ${mSpec.name}：「${cityNameV2(world, cityKey)}」征壮丁 +${prev.amount.toLocaleString()} 人（训练度 ${city.training}·${trTier.name}，治安 -${prev.orderDrop}）。`,
    };
    next.events = [...(next.events || []), ev].slice(-80);
    next.lastTurnEvents = [ev];
  }
  return next;
}

/**
 * 预览「极简一键委任出征」自动挑选的主副将、阵型与预测
 */
export function previewSmartDispatch(world, state, { from, to, troopRatio = 0.65 }) {
  const fromCity = state?.cities?.[from];
  const toCity = state?.cities?.[to];
  if (!fromCity || !toCity || fromCity.owner !== state.player || from === to) {
    return { ok: false, reason: "请选择有效出发地与目标城池。" };
  }
  const garrison = expeditionGarrison(state, fromCity);
  const maxSend = Math.max(0, (fromCity.troops || 0) - garrison);
  if (maxSend < MIN_DISPATCH_TROOPS) {
    return { ok: false, reason: `驻军需至少保留 ${garrison} 留守，当前余兵不足出征。` };
  }
  const avail = availableOfficersInCity(state, from, state.player)
    .slice()
    .sort((a, b) => (b.command * 1.2 + b.might * 0.85) - (a.command * 1.2 + a.might * 0.85));
  if (!avail.length) {
    return { ok: false, reason: "当前城内暂无空闲武将可用，可调将或从军团拨入。" };
  }

  const officer = avail[0];
  const deputy = avail.length >= 2 ? avail[1] : null;
  const friendly = toCity.owner === state.player || activeTreaty(state, state.player, toCity.owner)?.kind === "alliance";
  const formation = friendly ? "changshe"
    : (toCity.wall >= 300 ? "chongche"
      : (officer.command >= 85 ? "fengshi" : "heyi"));
  const siegeStance = (toCity.wall > toCity.wallMax * 0.65 && fromCity.troopType !== "siege") ? "surround" : "storm";
  const troops = clamp(
    Math.round((maxSend * clamp(troopRatio, 0.35, 1)) / 50) * 50,
    MIN_DISPATCH_TROOPS,
    maxSend,
  );

  const fc = forecastDispatch(world, state, {
    from,
    to,
    troops,
    troopType: fromCity.troopType,
    officer: officer.key,
    formation,
  });
  return {
    ok: fc.ok,
    reason: fc.reason,
    officer,
    deputy,
    troops,
    troopType: fromCity.troopType,
    formation,
    siegeStance,
    forecast: fc,
  };
}

/**
 * 极简一键委任出征（自动择将、布阵并进发）
 */
export function smartAutoDispatch(world, state, { from, to, troopRatio = 0.65 }, dispatchFn) {
  const plan = previewSmartDispatch(world, state, { from, to, troopRatio });
  if (!plan.ok) throw new Error(plan.reason || "当前无法一键委任出征。");
  return dispatchFn(world, state, {
    from,
    to,
    officer: plan.officer.key,
    deputy: plan.deputy?.key || null,
    formation: plan.formation,
    troops: plan.troops,
    troopType: plan.troopType,
    siegeStance: plan.siegeStance,
  });
}

/**
 * 查询某座城池归属的委任军团
 */
export function getCorpsForCity(state, cityKey) {
  return (state?.corps || []).find((c) => (c.cities || []).includes(cityKey)) || null;
}

/**
 * 查询某军团当前统辖的在籍将领（城内驻守 + 在途出征）
 */
export function getOfficersInCorps(state, corpsId) {
  const corps = (state?.corps || []).find((c) => c.id === corpsId);
  if (!corps) return { stationed: [], marching: [], all: [] };
  const citySet = new Set(corps.cities || []);
  const activeCorpsArmies = new Set(
    (state.armies || []).filter((a) => a.faction === state.player && a.corpsId === corpsId && a.troops > 0).map((a) => a.id),
  );
  const stationed = [];
  const marching = [];
  for (const o of Object.values(state.officers || {})) {
    if (o.faction !== state.player || o.capturedBy) continue;
    if (o.armyId && activeCorpsArmies.has(o.armyId)) {
      marching.push(o);
    } else if (!o.armyId && !o.transferringTo && citySet.has(o.city)) {
      stationed.push(o);
    }
  }
  const byPower = (a, b) => (b.command + b.might) - (a.command + a.might);
  stationed.sort(byPower);
  marching.sort(byPower);
  return { stationed, marching, all: [...stationed, ...marching] };
}

/**
 * 创建一支新的委任军团
 */
export function createCorps(world, state, {
  name,
  commanderKey,
  cityKeys = [],
  mission = "defend",
  targetCity = null,
  targetFaction = null,
  supplyToCity = null,
  allowRecruit = true,
}) {
  if (!CORPS_MISSIONS[mission]) throw new Error("未知军团战略任务。");
  const next = ensureV4State(structuredClone(state));
  const player = next.player;

  const cmd = next.officers?.[commanderKey];
  if (!cmd || cmd.faction !== player || cmd.capturedBy) {
    throw new Error("须择定麾下在籍将领担任军团都督。");
  }
  if (next.corps.some((c) => c.commanderKey === commanderKey)) {
    throw new Error(`「${cmd.name}」已统领另一支军团，不可兼任两军团都督。`);
  }

  const cleanCities = [...new Set(cityKeys)].filter((ck) => next.cities?.[ck]?.owner === player);
  if (!cleanCities.length) {
    throw new Error("请至少为该军团划定 1 座己方城池作为辖区。");
  }

  const assignedSet = new Set(cleanCities);
  for (const existing of next.corps) {
    existing.cities = (existing.cities || []).filter((ck) => !assignedSet.has(ck));
  }

  if (!cmd.armyId && !assignedSet.has(cmd.city)) {
    relocateIdleOfficer(next, commanderKey, cleanCities[0], { makeCommanderIfEmpty: true });
  }

  const id = `corps-${next.nextCorpsSeq++}`;
  const resolvedName = String(name || "").trim() || `${cityNameV2(world, cleanCities[0])}军团`;
  const corps = {
    id,
    name: resolvedName,
    commanderKey,
    cities: cleanCities,
    mission,
    targetCity: mission === "conquer_city" ? (targetCity || null) : null,
    targetFaction: mission === "conquer_faction" ? (targetFaction || null) : null,
    supplyToCity: mission === "logistics" ? (supplyToCity || null) : null,
    allowRecruit: allowRecruit !== false,
  };
  next.corps.push(corps);

  const mSpec = CORPS_MISSIONS[mission];
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: player,
    text: `🚩 设立军团：拜「${cmd.name}」为【${resolvedName}】都督（${mSpec.icon}${mSpec.name}，辖 ${cleanCities.map((k) => cityNameV2(world, k)).join("、")}）。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 修改既有军团的都督、使命或辖区配置
 */
export function updateCorps(world, state, corpsId, patch = {}) {
  const next = ensureV4State(structuredClone(state));
  const corps = next.corps.find((c) => c.id === corpsId);
  if (!corps) throw new Error("未找到指定军团。");
  const player = next.player;

  if (patch.name !== undefined) {
    const trimmed = String(patch.name).trim();
    if (trimmed) corps.name = trimmed;
  }
  if (patch.mission !== undefined) {
    if (!CORPS_MISSIONS[patch.mission]) throw new Error("未知军团任务类型。");
    corps.mission = patch.mission;
  }
  if (patch.targetCity !== undefined) corps.targetCity = patch.targetCity || null;
  if (patch.targetFaction !== undefined) corps.targetFaction = patch.targetFaction || null;
  if (patch.supplyToCity !== undefined) corps.supplyToCity = patch.supplyToCity || null;
  if (patch.allowRecruit !== undefined) corps.allowRecruit = Boolean(patch.allowRecruit);

  if (patch.cityKeys !== undefined) {
    const cleanCities = [...new Set(patch.cityKeys)].filter((ck) => next.cities?.[ck]?.owner === player);
    if (!cleanCities.length) throw new Error("军团须至少保留 1 座己方城池。");
    const assignedSet = new Set(cleanCities);
    for (const other of next.corps) {
      if (other.id !== corpsId) {
        other.cities = (other.cities || []).filter((ck) => !assignedSet.has(ck));
      }
    }
    corps.cities = cleanCities;
  }

  if (patch.commanderKey !== undefined && patch.commanderKey !== corps.commanderKey) {
    const cmd = next.officers?.[patch.commanderKey];
    if (!cmd || cmd.faction !== player || cmd.capturedBy) {
      throw new Error("须择定麾下在籍将领担任军团都督。");
    }
    if (next.corps.some((c) => c.id !== corpsId && c.commanderKey === patch.commanderKey)) {
      throw new Error(`「${cmd.name}」已统领另一支军团。`);
    }
    corps.commanderKey = patch.commanderKey;
    if (!cmd.armyId && corps.cities.length && !corps.cities.includes(cmd.city)) {
      relocateIdleOfficer(next, patch.commanderKey, corps.cities[0], { makeCommanderIfEmpty: true });
    }
  }

  const mSpec = CORPS_MISSIONS[corps.mission];
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: player,
    text: `🚩 军团方略调整：【${corps.name}】方针已定为「${mSpec.icon}${mSpec.name}」。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 将单座城池划归指定军团或收回直辖
 */
export function assignCityToCorps(world, state, cityKey, corpsIdOrNull) {
  const next = ensureV4State(structuredClone(state));
  const city = next.cities?.[cityKey];
  if (!city || city.owner !== next.player) throw new Error("仅可调整己方城池归属。");

  for (const c of next.corps) {
    c.cities = (c.cities || []).filter((ck) => ck !== cityKey);
  }
  let targetCorps = null;
  if (corpsIdOrNull) {
    targetCorps = next.corps.find((c) => c.id === corpsIdOrNull);
    if (!targetCorps) throw new Error("指定军团不存在。");
    targetCorps.cities.push(cityKey);
  }

  const ev = {
    turn: next.turn,
    kind: "system",
    faction: next.player,
    text: targetCorps
      ? `🚩 城池归建：已将「${cityNameV2(world, cityKey)}」划入【${targetCorps.name}】统辖。`
      : `👑 收归直辖：「${cityNameV2(world, cityKey)}」已归主公直接调度。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 解散委任军团（辖下城池自动归主公直辖）
 */
export function disbandCorps(state, corpsId) {
  const next = ensureV4State(structuredClone(state));
  const target = next.corps.find((c) => c.id === corpsId);
  if (!target) throw new Error("未找到指定军团。");
  next.corps = next.corps.filter((c) => c.id !== corpsId);
  for (const a of next.armies || []) {
    if (a.corpsId === corpsId) a.corpsId = null;
  }
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: next.player,
    text: `👑 裁撤军团：【${target.name}】兵符收回中枢，所部城池回归主公直辖。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 将空闲武将直接输送划拨给指定军团辖区驻防
 */
export function sendOfficerToCorps(world, state, officerKey, corpsId, preferredCityKey = null) {
  const next = ensureV4State(structuredClone(state));
  const corps = next.corps.find((c) => c.id === corpsId);
  if (!corps || !corps.cities.length) throw new Error("该军团暂无有效辖区城池。");

  const off = next.officers?.[officerKey];
  if (!off || off.faction !== next.player || off.capturedBy || off.armyId) {
    throw new Error("所选武将须处于在籍空闲状态（不可正在行军或被俘）。");
  }

  let destKey = preferredCityKey && corps.cities.includes(preferredCityKey) ? preferredCityKey : null;
  if (!destKey) {
    const scored = corps.cities
      .map((ck) => {
        const idleHere = availableOfficersInCity(next, ck, next.player).length;
        const border = (cityByKey(world, ck)?.links || []).some(
          (nb) => next.cities[nb] && isHostileV2(next, next.player, next.cities[nb].owner),
        );
        return { ck, idleHere, border, troops: next.cities[ck]?.troops ?? 0 };
      })
      .sort((a, b) => a.idleHere - b.idleHere || Number(b.border) - Number(a.border) || b.troops - a.troops);
    destKey = scored[0].ck;
  }

  relocateIdleOfficer(next, officerKey, destKey, { makeCommanderIfEmpty: true });
  const ev = {
    turn: next.turn,
    kind: "order",
    faction: next.player,
    city: destKey,
    text: `🚀 输送武将：已将「${off.name}」拨入【${corps.name}】驻防「${cityNameV2(world, destKey)}」，听候都督调遣。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 从军团召回一名空闲武将至中枢直辖城池
 */
export function recallOfficerFromCorps(world, state, officerKey, destCityKey = null) {
  const next = ensureV4State(structuredClone(state));
  const off = next.officers?.[officerKey];
  if (!off || off.faction !== next.player || off.capturedBy || off.armyId) {
    throw new Error("所选武将当前无法调回中枢。");
  }
  const curCorps = getCorpsForCity(next, off.city);
  const curSet = new Set(curCorps?.cities || []);
  const ownCities = Object.values(next.cities || {}).filter((c) => c.owner === next.player);
  let targetKey = destCityKey && next.cities[destCityKey]?.owner === next.player ? destCityKey : null;
  if (!targetKey) {
    targetKey = ownCities.find((c) => !curSet.has(c.key))?.key || ownCities[0]?.key;
  }
  if (!targetKey) throw new Error("暂无可供调回的己方城池。");

  relocateIdleOfficer(next, officerKey, targetKey, { makeCommanderIfEmpty: false });
  const ev = {
    turn: next.turn,
    kind: "order",
    faction: next.player,
    text: `📜 召回中枢：「${off.name}」已调回直辖城池「${cityNameV2(world, targetKey)}」。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

export function setAutoPauseMode(state, mode) {
  if (!AUTO_PAUSE_MODES[mode]) throw new Error("未知推演暂停策略。");
  const next = ensureV4State(structuredClone(state));
  next.autoPauseMode = mode;
  return next;
}

/**
 * 按九州地域汇总玩家掌控的州郡信息与当前州牧委任状态
 */
export function getPlayerRegions(world, state) {
  const groups = new Map();
  for (const c of Object.values(state?.cities || {})) {
    if (c.owner !== state.player) continue;
    const reg = c.region || cityByKey(world, c.key)?.region || "中原与淮北";
    if (!groups.has(reg)) groups.set(reg, []);
    groups.get(reg).push(c);
  }
  const result = [];
  for (const [region, cities] of groups.entries()) {
    const sorted = cities.slice().sort((a, b) => b.troops - a.troops);
    const totalTroops = sorted.reduce((s, c) => s + (c.troops || 0), 0);
    const avgOrder = Math.round(sorted.reduce((s, c) => s + (Number.isFinite(c.publicOrder) ? c.publicOrder : 78), 0) / sorted.length);
    const govRec = state.governors?.[region] || null;
    const bonus = computeRegionalGovernorBonus(state, { ...sorted[0], region });
    result.push({
      region,
      cities: sorted,
      totalTroops,
      avgOrder,
      governorRec: bonus.officer ? govRec : null,
      officerObj: bonus.officer,
      bonus,
    });
  }
  return result.sort((a, b) => b.cities.length - a.cities.length || b.totalTroops - a.totalTroops);
}

/**
 * 任免地方州牧及州郡宏观施政方针
 */
export function appointRegionalGovernor(world, state, region, officerKey, directive = "balanced", budgetReserve = 60) {
  if (!GOVERNOR_DIRECTIVES[directive]) throw new Error("未知州牧施政方针。");
  const next = ensureV4State(structuredClone(state));
  const player = next.player;
  const hasRegionCity = Object.values(next.cities || {}).some(
    (c) => c.owner === player && (c.region || cityByKey(world, c.key)?.region) === region,
  );
  if (!hasRegionCity) throw new Error(`我朝当前在「${region}」尚未领有城池。`);

  if (!officerKey) {
    delete next.governors[region];
    const ev = {
      turn: next.turn,
      kind: "system",
      faction: player,
      text: `🏛️ 罢免州牧：「${region}」州牧印绶已收回，改由中枢直理。`,
    };
    next.events = [...(next.events || []), ev].slice(-80);
    next.lastTurnEvents = [ev];
    return next;
  }

  const off = next.officers?.[officerKey];
  if (!off || off.faction !== player || off.capturedBy) {
    throw new Error("须择定麾下在籍将领出任地方州牧。");
  }

  for (const [reg, rec] of Object.entries(next.governors)) {
    if (rec?.officer === officerKey && reg !== region) {
      delete next.governors[reg];
    }
  }

  next.governors[region] = {
    region,
    officer: officerKey,
    directive,
    budgetReserve: clamp(Math.round(Number.isFinite(Number(budgetReserve)) ? Number(budgetReserve) : 60), 0, 500),
  };
  const dSpec = GOVERNOR_DIRECTIVES[directive];
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: player,
    text: `🏛️ 州牧受印：拜「${off.name}」领「${region}」州牧（方针：${dSpec.icon}${dSpec.name}）。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

function findAnyRoadPath(world, fromKey, toKey, maxHops = 12) {
  if (!fromKey || !toKey) return null;
  if (fromKey === toKey) return [fromKey];
  const visited = new Set([fromKey]);
  const queue = [[fromKey]];
  while (queue.length) {
    const path = queue.shift();
    if (path.length - 1 >= maxHops) continue;
    const cur = path[path.length - 1];
    const links = cityByKey(world, cur)?.links || [];
    for (const nb of links) {
      if (visited.has(nb)) continue;
      const nextPath = [...path, nb];
      if (nb === toKey) return nextPath;
      visited.add(nb);
      queue.push(nextPath);
    }
  }
  return null;
}

/**
 * 解析攻打远方目标城时，若路径被敌城阻隔则自动锁定沿途第一座敌城作为突破口
 */
function resolveCorpsAttackRoute(world, state, fromKey, targetKey) {
  const player = state.player;
  const direct = findRoadPath(world, state, player, fromKey, targetKey, { allowEnemyEnd: true, maxHops: 8 });
  if (direct) return { route: direct, strikeKey: targetKey };

  const anyPath = findAnyRoadPath(world, fromKey, targetKey, 12);
  if (!anyPath || anyPath.length < 2) return null;
  // Find first hostile city blocking the road to targetKey
  for (let i = 1; i < anyPath.length; i += 1) {
    const ck = anyPath[i];
    const c = state.cities?.[ck];
    if (c && isHostileV2(state, player, c.owner)) {
      const subRoute = findRoadPath(world, state, player, fromKey, ck, { allowEnemyEnd: true, maxHops: 8 });
      if (subRoute) return { route: subRoute, strikeKey: ck };
      return null;
    }
  }
  return null;
}

function ensureOfficerInCorpsCity(state, corps, cityKey) {
  const player = state.player;
  const local = availableOfficersInCity(state, cityKey, player);
  if (local.length) return local;
  // Pull idle commander first if free, else any idle officer inside corps
  const candidates = [];
  if (corps.commanderKey) {
    const cmd = state.officers?.[corps.commanderKey];
    if (cmd && cmd.faction === player && !cmd.armyId && !cmd.capturedBy && !cmd.transferringTo && (cmd.injuredDekads || 0) <= 0) {
      candidates.push(cmd);
    }
  }
  for (const ck of corps.cities || []) {
    if (ck === cityKey) continue;
    for (const o of availableOfficersInCity(state, ck, player)) {
      if (!candidates.some((x) => x.key === o.key)) candidates.push(o);
    }
  }
  if (!candidates.length) return [];
  candidates.sort((a, b) => (b.command * 1.2 + b.might) - (a.command * 1.2 + a.might));
  if (relocateIdleOfficer(state, candidates[0].key, cityKey, { makeCommanderIfEmpty: true })) {
    return availableOfficersInCity(state, cityKey, player);
  }
  return [];
}

function launchCorpsArmy(world, state, corps, fromCity, toCityKey, stance, route, grainCost, events, { allowDeputy = true, customText = null } = {}) {
  const player = state.player;
  const avail = ensureOfficerInCorpsCity(state, corps, fromCity.key)
    .slice()
    .sort((a, b) => (b.command * 1.2 + b.might * 0.85) - (a.command * 1.2 + a.might * 0.85));
  const off = avail[0];
  if (!off) return null;
  const deputy = (allowDeputy && avail.length >= 2) ? avail[1] : null;
  const maxSend = Math.max(0, (fromCity.troops || 0) - expeditionGarrison(state, fromCity));
  const troops = clamp(Math.round(maxSend * (stance === "reinforce" ? 0.65 : 0.78)), MIN_DISPATCH_TROOPS, Math.min(2800, maxSend));
  const toCity = state.cities[toCityKey];
  const formation = stance === "reinforce" ? "changshe" : (toCity?.wall >= 300 ? "chongche" : "heyi");
  if (state.council && stance === "attack") {
    const plan = assessExpedition(world, state, { from: fromCity.key, to: toCityKey, troops, officer: off, formation });
    if (!plan.ready) {
      corps.lastStatus = "暂缓出兵 · " + plan.reasons[0];
      return null;
    }
    grainCost = plan.forecast.grainCost;
  } else if (state.council) {
    grainCost = campaignMarchGrain(troops,
      computeMarchDekads(world, route, fromCity.troopType, state.weather, off, formation), true, state.weather);
  }
  if (troops < MIN_DISPATCH_TROOPS || !canDispatchColumn(state) || (state.factions[player]?.grain ?? 0) < grainCost) {
    if (state.council) corps.lastStatus = "暂缓出兵 · 全国粮草或调度额度不足";
    return null;
  }

  fromCity.troops -= troops;
  if(state.council) reduceGroups(fromCity);
  state.factions[player].grain -= grainCost;
  clearOfficerCityRole(state, off.key);
  off.city = null;
  if (deputy) {
    clearOfficerCityRole(state, deputy.key);
    deputy.city = null;
  }
  const siegeStance = (toCity && toCity.wall > toCity.wallMax * 0.65 && fromCity.troopType !== "siege") ? "surround" : "storm";
  const army = createArmyRecord(world, state, {
    faction: player,
    corpsId: corps.id,
    from: fromCity.key,
    route,
    officerKey: off.key,
    deputyKey: deputy?.key || null,
    troops,
    troopType: fromCity.troopType,
    stance,
    siegeStance,
    formation,
  });
  army.eliteUnit = fromCity.eliteUnit || null;
  army.training = Number.isFinite(fromCity.training) ? fromCity.training : 52;
  if(state.council)army.training=Math.max(12,army.training-equip(fromCity,fromCity.troopType,troops));
  army.fatigue = 0;
  off.armyId = army.id;
  if (deputy) deputy.armyId = army.id;
  state.armies.push(army);

  events.push({
    turn: state.turn,
    kind: stance === "reinforce" ? "order" : "dispatch",
    faction: player,
    city: toCityKey,
    pos: cityByKey(world, fromCity.key)?.position,
    text: customText || `🚩【${corps.name}】都督号令：「${off.name}」自「${cityNameV2(world, fromCity.key)}」率 ${troops.toLocaleString()} 人${stance === "reinforce" ? "驰援" : "进剿"}「${cityNameV2(world, toCityKey)}」！`,
  });
  return army;
}

/**
 * 玩家委任军团每旬自主推演：统筹将领调度、受围驰援、攻城克敌与后勤输血
 */
function sendCorpsConvoy(world, state, corps, donor, to, troops, detail, events) {
  if (!canDispatchColumn(state) || donor.troops - troops < expeditionGarrison(state, donor)) return;
  const { player } = state;
  const route = findRoadPath(world, state, player, donor.key, to, { allowEnemyEnd: false });
  if (!route) return;
  const grain = state.council
    ? campaignMarchGrain(troops, computeMarchDekads(world, route, donor.troopType, state.weather, null, "changshe"), true, state.weather)
    : 6;
  const account = state.factions[player];
  if (account.grain < (state.council ? grain : 10)) return;
  donor.troops -= troops;
  account.grain -= grain;
  state.armies.push(createArmyRecord(world, state, {
    faction: player, corpsId: corps.id, from: donor.key, route, escortName: corps.name + detail,
    troops, troopType: donor.troopType, stance: "reinforce", formation: "changshe",
  }));
  events.push({ turn: state.turn, kind: "order", faction: player, city: to,
    text: `【${corps.name}】${cityNameV2(world, donor.key)}拨 ${troops} 兵、${grain} 粮前往${cityNameV2(world, to)}。` });
}

export function runPlayerCorpsDekad(world, state, events = [], only = null) {
  const player = state?.player;
  const fac = state?.factions?.[player];
  if (!player || !fac || state.outcome !== "ongoing" || !Array.isArray(state.corps) || !state.corps.length) return;

  for (const corps of state.corps) {
    if (only !== null && corps.id !== only) continue;
    corps.cities = (corps.cities || []).filter((ck) => state.cities?.[ck]?.owner === player);
    if (!corps.cities.length) continue;

    // A. Intra-corps officer balancing (move surplus combat officer to officer-starved frontline city)
    const starvedFront = corps.cities.find((ck) => {
      const c = state.cities[ck];
      const urgent = state.sieges?.[ck] || (cityByKey(world, ck)?.links || []).some(
        (nb) => state.cities[nb] && isHostileV2(state, player, state.cities[nb].owner),
      );
      return urgent && c && c.troops >= 1100 && availableOfficersInCity(state, ck, player).length === 0;
    });
    if (starvedFront) {
      const donorPool = corps.cities
        .filter((ck) => ck !== starvedFront && !state.sieges?.[ck])
        .map((ck) => {
          const isRear = !(cityByKey(world, ck)?.links || []).some(
            (nb) => state.cities[nb] && isHostileV2(state, player, state.cities[nb].owner),
          );
          const avail = availableOfficersInCity(state, ck, player);
          return { ck, isRear, avail };
        })
        .find((d) => d.avail.length >= (d.isRear ? 1 : 2));
      if (donorPool) {
        const pick = donorPool.avail.slice().sort((a, b) => (b.command + b.might) - (a.command + a.might))[0];
        if (pick && relocateIdleOfficer(state, pick.key, starvedFront, { makeCommanderIfEmpty: true })) {
          events.push({
            turn: state.turn,
            kind: "order",
            faction: player,
            city: starvedFront,
            text: `🚩【${corps.name}】调将补防：都督拨派「${pick.name}」自「${cityNameV2(world, donorPool.ck)}」前赴「${cityNameV2(world, starvedFront)}」统兵！`,
          });
        }
      }
    }

    // B. Manage active corps field & siege armies
    const corpsArmies = (state.armies || []).filter((a) => a.faction === player && a.corpsId === corps.id && a.troops > 0);
    for (const a of corpsArmies) {
      if (a.stance !== "besiege") continue;
      const target = state.cities[a.targetCity];
      if (!target) continue;
      if (a.troops < 320 || a.morale < 25) {
        const safe = findRoadPath(world, state, player, a.targetCity, corps.cities[0], { allowEnemyEnd: false });
        if (safe && safe.length >= 2) {
          if (state.sieges?.[a.targetCity]) {
            state.sieges[a.targetCity].attackerArmyIds = state.sieges[a.targetCity].attackerArmyIds.filter((id) => id !== a.id);
          }
          a.stance = "retreat";
          a.route = safe;
          a.step = 0;
          a.from = safe[0];
          a.to = safe[1];
          a.targetCity = safe[safe.length - 1];
          a.progress = 0.08;
        }
      } else if (target.wall > target.wallMax * 0.55 && a.troopType !== "siege") {
        a.siegeStance = target.foodReserve > 40 ? "surround" : "storm";
      } else {
        a.siegeStance = "storm";
      }
    }

    const maxCorpsArmies = clamp(corps.cities.length + 1, 2, 4);
    let dispatchedThisTurn = false;

    // B2. Auto-recruit inside corps cities if mission is offensive and troops are low
    if (!state.council && corps.allowRecruit !== false && (corps.mission === "conquer_city" || corps.mission === "conquer_faction") && fac.treasury >= 52 && fac.grain >= 40) {
      const lowCity = corps.cities
        .map((ck) => state.cities[ck])
        .filter((c) => c && !state.sieges?.[c.key] && c.troops < 1450)
        .sort((a, b) => b.troops - a.troops)[0];
      if (lowCity) {
        const recPrev = previewCityRecruit(state, lowCity.key, player);
        if (recPrev.ok) {
          applyCityRecruitment(state, lowCity, { ...recPrev, orderDrop: 2 });
        }
      }
    }

    // C. Priority 1: Rescue any besieged city inside this corps
    if (!state.council && corpsArmies.length < maxCorpsArmies) {
      const besiegedInCorps = corps.cities.filter((ck) => state.sieges?.[ck]);
      for (const cryKey of besiegedInCorps) {
        const already = (state.armies || []).some((a) => a.faction === player && a.targetCity === cryKey && a.stance === "reinforce");
        if (already) continue;
        const helper = corps.cities
          .map((ck) => state.cities[ck])
          .filter((c) => c && c.key !== cryKey && !state.sieges?.[c.key] && c.troops >= 950)
          .sort((a, b) => b.troops - a.troops)
          .find((c) => findRoadPath(world, state, player, c.key, cryKey, { allowEnemyEnd: false, maxHops: 5 }));
        if (helper && fac.grain >= 12) {
          const route = findRoadPath(world, state, player, helper.key, cryKey, { allowEnemyEnd: false, maxHops: 5 });
          if (route && launchCorpsArmy(world, state, corps, helper, cryKey, "reinforce", route, 10, events)) {
            corps.lastStatus = `🛡️ 正在驰援受围城池「${cityNameV2(world, cryKey)}」`;
            dispatchedThisTurn = true;
            break;
          }
        }
      }
    }

    // D. Priority 2: Execute corps strategic mission
    if (!dispatchedThisTurn && corpsArmies.length < maxCorpsArmies) {
      if (corps.mission === "conquer_city") {
        const tKey = corps.targetCity;
        const target = tKey ? state.cities[tKey] : null;
        if (!target) {
          corps.mission = "defend";
          corps.targetCity = null;
          corps.lastStatus = "🛡️ 固守防线中";
        } else if (target.owner === player) {
          for (const other of state.corps) {
            if (other.id !== corps.id) other.cities = (other.cities || []).filter((ck) => ck !== tKey);
          }
          if (!corps.cities.includes(tKey)) corps.cities.push(tKey);
          corps.mission = "defend";
          corps.targetCity = null;
          corps.lastStatus = `🎉 已克复「${cityNameV2(world, tKey)}」，转入固守`;
          events.push({
            turn: state.turn,
            kind: "system",
            faction: player,
            city: tKey,
            text: `🎉【${corps.name}】克复「${cityNameV2(world, tKey)}」，攻略使命告捷并已转入固守防线！`,
          });
        } else if (isHostileV2(state, player, target.owner)) {
          // Resolve route (if blocked by intermediate enemy city, strike that blocking city first!)
          const launchOptions = [];
          for (const ck of corps.cities) {
            const c = state.cities[ck];
            if (!c || state.sieges?.[ck] || c.troops < 900) continue;
            const resolved = resolveCorpsAttackRoute(world, state, ck, tKey);
            if (!resolved) continue;
            const sendAmt = Math.min(2800, Math.round((c.troops - expeditionGarrison(state, c)) * 0.78));
            if (sendAmt < MIN_DISPATCH_TROOPS) continue;
            launchOptions.push({ city: c, route: resolved.route, strikeKey: resolved.strikeKey, sendAmt });
          }
          launchOptions.sort((a, b) => a.route.length - b.route.length || b.sendAmt - a.sendAmt);

          const primaryStrike = launchOptions[0]?.strikeKey || tKey;
          const strikeCity = state.cities[primaryStrike];
          const ongoingAtk = corpsArmies.filter((a) => (a.targetCity === primaryStrike || a.targetCity === tKey) && (a.stance === "attack" || a.stance === "besiege"));
          const ongoingTroops = ongoingAtk.reduce((s, a) => s + a.troops, 0);
          const combinedReady = launchOptions.reduce((s, o) => s + o.sendAmt, 0) + ongoingTroops;

          if (fac.grain < 14) {
            corps.lastStatus = "⚠️ 国家军粮不足，暂缓出兵";
          } else if (!launchOptions.length) {
            corps.lastStatus = ongoingAtk.length
              ? `⚔️ 主力正围攻/进军「${cityNameV2(world, primaryStrike)}」`
              : "辖城集结，尚无可出击的兵力或路线";
          } else if (ongoingAtk.length < 3 && (combinedReady >= (strikeCity?.troops || 1000) * 0.45 || launchOptions[0].sendAmt >= 650)) {
            corps.lastStatus = "辖区暂无空闲武将可领兵";
            let launchedCount = 0;
            for (const opt of launchOptions) {
              if (corpsArmies.length + launchedCount >= maxCorpsArmies) break;
              if (ongoingAtk.length + launchedCount >= 2 && ongoingTroops + opt.sendAmt >= (strikeCity?.troops || 1000) * 1.15) break;
              const grainCost = Math.max(6, Math.ceil(opt.sendAmt / 260) * 2 * Math.max(1, opt.route.length - 1));
              if (fac.grain < grainCost) break;
              const stepNote = opt.strikeKey !== tKey ? `（开路先拔「${cityNameV2(world, opt.strikeKey)}」以图「${cityNameV2(world, tKey)}」）` : "";
              const army = launchCorpsArmy(world, state, corps, opt.city, opt.strikeKey, "attack", opt.route, grainCost, events, {
                customText: `🚩【${corps.name}】都督挥师出击：「${cityNameV2(world, opt.city.key)}」发兵 ${opt.sendAmt.toLocaleString()} 人直扑「${cityNameV2(world, opt.strikeKey)}」${stepNote}！`,
              });
              if (army) {
                launchedCount += 1;
                dispatchedThisTurn = true;
              }
            }
            if (launchedCount > 0) corps.lastStatus = `已发兵 ${launchedCount} 路攻打「${cityNameV2(world, primaryStrike)}」`;
          } else if (ongoingAtk.length) {
            corps.lastStatus = `⚔️ 主力正围攻/进军「${cityNameV2(world, primaryStrike)}」`;
          } else {
            // Concentrate troops from rear corps city to closest spearhead inside corps
            corps.lastStatus = `🐎 集结兵马准备攻打「${cityNameV2(world, primaryStrike)}」`;
            const spearhead = launchOptions[0]?.city?.key;
            if (spearhead && state.turn % 2 === 0) {
              const donor = corps.cities
                .map((ck) => state.cities[ck])
                .filter((c) => c && c.key !== spearhead && !state.sieges?.[c.key] && c.troops >= 1300)
                .sort((a, b) => b.troops - a.troops)
                .find((c) => findRoadPath(world, state, player, c.key, spearhead, { allowEnemyEnd: false }));
              if (donor) sendCorpsConvoy(world, state, corps, donor, spearhead, clamp(donor.troops - 850, 400, 750), "调兵", events);
            }
          }
        } else {
          corps.lastStatus = `🕊️ 目标「${cityNameV2(world, tKey)}」当前非敌对状态（停战/同盟）`;
        }
      } else if (corps.mission === "conquer_faction") {
        const tf = corps.targetFaction;
        const rivalCities = tf ? Object.values(state.cities).filter((c) => c.owner === tf) : [];
        if (!rivalCities.length) {
          corps.mission = "defend";
          corps.targetFaction = null;
          corps.lastStatus = "🎉 所讨敌藩已平，转入固守";
          events.push({
            turn: state.turn,
            kind: "system",
            faction: player,
            text: `🎉【${corps.name}】所讨敌藩已灭，军团顺利转入固守防线！`,
          });
        } else if (isHostileV2(state, player, tf) && fac.grain >= 14) {
          let best = null;
          for (const ck of corps.cities) {
            const c = state.cities[ck];
            if (!c || state.sieges?.[ck] || c.troops < 950) continue;
            const sendAmt = Math.min(2800, Math.round((c.troops - expeditionGarrison(state, c)) * 0.78));
            if (sendAmt < MIN_DISPATCH_TROOPS) continue;
            for (const target of rivalCities) {
              const resolved = resolveCorpsAttackRoute(world, state, ck, target.key);
              if (!resolved) continue;
              const strikeCity = state.cities[resolved.strikeKey];
              if (!strikeCity) continue;
              const alreadyAtk = corpsArmies.filter((a) => a.targetCity === resolved.strikeKey).length;
              if (alreadyAtk >= 2) continue;
              const score = sendAmt - strikeCity.troops * 0.65 - resolved.route.length * 160;
              if (!best || score > best.score) best = { city: c, target: strikeCity, route: resolved.route, sendAmt, score };
            }
          }
          if (best) {
            const grainCost = Math.max(6, Math.ceil(best.sendAmt / 260) * 2 * Math.max(1, best.route.length - 1));
            if (fac.grain >= grainCost) {
              corps.lastStatus = "辖区暂无空闲武将可领兵";
              const army = launchCorpsArmy(world, state, corps, best.city, best.target.key, "attack", best.route, grainCost, events);
              if (army) {
                corps.lastStatus = `⚔️ 正在征讨攻打「${cityNameV2(world, best.target.key)}」`;
                dispatchedThisTurn = true;
              }
            }
          } else {
            corps.lastStatus = corpsArmies.length ? "⚔️ 正在前线征讨敌藩中" : "🐎 整军蓄锐待机出击";
          }
        } else {
          corps.lastStatus = fac.grain < 14 ? "⚠️ 军粮不足，暂缓征讨" : "🕊️ 目标势力当前停战/同盟中";
        }
      } else if (corps.mission === "defend" && state.turn % 3 === 0) {
        const weakBorder = corps.cities
          .map((ck) => state.cities[ck])
          .filter((c) => c && (!state.council || !state.sieges[c.key] && !state.armies.some(a=>a.targetCity===c.key)) && c.troops < 1300 && (cityByKey(world, c.key)?.links || []).some(
            (nb) => state.cities[nb] && isHostileV2(state, player, state.cities[nb].owner),
          ))
          .sort((a, b) => a.troops - b.troops)[0];
        if (weakBorder) {
          const donor = corps.cities
            .map((ck) => state.cities[ck])
            .filter((c) => c && c.key !== weakBorder.key && !state.sieges?.[c.key] && c.troops >= (state.council?1900:1700))
            .sort((a, b) => b.troops - a.troops)
            .find((c) => (!state.council || !state.armies.some(a=>a.targetCity===c.key && a.stance==="attack")) && !(cityByKey(world, c.key)?.links || []).some((nb) => state.cities[nb] && isHostileV2(state, player, state.cities[nb].owner))
              && findRoadPath(world, state, player, c.key, weakBorder.key, { allowEnemyEnd: false }));
          if (donor) sendCorpsConvoy(world, state, corps, donor, weakBorder.key, state.council?Math.min(650,donor.troops-1450):clamp(donor.troops - 1100, 450, 650), "固防", events);
        }
      } else if (corps.mission === "logistics" && state.turn % 3 === 0) {
        let destKey = (corps.supplyToCity && state.cities[corps.supplyToCity]?.owner === player) ? corps.supplyToCity : null;
        if (!destKey) {
          destKey = Object.values(state.cities)
            .filter((c) => c.owner === player && (cityByKey(world, c.key)?.links || []).some((nb) => state.cities[nb] && isHostileV2(state, player, state.cities[nb].owner)))
            .sort((a, b) => a.troops - b.troops)[0]?.key;
        }
        if (destKey) {
          const donor = corps.cities
            .map((ck) => state.cities[ck])
            .filter((c) => c && c.key !== destKey && !state.sieges?.[c.key] && c.troops >= 1500)
            .sort((a, b) => b.troops - a.troops)
            .find((c) => findRoadPath(world, state, player, c.key, destKey, { allowEnemyEnd: false }));
          if (donor) sendCorpsConvoy(world, state, corps, donor, destKey, clamp(donor.troops - 950, 450, 700), "辎重", events);
        }
      }
    }

    // E. Optional corps autonomous recruitment on monthly boundary
    if (corps.allowRecruit !== false && state.turn % 3 === 0 && (state.council || (fac.treasury >= 90 && fac.grain >= 60))) {
      const recTarget = corps.cities
        .map((ck) => state.cities[ck])
        .filter((c) => c && !state.sieges?.[c.key] && c.troops < 1300)
        .sort((a, b) => a.troops - b.troops)[0];
      if (recTarget && previewCityRecruit(state, recTarget.key, player).ok) {
        try {
          const recNext = recruitCityTroops(world, state, recTarget.key, { actorFaction: player, silent: true });
          const recruited = recNext.cities[recTarget.key];
          const change = recruited.recruitment ? `已征 ${recruited.recruitment.amount} 人，编练三旬。`
            : `补兵 +${(recruited.troops - recTarget.troops).toLocaleString()} 人。`;
          state.cities[recTarget.key] = recruited;
          fac.treasury = recNext.factions[player].treasury;
          fac.grain = recNext.factions[player].grain;
          events.push({
            turn: state.turn,
            kind: "order",
            faction: player,
            city: recTarget.key,
            text: `【${corps.name}】${cityNameV2(world, recTarget.key)}${change}`,
          });
        } catch {
          // Ignore recruit failure
        }
      }
    }
  }
}

/**
 * 地方州牧每月依施政方针自动推进州郡基建、政策统筹与征兵
 */
export function runRegionalGovernorsMonthly(world, state, events = [], { funded = false } = {}) {
  const player = state?.player;
  const fac = state?.factions?.[player];
  if (!player || !fac || !state.governors) return;

  for (const [region, govRec] of Object.entries(state.governors)) {
    const off = govRec?.officer ? state.officers?.[govRec.officer] : null;
    if (!off || off.faction !== player || off.capturedBy) {
      delete state.governors[region];
      continue;
    }

    const regionCities = Object.values(state.cities || {}).filter(
      (c) => c.owner === player && (c.region || cityByKey(world, c.key)?.region) === region,
    );
    if (!regionCities.length) {
      delete state.governors[region];
      continue;
    }

    const directive = govRec.directive || "balanced";
    const reserve = funded ? 0 : govRec.budgetReserve ?? 60;

    // Gentle policy alignment for cities left on balanced
    for (const c of regionCities) {
      if (c.policy === "balanced" && directive === "develop") c.policy = "commerce";
      else if (c.policy === "balanced" && directive === "recruit") c.policy = "barracks";
    }

    // 1. Auto-start 1 building construction in the region above budget reserve
    const trackOrder = directive === "develop"
      ? ["farm", "market", "academy", "workshop"]
      : directive === "recruit"
        ? ["workshop", "farm", "academy", "market"]
        : ["farm", "market", "workshop", "academy"];

    const levyResourcesAvailable = () => fac.treasury >= reserve + (state.council ? 22 : 30) && fac.grain >= (state.council ? 16 : 60);
    const canFundLevy = (directive === "recruit" || directive === "balanced") && levyResourcesAvailable();
    const recruitTarget = () => regionCities.filter((c) => {
      if ((c.publicOrder ?? 78) < 45) return false;
      const prev = previewCityRecruit(state, c.key, player);
      return prev.ok && c.troops < prev.cap * 0.78;
    }).sort((a, b) => a.troops - b.troops)[0];
    const priorityLevy = state.council && directive === "recruit" && canFundLevy ? recruitTarget()?.key : null;
    const buildCandidate = regionCities
      .filter((c) => c.key !== priorityLevy && !state.sieges?.[c.key] && !c.construction && !c.recruitment)
      .map((c) => {
        const b = c.buildings || { farm: 1, market: 1, workshop: 0, academy: 0 };
        const track = (c.publicOrder ?? 78) < 58 && (b.academy ?? 0) < 5
          ? "academy"
          : trackOrder.slice().sort((tA, tB) => (b[tA] ?? 0) - (b[tB] ?? 0))[0];
        const lv = b[track] ?? 0;
        if (lv >= 5) return null;
        const cost = buildingUpgradeCost(state, player, track, lv + 1);
        return { city: c, track, nextLv: lv + 1, cost };
      })
      .filter(Boolean)
      .sort((a, b) => a.cost - b.cost)[0];

    if (buildCandidate && fac.treasury >= reserve + buildCandidate.cost) {
      try {
        const built = upgradeCityBuilding(world, state, buildCandidate.city.key, buildCandidate.track, { actorFaction: player, silent: true });
        state.cities[buildCandidate.city.key] = built.cities[buildCandidate.city.key];
        fac.treasury = built.factions[player].treasury;
        const def = CITY_BUILDINGS_V4[buildCandidate.track];
        const dur = buildingBuildDekads(buildCandidate.nextLv, state);
        events.push({
          turn: state.turn,
          kind: "economy",
          faction: player,
          city: buildCandidate.city.key,
          text: `🏛️【${region}州牧·${off.name}】动工扩建「${cityNameV2(world, buildCandidate.city.key)}」${def.icon}${def.name} Lv.${buildCandidate.nextLv}（${dur}旬）。`,
        });
      } catch {
        // Ignore invalid build
      }
    }

    // 2. Auto-recruit if directive permits and treasury/grain comfortably above reserve
    if (canFundLevy && levyResourcesAvailable()) {
      const recPick = recruitTarget();

      if (recPick) {
        try {
          const recNext = recruitCityTroops(world, state, recPick.key, { actorFaction: player, silent: true });
          const recruited = recNext.cities[recPick.key];
          const change = recruited.recruitment ? `已征 ${recruited.recruitment.amount} 人，编练三旬。`
            : `补兵 +${(recruited.troops - recPick.troops).toLocaleString()} 人。`;
          state.cities[recPick.key] = recruited;
          fac.treasury = recNext.factions[player].treasury;
          fac.grain = recNext.factions[player].grain;
          events.push({
            turn: state.turn,
            kind: "order",
            faction: player,
            city: recPick.key,
            text: `【${region}州牧·${off.name}】${cityNameV2(world, recPick.key)}${change}`,
          });
        } catch {
          // Ignore recruit error
        }
      }
    }

    // 3. Auto-drill low-training cities when directive is recruit/balanced
    if ((directive === "recruit" || directive === "balanced") && fac.treasury >= reserve + 24 && fac.grain >= 45) {
      const drillPick = regionCities
        .filter((c) => !state.sieges?.[c.key] && c.troops >= 700 && (c.training ?? 50) < (directive === "recruit" ? 76 : 62))
        .sort((a, b) => (a.training ?? 50) - (b.training ?? 50))[0];
      if (drillPick) {
        try {
          const drNext = drillCityTroops(world, state, drillPick.key, { actorFaction: player, silent: true });
          state.cities[drillPick.key] = drNext.cities[drillPick.key];
          fac.treasury = drNext.factions[player].treasury;
          fac.grain = drNext.factions[player].grain;
        } catch {
          // Ignore drill error
        }
      }
    }
  }
}
