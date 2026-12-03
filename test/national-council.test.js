import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { councilPrompt, planCouncilRivals, resolveCouncilModelRequest } from "../council-model.mjs";
import { createGame } from "../dist/engine.js";
import { enrichWorld } from "../dist/personnel.js";
import {
  advanceDekad, availableOfficersInCity, createCorps, createGameV2, deserializeStateV2, serializeStateV2,
} from "../dist/v2/engine.js";
import {
  chooseRecovery, handOverCouncil, issueCouncilPlan, negotiateJiangxiaPeace, pickCouncilHeir,
  recordCouncilEnding, registerCouncilTransfers, resumeCouncilCampaign, setCouncilFront, startJiangxiaRoute,
} from "../dist/v2/national-council.js";
import { importCouncilSave } from "../dist/v2/save-migration.js";

const world = enrichWorld(JSON.parse(readFileSync(new URL("../dist/assets/world.json", import.meta.url))));
const opening = (year = 208, faction = "liu") => createGameV2(world, year, faction, { council: true });
const checkSave = (state) => assert.deepEqual(deserializeStateV2(world, serializeStateV2(state)), state);

for (const route of ["alliance", "defense", "conserve"]) {
  test("the normal Jiangxia opening can earn the " + route + " conclusion with real rivals", () => {
    const original = issueCouncilPlan(opening(), "defend");
    let state = startJiangxiaRoute(world, original, route);
    if (route === "alliance") {
      assert.equal(original.cities.chaisang.troops - state.cities.chaisang.troops, state.council.aid.troops);
      assert.equal(state.factions.wu.treasury - original.factions.wu.treasury, 16);
    }
    while (state.turn < 32 && state.outcome === "ongoing" && state.council.route.secured === null) {
      if (route === "conserve" && !state.council.route.truce && state.turn >= 6 && !state.sieges.jiangxia) {
        const grain = state.factions.cao.grain;
        state = negotiateJiangxiaPeace(state);
        assert.equal(state.factions.cao.grain, grain + 12);
      }
      state = advanceDekad(world, state);
      checkSave(state);
    }
    assert.equal(state.cities.jiangxia.owner, "liu");
    assert.ok(state.council.route.secured >= 18);
    assert.ok(state.council.receipts.some(({ kind }) => kind === "council-invasion"));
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
  while (state.turn < 27) state = advanceDekad(world, state);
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
