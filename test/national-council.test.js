import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { councilPrompt, planCouncilRivals, resolveCouncilModelRequest } from "../council-model.mjs";
import { createGame } from "../dist/engine.js";
import { enrichWorld } from "../dist/personnel.js";
import {
  advanceDekad, availableOfficersInCity, buildingBuildDekads, createCorps, createGameV2, deserializeStateV2, dispatchArmy,
  drillCityTroops, estimateFactionEconomy, forecastDispatch, previewCityRecruit, recruitCityTroops, serializeStateV2,
  setTaxLevel, upgradeCityBuilding,
} from "../dist/v2/engine.js";
import { campaignMarchGrain, expeditionGarrison, WEATHER_CATALOG } from "../dist/v2/constants.js";
import { assessExpedition } from "../dist/v2/expedition.js";
import {
  chooseRecovery, handOverCouncil, issueCouncilPlan, negotiateJiangxiaPeace, pickCouncilHeir,
  recommendedMandates, recordCouncilEnding, registerCouncilTransfers, resumeCouncilCampaign, setCouncilFront, startJiangxiaRoute,
} from "../dist/v2/national-council.js";
import { importCouncilSave } from "../dist/v2/save-migration.js";

const world = enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json", import.meta.url))));
const opening = (year = 208, faction = "liu") => createGameV2(world, year, faction, { council: true });
const checkSave = (state) => assert.deepEqual(deserializeStateV2(world, serializeStateV2(state)), state);

test("the three proposed mandates create different, funded outcomes in an unmodified opening", () => {
  const original = opening();
  const month = plan => {
    let state = plan;
    for (let i = 0; i < 3; i++) state = advanceDekad(world, state);
    checkSave(state);
    return state;
  };
  const manual = month(issueCouncilPlan(original, "defend"));
  const simulate = key => month(issueCouncilPlan(original, key, {}, recommendedMandates(key)));
  const guard = simulate("defend");
  const farms = simulate("restore");
  const train = simulate("advance");
  assert.equal(guard.council.month.civil, 24);
  assert.equal(guard.factions.liu.treasury, manual.factions.liu.treasury - 24);
  assert.equal(Object.values(guard.officers).filter(o => o.faction === "liu").length,
    Object.values(manual.officers).filter(o => o.faction === "liu").length + 1);
  assert.equal(farms.cities.jiangxia.construction.trackId, "farm");
  assert.equal(farms.council.month.civil, 33);
  assert.equal(train.council.month.lines.drill.coins, 18);
  assert.equal(train.council.month.lines.drill.grain, 12);
  assert.equal(train.council.month.civil, 0);
  assert.ok(train.cities.jiangxia.training > manual.cities.jiangxia.training);
  for (const sample of [guard, farms, train]) {
    assert.ok(sample.events.some(e => e.kind === "cabinet-work"));
    assert.ok(!sample.armies.some(a => a.faction === sample.player && a.stance === "attack"));
  }
  assert.deepEqual(original, opening());
});

test("delegation observes opt-outs, shared civil caps, protected reserves and existing orders", () => {
  const all = { autoDefense: true, autoPersonnel: true, autoEconomy: true, autoDrill: true };
  let next = issueCouncilPlan(opening(), "advance", { civil: 23, retainGrain: 300 }, all);
  const start = structuredClone(next);
  for (let i = 0; i < 3; i++) next = advanceDekad(world, next);
  assert.equal(next.council.month.lines.drill.coins, 0);
  assert.equal(next.council.month.grain, 0);
  assert.ok(next.council.month.civil <= 23);
  assert.ok(next.events.some(e => e.kind === "cabinet-work" && e.text.includes("礼聘")));
  assert.deepEqual(issueCouncilPlan(next, "restore").autoGovernance, all);
  assert.throws(() => issueCouncilPlan(next, "advance", {}, { autoDefense: true }));
  const off = Object.fromEntries(Object.keys(all).map(key => [key, false]));
  next = issueCouncilPlan(start, "advance", {}, off);
  for (let i = 0; i < 3; i++) next = advanceDekad(world, next);
  assert.equal(next.council.month.coins, 0);
  assert.ok(!next.events.some(e => e.kind === "cabinet-work"));
  checkSave(next);
});

