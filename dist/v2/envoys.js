import { settleVolunteers } from "./households.js";
import { remember, trust } from "./strategy.js";
// 经略三国 7.0 — AI 诸侯动态主动遣使外交系统（求和 / 结盟求援 / 霸主勒索 / 联合夹击 / 通商修好）

import {
  activeTreaty, cityByKey, cityNameV2, clamp, factionNameV2, hashStr, isHostileV2,
} from "./constants.js";
import { ensureV7State } from "./reforms.js";

function factionStats(state, fk) {
  const cities = Object.values(state.cities || {}).filter((c) => c.owner === fk);
  const troops = cities.reduce((s, c) => s + (c.troops || 0), 0)
    + (state.armies || []).filter((a) => a.faction === fk && a.troops > 0).reduce((s, a) => s + a.troops, 0);
  return { cities, count: cities.length, troops };
}

function areNeighbors(world, state, fkA, fkB) {
  for (const c of Object.values(state.cities || {})) {
    if (c.owner !== fkA) continue;
    const links = cityByKey(world, c.key)?.links || [];
    if (links.some((nb) => state.cities[nb]?.owner === fkB)) return true;
  }
  return false;
}

function rulerSpeakerName(state, fk) {
  const fac = state.factions?.[fk];
  const leader = Object.values(state.officers || {}).find((o) => o.faction === fk && o.name === fac?.name);
  if (leader) return leader.name;
  const top = Object.values(state.officers || {})
    .filter((o) => o.faction === fk && !o.capturedBy)
    .sort((a, b) => (b.governance + b.command) - (a.governance + a.command))[0];
  return top?.name || fac?.name || "使节";
}

function setTreaty(state, fkA, fkB, kind, durationDekads) {
  state.treaties = (state.treaties || []).filter(
    (t) => !(t.sides.includes(fkA) && t.sides.includes(fkB)),
  );
  if (kind) {
    remember(state, fkB, fkA, kind==="alliance"?15:6, "接纳使节");
    state.treaties.push({ kind, sides: [fkA, fkB].sort(), expires: state.turn + durationDekads });
  }
}

/**
 * 每月初评估天下大势，由 AI 诸侯择机向玩家主动派遣外交使节
 */
