// 经略三国 7.0 — 潜伏暗桩谍网系统（渗透敌城 · 火烧粮仓 · 策动兵变 · 内应开城）

import { cityByKey, cityNameV2, clamp, factionNameV2, hashStr } from "./constants.js";
import { computeReformBonuses, ensureV7State } from "./reforms.js";

export const SPY_OPS_V7 = {
  torch_granary: {
    id: "torch_granary",
    name: "火烧粮仓",
    icon: "🔥",
    minInfiltration: 45,
    cost: 16,
    summary: "暗桩夜潜敌城焚毁官仓：立削该城余粮 70%、敌国军粮 -65 石、守军士气 -14。",
  },
  incite_mutiny: {
    id: "incite_mutiny",
    name: "策动兵变",
    icon: "⚡",
    minInfiltration: 60,
    cost: 24,
    summary: "散布谣言串联哗变：敌守军折损 28%、治安暴跌 -25，守将忠义 -16。",
  },
  open_gates: {
    id: "open_gates",
    name: "内应开城",
    icon: "🚪",
    minInfiltration: 70,
    cost: 30,
    summary: "围城破局神技！内应斩关破门：立毁敌城防 65%（围城中直破城墙）、守军折 15%、士气 -24。",
  },
};

export function maxSpySlots(state, faction = state?.player) {
  const b = computeReformBonuses(state, faction);
  return 2 + (b.spySlots || 0);
}

export function requiredInfiltration(state, opId, faction = state?.player) {
  const op = SPY_OPS_V7[opId];
  if (!op) return 100;
  const b = computeReformBonuses(state, faction);
  if (opId === "open_gates" && b.spyGateDiscount) {
    return Math.max(40, op.minInfiltration - b.spyGateDiscount);
  }
  return op.minInfiltration;
}

export function getSpyInCity(state, cityKey) {
  return (state?.spies || []).find((s) => s.cityKey === cityKey) || null;
}

