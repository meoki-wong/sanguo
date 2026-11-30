// 经略三国 7.0 — 关键战役可视化战术会战沙盘（实时水墨战场 + 五大战术军令 + 攻城/野战双模式）

import {
  TROOP_TYPES, cityByKey, cityNameV2, clamp, factionColor, factionNameV2,
} from "./constants.js";
import { officerBattleArt } from "./arts.js";
import { recordBattleReport } from "./chronicle.js";
import { ELITE_UNITS_V7, computeReformBonuses, ensureV7State } from "./reforms.js";

export const TACTICAL_COMMANDS_V7 = {
  fire_attack: {
    id: "fire_attack",
    name: "火攻破阵",
    icon: "🔥",
    cost: 3,
    cooldownMs: 3600,
    desc: "引火箭矢焚烧敌军中军，顺风/晴旱天时威力大增并猛挫敌军士气。",
  },
  cavalry_flank: {
    id: "cavalry_flank",
    name: "铁骑绕后",
    icon: "🐎",
    cost: 3,
    cooldownMs: 3800,
    desc: "遣精骑斜插敌军侧背突袭，重创敌后翼弓弩并打乱敌阵。",
  },
  ambush_pincer: {
    id: "ambush_pincer",
    name: "伏兵夹击",
    icon: "🌿",
    cost: 4,
    cooldownMs: 4600,
    desc: "自山林伏兵杀出两翼包抄，大幅削减敌军士气并迟滞敌军反扑。",
  },
  iron_wall: {
    id: "iron_wall",
    name: "固阵/云梯",
    icon: "🧱",
    cost: 2,
    cooldownMs: 3000,
    desc: "攻城战时架设云梯猛轰城防；野战/守城时结铁壁盾阵 4 秒减伤 55% 并振奋士气。",
  },
  hero_art: {
    id: "hero_art",
    name: "名将绝技",
    icon: "⚔️",
    cost: 5,
    cooldownMs: 6500,
    desc: "主将亲率亲卫纵马突阵发动专属战法，扭转战局乾坤！",
  },
};

/**
 * 根据当前攻城或野战交锋，构造可交互战术会战上下文
 */
