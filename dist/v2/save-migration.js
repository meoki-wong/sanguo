import { createGameV2, deserializeStateV2 } from "./engine.js";
import { cityByKey, clamp, createArmyRecord, edgeKey, findRoadPath } from "./constants.js";
import { enableCouncil, issueCouncilPlan } from "./national-council.js";

export const quarterlyBackupSlot = "jinglue-sanguo:quarterly-before-v9";
const nonnegative = (number) => Number.isSafeInteger(number) && number >= 0;
const keys = (object) => object && typeof object === "object" && !Array.isArray(object);
const concepts = { farming: "grain", commerce: "commerce", defense: "defense", recruit: "barracks", auto: "balanced" };
const projects = { fields: "farm", canal: "farm", market: "market", academy: "academy", walls: "workshop" };

export function importCouncilSave(world, text) {
  const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
  const input = parsed?.game?.state ?? parsed?.state ?? parsed;
  if (input?.version === 2) return { state: enableCouncil(deserializeStateV2(world, input)), quarterly: false };
  if (!input?.century || !keys(input.cities) || !keys(input.factions) || !nonnegative(input.turn)
    || !world.scenarios.some(({ year }) => year === input.year) || !input.factions[input.player]
    || ![42, world.cities.length].includes(Object.keys(input.cities).length)) {
    throw new Error("请选择旬制存档，或完整的 15.0 山河百年备份。");
  }
  if (!Object.entries(input.cities).every(([city, holding]) => cityByKey(world, city) && holding && input.factions[holding.owner]
    && [holding.troops, holding.farming, holding.commerce, holding.defense].every(nonnegative))) {
    throw new Error("旧档的城池归属或库存无效。");
  }
  const state = createGameV2(world, input.year, input.player, { council: true });
  if (state.player !== input.player) throw new Error("旧档的玩家势力不在当前剧本中。");
  state.turn = input.turn * 9;
  const active = { ...state.council, opened: state.turn, initialCities: Object.values(input.cities).filter(({ owner }) => owner === state.player).length || 1 };
  state.council = active;
  const parties = new Map((input.polity?.parties ?? []).map((row) => [row.key, row]));
  for (const [key, stock] of Object.entries(input.factions)) {
    if (!stock || ![stock.treasury, stock.grain, stock.morale].every(nonnegative)) throw new Error("旧档的钱粮资料无效。");
    state.factions[key] ??= { key, name: parties.get(key)?.name ?? key, trait: "在野势力" };
    Object.assign(state.factions[key], { treasury: stock.treasury, grain: stock.grain, morale: stock.morale });
  }
  for (const [key, holding] of Object.entries(input.cities)) {
    const town = state.cities[key];
    const market = input.reign?.markets[key];
    const residents = input.realm?.cities[key];
    const region = town.region;
    Object.assign(town, {
      owner: holding.owner, troops: holding.troops, policy: concepts[holding.focus] ?? "balanced",
      commander: null, governor: null, region,
      foodReserve: Number.isFinite(market?.bins) ? clamp(market.bins, 0, 100) : town.foodReserve,
      publicOrder: Number.isFinite(residents?.welfare) ? clamp(residents.welfare, 0, 100) : town.publicOrder,
      buildings: { ...town.buildings, farm: clamp(holding.farming, 0, 5), market: clamp(holding.commerce, 0, 5) },
    });
    town.wallMax = Math.max(250, 350 + clamp(holding.defense, 0, 5) * 130);
    town.wall = Math.round(town.wallMax * (holding.occupation ? .5 : 1));
    if (holding.occupation && holding.owner === state.player) active.transitions[key] = {
      at: state.turn, from: holding.owner, policy: "retain", progress: 0, pressure: 24, warned: null, finished: null, signed: false,
    };
    const depot = input.grand?.depots[key];
    if (nonnegative(depot)) state.factions[holding.owner].grain += depot;
  }
  state.treaties = (input.treaties ?? []).filter((term) => ["truce", "alliance"].includes(term.kind) && Array.isArray(term.sides)
    && term.sides.length === 2 && term.sides.every((key) => state.factions[key]) && nonnegative(term.expires) && term.expires > input.turn)
    .map(({ kind, sides, expires }) => ({ kind, sides, expires: expires * 9 }));
  for (const [key, officer] of Object.entries(state.officers)) {
    const chosen = input.polity?.allegiances[key]?.at(-1)?.to;
    if (chosen && state.factions[chosen]) officer.faction = chosen;
    const city = input.stations?.[key] ?? officer.city;
    officer.city = state.cities[city]?.owner === officer.faction ? city : Object.values(state.cities).find(({ owner }) => owner === officer.faction)?.key ?? null;
  }
  for (const [key, holding] of Object.entries(input.cities)) {
    for (const role of ["governor", "commander"]) {
      const officer = state.officers[holding[role]];
      if (officer?.faction === holding.owner) {
        state.cities[key][role] = officer.key;
        officer.city = key;
      }
    }
  }
  for (const army of input.armies ?? []) {
    if (!nonnegative(army.troops) || !army.troops || !state.factions[army.faction]) continue;
    const officer = state.officers[army.officer];
    const home = state.cities[army.location]?.owner === army.faction ? army.location
      : Object.values(state.cities).find(({ owner }) => owner === army.faction)?.key;
    const target = army.target;
    if (!home) continue;
    const path = target !== home && findRoadPath(world, state, army.faction, home, target);
    const grain = nonnegative(army.grain) ? army.grain : 0;
    if (path && officer?.faction === army.faction && ["march", "muster", "withdraw"].includes(army.phase)) {
      const unit = createArmyRecord(world, state, { faction: army.faction, from: home, route: path, officerKey: officer.key,
        troops: army.troops, troopType: state.cities[home].troopType, stance: state.cities[target].owner === army.faction ? "reinforce" : "attack" });
      unit.grain = grain;
      officer.arrival = null;
      officer.armyId = unit.id;
      officer.city = null;
      for (const town of Object.values(state.cities)) for (const role of ["governor", "commander"]) {
        if (town[role] === officer.key) town[role] = null;
      }
      state.armies.push(unit);
    } else {
      state.cities[home].troops += army.troops;
      state.factions[army.faction].grain += grain;
    }
  }
  for (const freight of input.reign?.freights ?? []) {
    if (["travel", "blocked"].includes(freight.status) && nonnegative(freight.amount) && state.factions[freight.side]) {
      state.factions[freight.side].grain += freight.amount;
    }
  }
  for (const road of Object.entries(input.sandtable?.posts ?? {})) {
    const [key, post] = road;
    const [from, to] = key.split(":");
    if (cityByKey(world, from)?.links.includes(to) && state.factions[post.owner] && state.forts[edgeKey(from, to)]?.owner) {
      state.forts[edgeKey(from, to)].owner = post.owner;
    }
  }
  for (const order of input.dynasty?.programs ?? []) {
    const city = state.cities[order.city];
    const project = projects[order.kind];
    if (city && project && Number.isInteger(order.made) && order.status !== "complete" && !city.construction) {
      city.construction = { trackId: project, totalDekads: 18, remainingDekads: Math.max(3, 18 - order.made * 2),
        targetLevel: Math.min(5, (city.buildings[project] ?? 0) + 1) };
    }
  }
  const head = input.polity?.courts?.[state.player]?.head;
  active.rule.ruler = state.officers[head]?.faction === state.player ? head : null;
  active.rule.generation = Math.max(1, (input.reign?.generations?.length ?? 0) + 1);
  active.legacy = { turn: input.turn, year: input.year };
  state.lastTurnEvents = [];
  state.events = [...(input.history ?? []).slice(-5).flatMap(({ turn, entries }) => (entries ?? [])
    .filter((entry) => entry.faction === input.player && typeof entry.text === "string")
    .slice(0, 3).map(({ text }) => ({ turn: turn * 9, kind: "system", text: "旧纪事 · " + text }))),
  { turn: state.turn, kind: "system", text: "旧档已迁入旬制。原始备份可从菜单导出，未完粮运归还所属国库。 " }];
  const plan = input.century.plan;
  const direction = { expansion: "advance", accord: "defend", recovery: "restore" }[plan?.primary];
  return { state: direction ? issueCouncilPlan(state, direction, { retainCoins: plan.reserve, retainGrain: plan.reserve }) : state, quarterly: true };
}