for (const route of ["alliance", "defense", "conserve"]) {
  test("the normal Jiangxia opening can earn the " + route + " conclusion with real rivals", () => {
    const original = issueCouncilPlan(opening(), "defend");
    let state = startJiangxiaRoute(world, original, route);
    if (route === "alliance") {
      assert.equal(original.cities.chaisang.troops - state.cities.chaisang.troops, state.council.aid.troops);
      assert.equal(state.factions.wu.treasury - original.factions.wu.treasury, 16);
    }
    while (state.turn < 42 && state.outcome === "ongoing" && state.council.route.secured === null) {
      if (route === "conserve" && !state.council.route.truce && !state.sieges.jiangxia) {
        const grain = state.factions.cao.grain;
        state = negotiateJiangxiaPeace(state);
        assert.equal(state.factions.cao.grain, grain + 12);
      }
      state = advanceDekad(world, state);
      checkSave(state);
    }
    assert.equal(state.cities.jiangxia.owner, "liu");
    assert.ok(state.council.route.secured != null);
    assert.ok(state.council.rule.stable >= 3);
    if (route === "conserve") assert.ok(state.council.receipts.some(({ kind, turn }) => kind === "council-peace" && turn === 0));
    if (route === "alliance") {
      assert.equal(state.council.aid.phase, "fulfilled");
      assert.equal(state.council.receipts.filter(({ kind }) => kind === "council-aid-paid").length, 3);
    }
    const ended = recordCouncilEnding(state, "security");
    assert.equal(ended.outcome, "victory");
    const next = resumeCouncilCampaign(ended);
    assert.equal(next.outcome, "ongoing");
    assert.deepEqual(next.council.victories, ended.council.victories);
    assert.deepEqual(next.factions, ended.factions);
    checkSave(next);
  });
}

test("two front orders contend for actual treasury and transport under the same national plan", () => {
  let state = issueCouncilPlan(opening(199, "cao"), "advance", { grain: 145, columns: 1 });
  state.turn = 9;
  const fronts = [];
  const targets = new Set();
  for (const site of world.cities) {
    if (state.cities[site.key].owner !== state.player) continue;
    const target = site.links.find((key) => state.cities[key].owner !== state.player && !targets.has(key));
    const commander = availableOfficersInCity(state, site.key, state.player)[0];
    if (!target || !commander) continue;
    state.cities[site.key].troops = 4400;
    state.cities[target].troops = 850;
    state = createCorps(world, state, { name: "战区 " + site.name, commanderKey: commander.key, cityKeys: [site.key],
      mission: "conquer_city", targetCity: target });
    fronts.push(state.corps.at(-1).id);
    targets.add(target);
    if (fronts.length === 2) break;
  }
  assert.equal(fronts.length, 2);
  const northern = advanceDekad(world, setCouncilFront(state, fronts[0], 3), { skipAi: true });
  const southern = advanceDekad(world, setCouncilFront(state, fronts[1], 3), { skipAi: true });
  assert.equal(northern.armies.find((army) => army.corpsId)?.corpsId, fronts[0]);
  assert.equal(southern.armies.find((army) => army.corpsId)?.corpsId, fronts[1]);
  for (const settled of [northern, southern]) {
    const month = settled.council.month;
    assert.equal(month.columns, 1);
    assert.ok(month.grain > 0 && month.grain <= 145);
    assert.equal(settled.factions.cao.grain + month.grain, state.factions.cao.grain);
    assert.equal(Object.values(month.lines).filter(({ constrained }) => constrained).length, 1);
    checkSave(settled);
  }
});

