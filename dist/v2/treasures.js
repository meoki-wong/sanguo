// 经略三国 6.0 — 十二历史名器授勋 / 武将野心满意度与觉醒 / 阵前名将单挑

import { cityNameV2, clamp, hashStr } from "./constants.js";
import { ensureV4State } from "./court.js";

export const TREASURES_V6 = {
  chitu: {
    id: "chitu", name: "赤兔马", icon: "🐎", kind: "mount",
    command: 4, might: 5, governance: 0, loyalty: 15, duelBonus: 7, artBonus: 0.14,
    defaultHints: ["吕布", "关羽"],
    summary: "人中吕布、马中赤兔：统+4 武+5 单挑+7 战法威力+14%",
  },
  jueying: {
    id: "jueying", name: "绝影名驹", icon: "🐎", kind: "mount",
    command: 4, might: 3, governance: 0, loyalty: 12, duelBonus: 4, artBonus: 0.1,
    defaultHints: ["曹操"],
    summary: "乘之飞驰矢石莫及：统+4 武+3 单挑+4 战法威力+10%",
  },
  dilu: {
    id: "dilu", name: "的卢骏马", icon: "🐎", kind: "mount",
    command: 4, might: 0, governance: 4, loyalty: 12, duelBonus: 4, artBonus: 0.1,
    defaultHints: ["刘备"],
    summary: "跃檀溪济主之神驹：统+4 政+4 单挑+4 战法威力+10%",
  },
  qinglong: {
    id: "qinglong", name: "青龙偃月刀", icon: "⚔️", kind: "weapon",
    command: 3, might: 6, governance: 0, loyalty: 14, duelBonus: 8, artBonus: 0.16,
    defaultHints: ["关羽"],
    summary: "重八十二斤冷艳锯：统+3 武+6 单挑+8 战法威力+16%",
  },
  fangtian: {
    id: "fangtian", name: "方天画戟", icon: "🔱", kind: "weapon",
    command: 2, might: 7, governance: 0, loyalty: 14, duelBonus: 9, artBonus: 0.16,
    defaultHints: ["吕布"],
    summary: "无双战神纵横长戟：统+2 武+7 单挑+9 战法威力+16%",
  },
  zhangba: {
    id: "zhangba", name: "丈八蛇矛", icon: "🔱", kind: "weapon",
    command: 2, might: 6, governance: 0, loyalty: 12, duelBonus: 7, artBonus: 0.14,
    defaultHints: ["张飞"],
    summary: "当阳断桥万夫莫当：统+2 武+6 单挑+7 战法威力+14%",
  },
  yitian: {
    id: "yitian", name: "倚天长剑", icon: "🗡️", kind: "weapon",
    command: 5, might: 4, governance: 0, loyalty: 14, duelBonus: 6, artBonus: 0.14,
    defaultHints: ["曹操"],
    summary: "镇岳威凌霸主佩剑：统+5 武+4 单挑+6 战法威力+14%",
  },
  qinggang: {
    id: "qinggang", name: "青釭宝剑", icon: "🗡️", kind: "weapon",
    command: 3, might: 5, governance: 0, loyalty: 12, duelBonus: 6, artBonus: 0.12,
    defaultHints: ["赵云", "夏侯恩", "夏侯惇"],
    summary: "削铁如泥切金断玉：统+3 武+5 单挑+6 战法威力+12%",
  },
  sunzi: {
    id: "sunzi", name: "孙子兵法", icon: "📜", kind: "book",
    command: 7, might: 0, governance: 3, loyalty: 14, duelBonus: 2, artBonus: 0.15,
    defaultHints: ["周瑜", "陆逊", "孙策"],
    summary: "百代兵学之圣典：统+7 政+3 单挑+2 战法威力+15%",
  },
  mengde: {
    id: "mengde", name: "孟德新书", icon: "📜", kind: "book",
    command: 5, might: 0, governance: 5, loyalty: 14, duelBonus: 2, artBonus: 0.14,
    defaultHints: ["司马懿", "荀彧", "郭嘉"],
    summary: "治军经国十三篇略：统+5 政+5 单挑+2 战法威力+14%",
  },
  taiping: {
    id: "taiping", name: "太平要术", icon: "☯️", kind: "book",
    command: 4, might: 0, governance: 6, loyalty: 14, duelBonus: 2, artBonus: 0.14,
    defaultHints: ["诸葛亮", "庞统", "贾诩"],
    summary: "呼风唤雨奇门秘录：统+4 政+6 单挑+2 战法威力+14%",
  },
  liannu: {
    id: "liannu", name: "元戎连弩谱", icon: "🏹", kind: "book",
    command: 4, might: 4, governance: 0, loyalty: 12, duelBonus: 3, artBonus: 0.15,
    defaultHints: ["黄忠", "姜维", "太史慈"],
    summary: "十矢齐发穿甲利器：统+4 武+4 单挑+3 战法威力+15%",
  },
};

