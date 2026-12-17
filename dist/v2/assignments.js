import { appointRegionalGovernor, createCorps } from "./delegation.js";

// Keep every existing command, do not relocate officers or grant offensive orders.
export function recommendAssignments(state) {
  const own = Object.values(state.cities).filter(c=>c.owner===state.player);
  const held = new Set(state.corps.flatMap(c=>c.cities));
  const busy = new Set([...Object.values(state.governors).map(g=>g.officer), ...state.corps.map(c=>c.commanderKey)]);
  const officers = Object.values(state.officers).filter(o=>o.faction===state.player && o.loyalty>=60
    && !o.injuredDekads && !o.armyId && !o.transferringTo && !o.capturedBy && o.city && o.key!==state.council.rule.ruler);
  const jobs = [];
  for (const region of new Set(own.map(c=>c.region))) {
    const keys=own.filter(c=>c.region===region).map(c=>c.key);
    const available=keys.filter(key=>!held.has(key));
    const choose=(area,stat)=>officers.filter(o=>!busy.has(o.key) && area.includes(o.city))
      .sort((a,b)=>b[stat]-a[stat] || b.loyalty-a.loyalty)[0];
    const governor=!state.governors[region] && choose(keys,"governance");
    if (governor) busy.add(governor.key);
    const commander=choose(available,"command");
    if (commander) busy.add(commander.key);
    if (governor || commander) jobs.push({region,governor,commander,available});
  }
  return jobs;
}

export function installAssignments(world, state) {
  if (!state.council.policy || state.outcome !== "ongoing") throw Error("须先颁布全国预算和委任权限。");
  let next=state;
  for (const job of recommendAssignments(state)) {
    const {region,governor,commander,available}=job;
    if (governor) next=appointRegionalGovernor(world,next,region,governor.key,"balanced");
    if (commander) next=createCorps(world,next,{name:region+"守备军",commanderKey:commander.key,
      cityKeys:available,mission:"defend",allowRecruit:false});
  }
  return next;
}