test("Jiangxia is attacked in the first dekad if the frontier is ready, and a late grain deficit still stops the attack", () => {
  const quiet = advanceDekad(world, issueCouncilPlan(opening(), "defend"));
  const attackingJiangxia = ({ faction, targetCity, stance }) => faction === "cao" && targetCity === "jiangxia" && stance === "attack";
  assert.equal(quiet.armies.some(attackingJiangxia), false);
  assert.equal(quiet.council.stores.jiangxia, 10);
  assert.equal(previewCityRecruit(quiet, "jiangxia", "liu", { mode: "emergency" }).ok, false);

  const mobilizing = opening();
  Object.assign(mobilizing.cities.jiangling, { troops: 4400, training: 82, morale: 86, troopType: "navy" });
  Object.assign(mobilizing.cities.jiangxia, { troops: 1000, training: 47 });
  const mobilized = advanceDekad(world, mobilizing);
  assert.ok(mobilized.armies.some(attackingJiangxia));
  assert.ok(mobilized.council.receipts.some(({ kind, turn }) => kind === "council-invasion" && turn === 1));
  const exhausted = structuredClone(mobilizing);
  exhausted.turn = 41;
  exhausted.factions.cao.grain = 0;
  assert.equal(advanceDekad(world, exhausted).armies.some(attackingJiangxia), false);
  const prepared = advanceDekad(world, { ...mobilizing, turn: 41 });
  assert.ok(prepared.armies.some(attackingJiangxia));

  const emergency = previewCityRecruit(mobilized, "jiangxia", "liu", { mode: "emergency" });
  assert.ok(emergency.ok);
  const enlisted = recruitCityTroops(world, mobilized, "jiangxia", { mode: "emergency" });
  assert.equal(enlisted.cities.jiangxia.troops, mobilized.cities.jiangxia.troops);
  assert.equal(enlisted.cities.jiangxia.publicOrder, mobilized.cities.jiangxia.publicOrder - 14);
  assert.equal(enlisted.cities.jiangxia.recruitment.remaining, 1);
});

test("expedition readiness changes with water, weather, morale, defenses and diplomacy", () => {
  const state = opening();
  Object.assign(state.cities.jiangling, { troops: 3300, training: 66, morale: 80, troopType: "navy" });
  Object.assign(state.cities.jiangxia, { troops: 1750, training: 50 });
  const officer = availableOfficersInCity(state, "jiangling", "cao")[0];
  const departure = { from: "jiangling", to: "jiangxia", troops: 2100, officer };
  const fleet = assessExpedition(world, state, departure);
  assert.ok(fleet.ready);
  const land = assessExpedition(world, { ...state, weather: WEATHER_CATALOG.winter[0] }, { ...departure, troopType: "infantry" });
  assert.ok(land.forecast.grainCost > fleet.forecast.grainCost);
  assert.ok(land.advantage < fleet.advantage);
  state.cities.jiangling.morale = 35;
  assert.match(assessExpedition(world, state, departure).reasons.join(","), /军心/);
  state.treaties.push({ kind: "truce", sides: ["cao", "liu"], expires: 18 });
  assert.match(assessExpedition(world, state, departure).reasons[0], /停战/);
});