export const OFFICER_ARCHETYPES_V6 = {
  martial: { id: "martial", name: "猛将求功", icon: "⚔️", desc: "渴盼统军立功或拜将封爵，久闲必生怨望" },
  ambitious: { id: "ambitious", name: "枭雄高志", icon: "🦅", desc: "野心极炽，需大军团/重卿尊位或名器镇抚" },
  scholar: { id: "scholar", name: "儒臣重义", icon: "📜", desc: "重纲常清议与安民施政，苛政重税则离心" },
  loyal: { id: "loyal", name: "忠义干城", icon: "🛡️", desc: "性情笃实沉毅，最重君臣信义与知遇之恩" },
};

const AMBITIOUS_NAMES = new Set(["吕布", "司马懿", "董卓", "魏延", "钟会", "邓艾", "孙策", "袁绍", "袁术"]);

/**
 * 为开局或旧档初始化 12 件历史名器与持有人
 */
export function initTreasuresV6(state) {
  if (!state) return state;
  if (!state.treasures || Object.keys(state.treasures).length < Object.keys(TREASURES_V6).length) {
    const existing = state.treasures || {};
    const map = {};
    const liveOfficers = Object.values(state.officers || {}).filter((o) => !o.capturedBy);

    for (const def of Object.values(TREASURES_V6)) {
      if (existing[def.id]) {
        map[def.id] = { ...existing[def.id] };
        continue;
      }
      let matched = null;
      for (const hint of def.defaultHints) {
        matched = liveOfficers.find((o) => o.name === hint);
        if (matched) break;
      }
      map[def.id] = {
        id: def.id,
        ownerFaction: matched ? matched.faction : null,
        holderKey: matched ? matched.key : null,
      };
    }

    const player = state.player;
    const playerCount = Object.values(map).filter((t) => t.ownerFaction === player).length;
    if (playerCount === 0 && player) {
      const fallback = Object.values(map).find((t) => !t.ownerFaction) || map.jueying;
      if (fallback) {
        fallback.ownerFaction = player;
        fallback.holderKey = null;
      }
    }
    state.treasures = map;
  }

  for (const t of Object.values(state.treasures)) {
    if (t.holderKey) {
      const off = state.officers?.[t.holderKey];
      if (!off || off.capturedBy) {
        t.holderKey = null;
      } else {
        t.ownerFaction = off.faction;
      }
    }
  }
  return state;
}

/**
 * 计算名将当前佩戴名器提供的总属性与战法加成
 */
export function officerTreasureBonus(state, officerKey) {
  const out = { command: 0, might: 0, governance: 0, duelBonus: 0, artBonus: 0, items: [] };
  if (!state?.treasures || !officerKey) return out;
  for (const rec of Object.values(state.treasures)) {
    if (rec.holderKey !== officerKey) continue;
    const def = TREASURES_V6[rec.id];
    if (!def) continue;
    out.command += def.command;
    out.might += def.might;
    out.governance += def.governance;
    out.duelBonus += def.duelBonus;
    out.artBonus += def.artBonus;
    out.items.push(def);
  }
  return out;
}

/**
 * 赐宝授勋：主公亲手将宝库名器赐予麾下武将
 */
