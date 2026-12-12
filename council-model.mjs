import { deserializeStateV2 } from "./dist/v2/engine.js";
import { activeTreaty } from "./dist/v2/constants.js";
import { eligibleCouncilRivals, rivalObjectives } from "./dist/v2/national-council.js";
import { createModelService } from "./model-service.mjs";
import { cloudModelUrl, requestPublicModel } from "./public-model-request.mjs";

export function councilPrompt(world, state, faction) {
  const cities = world.cities.filter(({ key }) => state.cities[key].owner === faction);
  const stock = state.factions[faction];
  const borders = new Set(cities.flatMap(({ links }) => links).map((key) => state.cities[key].owner).filter((side) => side !== faction));
  const armies = state.armies.filter((unit) => unit.faction === faction).map(({ troops, grain, supplyCut }) =>
    troops + " 兵、" + grain + " 粮" + (supplyCut ? "，断粮" : ""));
  return [
    { role: "system", content: "你是架空历史策略游戏《经略三国》中一个独立势力的议政官。根据本方军情，从候选编号中选一个月度目标。仅返回 JSON，choice 是候选编号，focus 是一个接壤势力编号，reason 是一句简短理由。游戏以既有规则执行，候选之外的内容无效。" },
    { role: "user", content: [
      stock.name + " · 第 " + (state.turn + 1) + " 旬",
      "国库 " + stock.treasury + "，军粮 " + stock.grain + "，民心 " + stock.morale,
      "己方城池 " + cities.map(({ key, name }) => name + " 驻军 " + state.cities[key].troops).join("、"),
      "己方在途兵力 " + armies.join("；"),
      "上次战略与疲惫 " + (state.council.plans?.[faction]?.reason ?? "暂无") + " / " + (stock.fatigue || 0),
      "接壤势力 " + [...borders].map((key) => key + " " + state.factions[key].name + " 信任" + (state.council.relations?.[faction]?.[key]?.trust || 0) + (activeTreaty(state, faction, key) ? "有约" : "无约")).join("、"),
      ...Object.entries(rivalObjectives).map(([key, label]) => key + " " + label),
    ].join("\n") },
  ];
}

export async function planCouncilRivals(world, state, models, timeout = 7500) {
  const client = models.client();
  if (!client) return {};
  const due = eligibleCouncilRivals({ ...state, turn: state.turn + 1 });
  const signal = AbortSignal.timeout(timeout);
  const rows = await Promise.all(due.map(async (faction) => {
    try {
      const result = await client.decide(councilPrompt(world, state, faction), signal);
      if (typeof result.choice !== "string" || !Object.hasOwn(rivalObjectives, result.choice)) throw new Error();
      return [faction, { choice: result.choice, focus: result.focus, reason: typeof result.reason === "string" ? result.reason.slice(0,60) : "", source: "model" }];
    } catch {
      return [faction, { source: "fallback" }];
    }
  }));
  return Object.fromEntries(rows);
}

export async function resolveCouncilModelRequest(world, body) {
  let state;
  try {
    state = deserializeStateV2(world, JSON.stringify(body?.state));
    if (!state.council || state.outcome !== "ongoing") throw new Error();
  } catch {
    return { status: 400, body: { error: "请载入可继续的旬制战局。" } };
  }
  const models = createModelService(requestPublicModel);
  if (body.modelConfig) {
    try {
      cloudModelUrl(body.modelConfig.baseUrl);
      if (!body.modelConfig.model?.trim()) throw new Error();
      const configured = await models.save(body.modelConfig);
      if (configured.status !== 200) throw new Error();
    } catch {
      return { status: 400, body: { error: "请检查模型地址、模型 ID 和 API Key。" } };
    }
  }
  return { status: 200, body: { turn: state.turn, player: state.player, orders: await planCouncilRivals(world, state, models) } };
}