test("enlistment charges once and competes with construction before recruits can garrison a city", () => {
  const key = "jiangxia";
  const start = opening();
  const planned = previewCityRecruit(start, key);
  assert.ok(planned.ok && planned.amount < 250 && planned.dekads === 3);
  let waiting = recruitCityTroops(world, start, key);
  const original = start.cities[key];
  assert.equal(waiting.cities[key].troops, original.troops);
  assert.equal(waiting.cities[key].manpower, original.manpower - planned.amount);
  assert.equal(waiting.factions.liu.treasury, start.factions.liu.treasury - planned.goldCost);
  assert.equal(waiting.factions.liu.grain, start.factions.liu.grain - planned.grainCost);
  assert.throws(() => recruitCityTroops(world, waiting, key), /编练/);
  assert.throws(() => upgradeCityBuilding(world, waiting, key, "farm"), /编练/);
  checkSave(waiting);
  for (let turn = 1; turn <= 2; turn++) {
    waiting = advanceDekad(world, waiting, { skipAi: true });
    assert.equal(waiting.cities[key].troops, original.troops);
    assert.equal(waiting.cities[key].recruitment.remaining, 3 - turn);
  }
  const settled = advanceDekad(world, waiting, { skipAi: true });
  assert.equal(settled.cities[key].troops, original.troops + planned.amount);
  assert.equal(settled.cities[key].recruitment, undefined);
  checkSave(settled);
  const standing = advanceDekad(world, advanceDekad(world, advanceDekad(world, start, { skipAi: true }), { skipAi: true }), { skipAi: true });
  assert.equal(standing.cities[key].troops, original.troops);
  const project = upgradeCityBuilding(world, start, key, "farm");
  assert.equal(project.cities[key].construction.totalDekads, buildingBuildDekads(original.buildings.farm + 1, start));
  assert.ok(estimateFactionEconomy(project, "liu").grossGrain < estimateFactionEconomy(start, "liu").grossGrain);
  const taxed = setTaxLevel(start, "high");
  assert.ok(estimateFactionEconomy(taxed, "liu").grossTreasury > estimateFactionEconomy(start, "liu").grossTreasury);
  const drilled = drillCityTroops(world, start, key);
  assert.throws(() => drillCityTroops(world, drilled, key), /三旬/);
});

test("expeditions must preserve the advertised garrison and pay for distance and provisioning", () => {
  const state = opening(199, "cao");
  const { key: from } = world.cities.find(({ key, links }) => state.cities[key].owner === "cao"
    && state.cities[key].troops - expeditionGarrison(state, state.cities[key]) >= 550
    && links.some((other) => state.cities[other].owner !== "cao") && availableOfficersInCity(state, key, "cao").length);
  const to = world.cities.find(({ key }) => key === from).links.find((key) => state.cities[key].owner !== "cao");
  const officers = availableOfficersInCity(state, from, "cao");
  assert.ok(officers.length && to);
  const officer = officers[0].key;
  const hold = expeditionGarrison(state, state.cities[from]);
  const troops = state.cities[from].troops - hold;
  assert.throws(() => dispatchArmy(world, state, { from, to, troops: troops + 1, officer }), /留守/);
  const quote = forecastDispatch(world, state, { from, to, troops, officer });
  assert.ok(quote.ok && quote.dekads > 0);
  assert.ok(campaignMarchGrain(troops, quote.dekads + 2) > quote.grainCost);
  const dispatched = dispatchArmy(world, state, { from, to, troops, officer });
  assert.equal(dispatched.factions.cao.grain, state.factions.cao.grain - quote.grainCost);
  assert.equal(dispatched.cities[from].troops, hold);
});

test("a delegated corps spends its recruitment quota when muster begins and respects its training date", () => {
  let state = issueCouncilPlan(opening(199, "cao"), "defend", { recruits: 100 });
  const city = world.cities.find(({ key }) => state.cities[key].owner === "cao" && availableOfficersInCity(state, key, "cao").length);
  const commander = availableOfficersInCity(state, city.key, "cao")[0];
  state = createCorps(world, state, { name: "委任募兵", commanderKey: commander.key, cityKeys: [city.key], mission: "defend" });
  state.cities[city.key].troops = 900;
  state.turn = 2;
  state = advanceDekad(world, state, { skipAi: true });
  assert.equal(state.cities[city.key].troops, 900);
  assert.equal(state.cities[city.key].recruitment.amount, 100);
  assert.equal(state.cities[city.key].recruitment.remaining, 3);
  assert.equal(state.council.month.recruits, 100);
});

