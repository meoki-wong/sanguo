// 民籍只计算未服役人口。征发时转出，退伍才可转回。流徙在相邻城之间守恒。
import { cityByKey, clamp } from "./constants.js";

export const civilLaws = {
  ordinary: { name: "按籍征收", text: "维持常赋，平时缓慢恢复劳力。", tax: 1, harvest: 1, growth: 1, relief: 0 },
  relief: { name: "蠲租安民", text: "钱税减两成，粮赋减一成。每月多恢复 2 点治安，吸引流民，休养更快。", tax: .8, harvest: .9, growth: 2, relief: 2 },
  transport: { name: "转运军需", text: "商税减一成，粮赋增加两成。每月损失 3 点治安，民户增长减半。", tax: .9, harvest: 1.2, growth: .5, relief: -3 },
};

export const basePopulation = city => city.registered ?? 15000 + (city.manpowerMax ?? 2400) * 4;
export const population = city => city.civilians ?? basePopulation(city);
export const lawFor = (state, key) => civilLaws[state.factions[key]?.law] ?? civilLaws.ordinary;
export function productivity(city) {
  const ratio = population(city) / basePopulation(city);
  const missing = (city.lostLabor || 0) / Math.max(1800, city.manpowerMax ?? 2600);
  return clamp(ratio - missing * .8 - (city.devastation || 0) / 160, .35, 1.22);
}

export function changeLaw(state, law) {
  if (!Object.hasOwn(civilLaws, law) || !state.council || state.outcome !== "ongoing") throw Error("当前无法更改赋役。");
  const next = structuredClone(state);
  delete next.council.emergencyLaw;
  next.council.lawLock=next.turn+9;
  next.factions[next.player].law = law;
  return next;
}

export function registerDraft(city, amount) {
  city.registered ??= basePopulation(city);
  city.civilians = population(city) - amount;
  city.lostLabor = (city.lostLabor || 0) + amount;
}

export function nationalCensus(state, fk = state.player) {
  const towns = Object.values(state.cities).filter(c => c.owner === fk);
  const count = getter => towns.reduce((n, c) => n + getter(c), 0);
  return { people: count(population), missing: count(c => c.lostLabor || 0), workers: count(c => c.manpower || 0),
    output: Math.round(count(productivity) * 100 / Math.max(1, towns.length)), unrest: count(c => Number(c.publicOrder < 55)),
    fatigue: state.factions[fk].fatigue || 0, towns: towns.length };
}

export function resettleVeterans(state) {
  const next = structuredClone(state);
  let total = 0;
  for (const c of Object.values(next.cities)) {
    if (c.owner !== next.player || next.sieges[c.key] || c.recruitment) continue;
    const n = Math.min(250, c.troops - 1800);
    if (n <= 0) continue;
    c.registered ??= basePopulation(c);
    c.civilians = population(c) + n;
    c.troops -= n;
    c.lostLabor = Math.max(0, (c.lostLabor || 0) - n);
    total += n;
  }
  if (!total) throw Error("无可还乡的余兵。各城留守至少 1800 人，围城和编练中暂缓。");
  next.events.push({ kind: "economy", turn: state.turn, faction: state.player, text: total + " 人解甲归田，转入民籍。" });
  return next;
}

export function settlePopulation(world, state) {
  const data = state.council;
  if (!data) return;
  data.migrations = [];
  const towns = Object.values(state.cities);
  for (const fac of Object.values(state.factions)) {
    const held = towns.filter(c => c.owner === fac.key);
    const deployed = state.armies.filter(a => a.faction === fac.key && !["reinforce","retreat"].includes(a.stance));
    const strain = held.some(c => state.sieges[c.key]) || deployed.length;
    fac.fatigue = clamp((fac.fatigue || 0) + (strain ? 4 + Math.min(7, deployed.length * 2) : -5)
      + (fac.grain <= 0 ? 10 : 0) - (fac.law === "relief" ? 3 : 0), 0, 100);
  }
  for (const c of towns) {
    const fac = state.factions[c.owner];
    const law = lawFor(state, c.owner);
    c.registered ??= basePopulation(c);
    c.civilians ??= c.registered;
    const siege = Boolean(state.sieges[c.key]);
    c.devastation = clamp((c.devastation || 0) + (siege ? 13 : fac.grain === 0 ? 6 : -3 * law.growth), 0, 90);
    c.publicOrder = clamp(c.publicOrder + law.relief - Math.floor(fac.fatigue / 24), 0, 100);
    if (!siege && fac.grain > 0 && c.publicOrder >= 55) {
      c.lostLabor = Math.max(0, (c.lostLabor || 0) - Math.round(16 * law.growth));
      const growth = Math.round((12 + (c.buildings?.farm || 0) * 4) * law.growth);
      c.civilians += Math.max(0, Math.min(growth, Math.round(c.registered * 1.25) - c.civilians));
      continue;
    }
    const target = cityByKey(world, c.key).links.map(k => state.cities[k])
      .filter(v => v && !state.sieges[v.key] && v.publicOrder >= 60 && state.factions[v.owner].grain > 0)
      .sort((a,b) => b.publicOrder + 20 * lawFor(state,b.owner).growth - a.publicOrder - 20 * lawFor(state,a.owner).growth)[0];
    const n = Math.min(c.civilians - 3200, siege ? 310 : 120);
    if (target && n > 0) {
      c.civilians -= n;
      target.civilians = population(target) + n;
      c.manpower = Math.max(0, c.manpower - Math.round(n * .2));
      data.migrations.push({ from: c.key, to: target.key, people: n });
    }
  }
}

// 帐期由上一次结算后的实存起算，因此手动消费、条约和月中收入都会进入差额。
export function closeAccounts(state, previous, journal) {
  const data = state.council;
  if (!data || state.turn % 3) return;
  const { treasury: money, grain } = state.factions[state.player];
  const opening = data.books?.at(-1) || data.opening || previous.factions[previous.player];
  const start = opening.money ?? opening.treasury;
  const e = journal.economy;
  if (!e) return;
  const line = { turn: state.turn, start, grainStart: opening.grain, money, grain,
    trade:e.trade||0, season:e.season, deaths:state.factions[state.player].losses||0,
    taxes: e.grossTreasury, harvest: e.grossGrain, administration:e.administration, distribution:e.distribution, spoilage:e.spoilage, waste: e.corruptionLoss, wages: e.upkeepTreasury,
    rations: e.upkeepGrain, orders: data.month?.coins || 0, transport: data.month?.grain || 0 };
  line.other = money - start - e.netTreasury + line.orders;
  line.otherGrain = grain - opening.grain - e.netGrain + line.transport;
  data.books = [...(data.books || []), line].slice(-12);
}

// Event volunteers enlarge the civilian register. They require a paid muster like everyone else.
export function settleVolunteers(state,city,count) {
  if (!state.council) { city.troops += count; return; }
  city.registered ??= basePopulation(city);
  city.civilians = population(city) + count;
  city.manpower = Math.min(city.manpowerMax || 2600, (city.manpower || 0) + count);
}