export function buildTacticalBattleSpec(world, state, { kind = "field", playerArmyId = null, enemyArmyId = null, cityKey = null }) {
  ensureV7State(state);
  const player = state.player;
  const pReform = computeReformBonuses(state, player);

  if (kind === "siege" && cityKey && state.cities[cityKey]) {
    const city = state.cities[cityKey];
    const siege = state.sieges?.[cityKey];
    const isPlayerAttacker = city.owner !== player;
    const attArmies = (siege?.attackerArmyIds || [])
      .map((id) => state.armies.find((a) => a.id === id))
      .filter((a) => a && a.troops > 0);
    if (!attArmies.length) return null;

    const leadAtt = attArmies[0];
    const attTroops = attArmies.reduce((s, a) => s + a.troops, 0);
    const attOff = leadAtt.officer ? state.officers[leadAtt.officer] : null;
    const defOff = city.commander ? state.officers[city.commander] : null;
    const attArt = officerBattleArt(attOff);
    const defArt = officerBattleArt(defOff);

    const playerSide = isPlayerAttacker ? {
      role: "attacker",
      faction: player,
      factionName: factionNameV2(world, state, player),
      color: factionColor(player),
      officerKey: attOff?.key || null,
      officerName: attOff?.name || "中军主将",
      command: attOff?.command ?? 75,
      might: attOff?.might ?? 75,
      troops: attTroops,
      troopType: leadAtt.troopType || "infantry",
      eliteUnit: leadAtt.eliteUnit || null,
      morale: leadAtt.morale ?? 82,
      art: attArt,
      armyIds: attArmies.map((a) => a.id),
    } : {
      role: "defender",
      faction: player,
      factionName: factionNameV2(world, state, player),
      color: factionColor(player),
      officerKey: defOff?.key || null,
      officerName: defOff?.name || "守城大将",
      command: defOff?.command ?? 74,
      might: defOff?.might ?? 72,
      troops: city.troops,
      troopType: city.troopType || "infantry",
      eliteUnit: city.eliteUnit || null,
      morale: city.morale ?? 82,
      art: defArt,
      armyIds: [],
    };

    const enemySide = isPlayerAttacker ? {
      role: "defender",
      faction: city.owner,
      factionName: factionNameV2(world, state, city.owner),
      color: factionColor(city.owner),
      officerKey: defOff?.key || null,
      officerName: defOff?.name || "城防守将",
      command: defOff?.command ?? 70,
      might: defOff?.might ?? 70,
      troops: city.troops,
      troopType: city.troopType || "infantry",
      eliteUnit: city.eliteUnit || null,
      morale: city.morale ?? 78,
      art: defArt,
      armyIds: [],
    } : {
      role: "attacker",
      faction: leadAtt.faction,
      factionName: factionNameV2(world, state, leadAtt.faction),
      color: factionColor(leadAtt.faction),
      officerKey: attOff?.key || null,
      officerName: attOff?.name || "敌军统帅",
      command: attOff?.command ?? 74,
      might: attOff?.might ?? 74,
      troops: attTroops,
      troopType: leadAtt.troopType || "infantry",
      eliteUnit: leadAtt.eliteUnit || null,
      morale: leadAtt.morale ?? 80,
      art: attArt,
      armyIds: attArmies.map((a) => a.id),
    };

    return {
      id: `tb-siege-${cityKey}-${state.turn}`,
      kind: "siege",
      title: `${cityNameV2(world, cityKey)} · ${isPlayerAttacker ? "破城决战" : "守城血战"}`,
      location: cityNameV2(world, cityKey),
      cityKey,
      weather: state.weather || { key: "clear", name: "晴朗", fireMult: 1 },
      wall: city.wall,
      wallMax: city.wallMax,
      playerReformCombatMult: pReform.combatMult,
      playerReformSiegeMult: pReform.siegeMult,
      tacticalRegenBonus: pReform.tacticalRegenBonus || 0,
      playerSide,
      enemySide,
    };
  }

  // Field battle
  const pArmy = state.armies.find((a) => a.id === playerArmyId && a.troops > 0);
  const eArmy = state.armies.find((a) => a.id === enemyArmyId && a.troops > 0);
  if (!pArmy || !eArmy) return null;

  const pOff = pArmy.officer ? state.officers[pArmy.officer] : null;
  const eOff = eArmy.officer ? state.officers[eArmy.officer] : null;
  const loc = `${cityNameV2(world, pArmy.from)}—${cityNameV2(world, pArmy.to)}`;
  return {
    id: `tb-field-${pArmy.id}-${eArmy.id}-${state.turn}`,
    kind: "field",
    title: `${loc} · 野外大会战`,
    location: loc,
    cityKey: pArmy.to,
    weather: state.weather || { key: "clear", name: "晴朗", fireMult: 1 },
    wall: 0,
    wallMax: 0,
    playerReformCombatMult: pReform.combatMult,
    playerReformSiegeMult: pReform.siegeMult,
    tacticalRegenBonus: pReform.tacticalRegenBonus || 0,
    playerSide: {
      role: "attacker",
      faction: player,
      factionName: factionNameV2(world, state, player),
      color: factionColor(player),
      officerKey: pOff?.key || null,
      officerName: pOff?.name || "我军主将",
      command: pOff?.command ?? 75,
      might: pOff?.might ?? 75,
      troops: pArmy.troops,
      troopType: pArmy.troopType || "infantry",
      eliteUnit: pArmy.eliteUnit || null,
      morale: pArmy.morale ?? 82,
      art: officerBattleArt(pOff),
      armyIds: [pArmy.id],
    },
    enemySide: {
      role: "defender",
      faction: eArmy.faction,
      factionName: factionNameV2(world, state, eArmy.faction),
      color: factionColor(eArmy.faction),
      officerKey: eOff?.key || null,
      officerName: eOff?.name || "敌军主将",
      command: eOff?.command ?? 72,
      might: eOff?.might ?? 72,
      troops: eArmy.troops,
      troopType: eArmy.troopType || "infantry",
      eliteUnit: eArmy.eliteUnit || null,
      morale: eArmy.morale ?? 80,
      art: officerBattleArt(eOff),
      armyIds: [eArmy.id],
    },
  };
}

/**
 * 把可视化战术会战结果精确写回大战略战局状态
 */
