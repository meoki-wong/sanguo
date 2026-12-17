import { clamp } from "./constants.js";

// Link both tactical play and delegated resolution to the same treasury, careers and fatigue.
export function settleBattles(before, next) {
  if (!next.council) return;
  const last = before.battleReports?.[0]?.id;
  for (const rep of next.battleReports || []) {
    if (rep.id === last || rep.aftermath) break;
    const city = next.cities[rep.locationKey];
    const result = { owner:city?.owner || null, prior:before.cities[rep.locationKey]?.owner || null,
      wall:city?.wall ?? null, sides:[] };
    rep.aftermath = result;
    for (const side of ["attacker","defender"]) {
      const unit = rep[side];
      const fac = next.factions[unit?.faction];
      if (!fac) continue;
      const win = rep.winnerFaction === unit.faction;
      const losses = rep.losses?.[side] ?? rep.losses?.[win?"winner":"loser"] ?? 0;
      if(next.council.dynasty)fac.wounded=(fac.wounded||0)+Math.floor(losses*.22);
      const aid = Math.ceil(losses / 95);
      const paid = Math.min(fac.treasury,aid);
      fac.treasury -= paid;
      const prior = fac.fatigue || 0;
      const scale = Math.max(1,Object.values(next.cities).filter(c=>c.owner===unit.faction).length);
      fac.fatigue = clamp(prior + Math.ceil((losses/240 + (win?0:5)) / Math.sqrt(scale)) + aid-paid,0,100);
      const general = Object.values(next.officers).find(o=>o.name===unit.officer && o.faction===unit.faction);
      if (general) {
        general.loyalty = clamp(general.loyalty + (win?2:-3) - (paid<aid?5:0),0,100);
        general.grievance = paid<aid ? "伤卒未获抚恤" : win ? "战功获赏" : "战败受挫";
        general.lastBattle = rep.id;
      }
      result.sides.push({faction:fac.key,paid,due:aid,fatigue:fac.fatigue-prior,officer:general?.name||null,
        loyalty:general?.loyalty??null, captured:general?.capturedBy || null, losses});
    }
  }
}

export function threeMonthCost(state,city,troops) {
  const load = 1.55 + (state.factions[city.owner].fatigue || 0)/40;
  const money = Math.ceil(troops * (3.6*load-2.5)*3/1000);
  const grain = Math.ceil(troops * (3.9*load-2.7)*3/1000);
  return "留守 "+Math.max(0,city.troops-troops)+" 人 · 若在外三月，约增 "+money+" 钱、"+grain+" 粮，另计伤亡抚恤";
}
