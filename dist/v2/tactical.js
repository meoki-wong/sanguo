// 经略三国 8.0 — 兵法战术会战沙盘（战前阵型克制 + 险关/江渡/平野地形宽度 + 敌将蓄力破招反制 + 士气炸营）

import {drill,environment,motion,volleys} from "./formation-motion.js";
import {rampart,unitDetail,siegeEngine} from "./terrain-details.js";
import {
  TROOP_TYPES, cityByKey, cityNameV2, clamp, factionColor, factionNameV2, roadTerrain,
  troopCounterEffect,
} from "./constants.js";
import { officerBattleArt } from "./arts.js";
import { recordBattleReport } from "./chronicle.js";
import { ELITE_UNITS_V7, computeReformBonuses } from "./reforms.js";
import {
  COMBAT_WIDTH_V8, TACTICAL_STANCES_V8, effectiveEngagedTroops, ensureV8State,
  fatigueEffectFor, tacticalStanceBonus, trainingTierFor,
} from "./warfare.js";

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
    name: "伏兵破招",
    icon: "🌿",
    cost: 4,
    cooldownMs: 4400,
    desc: "两翼伏兵杀出夹击！在敌将蓄力预警期间施放可直接【破招打断】并狂挫敌军 -26 士气！",
  },
  iron_wall: {
    id: "iron_wall",
    name: "固阵/云梯",
    icon: "🧱",
    cost: 2,
    cooldownMs: 2800,
    desc: "攻城时架云梯猛轰城防；野战/防御时结铁壁盾阵 4 秒减伤 60%，完美化解敌将大招！",
  },
  hero_art: {
    id: "hero_art",
    name: "名将绝技",
    icon: "⚔️",
    cost: 5,
    cooldownMs: 6200,
    desc: "主将亲率亲卫突阵发动专属战法，亦可强行打断敌将蓄力并逆转士气乾坤！",
  },
};

function chooseEnemyStance(troopType, role, command = 72) {
  if (role === "defender") return command >= 82 ? "fangyuan" : "heyi";
  if (troopType === "cavalry" || troopType === "siege") return "fengshi";
  if (troopType === "archer" || troopType === "navy") return "heyi";
  return command >= 80 ? "fengshi" : "fangyuan";
}

/**
 * 根据当前攻城或野战交锋，构造可交互战术会战上下文（含地形、训练度、疲惫度、阵型）
 */
export function buildTacticalBattleSpec(world, state, { kind = "field", playerArmyId = null, enemyArmyId = null, cityKey = null }) {
  ensureV8State(state);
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
    const attTr = Math.round(attArmies.reduce((s, a) => s + (a.training ?? 52) * a.troops, 0) / Math.max(1, attTroops));
    const attFat = Math.round(attArmies.reduce((s, a) => s + (a.fatigue ?? 0) * a.troops, 0) / Math.max(1, attTroops));
    const attOff = leadAtt.officer ? state.officers[leadAtt.officer] : null;
    const defOff = city.commander ? state.officers[city.commander] : null;
    const attArt = officerBattleArt(attOff);
    const defArt = officerBattleArt(defOff);
    const terrain = roadTerrain(leadAtt.from, cityKey);

    const attSide = {
      role: "attacker",
      faction: leadAtt.faction,
      factionName: factionNameV2(world, state, leadAtt.faction),
      color: factionColor(leadAtt.faction),
      officerKey: attOff?.key || null,
      officerName: attOff?.name || "中军主将",
      command: attOff?.command ?? 75,
      might: attOff?.might ?? 75,
      troops: attTroops,
      troopType: leadAtt.troopType || "infantry",
      eliteUnit: leadAtt.eliteUnit || null,
      training: attTr,
      fatigue: attFat,
      morale: leadAtt.morale ?? 82,
      art: attArt,
      armyIds: attArmies.map((a) => a.id),
      stance: chooseEnemyStance(leadAtt.troopType, "attacker", attOff?.command ?? 75),
    };
    const defSide = {
      role: "defender",
      faction: city.owner,
      factionName: factionNameV2(world, state, city.owner),
      color: factionColor(city.owner),
      officerKey: defOff?.key || null,
      officerName: defOff?.name || "守城大将",
      command: defOff?.command ?? 72,
      might: defOff?.might ?? 72,
      troops: city.troops,
      troopType: city.troopType || "infantry",
      eliteUnit: city.eliteUnit || null,
      training: city.training ?? 52,
      fatigue: 0,
      morale: city.morale ?? 80,
      art: defArt,
      armyIds: [],
      stance: chooseEnemyStance(city.troopType, "defender", defOff?.command ?? 72),
    };

    const playerSide = isPlayerAttacker ? attSide : defSide;
    const enemySide = isPlayerAttacker ? defSide : attSide;

    return {
      id: `tb-siege-${cityKey}-${state.turn}`,
      kind: "siege",
      terrain,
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
  const terrain = roadTerrain(pArmy.from, pArmy.to);
  const loc = `${cityNameV2(world, pArmy.from)}—${cityNameV2(world, pArmy.to)}`;
  return {
    id: `tb-field-${pArmy.id}-${eArmy.id}-${state.turn}`,
    kind: "field",
    terrain,
    title: `${loc} · ${COMBAT_WIDTH_V8[terrain]?.name || "野外"}大会战`,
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
      training: pArmy.training ?? 52,
      fatigue: pArmy.fatigue ?? 0,
      morale: pArmy.morale ?? 82,
      art: officerBattleArt(pOff),
      armyIds: [pArmy.id],
      stance: "heyi",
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
      training: eArmy.training ?? 52,
      fatigue: eArmy.fatigue ?? 0,
      morale: eArmy.morale ?? 80,
      art: officerBattleArt(eOff),
      armyIds: [eArmy.id],
      stance: chooseEnemyStance(eArmy.troopType, "defender", eOff?.command ?? 72),
    },
  };
}

/**
 * 把可视化战术会战结果精确写回大战略战局状态
 */