export function maybeTriggerAiEnvoy(world, state, events = []) {
  ensureV7State(state);
  if (state.outcome !== "ongoing") return null;
  if (state.pendingEvent || state.pendingDuel || state.pendingEnvoy || state.pendingTacticalBattle) return null;
  if ((state.turn || 0) < 12) return null;
  if ((state.envoyCooldown || 0) > state.turn) return null;

  const player = state.player;
  const pStats = factionStats(state, player);
  if (!pStats.count) return null;

  const rivals = Object.keys(state.factions || {})
    .filter((fk) => fk !== player && !state.vassals?.[fk])
    .map((fk) => ({
      fk,
      name: factionNameV2(world, state, fk),
      stats: factionStats(state, fk),
      neighbor: areNeighbors(world, state, player, fk),
      hostile: isHostileV2(state, player, fk),
      treaty: activeTreaty(state, player, fk),
    }))
    .filter((r) => r.stats.count > 0);

  if (!rivals.length) return null;

  // Pick one contextually compelling envoy situation (gentle pacing, never spams)
  const roll = hashStr(`envoy:${state.year}:${state.turn}:${pStats.count}`) % 100;
  if (roll >= 34) return null;

  // 1. Weakened hostile neighbor begging for peace + tribute
  const weakFoe = rivals
    .filter((r) => r.hostile && r.neighbor && (pStats.count >= r.stats.count * 1.45 || r.stats.count <= 2))
    .sort((a, b) => Number(state.council?.rivals[b.fk]?.choice === "bargain") - Number(state.council?.rivals[a.fk]?.choice === "bargain")
      || a.stats.count - b.stats.count)[0];

  if (weakFoe && (roll % 3 === 0 || weakFoe.stats.count <= 2)) {
    const tributeGold = Math.min(state.factions[weakFoe.fk].treasury,clamp(32 + weakFoe.stats.count * 8, 35, 75));
    const tributeGrain = Math.min(state.factions[weakFoe.fk].grain,clamp(30 + weakFoe.stats.count * 6, 30, 65));
    const speaker = rulerSpeakerName(state, weakFoe.fk);
    const envoy = {
      id: `envoy-peace-${state.turn}`,
      kind: "peace_begging",
      fromFaction: weakFoe.fk,
      fromName: weakFoe.name,
      speakerName: speaker,
      title: `${weakFoe.name}遣使乞和 · 奉贡休兵`,
      icon: "🕊️",
      quote: `「贵军威震中原，我军实难独抗！若蒙主公大度暂罢干戈，${weakFoe.name}愿即刻奉上白银 ${tributeGold} 钱、军粮 ${tributeGrain} 石以结十二旬休兵之约！」`,
      payload: { targetFk: weakFoe.fk, tributeGold, tributeGrain },
      choices: [
        {
          id: "accept_peace",
          label: `纳贡休兵（获 +${tributeGold}钱 / +${tributeGrain}粮，停战 12 旬）`,
          hint: "稳收钱粮休养，抽调主力专攻他线强敌",
        },
        {
          id: "demand_vassal",
          label: "斥令奉表称臣，归为附庸藩属！",
          hint: weakFoe.stats.count <= 2 ? "对方仅余弹丸之地，必慑于大势俯首称臣" : "若我方威势压倒（城池/兵力占优）可迫其纳降，否则对方愤然断交",
        },
        {
          id: "reject_push",
          label: "挥斥使节 · 乘胜追击！",
          hint: "拒绝求和，我军全境士气 +8、在野主力战意 +30",
        },
      ],
    };
    state.pendingEnvoy = envoy;
    state.envoyCooldown = state.turn + 30;
    state.nextEventAllowedTurn = Math.max(state.nextEventAllowedTurn || 0, state.turn + 21);
    events.push({ turn: state.turn, kind: "diplomacy", faction: player, text: `🕊️ 外交使节：「${weakFoe.name}」遣使入府乞和，请主公亲见裁夺！` });
    return envoy;
  }

  // 2. Stronger rival sends arrogant ultimatum
  const strongFoe = rivals
    .filter((r) => r.hostile && r.neighbor && r.stats.troops >= pStats.troops * 1.25)
    .sort((a, b) => b.stats.troops - a.stats.troops)[0];

  if (strongFoe && roll % 3 === 1) {
    const demandGold = 40;
    const speaker = rulerSpeakerName(state, strongFoe.fk);
    const envoy = {
      id: `envoy-ultimatum-${state.turn}`,
      kind: "hegemon_ultimatum",
      fromFaction: strongFoe.fk,
      fromName: strongFoe.name,
      speakerName: speaker,
      title: `${strongFoe.name}狂使压境 · 索贡要盟`,
      icon: "🔥",
      quote: `「${strongFoe.name}大军枕戈待旦，尔等偏居一方岂可久安？速献军饷 ${demandGold} 钱以示恭顺，我主或可宽限十二旬不加兵革！」`,
      payload: { targetFk: strongFoe.fk, demandGold },
      choices: [
        {
          id: "pay_truce",
          label: `权宜献银破财消灾（-${demandGold}钱，换 12 旬停战）`,
          hint: "暂避强敌锋芒，争取宝贵时间屯田练兵",
        },
        {
          id: "defy_rally",
          label: "斩其檄文 · 厉兵抗敌！",
          hint: state.council ? "民心 +10，420 名义勇加入民籍，另行征募。" : "全国民心 +10，首都义勇投军 +420",
        },
      ],
    };
    state.pendingEnvoy = envoy;
    state.envoyCooldown = state.turn + 30;
    state.nextEventAllowedTurn = Math.max(state.nextEventAllowedTurn || 0, state.turn + 21);
    events.push({ turn: state.turn, kind: "diplomacy", faction: player, text: `🔥 敌使压境：「${strongFoe.name}」遣傲使索贡，请主公定夺！` });
    return envoy;
  }

  // 3. Neighbor proposes Alliance / Joint Crusade against biggest common threat
  const biggestFoe = rivals
    .filter((r) => r.hostile)
    .sort((a, b) => b.stats.count - a.stats.count)[0];
  const partner = rivals
    .filter((r) => r.fk !== biggestFoe?.fk && trust(state,r.fk,player)>=-25 && (!r.treaty || r.treaty.kind === "truce"))
    .sort((a, b) => Number(b.neighbor) - Number(a.neighbor) || b.stats.count - a.stats.count)[0];

  if (partner && biggestFoe && partner.fk !== biggestFoe.fk) {
    const speaker = rulerSpeakerName(state, partner.fk);
    const envoy = {
      id: `envoy-alliance-${state.turn}`,
      kind: "joint_crusade",
      fromFaction: partner.fk,
      fromName: partner.name,
      speakerName: speaker,
      title: `${partner.name}秘使来访 · 合纵抗强`,
      icon: "🤝",
      quote: `「今${biggestFoe.name}坐大称雄，唇亡齿寒之忧近在眉睫！我主愿与贵部缔结十五旬攻守同盟，共献军粮 45 石以助北伐/东进大计！」`,
      payload: { partnerFk: partner.fk, enemyFk: biggestFoe.fk },
      choices: [
        {
          id: "accept_alliance",
          label: `歃血为盟 · 联军抗敌（与${partner.name}结盟 15 旬，获至多 45 粮）`,
          hint: "稳固侧翼防线，获盟友军粮支援并提升全军士气 +6",
        },
        {
          id: "truce_only",
          label: "仅签互不侵犯停战约（停战 12 旬，获礼金至多 30 钱）",
          hint: "保持外交灵活，不被盟约彻底捆绑",
        },
        {
          id: "decline_envoy",
          label: "婉拒来使 · 独断乾坤",
          hint: "维持现状，自身威望与士气微升 +4",
        },
      ],
    };
    state.pendingEnvoy = envoy;
    state.envoyCooldown = state.turn + 30;
    state.nextEventAllowedTurn = Math.max(state.nextEventAllowedTurn || 0, state.turn + 21);
    events.push({ turn: state.turn, kind: "diplomacy", faction: player, text: `🤝 秘使来访：「${partner.name}」遣使求结攻守同盟，请主公裁决！` });
    return envoy;
  }

  // 4. Trade & goodwill envoy
  const tradePartner = rivals[0];
  const speaker = rulerSpeakerName(state, tradePartner.fk);
  const envoy = {
    id: `envoy-trade-${state.turn}`,
    kind: "envoy_trade",
    fromFaction: tradePartner.fk,
    fromName: tradePartner.name,
    speakerName: speaker,
    title: `${tradePartner.name}商使通好 · 互市易粮`,
    icon: "💰",
    quote: `「两境虽各为其主，然商旅盐铁互通皆利社稷。外臣奉命前来商议互市易货，不知主公意下如何？」`,
    payload: { targetFk: tradePartner.fk },
    choices: [
      {
        id: "open_trade",
        label: "开启边关互市（获 +45 钱 / +35 粮，暂约 9 旬停战）",
        hint: "互惠双赢，迅速充盈国库与军粮",
      },
      {
        id: "gift_officers",
        label: "以商易马犒赏三军（全军将领忠义 +5，获 +25 钱）",
        hint: "收揽军心，强化麾下名将忠诚与满意度",
      },
      {
        id: "refuse_trade",
        label: "闭关禁商防其谍探",
        hint: "全境治安 +5，防范敌国渗透",
      },
    ],
  };
  state.pendingEnvoy = envoy;
  state.envoyCooldown = state.turn + 30;
  state.nextEventAllowedTurn = Math.max(state.nextEventAllowedTurn || 0, state.turn + 21);
  events.push({ turn: state.turn, kind: "diplomacy", faction: player, text: `💰 边关使节：「${tradePartner.name}」遣商使请求互市通好！` });
  return envoy;
}

