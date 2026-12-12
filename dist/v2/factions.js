import { settleVolunteers } from "./households.js";
// 经略三国 6.0 — 势力专属国运机制 / 四阶段史诗主线任务 / 附庸逼降纳贡与和平归并

import {
  activeTreaty, cityByKey, cityNameV2, clamp, factionNameV2, isHostileV2,
} from "./constants.js";
import {
  computeCourtBonuses, ensureV4State, estimateFactionEconomy,
} from "./court.js";
import { awardRandomTreasure } from "./treasures.js";

export const FACTION_DOCTRINES_V6 = {
  wei: {
    id: "wei",
    factions: ["cao", "wei", "jin"],
    name: "魏武霸业 · 唯才是举",
    icon: "🏴",
    passiveDesc: "被动：兴建与招降耗银减省，胜仗积蓄更高国运点，强兵挟令四方。",
    skillName: "唯才是举 · 招贤聚才",
    skillCost: 30,
    skillDesc: "充盈国库 +55 钱、全军忠义 +4，并瓦解最近敌边重将忠义（-14）以便招揽。",
  },
  shu: {
    id: "shu",
    factions: ["liu", "shu"],
    name: "汉室仁德 · 民心所向",
    icon: "🕊️",
    passiveDesc: "被动：全境月增治安 +4，外交互动与劝降附庸享 +12 仁德加成。",
    skillName: "仁德布义 · 百姓归附",
    skillCost: 30,
    skillDesc: "全境治安 +14、势力士气 +10，并号召义勇使前沿至多 3 城各自增兵 +280。",
  },
  wu: {
    id: "wu",
    factions: ["ce", "wu"],
    name: "江东水师 · 扼守长江",
    icon: "🌊",
    passiveDesc: "被动：水军及江河地形作战战力 +20%，水师顺流疾行更具优势。",
    skillName: "江东水军大阅",
    skillCost: 30,
    skillDesc: "全军水战锐气大振 9 旬、全境城防抢修 +80、势力士气 +12。",
  },
  cavalry: {
    id: "cavalry",
    factions: ["lvbu", "ma", "gongsun"],
    name: "无双铁骑 · 以战养战",
    icon: "🐎",
    passiveDesc: "被动：骑兵野战战力 +18%，每次野战取胜额外缴获 +16 钱 / +12 粮。",
    skillName: "铁骑奔袭令",
    skillCost: 30,
    skillDesc: "全数在途军团士气 +18、战意 +45，并获拨前线急粮 +30 石。",
  },
  noble: {
    id: "noble",
    factions: ["yuan", "biao", "default"],
    name: "四世三公 · 望重天下",
    icon: "👑",
    passiveDesc: "被动：国家威望增长 +18%，外交议和与逼降附庸享 +18 门第加成。",
    skillName: "四海会盟诏",
    skillCost: 30,
    skillDesc: "号令士族助饷：国库 +70 钱、军粮 +70 石，麾下全体将领忠义 +8。",
  },
};

export function factionDoctrineFor(factionKey) {
  for (const doc of Object.values(FACTION_DOCTRINES_V6)) {
    if (doc.factions.includes(factionKey)) return doc;
  }
  return FACTION_DOCTRINES_V6.noble;
}

/**
 * 发动当前势力的专属国运特技
 */