export function applyTacticalBattleOutcome(world, state, spec, result) {
  const next = ensureV7State(structuredClone(state));
  const player = next.player;
  const pWon = Boolean(result.playerWon);
  const pRem = Math.max(0, Math.round(result.playerTroopsLeft ?? 0));
  const eRem = Math.max(0, Math.round(result.enemyTroopsLeft ?? 0));
  const pLoss = Math.max(0, (spec.playerSide.troops || 0) - pRem);
  const eLoss = Math.max(0, (spec.enemySide.troops || 0) - eRem);
  const wallLeft = Math.max(0, Math.round(result.wallLeft ?? spec.wall ?? 0));

  const events = [];
  const locPos = spec.cityKey ? cityByKey(world, spec.cityKey)?.position : null;

  if (spec.kind === "siege" && spec.cityKey && next.cities[spec.cityKey]) {
    const city = next.cities[spec.cityKey];
    const isPlayerAtt = spec.playerSide.role === "attacker";
    const attIds = isPlayerAtt ? spec.playerSide.armyIds : spec.enemySide.armyIds;
    const attArmies = attIds.map((id) => next.armies.find((a) => a.id === id)).filter(Boolean);
    const totalInitAtt = Math.max(1, attArmies.reduce((s, a) => s + a.troops, 0));
    const attRemTotal = isPlayerAtt ? pRem : eRem;
    const defRemTotal = isPlayerAtt ? eRem : pRem;

    city.wall = wallLeft;
    city.troops = defRemTotal;
    city.morale = clamp(isPlayerAtt ? (pWon ? 20 : 75) : (pWon ? 82 : 20), 10, 100);

    for (const a of attArmies) {
      const share = a.troops / totalInitAtt;
      a.troops = Math.round(attRemTotal * share);
      a.morale = clamp((isPlayerAtt ? pWon : !pWon) ? 88 : 28, 12, 100);
    }

    const attWon = isPlayerAtt ? pWon : !pWon;
    if (attWon && attRemTotal > 0) {
      // City captured by attacker!
      const winnerFk = isPlayerAtt ? player : spec.enemySide.faction;
      const prevOwner = city.owner;
      city.owner = winnerFk;
      city.wall = Math.max(160, Math.round(city.wallMax * 0.45));
      city.foodReserve = 72;
      city.publicOrder = 65;
      city.governor = null;
      city.commander = null;
      let merged = 0;
      for (const a of attArmies) {
        merged += a.troops;
        if (a.officer && next.officers[a.officer]) {
          next.officers[a.officer].armyId = null;
          next.officers[a.officer].city = spec.cityKey;
          next.officers[a.officer].wins = (next.officers[a.officer].wins || 0) + 1;
          next.officers[a.officer].captures = (next.officers[a.officer].captures || 0) + 1;
          next.officers[a.officer].merit = (next.officers[a.officer].merit || 0) + 75;
          if (!city.commander) city.commander = a.officer;
        }
        a.troops = 0;
      }
      city.troops = Math.max(380, merged);
      delete next.sieges[spec.cityKey];
      events.push({
        turn: next.turn,
        kind: "capture",
        faction: winnerFk,
        participants: [winnerFk, prevOwner],
        city: spec.cityKey,
        pos: locPos,
        text: `🚩 亲临督战大捷！「${cityNameV2(world, spec.cityKey)}」城破易帜，毙敌 ${eLoss.toLocaleString()}、自损 ${pLoss.toLocaleString()}！`,
      });
    } else if (!attWon) {
      // Attacker repulsed and routed!
      for (const a of attArmies) {
        if (a.troops < 180) {
          a.troops = 0;
          if (a.officer && next.officers[a.officer]) {
            next.officers[a.officer].armyId = null;
            const home = Object.values(next.cities).find((c) => c.owner === a.faction)?.key || null;
            next.officers[a.officer].city = home;
          }
        } else {
          a.stance = "retreat";
          const home = Object.values(next.cities).find((c) => c.owner === a.faction)?.key || a.from;
          a.from = spec.cityKey;
          a.to = home;
          a.targetCity = home;
          a.route = [spec.cityKey, home];
          a.step = 0;
          a.progress = 0.15;
        }
      }
      delete next.sieges[spec.cityKey];
      if (city.commander && next.officers[city.commander]) {
        next.officers[city.commander].defenses = (next.officers[city.commander].defenses || 0) + 1;
        next.officers[city.commander].merit = (next.officers[city.commander].merit || 0) + 60;
      }
      events.push({
        turn: next.turn,
        kind: "siege_lifted",
        faction: city.owner,
        participants: [player, spec.enemySide.faction],
        city: spec.cityKey,
        pos: locPos,
        text: `🛡️ 亲临督战退敌！「${cityNameV2(world, spec.cityKey)}」解围保城，毙敌 ${eLoss.toLocaleString()}、自损 ${pLoss.toLocaleString()}！`,
      });
    }
  } else {
    // Field battle update
    const pArmy = next.armies.find((a) => a.id === spec.playerSide.armyIds?.[0]);
    const eArmy = next.armies.find((a) => a.id === spec.enemySide.armyIds?.[0]);
    if (pArmy) {
      pArmy.troops = pRem;
      pArmy.engagedWith = null;
      pArmy.engageRounds = 0;
      pArmy.morale = clamp(pWon ? 88 : 26, 12, 100);
      if (pWon) {
        if (pArmy.stance === "engaged") pArmy.stance = "attack";
        if (pArmy.officer && next.officers[pArmy.officer]) {
          next.officers[pArmy.officer].wins = (next.officers[pArmy.officer].wins || 0) + 1;
          next.officers[pArmy.officer].merit = (next.officers[pArmy.officer].merit || 0) + 60;
        }
      } else if (pArmy.troops >= 160) {
        pArmy.stance = "retreat";
        const tmp = pArmy.from;
        pArmy.from = pArmy.to;
        pArmy.to = tmp;
        pArmy.route = [pArmy.from, tmp];
        pArmy.step = 0;
        pArmy.targetCity = tmp;
        pArmy.progress = 0.25;
      } else {
        pArmy.troops = 0;
      }
    }
    if (eArmy) {
      eArmy.troops = eRem;
      eArmy.engagedWith = null;
      eArmy.engageRounds = 0;
      eArmy.morale = clamp(!pWon ? 88 : 24, 12, 100);
      if (!pWon) {
        if (eArmy.stance === "engaged") eArmy.stance = "attack";
      } else if (eArmy.troops >= 160) {
        eArmy.stance = "retreat";
        const tmp = eArmy.from;
        eArmy.from = eArmy.to;
        eArmy.to = tmp;
        eArmy.route = [eArmy.from, tmp];
        eArmy.step = 0;
        eArmy.targetCity = tmp;
        eArmy.progress = 0.25;
      } else {
        eArmy.troops = 0;
      }
    }
    events.push({
      turn: next.turn,
      kind: "field_battle",
      faction: pWon ? player : spec.enemySide.faction,
      participants: [player, spec.enemySide.faction],
      city: spec.cityKey,
      pos: locPos,
      winnerLoss: pWon ? pLoss : eLoss,
      loserLoss: pWon ? eLoss : pLoss,
      text: `⚔️ 亲临会战${pWon ? "大捷" : "惜败"}！${spec.title}：毙敌 ${eLoss.toLocaleString()}、自损 ${pLoss.toLocaleString()}。`,
    });
  }

  if (pWon) {
    next.doctrinePoints = clamp((next.doctrinePoints || 0) + 10, 0, 100);
    next.reformPoints[player] = clamp((next.reformPoints[player] || 0) + 6, 0, 999);
  }

  // Clean zero-troop armies and release officers safely
  next.armies = next.armies.filter((a) => a.troops > 0);
  for (const off of Object.values(next.officers || {})) {
    if (off.armyId && !next.armies.some((a) => a.id === off.armyId)) {
      off.armyId = null;
      if (!off.city) {
        off.city = Object.values(next.cities).find((c) => c.owner === off.faction)?.key || null;
      }
    }
  }

  recordBattleReport(next, {
    kind: spec.kind === "siege" ? "capture" : "field_battle",
    title: `【亲临会战】${spec.title}`,
    location: spec.location,
    locationKey: spec.cityKey,
    winnerFaction: pWon ? player : spec.enemySide.faction,
    attacker: { faction: spec.playerSide.faction, officer: spec.playerSide.officerName, troops: pRem },
    defender: { faction: spec.enemySide.faction, officer: spec.enemySide.officerName, troops: eRem },
    factors: [
      `指挥军令：${(result.usedCommands || []).join("、") || "稳阵推进"}`,
      spec.playerSide.eliteUnit ? `王牌精锐：${ELITE_UNITS_V7[spec.playerSide.eliteUnit]?.name}` : "常规主力",
      `天时：${spec.weather?.name || "晴朗"}`,
    ],
    losses: { winner: pWon ? pLoss : eLoss, loser: pWon ? eLoss : pLoss },
  });

  next.pendingTacticalBattle = null;
  next.events = [...(next.events || []), ...events].slice(-80);
  next.lastTurnEvents = events;
  return next;
}