/**
 * 玩家裁决 AI 外交使节的提议
 */
export function resolveEnvoyChoice(world, state, choiceIndex = 0) {
  const next = ensureV7State(structuredClone(state));
  const envoy = next.pendingEnvoy;
  if (!envoy) throw new Error("当前暂无待接见的外交使节。");
  const choice = envoy.choices?.[choiceIndex];
  if (!choice) throw new Error("无效的外交裁决选项。");

  const player = next.player;
  const fac = next.factions[player];
  const p = envoy.payload || {};
  let summary = "";

  if (envoy.kind === "peace_begging") {
    const rv = p.targetFk;
    const rvName = factionNameV2(world, next, rv);
    if (choice.id === "accept_peace") {
      const donor = next.factions[rv];
      p.tributeGold = Math.min(donor.treasury,p.tributeGold ?? 40);
      p.tributeGrain = Math.min(donor.grain,p.tributeGrain ?? 35);
      fac.treasury += p.tributeGold;
      fac.grain += p.tributeGrain;
      donor.treasury -= p.tributeGold;
      donor.grain -= p.tributeGrain;
      setTreaty(next, player, rv, "truce", 12);
      summary = `准「${rvName}」乞和，受贡 +${p.tributeGold}钱/+${p.tributeGrain}粮，缔结 12 旬停战约！`;
    } else if (choice.id === "demand_vassal") {
      const myCount = factionStats(next, player).count;
      const rvCount = factionStats(next, rv).count;
      if (rvCount <= 2 || myCount >= rvCount * 1.65) {
        next.vassals[rv] = { overlord: player, sinceTurn: next.turn };
        setTreaty(next, player, rv, "alliance", 999);
        summary = `👑 威加四海！「${rvName}」使节惊惧伏地，当庭奉表称臣成为我朝附庸！`;
      } else {
        fac.morale = clamp((fac.morale || 75) + 4, 20, 100);
        summary = `「${rvName}」尚不甘称臣，使节拂袖而去，双方战火延续。`;
      }
    } else {
      fac.morale = clamp((fac.morale || 75) + 8, 20, 100);
      for (const a of next.armies || []) {
        if (a.faction === player && a.troops > 0) a.rage = clamp((a.rage || 0) + 30, 0, 100);
      }
      summary = `严词斥退「${rvName}」和使，三军士气 +8、在野主力战意大涨！`;
    }
  } else if (envoy.kind === "hegemon_ultimatum") {
    const rv = p.targetFk;
    const rvName = factionNameV2(world, next, rv);
    if (choice.id === "pay_truce") {
      if (next.council && fac.treasury < (p.demandGold || 40)) throw Error("国库无力付清索贡。");
      const pay = Math.min(fac.treasury, p.demandGold || 40);
      fac.treasury -= pay;
      if (next.factions[rv]) next.factions[rv].treasury += pay;
      setTreaty(next, player, rv, "truce", 12);
      summary = `权宜向「${rvName}」献银 ${pay} 钱，换取 12 旬宝贵休兵发育期。`;
    } else {
      fac.morale = clamp((fac.morale || 75) + 10, 20, 100);
      const topCity = Object.values(next.cities).filter((c) => c.owner === player).sort((a, b) => b.troops - a.troops)[0];
      if (topCity) settleVolunteers(next,topCity,420);
      remember(next,rv,player,-12,"拒绝索贡");
      summary = next.council ? "拒绝索贡，民心提高 10，420 名义勇入籍待募。" : `当庭撕毁「${rvName}」傲慢檄文！全国民心 +10，${topCity ? cityNameV2(world, topCity.key) : "首都"}义勇投军 +420！`;
    }
  } else if (envoy.kind === "joint_crusade") {
    const partnerFk = p.partnerFk;
    const pName = factionNameV2(world, next, partnerFk);
    if (choice.id === "accept_alliance") {
      setTreaty(next, player, partnerFk, "alliance", 15);
      const aid = Math.min(45,next.factions[partnerFk].grain);
      next.factions[partnerFk].grain -= aid;
      fac.grain += aid;
      fac.morale = clamp((fac.morale || 75) + 6, 20, 100);
      summary = `与「${pName}」歃血结盟 15 旬！获赠盟军粮草 +${aid} 石、全军士气 +6。`;
    } else if (choice.id === "truce_only") {
      setTreaty(next, player, partnerFk, "truce", 12);
      const gift = Math.min(30,next.factions[partnerFk].treasury);
      next.factions[partnerFk].treasury -= gift;
      fac.treasury += gift;
      summary = `与「${pName}」签订 12 旬互不侵犯约，受赠聘礼 +${gift} 钱。`;
    } else {
      fac.morale = clamp((fac.morale || 75) + 4, 20, 100);
      summary = `婉拒「${pName}」合纵之议，独持乾纲，全军士气 +4。`;
    }
  } else {
    const rv = p.targetFk;
    const rvName = factionNameV2(world, next, rv);
    if (choice.id === "open_trade") {
      fac.treasury += 45;
      fac.grain += 35;
      if (!activeTreaty(next, player, rv)) setTreaty(next, player, rv, "truce", 9);
      summary = `与「${rvName}」互市通商，国库 +45 钱、军粮 +35 石，边疆暂安 9 旬。`;
    } else if (choice.id === "gift_officers") {
      fac.treasury += 25;
      for (const o of Object.values(next.officers || {})) {
        if (o.faction === player && !o.capturedBy) o.loyalty = clamp(o.loyalty + 5, 0, 100);
      }
      summary = `通商易马犒赏群臣：麾下众将忠义齐升 +5、国库净进 +25 钱！`;
    } else {
      for (const c of Object.values(next.cities || {})) {
        if (c.owner === player) c.publicOrder = clamp((c.publicOrder ?? 78) + 5, 0, 100);
      }
      summary = `严守关津防范敌探，全境治安提升 +5。`;
    }
  }

  next.pendingEnvoy = null;
  const ev = {
    turn: next.turn,
    kind: "diplomacy",
    faction: player,
    text: `${envoy.icon} 【使节定议】${summary}`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}