export function applyTacticalBattleOutcome(world, state, spec, result) {
  const next = ensureV8State(structuredClone(state));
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
    city.morale = clamp(isPlayerAtt ? (pWon ? 20 : 78) : (pWon ? 85 : 20), 10, 100);
    if (!isPlayerAtt && pWon) city.training = clamp((city.training ?? 52) + 8, 0, 100);

    for (const a of attArmies) {
      const share = a.troops / totalInitAtt;
      a.troops = Math.round(attRemTotal * share);
      a.morale = clamp((isPlayerAtt ? pWon : !pWon) ? 88 : 26, 12, 100);
      if (isPlayerAtt && pWon) a.training = clamp((a.training ?? 52) + 8, 0, 100);
    }

    const attWon = isPlayerAtt ? pWon : !pWon;
    if (attWon && attRemTotal > 0) {
      const winnerFk = isPlayerAtt ? player : spec.enemySide.faction;
      const prevOwner = city.owner;
      city.owner = winnerFk;
      city.wall = Math.max(160, Math.round(city.wallMax * 0.45));
      city.foodReserve = 72;
      city.publicOrder = 65;
      city.governor = null;
      city.commander = null;
      let merged = 0;
      let trWeighted = 0;
      for (const a of attArmies) {
        merged += a.troops;
        trWeighted += a.troops * (a.training ?? 58);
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
      city.troops = next.council?.realm?merged:Math.max(380,merged);
      city.training = clamp(Math.round(trWeighted / Math.max(1, merged)), 35, 100);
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
    const pArmy = next.armies.find((a) => a.id === spec.playerSide.armyIds?.[0]);
    const eArmy = next.armies.find((a) => a.id === spec.enemySide.armyIds?.[0]);
    if (pArmy) {
      pArmy.troops = pRem;
      pArmy.engagedWith = null;
      pArmy.engageRounds = 0;
      pArmy.morale = clamp(pWon ? 88 : 24, 12, 100);
      pArmy.training = clamp((pArmy.training ?? 52) + (pWon ? 8 : 3), 0, 100);
      pArmy.fatigue = clamp((pArmy.fatigue ?? 0) + 12, 0, 100);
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
      eArmy.morale = clamp(!pWon ? 88 : 22, 12, 100);
      eArmy.fatigue = clamp((eArmy.fatigue ?? 0) + 18, 0, 100);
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
      text: `⚔️ 亲临会战${pWon ? "大捷" : "惜败"}！${spec.title}${result.counterCount ? `（破招反制 ${result.counterCount} 次）` : ""}：毙敌 ${eLoss.toLocaleString()}、自损 ${pLoss.toLocaleString()}。`,
    });
  }

  if (pWon) {
    next.doctrinePoints = clamp((next.doctrinePoints || 0) + 10, 0, 100);
    next.reformPoints[player] = clamp((next.reformPoints[player] || 0) + 6, 0, 999);
  }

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
    terrain: spec.terrain,
    ...(events.find(({ kind }) => kind === "capture") ? { occupied: events.find(({ kind }) => kind === "capture").faction } : {}),
    attacker: { faction: spec.playerSide.faction, officer: spec.playerSide.officerName,
      troopType: spec.playerSide.troopType, troops: spec.playerSide.troops },
    defender: { faction: spec.enemySide.faction, officer: spec.enemySide.officerName,
      troopType: spec.enemySide.troopType, troops: spec.enemySide.troops },
    factors: [
      `战场地形：${COMBAT_WIDTH_V8[spec.terrain]?.name || "平野"}`,
      result.stanceLabel || "正阵交锋",
      result.counterCount ? `⚡ 破招反制敌将大招 ${result.counterCount} 次` : null,
      result.moraleRout ? "💥 击溃敌军士气引发全线炸营" : null,
      (result.moments||[]).map(e=>Math.round(e.tick/30)+"秒 "+e.text).join(" · ")||null,
      `指挥军令 ${(result.usedCommands || []).join("、") || "稳阵推进"}`,
      spec.playerSide.eliteUnit ? `王牌精锐：${ELITE_UNITS_V7[spec.playerSide.eliteUnit]?.name}` : null,
    ].filter(Boolean),
    losses: { winner: pWon ? pLoss : eLoss, loser: pWon ? eLoss : pLoss },
  });

  next.pendingTacticalBattle = null;
  next.events = [...(next.events || []), ...events].slice(-80);
  next.lastTurnEvents = events;
  return next;
}

/**
 * 一键自动速算一场待决的战术会战（综合战场宽度、精锐训练、疲惫、兵种克制与阵型克制）
 */
export function autoResolveTacticalSpec(spec, replay = [], playerStance = spec.playerSide.stance || "heyi") {
  // Run the very same fixed-step fight used by the canvas in the worker.
  if(!Array.isArray(replay)){ playerStance=replay?.playerStance||playerStance; replay=[]; }
  let result;
  mountTacticalBattleCanvas(null, spec, {playerStance, replay, onFinish:value=>{ result=value; }});
  return result;
}

/**
 * 挂载并驱动 60fps 8.0 升级版水墨战术会战 Canvas（地形宽度 + 战前阵型克制 + 敌将读条预警与破招反制 + 士气炸营）
 */
function burningLine(ctx,squads,clock){
  ctx.save();
  for(let i=0;i<25;i++){
    const unit=squads[1+2*(i%5)],age=(clock*.92+i*.43)%1;
    const x=unit.x+Math.sin(i*71)*24+age*age*42,y=unit.y-9-age*61;
    ctx.fillStyle="rgba(37,30,22,"+Math.max(0,.44*(1-age)*(1-clock/3.4))+")";
    ctx.beginPath();ctx.arc(x,y,4+age*16,0,Math.PI*2);ctx.fill();
    ctx.globalCompositeOperation="lighter";
    const height=(12+Math.sin(12*clock+i)*7)*(1-clock/3.4);
    ctx.fillStyle="#ed741c9f";ctx.beginPath();ctx.moveTo(x-3,unit.y);ctx.lineTo(x+6,unit.y-height);ctx.lineTo(x+2,unit.y);ctx.fill();
    ctx.globalCompositeOperation="source-over";
  }
  ctx.restore();
}

