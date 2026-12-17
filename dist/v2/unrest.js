import { cityNameV2, clamp } from "./constants.js";
import { report, secede } from "./national-council.js";

export const unrestRules = { warn: 45, revolt: 80, grace: 6, coins: 12, grain: 18, reduction: 32 };

// The tooltip and monthly simulation deliberately use the same breakdown.
export function grievance(state, city) {
  const fac = state.factions[city.owner];
  const rows = [];
  const add = (reason, points) => { if (points) rows.push([reason, points]); };
  const order = city.publicOrder;
  add("治安", order < 25 ? 24 : order < 40 ? 16 : order < 55 ? 9 : order < 65 ? 3 : -8);
  if (fac.grain < 1) add("国粮告罄", 12);
  if (city.foodReserve < 20) add("城仓见底", 8);
  if (fac.taxLevel === "high") add("重赋", 7);
  if (fac.law === "transport") add("转运征发", 4);
  if (fac.fatigue >= 48) add("厌战", Math.floor(fac.fatigue / 12));
  if (city.devastation >= 35) add("战乱流离", 6);
  if (city.lostLabor >= (city.manpowerMax || 2400) * .25) add("劳力短缺", 5);
  if (city.troops < 450 && order < 65) add("城防空虚", 6);
  if (city.troops >= 1600 && fac.grain >= 1) add("守军巡防", -3);
  if (fac.law === "relief") add("蠲租", -9);
  const delta = rows.reduce((n,[,v]) => n + v, 0);
  const current = city.unrest || 0;
  const predicted = clamp(current + delta, 0, 100);
  const transition = state.council?.transitions?.[city.key];
  const hold = transition && transition.finished == null ? "按新郡接管处理" :
    state.sieges[city.key] ? "围城中暂不易主" : "";
  return { rows, current, delta, predicted, hold };
}

export function canAid(state, c) {
  const f = state.factions[c.owner];
  if (state.sieges[c.key]) return "围城中，须先解围";
  if (c.reliefUntil>=state.turn||state.turn - (c.lastAid ?? -3) < 3) return "赈粮尚在分发";
  if (!c.unrest && c.publicOrder >= 65) return "地方已安定";
  if (f.treasury < unrestRules.coins || f.grain < unrestRules.grain) return "赈济需 12 钱、18 粮";
  return "";
}

export function payAid(state, c) {
  const f = state.factions[c.owner];
  const issue = canAid(state,c);
  if (issue) throw Error(issue);
  f.treasury -= unrestRules.coins;
  f.grain -= unrestRules.grain;
  c.lastAid = state.turn;
  c.unrest = Math.max(0, (c.unrest || 0) - unrestRules.reduction);
  c.publicOrder = Math.min(100, c.publicOrder + 12);
  c.foodReserve = Math.min(100, c.foodReserve + 10);
  if (c.unrest < unrestRules.warn) clearWarning(state, c);
}

function clearWarning(state, c) {
  delete c.warnedUnrest;
  for (const r of state.council.receipts) {
    if (r.city === c.key && r.kind === "civil-warning") r.seen = true;
  }
}

export function relieveTown(world, state, key) {
  if (!state.council || state.outcome !== "ongoing" || state.cities[key]?.owner !== state.player)
    throw Error("只能赈济本方城池。");
  const next = structuredClone(state);
  payAid(next,next.cities[key]);
  report(next,null,"civil-aid",key,cityNameV2(world,key)+"开仓赈济，支出 12 钱、18 粮。");
  return next;
}

export function settleUnrest(world, state, events) {
  if (!state.council || state.turn % 3) return;
  for (const c of Object.values(state.cities)) {
    const { predicted, hold, rows } = grievance(state,c);
    const yours = c.owner === state.player;
    const rec = state.council.transitions[c.key];
    // An occupation already has its own resistance, warning period and remedy.
    if (rec && rec.finished == null || state.council.factions[c.owner]?.city === c.key) {
      clearWarning(state,c);
      c.unrest = 0;
      continue;
    }
    c.unrest = predicted;
    if (predicted < unrestRules.warn) {
      if (c.warnedUnrest != null) clearWarning(state,c);
    } else if (c.warnedUnrest == null) {
      c.warnedUnrest = state.turn;
      const causes = rows.filter(([,n])=>n>0).map(([name])=>name).join("、");
      if (yours) report(state,events,"civil-warning",c.key,cityNameV2(world,c.key)
        + "民怨 "+predicted+"，缘由为"+causes+"。预警满六旬且民怨达 80 将起义，可赈济或减赋。",true);
    } else if (!hold && predicted >= unrestRules.revolt && state.turn - c.warnedUnrest >= unrestRules.grace) {
      clearWarning(state,c);
      secede(world,state,c.key,events,"popular");
    }
  }
}