export function plantSpy(world, state, cityKey) {
  const next = ensureV7State(structuredClone(state));
  const actor = next.player;
  const city = next.cities?.[cityKey];
  if (!city) throw new Error("未找到目标城池。");
  if (city.owner === actor) throw new Error("不可向己方城池派遣敌后暗桩。");
  if ((next.spies || []).some((s) => s.cityKey === cityKey)) {
    throw new Error(`「${cityNameV2(world, cityKey)}」已有我方潜伏暗桩。`);
  }
  const maxSlots = maxSpySlots(next, actor);
  if ((next.spies || []).length >= maxSlots) {
    throw new Error(`当前暗桩名额已满（${next.spies.length}/${maxSlots}），可于「权谋谍网」变法扩编或撤回旧桩。`);
  }
  const cost = 22;
  if ((next.factions[actor]?.treasury ?? 0) < cost) {
    throw new Error(`派遣敌后潜伏暗桩需经费 ${cost} 钱。`);
  }

  next.factions[actor].treasury -= cost;
  next.spies.push({
    id: `spy-${cityKey}-${next.turn}`,
    cityKey,
    targetFaction: city.owner,
    infiltration: 20,
    plantedTurn: next.turn,
  });

  const ev = {
    turn: next.turn,
    kind: "order",
    faction: actor,
    city: cityKey,
    pos: cityByKey(world, cityKey)?.position,
    text: `🕵️ 暗桩潜伏：校事细作已乔装潜入「${cityNameV2(world, cityKey)}」（初始渗透 20%），每旬自动积蓄情报与内应。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

export function recallSpy(world, state, cityKey) {
  const next = ensureV7State(structuredClone(state));
  const idx = (next.spies || []).findIndex((s) => s.cityKey === cityKey);
  if (idx < 0) throw new Error("该城暂无我方暗桩。");
  next.spies.splice(idx, 1);
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: next.player,
    text: `🕵️ 暗桩撤回：潜伏于「${cityNameV2(world, cityKey)}」的细作已安全撤离归建。`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

export function tickSpiesDekad(world, state, events = []) {
  ensureV7State(state);
  if (!state.spies.length) return;
  const actor = state.player;
  const b = computeReformBonuses(state, actor);
  const remaining = [];

  for (const spy of state.spies) {
    const city = state.cities?.[spy.cityKey];
    if (!city) continue;
    if (city.owner === actor) {
      events.push({
        turn: state.turn,
        kind: "system",
        faction: actor,
        city: spy.cityKey,
        pos: cityByKey(world, spy.cityKey)?.position,
        text: `🕵️ 潜伏于「${cityNameV2(world, spy.cityKey)}」的暗桩已随我军光复归队，腾出 1 个谍网席位。`,
      });
      continue;
    }
    spy.targetFaction = city.owner;
    const enemyAcademy = city.buildings?.academy || 0;
    const baseGain = Math.max(7, 14 - enemyAcademy * 1.5);
    const gain = Math.round(baseGain * (b.spySpeedMult || 1));
    const prev = spy.infiltration || 0;
    spy.infiltration = clamp(prev + gain, 0, 100);

    // Notify once when crossing 70% (gate-open ready)
    const gateReq = requiredInfiltration(state, "open_gates", actor);
    if (prev < gateReq && spy.infiltration >= gateReq) {
      events.push({
        turn: state.turn,
        kind: "system",
        faction: actor,
        city: spy.cityKey,
        pos: cityByKey(world, spy.cityKey)?.position,
        text: `🕵️ 谍网告成！潜伏「${cityNameV2(world, spy.cityKey)}」的暗桩渗透已达 ${spy.infiltration}%，随时可发动【内应开城】或【策动兵变】！`,
      });
    }
    remaining.push(spy);
  }
  state.spies = remaining;
}

export function executeSpyOp(world, state, cityKey, opId) {
  const op = SPY_OPS_V7[opId];
  if (!op) throw new Error("未知暗桩谍报行动。");
  const next = ensureV7State(structuredClone(state));
  const actor = next.player;
  const idx = (next.spies || []).findIndex((s) => s.cityKey === cityKey);
  if (idx < 0) throw new Error("该城尚未安插我方潜伏暗桩。");

  const spy = next.spies[idx];
  const city = next.cities?.[cityKey];
  if (!city || city.owner === actor) throw new Error("目标城池已非敌城。");

  const req = requiredInfiltration(next, opId, actor);
  if ((spy.infiltration || 0) < req) {
    throw new Error(`发动「${op.name}」需渗透度达 ${req}%（当前 ${spy.infiltration || 0}%）。`);
  }
  if ((next.factions[actor]?.treasury ?? 0) < op.cost) {
    throw new Error(`发动「${op.name}」需暗赏死士经费 ${op.cost} 钱。`);
  }

  const b = computeReformBonuses(next, actor);
  const pwr = b.spyPowerMult || 1;
  next.factions[actor].treasury -= op.cost;

  let msg = "";
  let kind = "stratagem_fire";
  if (opId === "torch_granary") {
    const reserveCut = Math.min(city.foodReserve, Math.round(70 * pwr));
    city.foodReserve = Math.max(0, city.foodReserve - reserveCut);
    const grainBurn = Math.round(65 * pwr);
    if (next.factions[city.owner]) {
      next.factions[city.owner].grain = Math.max(0, next.factions[city.owner].grain - grainBurn);
    }
    city.morale = clamp((city.morale || 70) - Math.round(14 * pwr), 8, 100);
    msg = `🔥 暗桩纵火！「${cityNameV2(world, cityKey)}」官仓火光冲天，余粮骤减 ${reserveCut}%、${factionNameV2(world, next, city.owner)}军粮烧毁 ${grainBurn} 石！`;
    kind = "stratagem_fire";
  } else if (opId === "incite_mutiny") {
    const loss = clamp(Math.round(city.troops * 0.28 * pwr), 120, Math.max(120, city.troops - 160));
    city.troops = Math.max(120, city.troops - loss);
    city.publicOrder = clamp((city.publicOrder ?? 75) - Math.round(25 * pwr), 5, 100);
    city.morale = clamp((city.morale || 70) - 16, 8, 100);
    if (city.commander && next.officers[city.commander]) {
      next.officers[city.commander].loyalty = clamp(next.officers[city.commander].loyalty - Math.round(16 * pwr), 10, 100);
    }
    msg = `⚡ 暗桩哗变！「${cityNameV2(world, cityKey)}」城内营啸四起，折损守军 ${loss.toLocaleString()} 人，人心大乱！`;
    kind = "defection";
  } else if (opId === "open_gates") {
    const underSiege = Boolean(next.sieges?.[cityKey]);
    const wallCut = underSiege ? city.wall : Math.round(city.wall * Math.min(0.85, 0.65 * pwr));
    city.wall = Math.max(0, city.wall - wallCut);
    const troopCut = clamp(Math.round(city.troops * 0.16 * pwr), 80, Math.max(80, city.troops - 120));
    city.troops = Math.max(100, city.troops - troopCut);
    city.morale = clamp((city.morale || 70) - 24, 8, 100);
    msg = `🚪 内应开城！潜伏死士夜斩「${cityNameV2(world, cityKey)}」城门守卒，城防暴毁 -${wallCut}（余 ${city.wall}）、守军折 ${troopCut.toLocaleString()} 人${underSiege ? "，我军围师大破在即！" : "，亟宜挥师速取！"}`;
    kind = "stratagem_raid";
  }

  // Spy network is exposed & consumed after major detonation (or drops to 15% if torch_granary with court_infiltration)
  if (opId === "torch_granary" && b.spyGateDiscount > 0 && (hashStr(`${next.turn}:${cityKey}`) % 2 === 0)) {
    spy.infiltration = 18;
    msg += "（暗桩借火光隐遁，得以继续潜伏！）";
  } else {
    next.spies.splice(idx, 1);
  }

  const ev = {
    turn: next.turn,
    kind,
    faction: actor,
    participants: [actor, city.owner],
    city: cityKey,
    pos: cityByKey(world, cityKey)?.position,
    text: msg,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}