export function activateFactionDoctrine(world, state) {
  const next = ensureV4State(structuredClone(state));
  const player = next.player;
  const fac = next.factions?.[player];
  const doc = factionDoctrineFor(player);
  if ((next.doctrinePoints || 0) < doc.skillCost) {
    throw new Error(`发动「${doc.skillName}」需蓄满 ${doc.skillCost} 点国运（当前 ${next.doctrinePoints || 0}）。`);
  }
  if ((next.doctrineCooldown || 0) > 0) {
    throw new Error(`「${doc.skillName}」尚在调息冷却（余 ${next.doctrineCooldown} 旬）。`);
  }

  next.doctrinePoints -= doc.skillCost;
  next.doctrineCooldown = 6;

  let detail = "";
  if (doc.id === "wei") {
    fac.treasury += 55;
    for (const o of Object.values(next.officers)) {
      if (o.faction === player && !o.capturedBy) o.loyalty = clamp(o.loyalty + 4, 0, 100);
    }
    const enemyBorderOff = Object.values(next.officers)
      .filter((o) => o.faction !== player && !o.capturedBy && o.name !== next.factions[o.faction]?.name && o.city)
      .sort((a, b) => (b.command + b.might) - (a.command + a.might))[0];
    if (enemyBorderOff) {
      enemyBorderOff.loyalty = clamp(enemyBorderOff.loyalty - 14, 15, 100);
      detail = `国库 +55 钱，己将忠义 +4，敌将「${enemyBorderOff.name}」军心动摇（-14）！`;
    } else {
      detail = "国库 +55 钱，全军忠义 +4！";
    }
  } else if (doc.id === "shu") {
    fac.morale = clamp((fac.morale || 80) + 10, 40, 100);
    const own = Object.values(next.cities).filter((c) => c.owner === player);
    for (const c of own) {
      c.publicOrder = clamp((c.publicOrder ?? 78) + 14, 0, 100);
    }
    const borderBoost = own
      .filter((c) => (cityByKey(world, c.key)?.links || []).some((nb) => next.cities[nb] && isHostileV2(next, player, next.cities[nb].owner)))
      .slice(0, 3);
    const targets = borderBoost.length ? borderBoost : own.slice(0, 2);
    for (const c of targets) settleVolunteers(next,c,280);
    detail = next.council ? "全境治安 +14，前沿各有 280 名义勇入籍，须另行征募。" : `全境治安 +14，${targets.map((c) => cityNameV2(world, c.key)).join("、")} 义勇来投各增兵 280 人！`;
  } else if (doc.id === "wu") {
    fac.morale = clamp((fac.morale || 80) + 12, 40, 100);
    next.navalBuffUntil = next.turn + 9;
    for (const c of Object.values(next.cities)) {
      if (c.owner === player) c.wall = Math.min(c.wallMax, c.wall + 80);
    }
    detail = "江东水师锐气沸腾 9 旬，全境城防急修 +80！";
  } else if (doc.id === "cavalry") {
    fac.grain += 30;
    for (const a of next.armies || []) {
      if (a.faction === player && a.troops > 0) {
        a.morale = clamp(a.morale + 18, 30, 100);
        a.rage = clamp((a.rage || 0) + 45, 0, 100);
      }
    }
    detail = "在途三军士气 +18、战意 +45，军粮急补 +30 石！";
  } else {
    fac.treasury += 70;
    fac.grain += 70;
    for (const o of Object.values(next.officers)) {
      if (o.faction === player && !o.capturedBy) o.loyalty = clamp(o.loyalty + 8, 0, 100);
    }
    detail = "国库 +70 钱、军粮 +70 石，群臣忠义 +8！";
  }

  const ev = {
    turn: next.turn,
    kind: "doctrine",
    faction: player,
    text: `${doc.icon} 发动国运【${doc.skillName}】：${detail}`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 为玩家初始化四阶段战略主线任务
 */
export function initCampaignMissions(world, state) {
  if (!state || Array.isArray(state.missions) && state.missions.length) return state;
  const player = state.player;
  const ownCities = Object.values(state.cities || {}).filter((c) => c.owner === player);
  const n0 = ownCities.length;
  const baseDev = ownCities.reduce((s, c) => {
    const b = c.buildings || { farm: 1, market: 1, workshop: 0, academy: 0 };
    return s + (b.farm || 0) + (b.market || 0) + (b.workshop || 0) + (b.academy || 0);
  }, 0);

  const m2Target = Math.min(44, Math.max(n0 + 2, 4));
  const m3Target = Math.min(44, Math.max(n0 + 7, 14));
  const m4Target = Math.min(44, Math.max(m3Target + 6, 28));

  state.missions = [
    {
      id: "m1",
      stage: 1,
      title: "立足整备 · 安民定鼎",
      desc: "兴建至少 2 座郡国工程或委任 1 位州牧/军团，并保持全境均治 ≥ 70",
      baseDev,
      targetDev: baseDev + 2,
      targetCities: n0,
      completed: false,
      claimed: false,
      progressText: "0/2 政建",
      rewardText: "90钱 · 90粮 · 🎁传世名器",
      reward: { treasury: 90, grain: 90, treasure: true },
    },
    {
      id: "m2",
      stage: 2,
      title: "破局立威 · 拓土开疆",
      desc: `掌控城池（含附庸）达 ${m2Target} 座，或麾下名将累计胜战 2 场`,
      targetCities: m2Target,
      targetWins: 2,
      completed: false,
      claimed: false,
      progressText: `${n0}/${m2Target}城`,
      rewardText: "140钱 · 140粮 · 全军忠义+6",
      reward: { treasury: 140, grain: 140, loyalty: 6 },
    },
    {
      id: "m3",
      stage: 3,
      title: "雄霸一方 · 纵横九州",
      desc: `掌控城池（含附庸）扩至 ${m3Target} 座，雄踞九州大势`,
      targetCities: m3Target,
      completed: false,
      claimed: false,
      progressText: `${n0}/${m3Target}城`,
      rewardText: "220钱 · 200粮 · 🎁传世名器",
      reward: { treasury: 220, grain: 200, treasure: true },
    },
    {
      id: "m4",
      stage: 4,
      title: "问鼎中原 · 威加海内",
      desc: `掌控城池（含附庸）达 ${m4Target} 座，或三足鼎立并世称帝`,
      targetCities: m4Target,
      completed: false,
      claimed: false,
      progressText: `${n0}/${m4Target}城`,
      rewardText: "360钱 · 300粮 · 势力士气+20",
      reward: { treasury: 360, grain: 300, morale: 20 },
    },
  ];
  return state;
}

/**
 * 计算玩家掌控城池与附庸城池总数
 */
export function countControlledAndVassalCities(state) {
  const player = state?.player;
  let own = 0;
  let vassal = 0;
  for (const c of Object.values(state?.cities || {})) {
    if (c.owner === player) own += 1;
    else if (c.owner && state?.vassals?.[c.owner]?.overlord === player) vassal += 1;
  }
  return { own, vassal, total: own + vassal };
}

/**
 * 每旬同步并检查四阶段战略主线完成度
 */
export function evaluateCampaignMissions(world, state, events = []) {
  initCampaignMissions(world, state);
  const player = state.player;
  const ownCities = Object.values(state.cities || {}).filter((c) => c.owner === player);
  if (!ownCities.length) return;

  const { total: controlled } = countControlledAndVassalCities(state);
  const totalDev = ownCities.reduce((s, c) => {
    const b = c.buildings || { farm: 1, market: 1, workshop: 0, academy: 0 };
    return s + (b.farm || 0) + (b.market || 0) + (b.workshop || 0) + (b.academy || 0);
  }, 0);
  const activeBuilds = ownCities.filter((c) => c.construction).length;
  const avgOrder = Math.round(ownCities.reduce((s, c) => s + (Number.isFinite(c.publicOrder) ? c.publicOrder : 78), 0) / ownCities.length);
  const totalWins = Object.values(state.officers || {})
    .filter((o) => o.faction === player)
    .reduce((s, o) => s + (o.wins || 0), 0);
  const delCount = (state.corps || []).length + Object.keys(state.governors || {}).length;
  const isEmperor = Boolean(state.threeKingdoms?.emperors?.some((e) => e.faction === player));

  for (const m of state.missions) {
    let done = m.completed;
    if (m.id === "m1") {
      const devGain = Math.max(0, totalDev - (m.baseDev ?? 0)) + activeBuilds + delCount * 2;
      m.progressText = `${Math.min(2, devGain)}/2 政建 · 治${avgOrder}`;
      if (!done && devGain >= 2 && avgOrder >= 70) done = true;
    } else if (m.id === "m2") {
      m.progressText = `${controlled}/${m.targetCities}城 · ${totalWins}/2胜`;
      if (!done && (controlled >= m.targetCities || totalWins >= (m.targetWins || 2))) done = true;
    } else if (m.id === "m3") {
      m.progressText = `${controlled}/${m.targetCities}城`;
      if (!done && controlled >= m.targetCities) done = true;
    } else if (m.id === "m4") {
      m.progressText = isEmperor ? "已登尊位" : `${controlled}/${m.targetCities}城`;
      if (!done && (controlled >= m.targetCities || isEmperor)) done = true;
    }

    if (done && !m.completed) {
      m.completed = true;
      events.push({
        turn: state.turn,
        kind: "mission_done",
        faction: player,
        text: `🎯 阶段大业达成：「${m.title}」！可立即领赏（${m.rewardText}）。`,
      });
    }
  }
}

/**
 * 领取已完成战略主线的厚赏
 */
export function claimMissionReward(world, state, missionId) {
  const next = ensureV4State(structuredClone(state));
  initCampaignMissions(world, next);
  const m = next.missions.find((x) => x.id === missionId);
  if (!m) throw new Error("未找到对应战略主线。");
  if (!m.completed) throw new Error("该阶段战略目标尚未达成。");
  if (m.claimed) throw new Error("该阶段厚赏已领取。");

  const player = next.player;
  const fac = next.factions[player];
  const rw = m.reward || {};
  if (rw.treasury) fac.treasury += rw.treasury;
  if (rw.grain) fac.grain += rw.grain;
  if (rw.morale) fac.morale = clamp((fac.morale || 80) + rw.morale, 40, 100);
  if (rw.loyalty) {
    for (const o of Object.values(next.officers)) {
      if (o.faction === player && !o.capturedBy) o.loyalty = clamp(o.loyalty + rw.loyalty, 0, 100);
    }
  }

  const events = [];
  if (rw.treasure) {
    awardRandomTreasure(next, player, `大业「${m.title}」赏赐`, events);
  }
  m.claimed = true;
  const mainEv = {
    turn: next.turn,
    kind: "system",
    faction: player,
    text: `🎁 主线告捷领赏：「${m.title}」赏赐已入府库（${m.rewardText}）！`,
  };
  next.events = [...(next.events || []), mainEv, ...events].slice(-80);
  next.lastTurnEvents = [mainEv, ...events];
  return next;
}

/**
 * 查询玩家名下的附庸藩属列表
 */
export function getPlayerVassals(state) {
  const player = state?.player;
  const out = [];
  for (const [vFk, rec] of Object.entries(state?.vassals || {})) {
    if (rec?.overlord !== player) continue;
    const cities = Object.values(state.cities || {}).filter((c) => c.owner === vFk);
    if (!cities.length) continue;
    const troops = cities.reduce((s, c) => s + (c.troops || 0), 0)
      + (state.armies || []).filter((a) => a.faction === vFk && a.troops > 0).reduce((s, a) => s + a.troops, 0);
    const heldDekads = Math.max(0, (state.turn || 0) - (rec.sinceTurn || 0));
    const canAnnex = heldDekads >= 18 || cities.length <= 1;
    out.push({
      factionKey: vFk,
      name: state.factions?.[vFk]?.name || vFk,
      sinceTurn: rec.sinceTurn || 0,
      cityCount: cities.length,
      troops,
      canAnnex,
      annexWaitDekads: Math.max(0, 18 - heldDekads),
    });
  }
  return out.sort((a, b) => b.cityCount - a.cityCount);
}

/**
 * 评估向敌对或停战势力「逼降称臣」收为附庸的成功率
 */
export function evaluateVassalDemand(world, state, targetFaction) {
  const player = state?.player;
  if (!targetFaction || targetFaction === player) {
    return { ok: false, accepted: false, pct: 0, reason: "目标势力无效。" };
  }
  if (state?.vassals?.[targetFaction]) {
    return { ok: false, accepted: false, pct: 100, reason: "对方已为我朝藩属。" };
  }
  const myCities = Object.values(state.cities || {}).filter((c) => c.owner === player);
  const rvCities = Object.values(state.cities || {}).filter((c) => c.owner === targetFaction);
  if (!myCities.length || !rvCities.length) {
    return { ok: false, accepted: false, pct: 0, reason: "对方已无存城。" };
  }
  const myTroops = myCities.reduce((s, c) => s + c.troops, 0);
  const rvTroops = rvCities.reduce((s, c) => s + c.troops, 0);
  const powerDominance = myCities.length >= rvCities.length * 1.8 || myTroops >= rvTroops * 1.8 || rvCities.length <= 2;
  if (!powerDominance) {
    return {
      ok: false,
      accepted: false,
      pct: 18,
      reason: `国力悬殊尚不足威慑其称臣（需城池或兵力压倒至 1.8 倍以上，或削至 2 城内）。`,
    };
  }

  const doc = factionDoctrineFor(player);
  const court = computeCourtBonuses(state, player);
  const cityRatioScore = clamp((myCities.length / Math.max(1, rvCities.length) - 1) * 20, 0, 42);
  const troopRatioScore = clamp((myTroops / Math.max(1, rvTroops) - 1) * 14, 0, 26);
  const smallBoost = rvCities.length <= 3 ? 22 : rvCities.length <= 5 ? 10 : 0;
  const docBonus = doc.id === "noble" ? 18 : doc.id === "shu" ? 12 : 0;
  const reformVassalBonus = state.reforms?.[player]?.includes("mandate_of_heaven") ? 15 : 0;
  const pct = Math.round(clamp(16 + cityRatioScore + troopRatioScore + smallBoost + (court.dealBonus || 0) + docBonus + reformVassalBonus, 5, 98));
  return {
    ok: true,
    accepted: pct >= 55,
    pct,
    reason: pct >= 55 ? `大势压迫奏效（顺服率 ${pct}%），可逼令其奉表称臣！` : `尚欠火候（顺服率 ${pct}%，需 ≥ 55%）。`,
  };
}

/**
 * 逼降敌对势力成为我朝附庸
 */
export function demandVassalage(world, state, targetFaction) {
  const evRes = evaluateVassalDemand(world, state, targetFaction);
  if (!evRes.ok || !evRes.accepted) {
    throw new Error(evRes.reason || "对方暂不肯俯首称臣。");
  }
  const next = ensureV4State(structuredClone(state));
  const player = next.player;
  next.vassals[targetFaction] = { overlord: player, sinceTurn: next.turn };

  next.treaties = (next.treaties || []).filter(
    (t) => !(t.sides.includes(player) && t.sides.includes(targetFaction)),
  );
  next.treaties.push({
    kind: "alliance",
    sides: [player, targetFaction].sort(),
    expires: next.turn + 999,
  });

  // Cancel active sieges between overlord and new vassal
  for (const [ck, siege] of Object.entries(next.sieges || {})) {
    const cOwner = next.cities[ck]?.owner;
    if ((cOwner === targetFaction && siege.attackerFaction === player)
      || (cOwner === player && siege.attackerFaction === targetFaction)) {
      delete next.sieges[ck];
    }
  }
  for (const a of next.armies || []) {
    if (a.troops <= 0) continue;
    const tOwner = next.cities[a.targetCity]?.owner;
    if ((a.faction === player && tOwner === targetFaction)
      || (a.faction === targetFaction && tOwner === player)) {
      a.stance = "retreat";
      const tmp = a.from;
      a.from = a.to;
      a.to = tmp;
      a.route = [a.from, tmp];
      a.step = 0;
      a.targetCity = tmp;
    }
  }

  const rvName = factionNameV2(world, next, targetFaction);
  const ev = {
    turn: next.turn,
    kind: "vassal",
    faction: player,
    text: `👑 藩属称臣！「${rvName}」慑于大势俯首奉表为我朝附庸，岁岁纳贡钱粮并共赴国难！`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 和平归并附庸国：全部城池与在籍武将无缝并入我朝版图
 */
export function annexVassal(world, state, vassalFk) {
  const next = ensureV4State(structuredClone(state));
  const player = next.player;
  const rec = next.vassals?.[vassalFk];
  if (!rec || rec.overlord !== player) throw new Error("对方并非我朝受封藩属。");

  const vCities = Object.values(next.cities || {}).filter((c) => c.owner === vassalFk);
  const waited = (next.turn || 0) - (rec.sinceTurn || 0);
  if (waited < 18 && vCities.length > 1) {
    throw new Error(`需藩属臣服满 18 旬（尚余 ${18 - waited} 旬）或削至仅余 1 城方可和平归并。`);
  }

  for (const c of vCities) {
    c.owner = player;
    c.publicOrder = Math.max(70, c.publicOrder ?? 70);
  }
  for (const o of Object.values(next.officers || {})) {
    if (o.faction === vassalFk && !o.capturedBy) {
      o.faction = player;
      o.loyalty = Math.max(76, o.loyalty ?? 70);
    }
  }
  for (const a of next.armies || []) {
    if (a.faction === vassalFk) a.faction = player;
  }
  delete next.vassals[vassalFk];

  const rvName = factionNameV2(world, next, vassalFk);
  const ev = {
    turn: next.turn,
    kind: "capture",
    faction: player,
    text: `👑 和平归并！藩属「${rvName}」举土献图，所部 ${vCities.length} 城与众将悉归大一统版图！`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 解除附庸关系（重归停战）
 */
export function releaseVassal(world, state, vassalFk) {
  const next = ensureV4State(structuredClone(state));
  const player = next.player;
  if (!next.vassals?.[vassalFk] || next.vassals[vassalFk].overlord !== player) {
    throw new Error("未找到该藩属。");
  }
  delete next.vassals[vassalFk];
  next.treaties = (next.treaties || []).filter(
    (t) => !(t.sides.includes(player) && t.sides.includes(vassalFk)),
  );
  next.treaties.push({
    kind: "truce",
    sides: [player, vassalFk].sort(),
    expires: next.turn + 9,
  });
  const ev = {
    turn: next.turn,
    kind: "diplomacy",
    faction: player,
    text: `🕊️ 撤销藩约：已准「${factionNameV2(world, next, vassalFk)}」独立自治（暂约停战 9 旬）。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 每月月初结算藩属上贡（各纳 25% 月度毛产至宗主国）
 */
export function processVassalsMonthly(world, state, events = []) {
  const vassals = getPlayerVassals(state);
  if (!vassals.length) return;
  const fac = state.factions?.[state.player];
  if (!fac) return;
  let totalGold = 0;
  let totalGrain = 0;
  for (const v of vassals) {
    const vEcon = estimateFactionEconomy(state, v.factionKey);
    const g = Math.max(8, Math.round(vEcon.grossTreasury * 0.25));
    const gr = Math.max(8, Math.round(vEcon.grossGrain * 0.25));
    totalGold += g;
    totalGrain += gr;
    if (state.factions[v.factionKey]) {
      state.factions[v.factionKey].treasury = Math.max(0, state.factions[v.factionKey].treasury - Math.round(g * 0.5));
    }
  }
  fac.treasury += totalGold;
  fac.grain += totalGrain;
  events.push({
    turn: state.turn,
    kind: "economy",
    faction: state.player,
    text: `👑 藩属岁贡：${vassals.map((v) => v.name).join("、")} 奉表上贡，进账国库 +${totalGold} 钱、军粮 +${totalGrain} 石！`,
  });
}