export function grantTreasure(state, treasureId, officerKey) {
  const def = TREASURES_V6[treasureId];
  if (!def) throw new Error("未知传世名器。");
  const next = initTreasuresV6(ensureV4State(structuredClone(state)));
  const rec = next.treasures[treasureId];
  const player = next.player;
  if (!rec || rec.ownerFaction !== player) throw new Error("该名器尚不在我朝府库之中。");

  const off = next.officers?.[officerKey];
  if (!off || off.faction !== player || off.capturedBy) {
    throw new Error("仅可赐予麾下在籍将领。");
  }
  if (rec.holderKey === officerKey) throw new Error(`「${off.name}」已佩有此宝。`);

  if (rec.holderKey && next.officers[rec.holderKey]) {
    const oldHolder = next.officers[rec.holderKey];
    if (oldHolder.name !== next.factions[player]?.name) {
      oldHolder.loyalty = clamp(oldHolder.loyalty - 5, 0, 100);
    }
  }

  rec.holderKey = officerKey;
  off.loyalty = clamp(off.loyalty + 10, 0, 100);
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: player,
    text: `🎁 亲手授勋：主公将「${def.icon} ${def.name}」赐予「${off.name}」，将心大悦（忠义 +10）！`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 收回武将所佩名器至府库
 */
export function revokeTreasure(state, treasureId) {
  const def = TREASURES_V6[treasureId];
  if (!def) throw new Error("未知传世名器。");
  const next = initTreasuresV6(ensureV4State(structuredClone(state)));
  const rec = next.treasures[treasureId];
  if (!rec || rec.ownerFaction !== next.player || !rec.holderKey) {
    throw new Error("该名器当前未赐予任何将领。");
  }
  const prev = next.officers?.[rec.holderKey];
  if (prev && prev.name !== next.factions[next.player]?.name) {
    prev.loyalty = clamp(prev.loyalty - 6, 0, 100);
  }
  rec.holderKey = null;
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: next.player,
    text: `📦 宝器入库：已将「${def.icon} ${def.name}」收回中枢府库。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

/**
 * 赏赐一件无主名器至指定势力府库（任务奖赏/奇遇寻获）
 */
export function awardRandomTreasure(state, factionKey, reasonText = "名器现世", events = []) {
  initTreasuresV6(state);
  const free = Object.values(state.treasures).find((t) => !t.ownerFaction);
  if (!free) {
    if (state.factions?.[factionKey]) state.factions[factionKey].treasury += 50;
    return null;
  }
  free.ownerFaction = factionKey;
  free.holderKey = null;
  const def = TREASURES_V6[free.id];
  if (factionKey === state.player && def) {
    events.push({
      turn: state.turn,
      kind: "treasure",
      faction: factionKey,
      text: `💎 ${reasonText}：获得传世名器「${def.icon} ${def.name}」（可于朝堂·将领宝库赐予重臣）！`,
    });
  }
  return def || null;
}

/**
 * 破城或斩将擒敌时缴获敌将名器
 */
export function lootOfficerTreasures(state, loserOfficerKey, winnerFaction, events = [], { force = false } = {}) {
  if (!state?.treasures || !loserOfficerKey || !winnerFaction) return [];
  const looted = [];
  for (const rec of Object.values(state.treasures)) {
    if (rec.holderKey !== loserOfficerKey) continue;
    const roll = hashStr(`loot:${state.turn}:${rec.id}:${loserOfficerKey}`) % 100;
    if (!force && roll >= 55) continue;
    rec.ownerFaction = winnerFaction;
    rec.holderKey = null;
    const def = TREASURES_V6[rec.id];
    looted.push(def);
    if (winnerFaction === state.player && def) {
      events.push({
        turn: state.turn,
        kind: "treasure",
        faction: winnerFaction,
        text: `💎 战场缴获！自敌将手中夺得「${def.icon} ${def.name}」并收入府库！`,
      });
    }
  }
  return looted;
}

/**
 * 判定武将性格志向原型
 */
export function officerArchetype(officer) {
  if (!officer) return OFFICER_ARCHETYPES_V6.loyal;
  if (AMBITIOUS_NAMES.has(officer.name)) return OFFICER_ARCHETYPES_V6.ambitious;
  if ((officer.might ?? 60) >= 85) return OFFICER_ARCHETYPES_V6.martial;
  if ((officer.governance ?? 60) >= 82) return OFFICER_ARCHETYPES_V6.scholar;
  return OFFICER_ARCHETYPES_V6.loyal;
}

/**
 * 计算武将君臣满意度与觉醒状态（高满意解锁觉醒战力/政务加成，过低将心浮动）
 */
export function computeOfficerSatisfaction(state, officerKey) {
  const off = state?.officers?.[officerKey];
  const arch = officerArchetype(off);
  if (!off || off.capturedBy) {
    return { score: 0, archetype: arch, awakened: false, warning: false, combatMult: 1, govMult: 1 };
  }
  const fk = off.faction;
  const fac = state.factions?.[fk];
  const rulerName = fac?.name;
  if (off.name === rulerName) {
    return { score: 100, archetype: arch, awakened: true, warning: false, combatMult: 1.06, govMult: 1.06 };
  }

  let score = Math.round((off.loyalty ?? 70) * 0.72);
  const inCourt = Object.values(state.courtOffices?.[fk] || {}).includes(officerKey);
  const inCorps = (state.corps || []).some((c) => c.commanderKey === officerKey);
  const isRegGov = Object.values(state.governors || {}).some((g) => g?.officer === officerKey);
  const inCityPost = Object.values(state.cities || {}).some(
    (c) => c.owner === fk && (c.governor === officerKey || c.commander === officerKey),
  );
  const tb = officerTreasureBonus(state, officerKey);

  if (inCourt) score += 16;
  if (inCorps) score += 16;
  if (isRegGov) score += 14;
  if (inCityPost) score += 6;
  if (tb.items.length) score += 16;
  score += Math.min(15, (off.wins || 0) * 3);

  if ((fac?.taxLevel || "normal") === "high") {
    score -= arch.id === "scholar" ? 12 : 8;
  }
  const hasAnyDuty = inCourt || inCorps || isRegGov || inCityPost || Boolean(off.armyId);
  if (!hasAnyDuty && (arch.id === "ambitious" || arch.id === "martial")) {
    score -= 10;
  }

  score = clamp(score, 5, 100);
  const awakened = score >= 85;
  const warning = score <= 30;
  return {
    score,
    archetype: arch,
    awakened,
    warning,
    combatMult: awakened ? 1.06 : warning ? 0.92 : 1,
    govMult: awakened ? 1.06 : 1,
  };
}

/**
 * 每月检视玩家阵营低满意重臣，预警潜在怨望
 */
export function tickOfficerSatisfactionMonthly(world, state, events = []) {
  const player = state?.player;
  if (!player) return;
  for (const off of Object.values(state.officers || {})) {
    if (off.faction !== player || off.capturedBy || off.name === state.factions[player]?.name) continue;
    const sat = computeOfficerSatisfaction(state, off.key);
    if (sat.warning && (off.loyalty ?? 70) < 48) {
      events.push({
        turn: state.turn,
        kind: "system",
        faction: player,
        text: `⚠️ 将心浮动：「${off.name}」（${sat.archetype.name}·满意度 ${sat.score}）久怀抑郁，宜赐宝、拜官或委任军团以安其心！`,
      });
      break;
    }
  }
}

function executeDuelResolution(world, state, pArmy, eArmy, accept, events = []) {
  const offP = pArmy?.officer ? state.officers?.[pArmy.officer] : null;
  const offE = eArmy?.officer ? state.officers?.[eArmy.officer] : null;
  if (!pArmy || !eArmy || !offP || !offE) return { winnerSide: null, bouts: [], summary: "双方未及交锋已鸣金收兵。" };

  if (!accept) {
    pArmy.morale = clamp(pArmy.morale - 5, 20, 100);
    const ev = {
      turn: state.turn,
      kind: "duel",
      faction: state.player,
      participants: [pArmy.faction, eArmy.faction],
      text: `🛡️ 阵前挂免战牌！「${offP.name}」固守阵脚未应「${offE.name}」挑衅，本阵士气小挫（-5）。`,
    };
    events.push(ev);
    return { winnerSide: "refuse", bouts: ["主将按兵不动，以大阵稳扎稳打。"], summary: ev.text };
  }

  const tbP = officerTreasureBonus(state, offP.key);
  const tbE = officerTreasureBonus(state, offE.key);
  const satP = computeOfficerSatisfaction(state, offP.key);
  const effP = offP.might + tbP.duelBonus + satP.score * 0.08;
  const effE = offE.might + tbE.duelBonus + 4;

  const hP = hashStr(`duelP:${state.turn}:${offP.key}:${offE.key}`) % 11;
  const hE = hashStr(`duelE:${state.turn}:${offE.key}:${offP.key}`) % 11;
  const playerWins = (effP + hP) >= (effE + hE);
  const winOff = playerWins ? offP : offE;
  const loseOff = playerWins ? offE : offP;
  const winArmy = playerWins ? pArmy : eArmy;
  const loseArmy = playerWins ? eArmy : pArmy;

  const winDmg = clamp(Math.round(loseArmy.troops * 0.16), 90, 520);
  loseArmy.troops = Math.max(80, loseArmy.troops - winDmg);
  loseArmy.morale = clamp(loseArmy.morale - 24, 10, 100);
  loseOff.injuredDekads = Math.max(loseOff.injuredDekads || 0, 3);

  winArmy.morale = clamp(winArmy.morale + 22, 30, 100);
  winArmy.rage = clamp((winArmy.rage || 0) + 45, 0, 100);
  winOff.merit = (winOff.merit || 0) + 45;
  winOff.wins = (winOff.wins || 0) + 1;
  winOff.loyalty = clamp(winOff.loyalty + 4, 0, 100);

  const bouts = [
    `第一合：两马相交，「${offP.name}」与「${offE.name}」兵刃撞击火花四溅，难分轩轾！`,
    `第二合：厮杀十余合，「${winOff.name}」抢占上风，连刺三招逼得「${loseOff.name}」招架踉跄！`,
    `第三合：「${winOff.name}」怒喝震天，一击将「${loseOff.name}」挑伤落马，三军欢声雷动！`,
  ];
  const ev = {
    turn: state.turn,
    kind: "duel",
    faction: winArmy.faction,
    participants: [pArmy.faction, eArmy.faction],
    text: `⚔️ 阵前斗将得胜！「${winOff.name}」力挫敌将「${loseOff.name}」，乘势溃敌 ${winDmg.toLocaleString()} 人，全军锐气大涨！`,
  };
  events.push(ev);
  return { winnerSide: playerWins ? "player" : "enemy", bouts, summary: ev.text };
}

/**
 * 官道猛将狭路相逢时尝试触发阵前单挑
 */
export function maybeTriggerDuel(world, state, armyA, armyB, events = [], { force = false } = {}) {
  const player = state?.player;
  if (!player || state.pendingDuel) return null;
  if (armyA.faction !== player && armyB.faction !== player) return null;
  if (!force && (state.turn - (state.lastDuelTurn ?? -20)) < 18) return null;

  const pArmy = armyA.faction === player ? armyA : armyB;
  const eArmy = armyA.faction === player ? armyB : armyA;
  const offP = pArmy.officer ? state.officers?.[pArmy.officer] : null;
  const offE = eArmy.officer ? state.officers?.[eArmy.officer] : null;
  if (!offP || !offE || offP.injuredDekads > 0 || offE.injuredDekads > 0) return null;

  const mightP = offP.might + officerTreasureBonus(state, offP.key).might;
  const mightE = offE.might + officerTreasureBonus(state, offE.key).might;
  if (!force && (mightP < 82 || mightE < 82)) return null;

  const roll = hashStr(`duel:${state.turn}:${offP.key}:${offE.key}`) % 100;
  if (!force && roll >= 55) return null;

  state.lastDuelTurn = state.turn;
  if (state.autoPauseMode === "never") {
    return executeDuelResolution(world, state, pArmy, eArmy, true, events);
  }

  state.pendingDuel = {
    turn: state.turn,
    playerArmyId: pArmy.id,
    enemyArmyId: eArmy.id,
    playerOffKey: offP.key,
    enemyOffKey: offE.key,
    location: `${cityNameV2(world, armyA.from)}—${cityNameV2(world, armyA.to)}`,
  };
  return state.pendingDuel;
}

/**
 * 玩家在单挑弹窗中抉择「应战 / 拒战」并结算结果
 */
export function resolveDuelChoice(world, state, accept = true) {
  if (!state?.pendingDuel) throw new Error("当前并无待决战阵单挑。");
  const next = ensureV4State(structuredClone(state));
  const d = next.pendingDuel;
  const pArmy = next.armies.find((a) => a.id === d.playerArmyId && a.troops > 0);
  const eArmy = next.armies.find((a) => a.id === d.enemyArmyId && a.troops > 0);
  const events = [];

  if (pArmy && eArmy) {
    executeDuelResolution(world, next, pArmy, eArmy, Boolean(accept), events);
  } else {
    events.push({
      turn: next.turn,
      kind: "duel",
      faction: next.player,
      text: "⚔️ 敌我先头部队已脱离接触，单挑告罢。",
    });
  }

  next.pendingDuel = null;
  next.events = [...(next.events || []), ...events].slice(-80);
  next.lastTurnEvents = events;
  return next;
}
