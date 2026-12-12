import { activeTreaty, cityByKey, isHostileV2 } from "./constants.js";
import { nationalCensus, population } from "./households.js";
import { remember } from "./strategy.js";

export const prologues = {
  184:"黄巾蜂起，郡县各自募兵。护住乡里，才能从动荡中争得人心。",
  190:"关东诸军西向，盟主号令难出大营。洛阳之外，各路诸侯已各有打算。",
  194:"徐州易主，兖州不宁。东面的每一步，都可能牵动背后的粮道。",
  199:"袁绍尽有河北，曹操奉天子居许。北线战云密布，荆州与江东却仍难料。",
  208:"荆州新附，曹军临江。刘备退守江夏，江东在战与和之间等待一个承诺。",
  219:"汉中尘埃初定，荆襄风云再起。谁能守住长江中游，谁便握有进退的余地。",
  225:"南中未安，北伐难行。蜀汉亟需休整，魏吴隔江观望。",
  234:"五丈原上，两军相持。军粮、国力与继任人选，正在决定北伐的余地。",
  251:"群英跨越年代同聚九州。这一局由诸侯重新书写各自的兴亡。",
  262:"蜀汉连年出师，魏军窥伺剑阁。一个盟友，或许比一座险关更有分量。",
  265:"晋代魏立，江山只余两家。蜀地水师东下之前，江东仍有整军的余地。"
};

export function chapter(state) {
  const size = state.council.initialCities;
  if (state.year === 208 && state.player === "liu") return { id:"port", name:"江夏立足", aim:"向吴借力、自筹守江，或以和约换取安民之机。" };
  if (state.year === 199 && state.player === "cao") return { id:"central", name:"官渡前夜", aim:"北军与南军争饷。择一面议和，养成两路强军。" };
  if (state.year >= 234 && state.year !== 251 && size < 16) return { id:"last", name:"山河余脉", aim:"在强邻间争取喘息。缔约、复田，保持边城有粮。" };
  if (size >= 9) return { id:"empire", name:"九州归心", aim:"压低战事疲惫，稳定各郡，储备足以再战的军粮。" };
  if (size >= 4) return { id:"front", name:"雄踞一方", aim:"联络外援，训练边军，为下一次扩张积蓄国力。" };
  return { id:"seed", name:"立业安民", aim:"让百姓归田，积粮兴学，在强邻间站稳脚跟。" };
}

export function progress(world, state) {
  const story = chapter(state);
  const d = state.council;
  const f = state.factions[state.player];
  const towns = Object.values(state.cities).filter(c => c.owner === state.player);
  const census = nationalCensus(state);
  const allied = state.treaties.some(t => t.expires > state.turn && t.sides.includes(state.player)
    && t.sides.every(k => Object.values(state.cities).some(c => c.owner === k)));
  const trained = towns.filter(c => c.training >= 68 && c.troops >= 1500).length;
  const secure = towns.filter(c => c.foodReserve >= 60 && !state.sieges[c.key]).length;
  const rows = [["连续安定",d.rule.stable,3]];
  if (story.id === "port") {
    const r = d.route;
    const c = state.cities.jiangxia;
    rows.push(["江夏未受围",Number(c.owner === state.player && !state.sieges.jiangxia),1]);
    if (!r) rows.push(["择定方略",0,1]);
    else if (r.kind === "alliance") rows.push(["盟粮交割",3 - (d.aid?.remaining ?? 3),3],
      ["稳住江防",Number(d.aid?.phase === "fulfilled" && (state.cities.chaisang.owner === "wu" || c.training >= 70)),1]);
    else if (r.kind === "defense") rows.push(["江夏驻军",c.troops,2400],["守堤工段",r.works || 0,7]);
    else rows.push(["对曹停战",Number(r.truce > state.turn && Boolean(activeTreaty(state,"liu","cao"))),1],["新增民籍",population(c) - (r.people ?? c.registered ?? population(c)),104]);
  } else {
    rows.push(["保有城池",towns.length,d.initialCities]);
    if (["last","central","front"].includes(story.id)) rows.push(["盟约或停战",Number(allied),1]);
    if (["central","front"].includes(story.id)) rows.push(["精练驻军",trained,2],["军粮",f.grain,320]);
    if (story.id === "last") rows.push(["粮足郡县",secure,towns.length],["农田二级",towns.filter(c=>c.buildings.farm>=2).length,Math.ceil(d.initialCities / 3)]);
    if (story.id === "empire") rows.push(["治安达标",towns.length - census.unrest,towns.length],["低疲惫",Number(census.fatigue < 18),1],["军粮",f.grain,70*d.initialCities]);
    if (story.id === "seed") rows.push(["郡学",towns.filter(c=>c.buildings.academy).length,1],["军粮",f.grain,250],["在籍劳力",census.workers,2000]);
  }
  return { ...story, rows, ready: rows.every(([,n,goal]) => n >= goal) };
}

export function workOnDikes(state) {
  const r = state.council.route;
  const city = state.cities.jiangxia;
  const stock = state.factions[state.player];
  if (r?.kind !== "defense" || r.secured != null || city.owner !== state.player || state.sieges.jiangxia
    || (r.works || 0) >= 7 || city.manpower < 160 || stock.grain < 5) return;
  city.manpower -= 70;
  stock.grain -= 5;
  city.wallMax += 14;
  city.wall += 14;
  r.works = (r.works || 0) + 1;
}

export function repairTies(world, state, key) {
  const next = structuredClone(state);
  const f = next.factions[state.player];
  const rival = next.factions[key];
  if (!rival || key === state.player || !Object.values(state.cities).some(c => c.owner === key) || f.treasury < 20)
    throw Error("须有二十钱并选定尚存的诸侯。");
  if (rival.giftAt === state.turn) throw Error("本旬已遣使。");
  f.treasury -= 20;
  rival.treasury += 20;
  rival.giftAt = state.turn;
  remember(next,key,state.player,20,"遣使修好");
  return next;
}

export function frontier(world, state) {
  return Object.values(state.cities).filter(c => c.owner === state.player && cityByKey(world,c.key).links
    .some(k => isHostileV2(state,state.player,state.cities[k].owner)));
}