test("a funded occupation lowers resistance and a neglected occupation can become an independent opponent", () => {
  const old = issueCouncilPlan(opening(199, "cao"), "restore");
  const city = "chaisang";
  const setup = structuredClone(old);
  const former = setup.cities[city].owner;
  Object.assign(setup.cities[city], { owner: old.player, governor: null, commander: null, troops: 850, publicOrder: 45 });
  registerCouncilTransfers(world, old, setup);
  assert.equal(setup.council.transitions[city].from, former);
  let cooperative = chooseRecovery(setup, city, "shared");
  let neglected = setup;
  for (let i = 0; i < 24; i++) {
    cooperative = advanceDekad(world, cooperative, { skipAi: true, skipCorps: true });
    neglected = advanceDekad(world, neglected, { skipAi: true, skipCorps: true });
  }
  assert.ok(cooperative.council.transitions[city].finished);
  assert.equal(cooperative.cities[city].owner, old.player);
  assert.equal(neglected.cities[city].owner, "local-" + city);
  assert.equal(neglected.council.crisis.city, city);
  const independent = advanceDekad(world, neglected);
  assert.ok(independent.council.rivals["local-" + city]);
  assert.equal(Object.keys(independent.cities).length, world.cities.length);
  checkSave(independent);
});

test("a legitimate handover preserves treasury, offices, and standing orders", () => {
  let state = startJiangxiaRoute(world, issueCouncilPlan(opening(), "defend"), "defense");
  while (state.turn < 42 && state.council.rule.stable < 3) state = advanceDekad(world, state);
  while (state.turn < 9) state = advanceDekad(world, state);
  assert.ok(state.council.rule.stable >= 3);
  const heir = Object.values(state.officers).find(({ faction, loyalty, capturedBy }) => faction === state.player && loyalty >= 60 && !capturedBy);
  state = pickCouncilHeir(state, heir.key);
  const next = handOverCouncil(world, state);
  assert.equal(next.council.rule.ruler, heir.key);
  assert.equal(next.council.rule.generation, 2);
  assert.deepEqual(next.factions, state.factions);
  assert.deepEqual(next.council.policy, state.council.policy);
  assert.deepEqual(next.treaties, state.treaties);
  checkSave(next);
});

test("the new endpoint accepts a dekad save and model decisions fail independently", async () => {
  const state = opening();
  const options = await planCouncilRivals(world, state, { client: () => ({
    async decide(messages) {
      if (messages[1].content.startsWith("曹操")) return { choice: "not-a-candidate" };
      return { choice: "bargain", reason: "争取通商" };
    },
  }) });
  assert.deepEqual(options.cao, { source: "fallback" });
  assert.equal(options.wu.choice, "bargain");
  const prompt = councilPrompt(world, state, "wu")[1].content;
  assert.doesNotMatch(prompt, /江夏 驻军/);
  const planned = advanceDekad(world, state, { rivalOrders: options });
  assert.equal(planned.council.rivals.cao.source, "fallback");
  assert.equal(planned.council.rivals.wu.source, "model");
  assert.deepEqual((await resolveCouncilModelRequest(world, { state })).body, { turn: 0, player: "liu", orders: {} });
  const refused = await resolveCouncilModelRequest(world, { state, modelConfig: { baseUrl: "http://127.0.0.1:1234/v1", model: "fixture" } });
  assert.equal(refused.status, 400);
});

test("quarterly migration preserves basic geography and resources, with the source backup still portable", () => {
  const old = createGame(world, 199, "cao", { century: true });
  const focus = old.cities.luoyang.owner;
  const baseStock = old.factions.cao.treasury;
  const text = JSON.stringify({ format: "jinglue-sanguo-save", version: 1, game: { state: old, selected: "luoyang" } });
  const { state, quarterly } = importCouncilSave(world, text);
  assert.ok(quarterly);
  assert.equal(state.cities.luoyang.owner, focus);
  assert.equal(state.factions.cao.treasury, baseStock);
  assert.equal(Object.keys(state.cities).length, 44);
  checkSave(advanceDekad(world, state));
  assert.equal(importCouncilSave(world, serializeStateV2(state)).quarterly, false);
});