export function mountTacticalBattleCanvas(canvas, spec, { sound, playerStance = "heyi", onHudUpdate, onFinish, replay=null } = {}) {
  const ctx = canvas?.getContext("2d");
  const W = 720, H = 360;
  const terrain = spec.terrain || "plain";
  const art = name => {
    if (!ctx) return null;
    const image = new Image();
    image.src = new URL("../assets/"+name,import.meta.url);
    return image;
  };
  if (ctx) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W*dpr; canvas.height = H*dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  const landscape=art("century-battlefield.webp");
  const gate=spec.kind==="siege"?art("gatehouse.webp"):null;
  const field=terrain==="plain"?art("autumn-field.webp"):null;
  const crossing=terrain==="river"&&spec.kind!=="siege"?art("river-front.webp"):null;
  const fleet=crossing?art("warships.webp"):null;
  const hosts=art("ranks.webp");
  const engines=art("engines.webp");
  const formations=art("battle-formations.webp");
  const formationFrames = {
    infantry: [29, 126, 567, 428],
    cavalry: [647, 28, 561, 555],
    navy: [7, 654, 610, 503],
  };
  const pElite = spec.playerSide.eliteUnit ? ELITE_UNITS_V7[spec.playerSide.eliteUnit] : null;
  const eElite = spec.enemySide.eliteUnit ? ELITE_UNITS_V7[spec.enemySide.eliteUnit] : null;
  const pTr = trainingTierFor(spec.playerSide.training ?? 52);
  const eTr = trainingTierFor(spec.enemySide.training ?? 52);
  const pFat = fatigueEffectFor(spec.playerSide.fatigue ?? 0);
  const eFat = fatigueEffectFor(spec.enemySide.fatigue ?? 0);
  const cPE = troopCounterEffect(spec.playerSide.troopType, spec.enemySide.troopType, terrain, spec.weather);
  const cEP = troopCounterEffect(spec.enemySide.troopType, spec.playerSide.troopType, terrain, spec.weather);
  const stBonus = tacticalStanceBonus(playerStance, spec.enemySide.stance || "heyi");
  const isSiege = spec.kind === "siege";
  const playerIsAttacker = spec.playerSide.role === "attacker";

  const sim = {
    running: true,
    finished: false,
    speed: 1,
    elapsed: 0,
    orders: 5.0,
    maxOrders: 10,
    pTroops: spec.playerSide.troops,
    pMaxTroops: Math.max(1, spec.playerSide.troops),
    eTroops: spec.enemySide.troops,
    eMaxTroops: Math.max(1, spec.enemySide.troops),
    pMorale: spec.playerSide.morale || 84,
    eMorale: spec.enemySide.morale || 82,
    wall: isSiege ? (spec.wall ?? 220) : 0,
    wallMax: isSiege ? Math.max(100, spec.wallMax || 480) : 0,
    ironWallUntil: 0,
    ambushSlowUntil: 0,
    nextTelegraphAt: 3.4,
    telegraph: null, // { name, icon, startsAt, firesAt, dur }
    counterCount: 0,
    moraleRout: false,
    cooldowns: {},
    usedCommands: [],
    squads: [],
    projectiles: [],
    vfx: [],
    callouts: [],
  };

  // Visual formation positioning based on chosen stance (锋矢 / 鹤翼 / 方圆)
  const lanes = terrain === "pass" ? [118, 152, 184, 216, 248] :
    !isSiege&&terrain==="river"?[113,162,209,257,309]:[86,138,188,240,290];
  const pIcon = pElite?.icon || TROOP_TYPES[spec.playerSide.troopType]?.icon || "🛡️";
  const eIcon = eElite?.icon || TROOP_TYPES[spec.enemySide.troopType]?.icon || "🛡️";

  for (let i = 0; i < 5; i += 1) {
    const pOffX = playerStance === "fengshi"
      ? (i === 2 ? 56 : i === 1 || i === 3 ? 22 : -14)
      : playerStance === "heyi"
        ? (i === 0 || i === 4 ? 46 : i === 2 ? -6 : 16)
        : (i === 2 ? 12 : 18);
    sim.squads.push({
      side: "player",
      lane: i,
      x: 96 + pOffX,
      y: lanes[i],
      icon: pIcon,
      color: spec.playerSide.color,
      type: spec.playerSide.troopType,
      elite: Boolean(pElite),
    });
    sim.squads.push({
      side: "enemy",
      lane: i,
      x: (isSiege && playerIsAttacker ? 565 : 622) - (i === 2 ? 24 : i === 0 || i === 4 ? -8 : 10),
      y: lanes[i],
      icon: eIcon,
      color: spec.enemySide.color,
      type: spec.enemySide.troopType,
      elite: Boolean(eElite),
    });
  }

  function addCallout(text, x, y, color = "#ffd977", big = false) {
    if(!ctx)return;
    sim.callouts.push({ text:text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu,"").trim(), x, y, color, big, age: 0, dur: big ? 1.85 : 1.2 });
  }

  // Keep replay particles independent of frame rate and the campaign's random stream.
  let fx=0x479632;
  const visualRandom=()=>((fx=(Math.imul(1664525,fx)+1013904223)>>>0)/4294967296);
  function addBurst(x, y, color, count = 14, radius = 36) {
    if(!ctx)return;
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + visualRandom() * 0.35;
      const spd = 28 + visualRandom() * radius * 1.9;
      sim.vfx.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 2.2 + visualRandom() * 3.2, color, age: 0, dur: 0.45 + visualRandom() * 0.4 });
    }
  }

  // Opening stance callout
  addCallout(`${TACTICAL_STANCES_V8[playerStance]?.icon || ""} ${stBonus.label}！`, 360, 72, stBonus.relation === "counter" ? "#84f2ad" : "#ffd977", true);

  let tick=0,replayAt=0;
  const timeline=[],moments=[];
  const note=text=>moments.push({tick,text});
  const plan=spec.battlePlan;
  const reserve=plan==="reserve"?Math.floor(sim.pMaxTroops*.2):0;
  let committed=!reserve,withdrawn=false,breached=sim.wall<=0,contact=false;
  if(reserve)note("留后军 "+reserve+" 人");
  function triggerCommand(cmdId,playback=false) {
    if(replay&&!playback)return {ok:false,reason:"当前为复盘"};
    if (sim.finished) return { ok: false, reason: "会战已结束" };
    const cmd = TACTICAL_COMMANDS_V7[cmdId];
    if (!cmd) return { ok: false, reason: "未知战术指令" };
    const nowMs = sim.elapsed * 1000;
    if ((sim.cooldowns[cmdId] || 0) > nowMs) return { ok: false, reason: "指令冷却中" };
    if (sim.orders < cmd.cost) return { ok: false, reason: "军令点不足" };

    timeline.push({tick,id:cmdId});
    note(cmd.name);
    sim.orders -= cmd.cost;
    if(cmdId==="cavalry_flank")sim.flankAt=sim.elapsed;
    if(cmdId==="fire_attack")sim.fireAt=sim.elapsed;
    sim.cooldowns[cmdId] = nowMs + cmd.cooldownMs;
    if (!sim.usedCommands.includes(cmd.name)) sim.usedCommands.push(cmd.name);

    const fireMult = spec.weather?.fireMult ?? 1;
    const pMult = (spec.playerReformCombatMult || 1) * (pElite?.atkMult || 1) * pTr.mult * stBonus.atkMult;
    const enemyTelegraphing = Boolean(sim.telegraph);

    if (cmdId === "fire_attack") {
      sound?.play?.("fire");
      const dmg = Math.max(65, Math.round(sim.eMaxTroops * 0.13 * fireMult * Math.min(1.5, pMult)));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.eMorale = clamp(sim.eMorale - Math.round(16 * fireMult * stBonus.moraleDmgMult / eTr.moraleResist), 0, 100);
      addBurst(440, 185, "#ff7236", 26, 56);
      addBurst(480, 145, "#ffc247", 18, 42);
      addCallout(`🔥 火攻破阵 -${dmg}`, 455, 130, "#ff9248", true);
    } else if (cmdId === "cavalry_flank") {
      sound?.play?.("march");
      const dmg = Math.max(70, Math.round(sim.eMaxTroops * 0.14 * Math.min(1.5, pMult)));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.eMorale = clamp(sim.eMorale - Math.round(15 * stBonus.moraleDmgMult / eTr.moraleResist), 0, 100);
      sim.pMorale = clamp(sim.pMorale + 6, 0, 100);
      addBurst(520, 88, "#f3c75f", 20, 46);
      addBurst(520, 290, "#f3c75f", 20, 46);
      addCallout(`🐎 铁骑绕后突袭 -${dmg}`, 485, 82, "#ffd977", true);
    } else if (cmdId === "ambush_pincer") {
      sound?.play?.("clash");
      const dmg = Math.max(65, Math.round(sim.eMaxTroops * (enemyTelegraphing ? 0.18 : 0.12) * Math.min(1.5, pMult)));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.ambushSlowUntil = sim.elapsed + 4.5;
      if (enemyTelegraphing) {
        const broken = sim.telegraph.name;
        sim.telegraph = null;
        sim.counterCount += 1;
        sim.eMorale = clamp(sim.eMorale - 28, 0, 100);
        sim.pMorale = clamp(sim.pMorale + 10, 0, 100);
        addBurst(420, 185, "#6be29b", 32, 68);
        addCallout(`⚡ 伏兵破招！打断「${broken}」士气-28！`, 360, 145, "#84f2ad", true);
      } else {
        sim.eMorale = clamp(sim.eMorale - Math.round(18 / eTr.moraleResist), 0, 100);
        addBurst(370, 74, "#6be29b", 18, 40);
        addBurst(370, 304, "#6be29b", 18, 40);
        addCallout(`🌿 两翼伏兵杀出 -${dmg}`, 390, 180, "#84f2ad", true);
      }
    } else if (cmdId === "iron_wall") {
      sound?.play?.("siege");
      if (isSiege && playerIsAttacker && sim.wall > 0 && !enemyTelegraphing) {
        const wDmg = Math.max(55, Math.round(sim.wallMax * 0.28 * (spec.playerReformSiegeMult || 1)));
        sim.wall = Math.max(0, sim.wall - wDmg);
        const gDmg = Math.max(40, Math.round(sim.eMaxTroops * 0.08));
        sim.eTroops = Math.max(0, sim.eTroops - gDmg);
        addBurst(545, 185, "#e8a552", 22, 46);
        addCallout(`🪜 云梯撞城 城防-${wDmg}`, 510, 145, "#ffd480", true);
      } else {
        sim.ironWallUntil = sim.elapsed + 4.2;
        sim.pMorale = clamp(sim.pMorale + 14, 0, 100);
        addBurst(250, 185, "#74c2f7", 22, 46);
        addCallout(enemyTelegraphing ? "🛡️ 铁壁就位 · 准备硬扛敌招！" : "🛡️ 铁壁盾阵 · 减伤60%", 265, 140, "#8fd4ff", true);
      }
    } else if (cmdId === "hero_art") {
      sound?.play?.("duel");
      const art = spec.playerSide.art || { icon: "⚔️", name: "三军奋威" };
      const dmg = Math.max(95, Math.round(sim.eMaxTroops * 0.2 * Math.min(1.6, pMult)));
      sim.eTroops = Math.max(0, sim.eTroops - dmg);
      sim.pMorale = clamp(sim.pMorale + 16, 0, 100);
      if (enemyTelegraphing) {
        sim.telegraph = null;
        sim.counterCount += 1;
        sim.eMorale = clamp(sim.eMorale - 30, 0, 100);
        addCallout(`⚡ ${spec.playerSide.officerName}破招绝技！-${dmg}`, 360, 155, "#ffe985", true);
      } else {
        sim.eMorale = clamp(sim.eMorale - Math.round(22 / eTr.moraleResist), 0, 100);
        addCallout(`${art.icon} ${spec.playerSide.officerName}·${art.name}! -${dmg}`, 360, 165, "#ffe985", true);
      }
      if (isSiege && playerIsAttacker && sim.wall > 0) {
        sim.wall = Math.max(0, sim.wall - Math.round(sim.wallMax * 0.2));
      }
      addBurst(390, 185, "#ffe47a", 34, 74);
    }
    return { ok: true };
  }

  function finishBattle() {
    if(sim.finished)return;
    sim.finished=true;
    sim.running=false;
    sim.telegraph=null;
    const playerWon = !withdrawn&&(sim.eTroops <= 25 || sim.eMorale <= 14 || (sim.pTroops / sim.pMaxTroops >= sim.eTroops / sim.eMaxTroops && sim.pMorale > 14));
    note(withdrawn?"按令撤军":sim.eMorale<=14?"敌军溃散":sim.pMorale<=14?"我军溃散":"会战结束");
    if (playerWon && sim.eMorale <= 14 && sim.eTroops > 100) {
      sim.moraleRout = true;
      sim.eTroops = Math.max(0, Math.round(sim.eTroops * 0.72));
    }
    sound?.play?.(playerWon ? "victory" : "alert");
    onFinish?.({
      playerWon,
      playerTroopsLeft: Math.max(0, Math.round(sim.pTroops)),
      enemyTroopsLeft: Math.max(0, Math.round(sim.eTroops)),
      wallLeft: Math.max(0, Math.round(sim.wall)),
      playerMorale: Math.max(0,Math.round(sim.pMorale)),enemyMorale:Math.max(0,Math.round(sim.eMorale)),
      usedCommands: sim.usedCommands,
      timeline:timeline.map(x=>({...x})),ticks:tick,moments,withdrawn,
      stanceLabel: stBonus.label,
      counterCount: sim.counterCount,
      moraleRout: sim.moraleRout,
    });
  }

  function step() {
    const sdt=1/30;
    while(replay&&replayAt<replay.length&&replay[replayAt].tick===tick)triggerCommand(replay[replayAt++].id,true);
    tick++;
    sim.elapsed += sdt;

    if(!committed&&(sim.pTroops<=.75*sim.pMaxTroops||sim.pMorale<46||sim.elapsed>=9)){
      committed=true;
      sim.pMorale=Math.min(100,sim.pMorale+9);
      note("后军投入");
      addCallout("后军投入 · 士气回升",240,115,"#f3cd88",true);
      addBurst(135,202,"#ccb88d",15,30);
    }
    const regen = (0.82 + (spec.tacticalRegenBonus || 0)) * sdt;
    sim.orders = Math.min(sim.maxOrders, sim.orders + regen);

    const clashX = isSiege&&sim.wall>0?(playerIsAttacker?522:198):360;
    const pinch=sim.elapsed-sim.flankAt;
    for (const sq of sim.squads) {
      const rear=sq.lane===0||sq.lane===4;
      const flank=rear&&sq.side==="player"&&pinch>=0&&pinch<3.5;
      const stagger=(sq.lane===2?0:rear?22:9)+(sq.type==="archer"?27:0);
      const targetX = flank?clashX+76:clashX+(sq.side==="player"?-1:1)*(28+stagger);
      sq.y=lanes[sq.lane]+(flank?(sq.lane===0?-1:1)*16*Math.sin(pinch*Math.PI/3.5):0);
      const dx = targetX - sq.x;
      sq.moving=Math.abs(dx)>4;
      if (sq.moving) {
        const spd = flank?148:(sq.side === "enemy" && sim.elapsed < sim.ambushSlowUntil) ? 18 : sq.type==="cavalry"?84:58;
        sq.x += Math.sign(dx) * Math.min(Math.abs(dx), spd * sdt);
      }
    }

    if(ctx)volleys(sim,tick,isSiege,playerIsAttacker,terrain);
    for (const pr of sim.projectiles) pr.p += sdt * 1.9;
    sim.projectiles = sim.projectiles.filter((pr) => pr.p < 1);

    // Frontline combat using v8.0 effective terrain width + training + fatigue + counters + stance!
    if (sim.elapsed >= 1.5 && (sim.squads[5].x-sim.squads[4].x<=118||sim.elapsed>=6)) {
      if(!contact){contact=true;note("两军接战");}
      const pEff = effectiveEngagedTroops(committed?sim.pTroops:Math.max(0,sim.pTroops-reserve), terrain, spec.playerSide.troopType, !playerIsAttacker).effective;
      const eEff = effectiveEngagedTroops(sim.eTroops, terrain, spec.enemySide.troopType, playerIsAttacker).effective;
      const pCmd = 0.78 + (spec.playerSide.command || 75) * 0.008;
      const eCmd = 0.78 + (spec.enemySide.command || 72) * 0.008;

      const pAtk = (pEff * 0.048 * pCmd * pTr.mult * pFat.mult * cPE.mult * stBonus.atkMult * (pElite?.atkMult || 1) * (spec.playerReformCombatMult || 1))
        * (0.65 + sim.pMorale / 180);
      const eAtk = (eEff * 0.045 * eCmd * eTr.mult * eFat.mult * cEP.mult * (eElite?.atkMult || 1))
        * (0.65 + sim.eMorale / 180)
        / stBonus.defMult
        * (sim.elapsed < sim.ironWallUntil ? 0.4 : 1)
        * (sim.elapsed < sim.ambushSlowUntil ? 0.72 : 1);

      const wallDef = isSiege && playerIsAttacker && sim.wall > 0 ? 0.6 : 1;
      const eDmg = Math.max(8, pAtk * wallDef * sdt);
      const pDmg = Math.max(6, eAtk * (isSiege && !playerIsAttacker && sim.wall > 0 ? 0.65 : 1) * sdt);

      sim.eTroops = Math.max(0, sim.eTroops - eDmg);
      sim.pTroops = Math.max(0, sim.pTroops - pDmg);

      if (isSiege && sim.wall > 0) {
        const wDps = (playerIsAttacker ? pAtk * 0.36 * (spec.playerReformSiegeMult || 1) : eAtk * 0.28);
        sim.wall = Math.max(0, sim.wall - wDps * sdt);
      }

      sim.eMorale = clamp(sim.eMorale - ((eDmg / sim.eMaxTroops) * 64 * stBonus.moraleDmgMult * eFat.moralePenalty) / eTr.moraleResist, 0, 100);
      sim.pMorale = clamp(sim.pMorale - ((pDmg / sim.pMaxTroops) * 52 * pFat.moralePenalty) / pTr.moraleResist, 0, 100);

      if (ctx && visualRandom() < sdt * 3.2) {
        addBurst(clashX + (visualRandom() - 0.5) * 32, lanes[0] + visualRandom() * (lanes[4] - lanes[0]), "#ffd480", 5, 16);
      }
    }

    // Enemy telegraphed special move (2.8s warning window for counter-play!)
    if (!sim.telegraph && sim.elapsed >= sim.nextTelegraphAt && sim.eTroops > 100) {
      const eArt = spec.enemySide.art || { icon: "🔥", name: "猛烈突阵" };
      sim.telegraph = {
        name: eArt.name,
        icon: eArt.icon,
        startsAt: sim.elapsed,
        dur: 2.8,
        firesAt: sim.elapsed + 2.8,
      };
      sim.nextTelegraphAt = sim.elapsed + 6.4;
      sound?.play?.("alert");
    } else if (sim.telegraph && sim.elapsed >= sim.telegraph.firesAt) {
      const fired = sim.telegraph;
      sim.telegraph = null;
      const blocked = sim.elapsed < sim.ironWallUntil;
      const dmg = Math.round(sim.pMaxTroops * (blocked ? 0.04 : 0.12));
      sim.pTroops = Math.max(0, sim.pTroops - dmg);
      sim.pMorale = clamp(sim.pMorale - (blocked ? 2 : 14), 0, 100);
      if (blocked) {
        sim.counterCount += 1;
        note("挡住"+fired.name);
        sim.eMorale = clamp(sim.eMorale - 10, 0, 100);
        addBurst(290, 185, "#74c2f7", 24, 48);
        addCallout(`🛡️ 铁壁完美化解「${fired.name}」!`, 310, 118, "#8fd4ff", true);
      } else {
        addBurst(290, 185, "#e05344", 24, 48);
        addCallout(`${fired.icon} 敌将「${fired.name}」命中 -${dmg}`, 285, 110, "#ff8b7a", true);
      }
    }

    for (const v of sim.vfx) {
      v.x += v.vx * sdt;
      v.y += v.vy * sdt;
      v.age += sdt;
    }
    sim.vfx = sim.vfx.filter((v) => v.age < v.dur);

    for (const c of sim.callouts) {
      c.y -= 16 * sdt;
      c.age += sdt;
    }
    sim.callouts = sim.callouts.filter((c) => c.age < c.dur);

    if(!breached&&sim.wall<=0){breached=true;note("城门失守");}
    if(plan==="preserve"&&sim.pTroops<=sim.pMaxTroops*.60&&sim.eTroops>25&&sim.eMorale>14){
      withdrawn=true;finishBattle();return;
    }
    // Morale rout ends battle decisively even with remaining troops!
    if (sim.eTroops <= 25 || sim.eMorale <= 14 || sim.pTroops <= 25 || sim.pMorale <= 14 || sim.elapsed >= 22) {
      finishBattle();
    }
  }

  function render() {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (terrain === "river") {
      grad.addColorStop(0, "#1d2626");
      grad.addColorStop(0.5, "#1f343a");
      grad.addColorStop(1, "#1c2524");
    } else if (terrain === "pass") {
      grad.addColorStop(0, "#231d17");
      grad.addColorStop(0.5, "#2c241b");
      grad.addColorStop(1, "#1f1914");
    } else {
      grad.addColorStop(0, "#241f18");
      grad.addColorStop(0.5, "#2f281f");
      grad.addColorStop(1, "#211c16");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    const fortress=isSiege&&gate.naturalWidth>0;
    const scenic = fortress||crossing?.naturalWidth||field?.naturalWidth||landscape.naturalWidth>0;
    if (scenic) {
      const [col, row] = isSiege ? [0, 0] : terrain === "river" ? [1, 0] : terrain === "pass" ? [0, 1] : [1, 1];
      const cellW = landscape.naturalWidth / 2;
      const cellH = landscape.naturalHeight / 2;
      const visibleH = Math.min(cellH - 2, cellW * H / W);
      if(fortress){
        ctx.save();
        if(playerIsAttacker){ctx.translate(W,0);ctx.scale(-1,1);}
        ctx.drawImage(gate,0,0,W,H);
        if(sim.wall<=0){
          ctx.fillStyle="#1b120cea";ctx.beginPath();
          ctx.moveTo(175,226);ctx.lineTo(175,185);ctx.lineTo(196,162);ctx.lineTo(196,205);ctx.fill();
        }
        for(let i=0;i<20;i++){
          const life=(i*.37+sim.elapsed*.23)%1;
          const f=1-sim.wall/Math.max(1,sim.wallMax);
          ctx.fillStyle="rgba(55,43,37,"+(f*.22*(1-life))+")";
          ctx.beginPath();ctx.arc(179+Math.sin(i*7)*10+life*47,185-life*100,6+life*21,0,Math.PI*2);ctx.fill();
        }
        ctx.restore();
      }else if(crossing?.naturalWidth)ctx.drawImage(crossing,0,0,W,H);
      else if (!isSiege && terrain === "plain" && field.naturalWidth) ctx.drawImage(field,0,0,W,H);
      else if(landscape.naturalWidth)ctx.drawImage(landscape, col * cellW + 1, row * cellH + (cellH - visibleH) * .65, cellW - 2, visibleH, 0, 0, W, H);
      const light = ctx.createLinearGradient(0, 0, 0, H);
      light.addColorStop(0, "#1a211b69");
      light.addColorStop(.55, "#171e171a");
      light.addColorStop(1, "#191b15b5");
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, W, H);
      canvas.dataset.art = isSiege ? "siege" : terrain;
    }

    // Terrain-specific tactical geography
    ctx.save();
    if(scenic)environment(ctx,isSiege?"siege":terrain,spec.weather?.key,sim.elapsed);
    else if (terrain === "pass") {
      // Narrow mountain pass canyon cliffs (visually enforcing combat width!)
      ctx.fillStyle = "rgba(18, 13, 10, 0.86)";
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, 82);
      ctx.quadraticCurveTo(W * 0.5, 112, 0, 82); ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, H); ctx.lineTo(W, H); ctx.lineTo(W, H - 82);
      ctx.quadraticCurveTo(W * 0.5, H - 112, 0, H - 82); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(218, 178, 106, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 82); ctx.quadraticCurveTo(W * 0.5, 112, W, 82);
      ctx.moveTo(0, H - 82); ctx.quadraticCurveTo(W * 0.5, H - 112, W, H - 82);
      ctx.stroke();
    } else if (terrain === "river") {
      // Flowing river crossing band down the center
      ctx.fillStyle = "rgba(56, 128, 154, 0.34)";
      ctx.fillRect(W * 0.42, 0, W * 0.16, H);
      ctx.strokeStyle = "rgba(140, 212, 232, 0.32)";
      ctx.lineWidth = 1.2;
      for (let ry = 20; ry < H; ry += 32) {
        const shift = (sim.elapsed * 22 + ry) % 24;
        ctx.beginPath();
        ctx.moveTo(W * 0.44, ry + shift * 0.4);
        ctx.lineTo(W * 0.56, ry + shift * 0.4);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = "rgba(218, 192, 134, 0.08)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.ellipse(W * 0.5, H * 0.5, 95 + i * 54, 48 + i * 28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(66, 98, 72, 0.24)";
      ctx.beginPath();
      ctx.ellipse(360, 26, 175, 28, 0, 0, Math.PI * 2);
      ctx.ellipse(360, H - 24, 175, 28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (isSiege) {
      const wx = playerIsAttacker ? 535 : 185;
      const wallRatio = sim.wall / Math.max(1, sim.wallMax);
      ctx.save();
      if(!fortress)rampart(ctx,wx,H,Math.max(0,wallRatio),sim.elapsed,playerIsAttacker?-1:1);
      ctx.font = "700 21px sans-serif";
      ctx.fillStyle = "#f4dfb3";
      ctx.textAlign = "center";
      if (!sim.telegraph) ctx.fillText(wallRatio > 0 ? `城防 ${Math.round(sim.wall)}` : "城垣已破!", wx, 30);
      ctx.restore();
    }

    // Enemy Telegraph Danger Glow on Canvas
    if (sim.telegraph) {
      const pct = clamp((sim.elapsed - sim.telegraph.startsAt) / sim.telegraph.dur, 0, 1);
      ctx.save();
      ctx.fillStyle = `rgba(224, 68, 52, ${0.1 + pct * 0.14})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(29, 15, 11, .96)";
      ctx.fillRect(94, 5, W - 188, 42);
      ctx.fillStyle = "#ff8465";
      ctx.fillRect(94, 43, (W - 188) * pct, 4);
      ctx.font = "700 24px sans-serif";
      ctx.fillStyle = "#fff4d6";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`敌将蓄力「${sim.telegraph.name}」· 可用伏兵破招`, W / 2, 25, W - 206);
      ctx.restore();
    }

    if (sim.elapsed < sim.ironWallUntil) {
      ctx.save();
      ctx.strokeStyle = "rgba(116, 194, 247, 0.78)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(315, H / 2, 124, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
    }

    const pAliveFrac = sim.pTroops / sim.pMaxTroops;
    const eAliveFrac = sim.eTroops / sim.eMaxTroops;
    if(sim.elapsed-sim.fireAt<3.4)burningLine(ctx,sim.squads,sim.elapsed-sim.fireAt);
    for (const sq of [...sim.squads].sort((a,b)=>a.y-b.y)) {
      const frac = sq.side === "player" ? pAliveFrac : eAliveFrac;
      if (frac <= 0.02) continue;
      const afloat=!isSiege&&terrain==="river";
      const bob=afloat?Math.sin(sim.elapsed*2.8+sq.lane)*1.9:0;
      const routed=(sq.side==="player"?sim.pMorale:sim.eMorale)<25;
      const defending=fortress&&sim.wall>0&&(sq.side==="player")!==playerIsAttacker;
      const wx=163-(sq.y-140)*.153;
      const sx = defending?(playerIsAttacker?W-wx:wx):sq.x+(routed?(sq.side==="player"?-1:1)*(28+sq.lane*5):0);
      const sy = sq.y + bob+(defending?-19:0);

      ctx.save();
      const size = (defending?38:49+26*frac)*(.67+sy/(H*1.95));
      // A river port can be besieged on land. Show its crews ashore at the walls.
      const figure=afloat?"navy":defending||sq.type==="navy"?"archer":sq.type;
      const cycle=drill(figure,sq.lane,sq.side==="enemy",tick);
      const rush=contact&&!routed&&!defending&&figure==="cavalry"?cycle.strike*9:0;
      const useHost = hosts.naturalWidth && engines.naturalWidth && figure !== "navy";
      if(afloat&&fleet?.naturalWidth){
        const dir=sq.side==="enemy"?-1:1;
        const width=size*(sq.type==="navy"?1.46:1.12);
        ctx.translate(sx-dir*(width*.5-21),sy+7);
        ctx.scale(dir,1);
        ctx.rotate(.023*Math.sin(sim.elapsed*2.4+sq.lane));
        const bow=dir===1?0:615;
        const ship=(w,x,y)=>ctx.drawImage(fleet,0,bow,1254,611,x,y-w*.487,w,w*.487);
        if(frac>.68&&sq.type==="navy"&&(committed||dir===-1)){
          ctx.globalAlpha=.83;
          ship(width*.77,-width*1.27,-8);
          ctx.globalAlpha=1;
        }
        ctx.save();ctx.scale(1,-.35);ctx.globalAlpha=.16;
        ship(width,-width*.5,0);ctx.restore();
        ship(width,-width*.5,0);
        motion(ctx,"navy",cycle,size,sq.moving,contact,dir===-1,sq.lane,sim.elapsed);
        canvas.dataset.formations="painted";
        ctx.restore();continue;
      }
      if(!useHost)unitDetail(ctx,sx,sy,size,sq,figure,sim.elapsed,frac);
      if (useHost || formations.naturalWidth) {
        const frame = formationFrames[figure] || formationFrames.infantry;
        ctx.save();
        ctx.translate(sx, sy + 9);
        if (sq.side === "enemy") ctx.scale(-1, 1);
        ctx.translate(rush,0);
        const unitHeight = size * frame[3] / frame[2];
        if (useHost) {
          const blue=sq.side==="enemy";
          const cavalry=figure==="cavalry"&&!defending;
          const archers=figure==="archer"||defending;
          const engine=blue?[0,116,620,468]:[650,0,604,603];
          const tile=figure==="siege"&&!defending?engine:cavalry?blue?[606,640,648,609]:[560,0,694,605]:
            archers?blue?[0,603,536,629]:[0,648,600,606]:blue?[552,604,702,624]:[0,0,552,598];
          const sheet=tile===engine||(cavalry&&blue)||(archers&&!blue)?engines:hosts;
          const ranks=tile===engine||defending||frac<.42?1:frac>.73&&(committed||blue)?3:2;
          for(let j=ranks-1;j>=0;j--){
            const width=size*(1-j*.10);
            const pace=sq.moving&&!defending?1:0;
            const gait=sim.elapsed*(cavalry?13:9)+sq.lane*1.8+j*2.1;
            const drift=pace*Math.cos(gait)*1.5-(archers?cycle.pull*2:0);
            const rise=pace*Math.abs(Math.sin(gait))*(cavalry?3.6:1.6);
            const start=-size*(.48+j*.79)+drift+Math.sin(4*sq.lane+j)*size*.14;
            ctx.fillStyle="rgba(28,22,18,.24)";
            ctx.beginPath();ctx.ellipse(start+width*.46,-6-j*3,width*.46,width*.08,0,0,Math.PI*2);ctx.fill();
            const height=width*tile[3]/tile[2];
            ctx.drawImage(sheet,...tile,start,-height-j*4+Math.sin(sq.lane+j)*4-rise,width,height);
          }
          if(!defending&&tile!==engine&&isSiege&&sq.lane===2&&sim.wall>0){
            const w=size*1.65,h=w*engine[3]/engine[2];
            ctx.drawImage(engines,...engine,-size*(ranks*.72+1.4),7-h,w,h);
          }
        } else if(figure==="siege")siegeEngine(ctx,size,sim.elapsed+sq.lane*.15);
        else ctx.drawImage(formations, ...frame, -size / 2, -unitHeight, size, unitHeight);
        if(!routed)motion(ctx,figure,cycle,size,sq.moving&&!defending,contact,sq.side==="enemy",sq.lane,sim.elapsed);
        ctx.restore();
        canvas.dataset.formations = "painted";
      } else {
        ctx.textAlign = "center";
        ctx.fillText(figure === sq.type ? sq.icon : "卒", sx, sy);
      }
      if(routed||frac<.45){
        ctx.fillStyle="#20180eba";ctx.fillRect(sx-16,sy+10,32,4);
        ctx.fillStyle=routed?"#dda54d":sq.color;ctx.fillRect(sx-15,sy+11,30*frac,2);
      }
      ctx.restore();
    }

    for (const pr of sim.projectiles) {
      const x = pr.x + (pr.tx - pr.x) * pr.p;
      const y = pr.y + (pr.ty - pr.y) * pr.p - pr.arc*pr.p*(1-pr.p);
      ctx.save();
      if(pr.stone){
        ctx.shadowColor="#271f18";ctx.shadowBlur=5;
        ctx.beginPath();ctx.arc(x,y,4,0,2*Math.PI);ctx.fillStyle="#584334";ctx.fill();
        ctx.strokeStyle="#ddac68";ctx.lineWidth=1;ctx.stroke();ctx.restore();continue;
      }
      ctx.strokeStyle = pr.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const heading=Math.atan2(pr.ty-pr.y-pr.arc*(1-2*pr.p),pr.tx-pr.x);
      ctx.moveTo(x-Math.cos(heading)*13,y-Math.sin(heading)*13);
      ctx.lineTo(x,y);
      ctx.stroke();
      ctx.restore();
    }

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

    for (const c of sim.callouts) {
      const alpha = clamp(1 - c.age / c.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = c.big ? "800 22px 'Songti SC', serif" : "700 17px sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#14100c";
      ctx.fillText(c.text, c.x + 1.5, c.y + 1.5);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  if(!ctx){
    while(!sim.finished) step();
    return;
  }
  let elapsedRemainder=0;
  let rafId = 0;
  let lastTs = performance.now();
  const loop = (ts) => {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (sim.running && !sim.finished) {
      elapsedRemainder+=dt*sim.speed;
      while(elapsedRemainder>=1/30&&!sim.finished){step();elapsedRemainder-=1/30;}
    }
    drawFrame();
    if (!sim.finished) rafId = requestAnimationFrame(loop);
  };
  function drawFrame(){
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
      telegraph: sim.telegraph,
      latest:moments.at(-1)?.text,
      finished: sim.finished,
    });
  }
  sound?.play?.("horn");
  rafId = requestAnimationFrame(loop);

  return {
    triggerCommand,
    pause() {
      if(!sim.finished)sim.running=!sim.running;
      return !sim.running;
    },
    toggleSpeed() {
      sim.speed = sim.speed === 1 ? 2 : 1;
      return sim.speed;
    },
    autoFinish() {
      if(rafId)cancelAnimationFrame(rafId);
      while(!sim.finished)step();
      drawFrame();
    },
    destroy() {
      sim.running = false;
      sim.finished = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
  };
}
