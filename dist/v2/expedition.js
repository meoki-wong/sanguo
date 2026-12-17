import {fieldView} from "./recon.js";
import {sighting} from "./signals.js";
import {
  MIN_DISPATCH_TROOPS, TROOP_TYPES, clamp, edgeKey, expeditionGarrison, forecastDispatch, isHostileV2,
} from "./constants.js";
import { trainingTierFor } from "./warfare.js";

export function assessExpedition(world, state, { from, to, troops, troopType, officer, formation, initiative = 1, jointTroops = 0 }) {
  const city = state.cities[from];
  state=fieldView(state,city.owner);
  const target = state.cities[to];
  const forecast = forecastDispatch(world, state, { from, to, troops, troopType, officer, formation });
  if (!forecast.ok || forecast.isFriendlyDest) return { forecast, ready: false, reasons: [forecast.reason || "当前为增援路线"] };

  const commander = typeof officer === "string" ? state.officers[officer] : officer;
  const faction = state.factions[city.owner];
  const type = troopType ?? city.troopType;
  const garrison = expeditionGarrison(state, city);
  const funded = state.council?.funding && city.owner === state.player;
  const reserve = funded
    ? Math.ceil(troops / 550) * 2
    : Math.max(18, Math.ceil(troops / 95));
  const requiredGrain = forecast.grainCost + reserve;
  const payroll = Math.max(10, Math.ceil(troops * .006));
  const reasons = [];
  if ((faction.grain ?? 0) < requiredGrain) reasons.push(`需军粮 ${requiredGrain} 石，含续饷 ${reserve} 石`);
  if (!funded && (faction.treasury ?? 0) < payroll) reasons.push(`本部至少需留 ${payroll} 钱军饷`);
  if (!commander || commander.faction !== city.owner || commander.city !== from || commander.armyId
    || commander.injuredDekads > 0 || commander.capturedBy) reasons.push("暂无可用领军将领");
  if (state.sieges[from] || troops < MIN_DISPATCH_TROOPS || city.troops - troops < garrison) reasons.push(`出发城需留守 ${garrison} 人并保住粮道`);
  if ((city.publicOrder ?? 78) < 48 || (city.morale ?? 70) < 52 || (commander?.loyalty ?? 75) < 52) reasons.push("出发城治安、军心或将领忠诚偏低");

  let blockedRoads = 0;
  for (let i = 1; i < forecast.route.length; i++) {
    const fort = state.forts?.[edgeKey(forecast.route[i - 1], forecast.route[i])];
    if (fort?.hp > 0 && isHostileV2(state, city.owner, fort.faction)) blockedRoads++;
  }
  let support = jointTroops * .68;
  let relief = 0;
  for (const army of state.armies) {
    if (army.targetCity !== to || army.supplyCut || !army.troops || army.stance === "retreat") continue;
    if (army.faction === city.owner) support += army.troops * .65;
    if (army.faction === target.owner && army.stance === "reinforce") relief += army.troops * .55;
  }
  const weather = state.weather;
  const approach = clamp((weather?.marchMult ?? 1) * (1 - Math.max(0, forecast.dekads - 3) * .035), .68, 1.08);
  const wall = target.wall / Math.max(1, target.wallMax);
  const siegeSkill = TROOP_TYPES[type]?.siegeMult ?? 1;
  const backing = .82 + (commander?.command ?? 55) * .003;
  const raised = (troops * trainingTierFor(city.training).mult * backing
    * (.72 + (city.morale ?? 70) * .0035) * forecast.counter.mult * approach
    * Math.max(.68, 1 - blockedRoads * .12) + support) * initiative;
  const defense = Math.max(260, sighting(state,city.owner,target).number * trainingTierFor(target.training).mult
    * (1 + wall * .30 / siegeSkill) * (.70 + (target.morale ?? 70) * .004) + relief);
  const advantage = raised / defense;
  if (advantage < 1.12) {
    if (blockedRoads) reasons.push("途中有敌军关隘");
    else if (approach < .86) reasons.push("当前天气或路程不利于展开");
    else if (forecast.counter.mult < .95) reasons.push("兵种或地形对我方不利");
    else reasons.push("守军与城防优势仍在，宜合兵或换目标");
  }
  return { forecast, ready: reasons.length === 0, reasons, reserve, advantage };
}