/**
 * 一键自动速算一场待决的战术会战（给偏好纯宏观推演的玩家零阻碍跳过）
 */
export function autoResolveTacticalSpec(spec) {
  const pElite = spec.playerSide.eliteUnit ? ELITE_UNITS_V7[spec.playerSide.eliteUnit] : null;
  const eElite = spec.enemySide.eliteUnit ? ELITE_UNITS_V7[spec.enemySide.eliteUnit] : null;
  const pPow = spec.playerSide.troops * (0.85 + spec.playerSide.command * 0.004) * (pElite?.atkMult || 1) * (spec.playerReformCombatMult || 1);
  const ePow = spec.enemySide.troops * (0.85 + spec.enemySide.command * 0.004) * (eElite?.defMult || 1) * (spec.kind === "siege" && spec.playerSide.role === "attacker" ? 1.12 : 1);
  const ratio = pPow / Math.max(150, ePow);
  const playerWon = ratio >= 0.96;
  const pLossPct = clamp(playerWon ? 0.24 / Math.max(0.75, ratio) : 0.48, 0.08, 0.72);
  const eLossPct = clamp(playerWon ? 0.56 * Math.min(1.4, ratio) : 0.26 * ratio, 0.1, 0.88);
  return {
    playerWon,
    playerTroopsLeft: Math.max(0, Math.round(spec.playerSide.troops * (1 - pLossPct))),
    enemyTroopsLeft: Math.max(0, Math.round(spec.enemySide.troops * (1 - eLossPct))),
    wallLeft: spec.kind === "siege" ? (playerWon && spec.playerSide.role === "attacker" ? 0 : Math.max(40, Math.round((spec.wall || 200) * 0.6))) : 0,
    usedCommands: ["军团自动督战"],
  };
}

/**
 * 挂载并驱动 60fps 水墨可视化战术会战 Canvas（约 16-22 秒高燃决胜）
 */
