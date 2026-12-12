// Deterministic pressure test, not an estimate of human player difficulty.
import { readFileSync } from "node:fs";
import { installAssignments } from "../dist/v2/assignments.js";
import { enrichWorld } from "../dist/personnel.js";
import { advanceDekad, createGameV2 } from "../dist/v2/engine.js";
import {
  issueCouncilPlan, negotiateJiangxiaPeace, startJiangxiaRoute, recommendedMandates,
} from "../dist/v2/national-council.js";

const world = enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json", import.meta.url))));
const difficulty = process.argv.includes("--hard") ? "hard" : "standard";
const period = process.argv.includes("--six-years") ? 216 : 108;
const start = (year, faction) => createGameV2(world, year, faction, { council: true, difficulty });
const count = state => Object.values(state.cities).filter(city => city.owner === state.player).length;

function simulate(initial, duration) {
  let state = initial, changes = 0, firstDispatch = null;
  while (state.turn < duration && state.outcome === "ongoing") {
    const next = advanceDekad(world, state, { allowTacticalPrompt: true });
    changes += world.cities.filter(c => state.cities[c.key].owner !== next.cities[c.key].owner).length;
    if (next.nextArmySeq > initial.nextArmySeq) firstDispatch ??= next.turn;
    state = next;
  }
  return { state, changes, firstDispatch };
}

console.log(difficulty, period, "dekads");
if (process.argv.includes("--jiangxia")) {
  const records = [];
  for (const route of ["none", "alliance", "defense", "conserve"]) {
    for (const policy of ["none", "restore", "steward"]) {
      let state = start(208, "liu");
      if (policy !== "none") {
        state = installAssignments(world, issueCouncilPlan(state, policy, {}, recommendedMandates(policy)));
      }
      if (route !== "none") state = startJiangxiaRoute(world, state, route);
      if (route === "conserve") state = negotiateJiangxiaPeace(state);
      const { state: result } = simulate(state, period);
      records.push({ route, policy, secured: result.council.route?.secured, turn: result.turn,
        outcome: result.outcome, owner: result.cities.jiangxia.owner, treasury: result.factions.liu.treasury,
        grain: result.factions.liu.grain });
    }
  }
  console.table(records);
} else {
  auditAll();
}

function auditAll() {
  const annual = [];
  for (const route of ["none", "alliance", "defense", "conserve"]) {
    for (const plan of ["none", "defend", "restore", "advance"]) {
      let state = start(208, "liu");
      if (plan !== "none") state = issueCouncilPlan(state, plan, {}, recommendedMandates(plan));
      if (route !== "none") state = startJiangxiaRoute(world, state, route);
      if (route === "conserve") state = negotiateJiangxiaPeace(state);
      const { state: result, changes } = simulate(state, 36);
      const { treasury, grain } = result.factions.liu;
      const { troops, training, buildings } = result.cities.jiangxia;
      annual.push({ route, plan, treasury, grain, troops, training, development: Object.values(buildings).reduce((a,b) => a+b, 0),
        secured: result.council.route?.secured, changes });
    }
  }
  console.table(annual);

  const samples = [];
  for (const { year, factions } of world.scenarios) {
    for (const { key } of factions) {
      const initial = start(year, key);
      const { state, changes, firstDispatch } = simulate(initial, period);
      samples.push({ year, player: key, changes, firstDispatch, cities: count(state), start: count(initial),
        outcome: state.outcome, turn: state.turn, treasury: state.factions[key].treasury });
    }
  }
  if (process.argv.includes("--detail")) console.table(samples);
  const stats = rows => ({
    openings: rows.length,
    defeat: rows.filter(row => row.outcome === "defeat").length,
    sameCount: rows.filter(row => row.cities === row.start).length,
    noChanges: rows.filter(row => !row.changes).length,
    atMostOneChange: rows.filter(row => row.changes <= 1).length,
    firstTurnDispatch: rows.filter(row => row.firstDispatch === 1).length,
    medianChanges: rows.map(row => row.changes).sort((a,b) => a-b)[Math.floor(rows.length / 2)],
  });
  console.table(Object.fromEntries(world.scenarios.map(({year}) => [year, stats(samples.filter(row => row.year === year))])));
  console.log("All openings", stats(samples));
}
