import { cityByKey, clamp } from "./constants.js";
import { recruitWanderingOfficer } from "./arts.js";
import { secede, report } from "./national-council.js";

const lineages = ["曹操 曹丕 曹植 曹仁 曹洪 曹彰 曹真 曹休","夏侯惇 夏侯渊 夏侯霸","孙坚 孙策 孙权 孙尚香 孙翊 孙匡","刘备 刘禅 刘封","刘表 刘琮 刘琦","关羽 关兴 关平 关索","张飞 张苞","诸葛亮 诸葛瑾 诸葛恪 诸葛瞻","司马懿 司马师 司马昭 司马炎","袁绍 袁谭 袁尚 袁熙","马腾 马超 马岱 马铁","陆逊 陆抗","荀彧 荀攸","姜维 姜囧"].map(s => s.split(" "));
const kin = (a,b) => a !== b && lineages.some(names => names.includes(a) && names.includes(b));

export function constituency(state, person) {
  const key = person.key;
  const posts = [];
  const town = state.cities[person.city];
  if (Object.values(state.courtOffices[person.faction] || {}).includes(key)) posts.push("朝臣");
  if (state.corps.some(c => c.commanderKey === key)) posts.push("都督");
  if (Object.values(state.governors).some(g=>g.officer === key)) posts.push("州牧");
  if (town?.governor === key) posts.push("太守");
  if (town?.commander === key) posts.push("守将");
  const side = person.governance > person.command ? "文臣" : "武勋";
  const peers = Object.values(state.officers).filter(o => o.faction === person.faction && kin(o.name,person.name));
  const weight = posts.length * 22 + peers.length * 6 + Math.min(30, Math.floor((person.merit || 0) / 5));
  return { posts, side, peers, weight, town };
}

export function acclaimHeir(state, heir) {
  for (const o of Object.values(state.officers)) {
    if (o.faction !== state.player || o.capturedBy) continue;
    const gain = o.key === heir.key ? 10 : kin(o.name,heir.name) ? 8 : o.merit > heir.merit ? -9 : 0;
    o.loyalty = clamp(o.loyalty + gain,0,100);
    if (gain) o.grievance = gain < 0 ? "功高未获推举" : "新君倚重";
  }
}

export function handleMinister(state, key, action) {
  const next = structuredClone(state);
  const o = next.officers[key];
  if (!o || o.faction !== next.player || o.capturedBy || next.outcome !== "ongoing") throw Error("此人暂不在朝。");
  const { peers, side, posts } = constituency(next,o);
  const fac = next.factions[next.player];
  if (action === "honour") {
    if (fac.treasury < 18 || next.turn - (o.lastHonour ?? -6) < 6) throw Error("褒奖需十八钱，同一人需间隔六旬。");
    fac.treasury -= 18;
    o.lastHonour = next.turn;
    o.loyalty = Math.min(100,o.loyalty + 18);
    o.grievance = "受赏";
    for (const other of peers) other.loyalty = Math.min(100,other.loyalty + 4);
    const rival = Object.values(next.officers).find(v => v.faction === next.player && !v.capturedBy && v.merit > o.merit + 25
      && (v.governance > v.command ? "文臣" : "武勋") !== side);
    if (rival) {
      rival.loyalty = Math.max(0,rival.loyalty - 4);
      rival.grievance = "功高却未受赏";
    }
    if (o.loyalty >= 45) delete o.warnedAt;
  } else if (action === "recall") {
    if (o.armyId || !posts.length || next.council.rule.ruler === key) throw Error("仅可收回未出征臣属的职权。");
    stripOffices(next,key);
    o.loyalty = Math.max(0,o.loyalty - 9);
    o.grievance = "免职失势";
  } else throw Error("无此诏令。");
  return next;
}

function stripOffices(state,key) {
  for (const [job, holder] of Object.entries(state.courtOffices[state.player] || {}))
    if (holder === key) state.courtOffices[state.player][job] = null;
  for (const [region,g] of Object.entries(state.governors)) if (g.officer === key) delete state.governors[region];
  for (const c of Object.values(state.cities)) {
    if (c.governor === key) c.governor = null;
    if (c.commander === key) c.commander = null;
  }
  state.corps = state.corps.filter(c => c.commanderKey !== key);
  if (state.council.rule.heir === key) state.council.rule.heir = null;
}

export function settleHouse(world,state,events) {
  if (!state.council || state.turn % 3) return state;
  const f = state.factions[state.player];
  for (const o of Object.values(state.officers)) {
    if (o.faction !== state.player || o.capturedBy || o.armyId || !o.city || o.transferringTo
      || o.name === f.name || o.key === state.council.rule.ruler) continue;
    const { weight, town } = constituency(state,o);
    if (town?.owner !== state.player) continue;
    const discontent = !f.grain || !f.treasury ? "欠饷" : town.publicOrder < 45 ? "地方动荡"
      : f.fatigue >= 52 && f.law !== "relief" ? "连年征战" : weight >= 44 && f.taxLevel === "high" ? "身兼数职，重赋难行" : "";
    if (discontent) {
      o.loyalty = clamp(o.loyalty - (weight >= 44 ? 10 : 6),0,100);
      o.grievance = discontent;
    }
    if (!discontent && f.law==="relief") o.loyalty=Math.min(100,o.loyalty+3);
    if (o.loyalty >= 45) { delete o.warnedAt; continue; }
    if (o.warnedAt == null) {
      o.warnedAt = state.turn;
      report(state,events,"court-warning",o.city,o.name + "心怀不满，缘由为" + (o.grievance || "忠诚过低") + "。两月内召见或行赏，谨防离心。",true);
    } else if (state.turn - o.warnedAt >= 6 && !state.sieges[o.city]) {
      if ((town.governor === o.key || town.commander === o.key && !town.governor) && (weight >= 40 || town.publicOrder < 50)) {
        secede(world,state,town.key,events);
        for (const person of Object.values(state.officers)) if (person.faction === town.owner) stripOffices(state,person.key);
        break;
      }
      const refuge = cityByKey(world,town.key).links.map(k=>state.cities[k]).find(c=>c.owner !== state.player && !state.sieges[c.key]);
      if (!refuge) continue;
      stripOffices(state,o.key);
      o.city = refuge.key;
      o.faction = refuge.owner;
      o.loyalty = 64;
      delete o.warnedAt;
      report(state,events,"court-defection",town.key,o.name + "因" + (o.grievance || "失意") + "离去，投奔" + state.factions[o.faction].name + "。",true);
    }
  }
  // Local scholars may offer their own service after a season of stable rule.
  if (state.council.rule.stable < 3 || state.turn % 9 || f.fatigue > 20 || f.taxLevel === "high") return state;
  const guest = state.wanderingOfficers.find(h=>state.cities[h.city].owner === state.player
    && state.cities[h.city].publicOrder >= 88 && !state.sieges[h.city]);
  if (!guest) return state;
  const next = recruitWanderingOfficer(world,state,guest.id,{volunteer:true});
  report(next,events,"court-volunteer",guest.city,guest.name + "闻政清民安，主动投效，未费礼金。");
  return next;
}