export function mountTacticalBattleCanvas(canvas, spec, { sound, onHudUpdate, onFinish } = {}) {
  const ctx = canvas.getContext("2d");
  const W = 720;
  const H = 360;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pElite = spec.playerSide.eliteUnit ? ELITE_UNITS_V7[spec.playerSide.eliteUnit] : null;
  const eElite = spec.enemySide.eliteUnit ? ELITE_UNITS_V7[spec.enemySide.eliteUnit] : null;
  const isSiege = spec.kind === "siege";
  const playerIsAttacker = spec.playerSide.role === "attacker";

  const sim = {
    running: true,
    finished: false,
    speed: 1,
    elapsed: 0,
    orders: 4.5,
    maxOrders: 10,
    pTroops: spec.playerSide.troops,
    pMaxTroops: Math.max(1, spec.playerSide.troops),
    eTroops: spec.enemySide.troops,
    eMaxTroops: Math.max(1, spec.enemySide.troops),
    pMorale: spec.playerSide.morale || 84,
    eMorale: spec.enemySide.morale || 82,
    wall: isSiege ? (spec.wall || 220) : 0,
    wallMax: isSiege ? Math.max(100, spec.wallMax || 480) : 0,
    ironWallUntil: 0,
    ambushSlowUntil: 0,
    enemyFireCooldown: 4.2,
    cooldowns: {},
    usedCommands: [],
    squads: [],
    projectiles: [],
    vfx: [],
    callouts: [],
  };

  // Spawn 5 visual regiments per side (Front, Center, Flanks, Rear Archers/Siege)
  const lanes = [86, 138, 188, 240, 290];
  const pIcon = pElite?.icon || TROOP_TYPES[spec.playerSide.troopType]?.icon || "🛡️";
  const eIcon = eElite?.icon || TROOP_TYPES[spec.enemySide.troopType]?.icon || "🛡️";

  for (let i = 0; i < 5; i += 1) {
    sim.squads.push({
      side: "player",
      lane: i,
      x: 92 + (i === 2 ? 26 : i === 0 || i === 4 ? -10 : 12),
      y: lanes[i],
      vx: 0,
      role: i === 0 || i === 4 ? "flank" : i === 2 ? "center" : "line",
      icon: pIcon,
      color: spec.playerSide.color,
      elite: Boolean(pElite),
      hp: 100,
    });
    sim.squads.push({
      side: "enemy",
      lane: i,
      x: (isSiege && playerIsAttacker ? 565 : 625) - (i === 2 ? 24 : i === 0 || i === 4 ? -8 : 10),
      y: lanes[i],
      vx: 0,
      role: i === 0 || i === 4 ? "flank" : i === 2 ? "center" : "line",
      icon: eIcon,
      color: spec.enemySide.color,
      elite: Boolean(eElite),
      hp: 100,
    });
  }

  function addCallout(text, x, y, color = "#ffd977", big = false) {
    sim.callouts.push({ text, x, y, color, big, age: 0, dur: big ? 1.75 : 1.15 });
  }

  function addBurst(x, y, color, count = 14, radius = 36) {
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const spd = 28 + Math.random() * radius * 1.9;
      sim.vfx.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 2.2 + Math.random() * 3.2, color, age: 0, dur: 0.45 + Math.random() * 0.4 });
    }
  }

  function triggerCommand(cmdId) {
    if (sim.finished) return { ok: false, reason: "会战已结束" };
    const cmd = TACTICAL_COMMANDS_V7[cmdId];
    if (!cmd) return { ok: false, reason: "未知战术指令" };
    const nowMs = sim.elapsed * 1000;
    if ((sim.cooldowns[cmdId] || 0) > nowMs) return { ok: false, reason: "指令冷却中" };
    if (sim.orders < cmd.cost) return { ok: false, reason: "军令点不足" };

    sim.orders -= cmd.cost;
    sim.cooldowns[cmdId] = nowMs + cmd.cooldownMs;
    if (!sim.usedCommands.includes(cmd.name)) sim.usedCommands.push(cmd.name);

    const fireMult = spec.weather?.fireMult ?? 1;
    const pMult = (spec.playerReformCombatMult || 1) * (pElite?.atkMult || 1);

    if (cmdId === "fire_attack") {
      sound?.play?.("fire");
      const dmg = Math.max(65, Math.round(sim.eMaxTroops * 0.14 * fireMult * pMult));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.eMorale = clamp(sim.eMorale - Math.round(14 * fireMult), 0, 100);
      addBurst(440, 185, "#ff7236", 26, 56);
      addBurst(480, 145, "#ffc247", 18, 42);
      addCallout(`🔥 火攻破阵 -${dmg}`, 455, 130, "#ff9248", true);
    } else if (cmdId === "cavalry_flank") {
      sound?.play?.("march");
      const dmg = Math.max(70, Math.round(sim.eMaxTroops * 0.15 * pMult));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.eMorale = clamp(sim.eMorale - 12, 0, 100);
      sim.pMorale = clamp(sim.pMorale + 6, 0, 100);
      addBurst(520, 88, "#f3c75f", 20, 46);
      addBurst(520, 290, "#f3c75f", 20, 46);
      addCallout(`🐎 铁骑绕后突袭 -${dmg}`, 485, 82, "#ffd977", true);
    } else if (cmdId === "ambush_pincer") {
      sound?.play?.("clash");
      const dmg = Math.max(60, Math.round(sim.eMaxTroops * 0.13 * pMult));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.eMorale = clamp(sim.eMorale - 18, 0, 100);
      sim.ambushSlowUntil = sim.elapsed + 4.5;
      addBurst(370, 74, "#6be29b", 18, 40);
      addBurst(370, 304, "#6be29b", 18, 40);
      addCallout(`🌿 两翼伏兵杀出 -${dmg}`, 390, 180, "#84f2ad", true);
    } else if (cmdId === "iron_wall") {
      sound?.play?.("siege");
      if (isSiege && playerIsAttacker && sim.wall > 0) {
        const wDmg = Math.max(55, Math.round(sim.wallMax * 0.28 * (spec.playerReformSiegeMult || 1)));
        sim.wall = Math.max(0, sim.wall - wDmg);
        const gDmg = Math.max(40, Math.round(sim.eMaxTroops * 0.08));
        sim.eTroops = Math.max(0, sim.eTroops - gDmg);
        addBurst(545, 185, "#e8a552", 22, 46);
        addCallout(`🪜 云梯撞城 城防-${wDmg}`, 510, 145, "#ffd480", true);
      } else {
        sim.ironWallUntil = sim.elapsed + 4.2;
        sim.pMorale = clamp(sim.pMorale + 14, 0, 100);
        addBurst(250, 185, "#74c2f7", 20, 42);
        addCallout("🛡️ 铁壁盾阵 · 减伤55%", 265, 140, "#8fd4ff", true);
      }
    } else if (cmdId === "hero_art") {
      sound?.play?.("duel");
      const art = spec.playerSide.art || { icon: "⚔️", name: "三军奋威" };
      const dmg = Math.max(95, Math.round(sim.eMaxTroops * 0.21 * pMult));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.eMorale = clamp(sim.eMorale - 20, 0, 100);
      sim.pMorale = clamp(sim.pMorale + 16, 0, 100);
      if (isSiege && playerIsAttacker && sim.wall > 0) {
        sim.wall = Math.max(0, sim.wall - Math.round(sim.wallMax * 0.2));
      }
      addBurst(390, 185, "#ffe47a", 34, 74);
      addCallout(`${art.icon} ${spec.playerSide.officerName}·${art.name}! -${dmg}`, 360, 165, "#ffe985", true);
    }
    return { ok: true };
  }

  function finishBattle(forceAuto = false) {
    if (sim.finished) return;
    sim.finished = true;
    sim.running = false;
    if (forceAuto) {
      const pRatio = (sim.pTroops / sim.pMaxTroops) * (0.5 + sim.pMorale / 160);
      const eRatio = (sim.eTroops / sim.eMaxTroops) * (0.5 + sim.eMorale / 160);
      if (pRatio >= eRatio) {
        sim.eTroops = Math.max(0, Math.round(sim.eTroops * 0.45));
        sim.eMorale = 0;
        if (isSiege && playerIsAttacker) sim.wall = 0;
      } else {
        sim.pTroops = Math.max(0, Math.round(sim.pTroops * 0.5));
        sim.pMorale = 0;
      }
    }
    const playerWon = sim.eTroops <= 0 || sim.eMorale <= 0 || (sim.pTroops / sim.pMaxTroops >= sim.eTroops / sim.eMaxTroops);
    sound?.play?.(playerWon ? "victory" : "alert");
    onFinish?.({
      playerWon,
      playerTroopsLeft: Math.max(0, Math.round(sim.pTroops)),
      enemyTroopsLeft: Math.max(0, Math.round(sim.eTroops)),
      wallLeft: Math.max(0, Math.round(sim.wall)),
      usedCommands: sim.usedCommands,
    });
  }

  function step(dt) {
    const sdt = dt * sim.speed;
    sim.elapsed += sdt;

    // Order point regeneration
    const regen = (0.78 + (spec.tacticalRegenBonus || 0)) * sdt;
    sim.orders = Math.min(sim.maxOrders, sim.orders + regen);

    // Move regiments toward clash center (x ~ 355, or wall x ~ 525 in siege)
    const clashX = isSiege && playerIsAttacker && sim.wall > 0 ? 495 : 360;
    for (const sq of sim.squads) {
      const targetX = sq.side === "player" ? clashX - 24 : clashX + 24;
      const dx = targetX - sq.x;
      if (Math.abs(dx) > 4) {
        const spd = (sq.side === "enemy" && sim.elapsed < sim.ambushSlowUntil) ? 18 : 42;
        sq.x += Math.sign(dx) * Math.min(Math.abs(dx), spd * sdt);
      }
    }

    // Periodic arrow volleys
    if (Math.random() < sdt * 3.8) {
      const fromP = Math.random() < 0.52;
      sim.projectiles.push({
        x: fromP ? 220 : 500,
        y: 85 + Math.random() * 200,
        tx: fromP ? 460 + Math.random() * 60 : 210 + Math.random() * 60,
        ty: 85 + Math.random() * 200,
        p: 0,
        color: fromP ? "#f7d774" : "#ff866b",
      });
    }
    for (const pr of sim.projectiles) pr.p += sdt * 1.9;
    sim.projectiles = sim.projectiles.filter((pr) => pr.p < 1);

    // Continuous frontline combat attrition once regiments engage (~1.8s in)
    if (sim.elapsed >= 1.5) {
      const pCmd = 0.86 + (spec.playerSide.command || 75) * 0.0045;
      const eCmd = 0.86 + (spec.enemySide.command || 72) * 0.0045;
      const pAtk = (sim.pTroops * 0.048 * pCmd * (pElite?.atkMult || 1) * (spec.playerReformCombatMult || 1)) * (0.65 + sim.pMorale / 180);
      const eAtk = (sim.eTroops * 0.046 * eCmd * (eElite?.atkMult || 1)) * (0.65 + sim.eMorale / 180)
        * (sim.elapsed < sim.ironWallUntil ? 0.45 : 1)
        * (sim.elapsed < sim.ambushSlowUntil ? 0.72 : 1);

      const wallDef = isSiege && playerIsAttacker && sim.wall > 0 ? 0.58 : 1;
      const eDmg = Math.max(8, pAtk * wallDef * sdt);
      const pDmg = Math.max(7, eAtk * (isSiege && !playerIsAttacker && sim.wall > 0 ? 0.65 : 1) * sdt);

      sim.eTroops = Math.max(0, sim.eTroops - eDmg);
      sim.pTroops = Math.max(0, sim.pTroops - pDmg);

      if (isSiege && sim.wall > 0) {
        const wDps = (playerIsAttacker ? pAtk * 0.34 * (spec.playerReformSiegeMult || 1) : eAtk * 0.28);
        sim.wall = Math.max(0, sim.wall - wDps * sdt);
      }

      sim.eMorale = clamp(sim.eMorale - (eDmg / sim.eMaxTroops) * 58, 0, 100);
      sim.pMorale = clamp(sim.pMorale - (pDmg / sim.pMaxTroops) * 52, 0, 100);

      if (Math.random() < sdt * 3.2) {
        addBurst(clashX + (Math.random() - 0.5) * 32, 95 + Math.random() * 180, "#ffd480", 5, 16);
      }
    }

    // Enemy tactical counter-maneuver every ~5.5s
    sim.enemyFireCooldown -= sdt;
    if (sim.enemyFireCooldown <= 0 && sim.eTroops > 80) {
      sim.enemyFireCooldown = 5.4;
      const dmg = Math.round(sim.pMaxTroops * 0.075 * (sim.elapsed < sim.ironWallUntil ? 0.45 : 1));
      sim.pTroops = Math.max(0, sim.pTroops - dmg);
      sim.pMorale = clamp(sim.pMorale - 6, 0, 100);
      addBurst(290, 185, "#e05344", 16, 36);
      addCallout(`⚔️ ${spec.enemySide.officerName}反扑 -${dmg}`, 285, 110, "#ff8b7a", false);
    }

    for (const v of sim.vfx) {
      v.x += v.vx * sdt;
      v.y += v.vy * sdt;
      v.age += sdt;
    }
    sim.vfx = sim.vfx.filter((v) => v.age < v.dur);

    for (const c of sim.callouts) {
      c.y -= 18 * sdt;
      c.age += sdt;
    }
    sim.callouts = sim.callouts.filter((c) => c.age < c.dur);

    // Check victory/defeat or 22s decisive timeout
    if (sim.eTroops <= 25 || sim.eMorale <= 0 || sim.pTroops <= 25 || sim.pMorale <= 0 || sim.elapsed >= 22) {
      finishBattle(false);
    }
  }

  function render() {
    // Ink-wash ancient parchment battlefield ground
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#241f18");
    grad.addColorStop(0.5, "#2f281f");
    grad.addColorStop(1, "#211c16");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle topographical ink contour rings & forest flank zones
    ctx.save();
    ctx.strokeStyle = "rgba(218, 192, 134, 0.08)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i += 1) {
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.5, 95 + i * 54, 48 + i * 28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Top & bottom wooded ambush ridges
    ctx.fillStyle = "rgba(66, 98, 72, 0.24)";
    ctx.beginPath();
    ctx.ellipse(360, 26, 175, 28, 0, 0, Math.PI * 2);
    ctx.ellipse(360, H - 24, 175, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // City battlements wall if Siege battle
    if (isSiege) {
      const wx = playerIsAttacker ? 535 : 185;
      const wallRatio = sim.wall / Math.max(1, sim.wallMax);
      ctx.save();
      ctx.fillStyle = wallRatio > 0 ? "rgba(130, 114, 92, 0.85)" : "rgba(92, 62, 48, 0.42)";
      ctx.fillRect(wx - 12, 42, 24, H - 84);
      ctx.strokeStyle = wallRatio > 0 ? "#d9c298" : "#ff6b4a";
      ctx.lineWidth = 2;
      ctx.strokeRect(wx - 12, 42, 24, H - 84);
      // Battlement notches
      ctx.fillStyle = "#1d1812";
      for (let y = 52; y < H - 56; y += 26) {
        ctx.fillRect(wx - 13, y, 6, 12);
      }
      ctx.font = "700 11px sans-serif";
      ctx.fillStyle = "#f4dfb3";
      ctx.textAlign = "center";
      ctx.fillText(wallRatio > 0 ? `城防 ${Math.round(sim.wall)}` : "城垣已破!", wx, 30);
      ctx.restore();
    }

    // Iron wall aura
    if (sim.elapsed < sim.ironWallUntil) {
      ctx.save();
      ctx.strokeStyle = "rgba(116, 194, 247, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(315, H / 2, 128, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
    }

    // Render animated regiment banners
    const pAliveFrac = sim.pTroops / sim.pMaxTroops;
    const eAliveFrac = sim.eTroops / sim.eMaxTroops;
    for (const sq of sim.squads) {
      const frac = sq.side === "player" ? pAliveFrac : eAliveFrac;
      if (frac <= 0.02) continue;
      const bob = Math.sin(sim.elapsed * 6 + sq.lane * 1.4) * 2.2;
      const sx = sq.x;
      const sy = sq.y + bob;

      ctx.save();
      // Regiment block shadow
      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.beginPath();
      ctx.ellipse(sx, sy + 14, 20, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Regiment shield tile
      ctx.fillStyle = sq.color;
      ctx.strokeStyle = sq.elite ? "#ffe074" : "rgba(255,244,218,0.85)";
      ctx.lineWidth = sq.elite ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.roundRect(sx - 18, sy - 14, 36, 26, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = "14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(sq.icon, sx, sy - 1);

      // Tiny squad strength bar
      ctx.fillStyle = "rgba(12,10,8,0.75)";
      ctx.fillRect(sx - 16, sy + 15, 32, 4);
      ctx.fillStyle = sq.side === "player" ? "#72df9c" : "#f07264";
      ctx.fillRect(sx - 16, sy + 15, Math.max(2, 32 * frac), 4);
      ctx.restore();
    }

    // Arrows / projectiles
    for (const pr of sim.projectiles) {
      const x = pr.x + (pr.tx - pr.x) * pr.p;
      const y = pr.y + (pr.ty - pr.y) * pr.p - Math.sin(pr.p * Math.PI) * 34;
      ctx.save();
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 2);
      ctx.lineTo(x + 6, y + 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sparks / fire / ambush particles
    for (const v of sim.vfx) {
      const alpha = clamp(1 - v.age / v.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = v.color;
      ctx.beginPath();
      ctx.arc(v.x, v.y, v.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dramatic calligraphy callouts
    for (const c of sim.callouts) {
      const alpha = clamp(1 - c.age / c.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = c.big ? "800 18px 'Songti SC', serif" : "700 13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#14100c";
      ctx.fillText(c.text, c.x + 1.5, c.y + 1.5);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  let rafId = 0;
  let lastTs = performance.now();
  const loop = (ts) => {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (sim.running && !sim.finished) {
      step(dt);
    }
    render();
    onHudUpdate?.({
      pTroops: Math.round(sim.pTroops),
      eTroops: Math.round(sim.eTroops),
      pMorale: Math.round(sim.pMorale),
      eMorale: Math.round(sim.eMorale),
      wall: Math.round(sim.wall),
      orders: Number(sim.orders.toFixed(1)),
      maxOrders: sim.maxOrders,
      elapsed: Math.round(sim.elapsed),
      cooldowns: sim.cooldowns,
      nowMs: sim.elapsed * 1000,
      finished: sim.finished,
    });
    if (!sim.finished) {
      rafId = requestAnimationFrame(loop);
    }
  };
  sound?.play?.("horn");
  rafId = requestAnimationFrame(loop);

  return {
    triggerCommand,
    toggleSpeed() {
      sim.speed = sim.speed === 1 ? 2 : 1;
      return sim.speed;
    },
    autoFinish() {
      finishBattle(true);
    },
    destroy() {
      sim.running = false;
      sim.finished = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
  };
}
