import {captureCrown} from "./crown.js";
import {beginRealm,finishRealm,validRealm,openRealm} from "./realm.js";
import {fieldView} from "./recon.js";
import { settleBattles } from "./aftermath.js";
import { settleHouse } from "./house.js";
import { musterTarget, recordBorderChanges, remember, reviewStrategies, trust } from "./strategy.js";
import { recallColumn, columnsAgainst, defensiveFloor, findRelief, threatsTo, withdrawCutColumn } from "./general-staff.js";
import {gatherBehindLine} from "./general-staff.js";
import {supervise} from "./regency.js";
import {settlePacts} from "./compacts.js";
import {enemyRuses,sighting} from "./signals.js";
import {reap} from "./province.js";
import {reign} from "./succession.js";
import {validDynasty,openMonth,reserveOrder,watchCouncil} from "./dynasty.js";
import {runFronts} from "./expeditions.js";
import {settleFields,reduceGroups,equip} from "./seasons.js";
import { commandDefence, warCabinet } from "./defence.js";
import { runPrefectures } from "./prefectures.js";
import { settleUnrest } from "./unrest.js";
import { settlePopulation, closeAccounts } from "./households.js";
// 经略三国 3.0 — 核心大战略仿真引擎
// 特性：旬制双轨节奏 / 地图在途军团行军与阵前绞杀 / 跨回合围城 / 历史事件天子玉玺 / 名将战法与贤才寻访 / 后勤协同合围

import {
  AWAKENED_TITLES, CITY_POLICIES, CITY_SPECIALTIES, DEFENSE_TRAPS, DEKADS_PER_SEASON, DIFFICULTY_MODES,
  FACTION_PREFERRED_TROOP, FORMATIONS_V2, MIN_DISPATCH_TROOPS, MIN_GARRISON_LEAVE, NATIONAL_DECREES_V2,
  REGIONAL_DEFAULT_TROOP, SIEGE_DEFENSE_MODES, SIEGE_STANCES, TROOP_TYPES, WEATHER_CATALOG,
  activeTreaty, armyWorldPosition, availableOfficersInCity, campaignMarchGrain, canTransitCity, cityByKey, cityNameV2,
  citySpecialtyV2, clamp, computeMarchDekads, createArmyRecord, edgeDekadsRequired, edgeDistance,
  edgeKey, eraByYearV2, expeditionGarrison, factionNameV2, findRoadPath, forecastDispatch, formatCalendar, hashStr,
  imperialRankForCities, initialEmperorCity, isHostileV2, returnOfficerHome, roadTerrain,
  troopCounterEffect,
} from "./constants.js";
import { officerMeta } from "../traits.js";
import { assessExpedition } from "./expedition.js";
import {
  ensurePhase2State, evaluateBondBonus, hasDecree, planAiPhase2Dekad, resolveFortsOnMove,
} from "./systems.js";
import {
  spawnWanderingHeroes, staffRivalFront, tickOfficerTransfers, triggerArmyArt,
} from "./arts.js";
import {
  initialSealFaction, maybeTriggerEvent,
} from "./events.js";
import {
  recordBattleReport, recordHistorySnapshot,
} from "./chronicle.js";
import {
  aiPersonalityFor, processSupplyLinksMonthly, updateAntiHegemonCoalition,
} from "./theater.js";
import {
  CITY_BUILDINGS_V4, CITY_TIERS_V4, COURT_OFFICES_V4, PRESTIGE_RANKS_V4, TAX_LEVELS_V4,
  appointCourtOffice, buildingBuildDekads, buildingUpgradeCost, checkThreeKingdomsClimax,
  cityTierInfo, computeCourtBonuses, computeFactionPrestige, computeRegionalGovernorBonus,
  ensureV4State, estimateFactionEconomy, prestigeRankForFaction, setTaxLevel,
  tickCityConstructions, upgradeCityBuilding,
} from "./court.js";
import {
  approveAllRecommended, buildCabinetBriefings,
  dismissCabinetProposal, executeCabinetProposal, refreshCabinetInbox, runAutoGovernanceMonthly,
  setAutoGovernance,
} from "./cabinet.js";
import {
  AUTO_PAUSE_MODES, CORPS_MISSIONS, GOVERNOR_DIRECTIVES, applyCityRecruitment, appointRegionalGovernor,
  assignCityToCorps, createCorps, disbandCorps, getCorpsForCity, getOfficersInCorps,
  getPlayerRegions, previewCityRecruit, previewSmartDispatch, recallOfficerFromCorps,
  recruitCityTroops, runPlayerCorpsDekad, runRegionalGovernorsMonthly, sendOfficerToCorps,
  setAutoPauseMode, smartAutoDispatch as smartAutoDispatchCore, tickCityRecruitment, updateCorps,
} from "./delegation.js";
import {
  OFFICER_ARCHETYPES_V6, TREASURES_V6, awardRandomTreasure, computeOfficerSatisfaction,
  grantTreasure, initTreasuresV6, lootOfficerTreasures, maybeTriggerDuel, officerArchetype,
  officerTreasureBonus, resolveDuelChoice, revokeTreasure, tickOfficerSatisfactionMonthly,
} from "./treasures.js";
import {
  FACTION_DOCTRINES_V6, activateFactionDoctrine, annexVassal, claimMissionReward,
  countControlledAndVassalCities, demandVassalage, evaluateCampaignMissions, evaluateVassalDemand,
  factionDoctrineFor, getPlayerVassals, initCampaignMissions, processVassalsMonthly,
  releaseVassal,
} from "./factions.js";
import {
  ELITE_UNITS_V7, REFORM_BRANCHES_V7, REFORM_TREE_V7, adoptReform, assignCityEliteUnit,
  availableEliteUnits, computeReformBonuses, ensureV7State, hasReform, nativeEliteForFaction,
  tickReformPointsMonthly,
} from "./reforms.js";
import {
  SPY_OPS_V7, executeSpyOp, getSpyInCity, maxSpySlots, plantSpy, recallSpy,
  requiredInfiltration, tickSpiesDekad,
} from "./espionage.js";
import {
  maybeTriggerAiEnvoy, resolveEnvoyChoice,
} from "./envoys.js";
import {
  TACTICAL_COMMANDS_V7, applyTacticalBattleOutcome, autoResolveTacticalSpec,
  buildTacticalBattleSpec, mountTacticalBattleCanvas,
} from "./tactical.js";
import {
  HERO_PORTRAIT_FILES, heroPortraitUrl, renderFactionCrestHtml, renderOfficerAvatarHtml,
} from "./portraits.js";
import {
  COMBAT_WIDTH_V8, RECRUIT_MODES_V8, TACTICAL_STANCES_V8, TRAINING_TIERS_V8, blendTraining,
  cityManpowerStats, drillCityTroops, effectiveEngagedTroops, ensureV8State, fatigueEffectFor,
  tacticalStanceBonus, tickCityManpowerAndTrainingMonthly, trainingTierFor,
} from "./warfare.js";
import {
  canDispatchColumn, councilArrival, councilEmergencySupply, enableCouncil, fundCouncilWork, orderedFronts, recordCouncilOffensive, registerCouncilTransfers,
  setCouncilRivals, settleCouncilAdministration, settleCouncilStory, validateCouncil,
} from "./national-council.js";

export {
  MIN_DISPATCH_TROOPS, MIN_GARRISON_LEAVE, activeTreaty, armyWorldPosition,
  availableOfficersInCity, canTransitCity, cityByKey, cityNameV2, computeMarchDekads,
  createArmyRecord, edgeDekadsRequired, edgeDistance, eraByYearV2, factionNameV2,
  findRoadPath, forecastDispatch, initialEmperorCity, isHostileV2, isVassalRelation,
  returnOfficerHome,
} from "./constants.js";
export {
  buildFort, canBuildFort, castStratagem, cityBonds, demolishFort, enactDecree, ensurePhase2State,
  evaluateDeal, fortOnEdge, bribeDefection, hasDecree, proposeDeal, repairFort, sowDiscord,
  stratagemCooldownLeft,
} from "./systems.js";
export {
  BATTLE_ARTS_V3, WANDERING_HEROES_V3, officerBattleArt, recruitWanderingOfficer, transferOfficer,
  triggerArmyArt,
} from "./arts.js";
export {
  EMPEROR_EDICTS_V3, HISTORICAL_EVENTS_V3, issueImperialEdict, resolveEventChoice,
} from "./events.js";
export {
  AI_PERSONALITIES_V3, aiPersonalityFor, batchSetCityPolicy, clearSupplyLink,
  launchCoordinatedAttack, planCoordinatedAttack, setSupplyLink,
} from "./theater.js";
export {
  renderDiploMatrixHtml, renderHallOfFameHtml, renderPowerChartSvg, renderReplayMapSvg,
} from "./chronicle.js";
export {
  CITY_BUILDINGS_V4, CITY_TIERS_V4, COURT_OFFICES_V4, PRESTIGE_RANKS_V4, TAX_LEVELS_V4,
  appointCourtOffice, buildingBuildDekads, buildingUpgradeCost, cityTierInfo, computeCourtBonuses,
  computeFactionPrestige, computeRegionalGovernorBonus, estimateFactionEconomy,
  prestigeRankForFaction, setTaxLevel, upgradeCityBuilding,
} from "./court.js";
export {
  buildCabinetBriefings, dismissCabinetProposal, refreshCabinetInbox,
  setAutoGovernance,
} from "./cabinet.js";
export {
  AUTO_PAUSE_MODES, CORPS_MISSIONS, GOVERNOR_DIRECTIVES, appointRegionalGovernor,
  assignCityToCorps, createCorps, disbandCorps, getCorpsForCity, getOfficersInCorps,
  getPlayerRegions, previewCityRecruit, previewSmartDispatch, recallOfficerFromCorps,
  recruitCityTroops, sendOfficerToCorps, setAutoPauseMode, updateCorps,
} from "./delegation.js";
export {
  OFFICER_ARCHETYPES_V6, TREASURES_V6, computeOfficerSatisfaction, grantTreasure, initTreasuresV6,
  maybeTriggerDuel, officerArchetype, officerTreasureBonus, resolveDuelChoice, revokeTreasure,
} from "./treasures.js";
export {
  FACTION_DOCTRINES_V6, activateFactionDoctrine, annexVassal, claimMissionReward,
  countControlledAndVassalCities, demandVassalage, evaluateCampaignMissions, evaluateVassalDemand,
  factionDoctrineFor, getPlayerVassals, initCampaignMissions, releaseVassal,
} from "./factions.js";
export {
  ELITE_UNITS_V7, REFORM_BRANCHES_V7, REFORM_TREE_V7, adoptReform, assignCityEliteUnit,
  availableEliteUnits, computeReformBonuses, ensureV7State, hasReform, nativeEliteForFaction,
} from "./reforms.js";
export {
  SPY_OPS_V7, executeSpyOp, getSpyInCity, maxSpySlots, plantSpy, recallSpy, requiredInfiltration,
} from "./espionage.js";
export {
  maybeTriggerAiEnvoy, resolveEnvoyChoice,
} from "./envoys.js";
export {
  TACTICAL_COMMANDS_V7, applyTacticalBattleOutcome, autoResolveTacticalSpec,
  buildTacticalBattleSpec, mountTacticalBattleCanvas,
} from "./tactical.js";
export {
  HERO_PORTRAIT_FILES, heroPortraitUrl, renderFactionCrestHtml, renderOfficerAvatarHtml,
} from "./portraits.js";
export {
  COMBAT_WIDTH_V8, RECRUIT_MODES_V8, TACTICAL_STANCES_V8, TRAINING_TIERS_V8, blendTraining,
  cityManpowerStats, drillCityTroops, effectiveEngagedTroops, ensureV8State, fatigueEffectFor,
  tacticalStanceBonus, tickCityManpowerAndTrainingMonthly, trainingTierFor,
} from "./warfare.js";

export const V2_VERSION = 2;

export function checkSupplyLine(world, state, army) {
  const curPair = [army.from, army.to].sort().join(":");
  const interceptedBehind = (state.armies || []).some((other) => {
    if (other.id === army.id || other.troops <= 0 || !isHostileV2(state, army.faction, other.faction)) return false;
    if (other.stance === "besiege") return other.targetCity === army.from;
    const otherPair = [other.from, other.to].sort().join(":");
    return otherPair === curPair && (
      (other.from === army.from && other.progress < army.progress)
      || (other.from === army.to && 1 - other.progress < army.progress)
    );
  });
  if (interceptedBehind) return false;

  const curFort = state.forts?.[edgeKey(army.from, army.to)];
  if (curFort?.kind === "depot" && (curFort.faction === army.faction || activeTreaty(state, curFort.faction, army.faction)?.kind === "alliance")) {
    return true;
  }

  const depot = army.depot || army.route?.[0];
  if (!depot || !canTransitCity(state, army.faction, depot)) return false;
  if (!canTransitCity(state, army.faction, army.from)) return false;

  if (depot === army.from) return true;
  const path = findRoadPath(world, state, army.faction, depot, army.from, { allowEnemyEnd: false, maxHops: 10 });
  if (!path) return false;

  for (let i = 1; i < path.length - 1; i += 1) {
    if (state.sieges?.[path[i]]) return false;
  }
  return true;
}

function chooseSeasonalWeather(seasonKey, turn) {
  const pool = WEATHER_CATALOG[seasonKey] || WEATHER_CATALOG.spring;
  const idx = (Math.floor(turn / DEKADS_PER_SEASON) + (seasonKey === "summer" ? 1 : 0)) % pool.length;
  return pool[idx % pool.length];
}

function assignInitialCityStats(world, era, cityKey, owner) {
  const cityMeta = cityByKey(world, cityKey);
  const isCapital = owner && Object.values(era.ownership).filter((f) => f === owner).length >= 1
    && era.factions.some((f) => f.key === owner)
    && world.cities.find((c) => c.key === cityKey && era.ownership[c.key] === owner);
  const regional = REGIONAL_DEFAULT_TROOP[cityMeta?.region] || "infantry";
  const pref = FACTION_PREFERRED_TROOP[owner];
  const h = hashStr(`${era.year}:${cityKey}`);
  const ownedCount = Object.values(era.ownership).filter((f) => f === owner).length;
  const baseTroops = clamp(Math.round(1450 + (h % 950) + (ownedCount <= 2 ? 750 : 0)), 1350, 3200);
  const wallMax = clamp(420 + (cityMeta?.links?.length >= 5 ? 110 : 0) + (h % 140), 400, 680);
  const troopType = pref && (h % 3 !== 0) ? pref : regional;
  return {
    key: cityKey,
    region: cityMeta?.region || "中原与淮北",
    owner,
    troops: isCapital ? baseTroops + 150 : baseTroops,
    troopType,
    wall: wallMax,
    wallMax,
    foodReserve: 100,
    morale: 82,
    policy: "balanced",
    governor: null,
    commander: null,
    trap: null,
    siegeDefense: "hold",
    specialty: citySpecialtyV2(cityKey),
    level: clamp(1 + (h % 2), 1, 3),
    buildings: {
      farm: 1,
      market: 1,
      workshop: (h % 3 === 0) ? 1 : 0,
      academy: (h % 4 === 0) ? 1 : 0,
    },
    publicOrder: 78,
  };
}

export function createGameV2(world, year, playerFaction, { difficulty = "standard", council = false, shanhe = false, seed = 0 } = {}) {
  const era = eraByYearV2(world, year);
  const player = era.factions.some((f) => f.key === playerFaction) ? playerFaction : era.factions[0].key;
  const diff = DIFFICULTY_MODES[difficulty] ? difficulty : "standard";

  const factions = {};
  for (const f of era.factions) {
    const baseT = f.stats?.[0] ?? 100;
    const baseG = f.stats?.[1] ?? 90;
    const isPlayer = f.key === player;
    const eco = isPlayer ? DIFFICULTY_MODES[diff].playerEconomy : 1;
    factions[f.key] = {
      key: f.key,
      name: f.name,
      trait: f.trait || "雄踞一方",
      treasury: Math.round(baseT * 1.45 * eco),
      grain: Math.round(baseG * 2.1 * eco),
      morale: f.stats?.[2] ?? 72,
    };
  }

  const cities = {};
  for (const c of world.cities) {
    const owner = era.ownership[c.key];
    cities[c.key] = assignInitialCityStats(world, era, c.key, owner);
  }

  const ownedByFaction = {};
  for (const c of world.cities) {
    const ow = cities[c.key].owner;
    if (!ownedByFaction[ow]) ownedByFaction[ow] = [];
    ownedByFaction[ow].push(c.key);
  }

  const officers = {};
  const officersByFaction = {};
  for (const raw of era.officers) {
    if (raw.reserve) continue;
    const meta = officerMeta(raw);
    const cityPool = ownedByFaction[raw.faction] || [];
    const list = (officersByFaction[raw.faction] ??= []);
    const assignedCity = cityPool.length ? cityPool[list.length % cityPool.length] : null;
    const loyaltyBase = raw.name === factions[raw.faction]?.name ? 100 : clamp(80 + (hashStr(raw.key) % 16), 78, 96);
    const obj = {
      key: raw.key,
      faction: raw.faction,
      name: raw.name,
      governance: raw.governance,
      command: raw.command,
      might: meta.might,
      intellect: meta.intellect,
      traits: meta.traits.map((t) => t.id),
      title: meta.title || "",
      seal: meta.seal,
      city: assignedCity,
      armyId: null,
      transferringTo: null,
      loyalty: loyaltyBase,
      merit: 0,
      wins: 0,
      defenses: 0,
      captures: 0,
      awakenedTitle: null,
      injuredDekads: 0,
      capturedBy: null,
    };
    officers[raw.key] = obj;
    list.push(obj);
  }

  for (const [factionKey, cityKeys] of Object.entries(ownedByFaction)) {
    const pool = (officersByFaction[factionKey] || []).slice();
    const borderCities = cityKeys.filter((ck) => cityByKey(world, ck).links.some((nb) => cities[nb].owner !== factionKey));
    const orderedCities = [...borderCities, ...cityKeys.filter((ck) => !borderCities.includes(ck))];
    const byCmd = pool.slice().sort((a, b) => b.command - a.command);
    const byGov = pool.slice().sort((a, b) => b.governance - a.governance);
    const used = new Set();

    for (const ck of orderedCities) {
      const cmd = byCmd.find((o) => !used.has(o.key));
      if (cmd) {
        cities[ck].commander = cmd.key;
        cmd.city = ck;
        used.add(cmd.key);
      }
    }
    for (const ck of orderedCities) {
      const gov = byGov.find((o) => !used.has(o.key));
      if (gov) {
        cities[ck].governor = gov.key;
        gov.city = ck;
        used.add(gov.key);
      }
    }
  }

  const cal = formatCalendar(year, 0);
  const weather = chooseSeasonalWeather(cal.seasonKey, 0);
  const emperorCity = initialEmperorCity(year);

  const state = {
    version: V2_VERSION,
    year,
    turn: 0,
    player,
    difficulty: diff,
    weather,
    nextArmySeq: 1,
    factions,
    cities,
    officers,
    armies: [],
    sieges: {},
    forts: {},
    stratagemCooldowns: {},
    decrees: {},
    emperorCity,
    sealFaction: null,
    pendingEvent: null,
    triggeredEvents: [],
    eventCooldowns: {},
    nextEventAllowedTurn: 0,
    cabinetInbox: [],
    wanderingOfficers: [],
    triggeredWanderingIds: [],
    officerTransfers: [],
    supplyLinks: {},
    battleReports: [],
    historySnapshots: [],
    coalitionAlertLevel: 0,
    edictCooldown: 0,
    treaties: [],
    captives: [],
    events: [{ turn: 0, kind: "system", text: `建元伊始：${era.title}剧本开启，我方执掌「${factions[player].name}」。每回合以「一旬」推进战局，大军沿官道实景行军与跨旬围城。` }],
    lastTurnEvents: [],
    outcome: "ongoing",
  };
  state.sealFaction = initialSealFaction(state, year);
  ensureV8State(state);
  initTreasuresV6(state);
  initCampaignMissions(world, state);
  spawnWanderingHeroes(world, state, []);
  refreshCabinetInbox(world, state);
  recordHistorySnapshot(world, state);
  return shanhe ? openRealm(world,enableCouncil(state),"sovereign","balance",seed) : council ? enableCouncil(state) : state;
}

export function smartAutoDispatch(world, state, opts) {
  return smartAutoDispatchCore(world, state, opts, dispatchArmy);
}

export function dispatchArmy(world, state, { from, to, officer, deputy = null, formation = "heyi", troops, troopType, stance, siegeStance = "storm" }) {
  const next = ensurePhase2State(structuredClone(state));
  if (next.outcome !== "ongoing") throw new Error("战局已终结。");
  const fromCity = next.cities[from];
  const toCity = next.cities[to];
  if (!fromCity || !toCity) throw new Error("请选择有效城池。");
  const faction = fromCity.owner;
  if (faction !== next.player) throw new Error("仅可调度己方城池兵马。");

  const offObj = next.officers[officer];
  if (!offObj || offObj.faction !== faction || offObj.city !== from || offObj.armyId || offObj.injuredDekads > 0 || offObj.capturedBy) {
    throw new Error("所选将领当前无法自该城出征。");
  }
  let depObj = null;
  if (deputy) {
    if (deputy === officer) throw new Error("副将不可与主将同为一人。");
    depObj = next.officers[deputy];
    if (!depObj || depObj.faction !== faction || depObj.city !== from || depObj.armyId || depObj.injuredDekads > 0 || depObj.capturedBy) {
      throw new Error("所选副将当前无法自该城随军出征。");
    }
  }
  const amount = Math.floor(Number(troops));
  if (!Number.isFinite(amount) || amount < MIN_DISPATCH_TROOPS) {
    throw new Error(`出征兵力至少需 ${MIN_DISPATCH_TROOPS} 人。`);
  }
  const garrison = expeditionGarrison(next, fromCity);
  if (fromCity.troops - amount < garrison) {
    throw new Error(`出发城须至少留守 ${garrison} 名守军。`);
  }
  const resolvedType = TROOP_TYPES[troopType] ? troopType : fromCity.troopType;
  const resolvedForm = FORMATIONS_V2[formation] ? formation : "heyi";
  const fc = forecastDispatch(world, next, { from, to, troops: amount, troopType: resolvedType, officer: offObj, formation: resolvedForm });
  if (!fc.ok) throw new Error(fc.reason);
  if (next.factions[faction].grain < fc.grainCost) {
    throw new Error(`军粮不足，出征需准备 ${fc.grainCost} 石随军粮草。`);
  }

  const finalStance = stance || (fc.isFriendlyDest ? "reinforce" : "attack");
  fromCity.troops -= amount;
  if (fromCity.commander === offObj.key || fromCity.commander === depObj?.key) {
    if (fromCity.commander === offObj.key) fromCity.commander = null;
    if (depObj && fromCity.commander === depObj.key) fromCity.commander = null;
  }
  if (fromCity.governor === offObj.key) fromCity.governor = null;
  if (depObj && fromCity.governor === depObj.key) fromCity.governor = null;
  offObj.city = null;
  if (depObj) depObj.city = null;
  next.factions[faction].grain -= fc.grainCost;

  const citySpecId = fromCity.specialty || citySpecialtyV2(from);
  const specTag = (citySpecId === "horse" && resolvedType === "cavalry")
    || (citySpecId === "shipyard" && resolvedType === "navy")
    || (citySpecId === "arsenal" && resolvedType === "siege")
    ? citySpecId : null;

  const army = createArmyRecord(world, next, {
    faction,
    from,
    route: fc.route,
    officerKey: offObj.key,
    deputyKey: depObj?.key || null,
    troops: amount,
    troopType: resolvedType,
    stance: finalStance,
    siegeStance: SIEGE_STANCES[siegeStance] ? siegeStance : "storm",
    formation: resolvedForm,
  });
  army.specialtyTag = specTag;
  army.eliteUnit = fromCity.eliteUnit || null;
  army.training = Number.isFinite(fromCity.training) ? fromCity.training : 52;
  if(next.council)army.training=Math.max(12,army.training-equip(fromCity,resolvedType,amount));
  army.fatigue = 0;
  offObj.armyId = army.id;
  if (depObj) depObj.armyId = army.id;
  next.armies.push(army);

  const verb = finalStance === "reinforce" ? "星夜驰援" : "挥师出征";
  const depTxt = depObj ? `（副将${depObj.name} · ${FORMATIONS_V2[resolvedForm].name}）` : `（${FORMATIONS_V2[resolvedForm].name}）`;
  const text = `${offObj.name}${depTxt}率 ${amount.toLocaleString()} ${TROOP_TYPES[resolvedType].name}自${cityNameV2(world, from)}${verb}${cityNameV2(world, to)}（预计 ${fc.dekads} 旬抵达）。`;
  const ev = { turn: next.turn, kind: "dispatch", faction, city: to, pos: cityByKey(world, from).position, text };
  next.events = [...next.events, ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

export function rankProgressForFaction(state, faction = state.player) {
  const cityCount = Object.values(state.cities || {}).filter((c) => c.owner === faction).length;
  const pRank = prestigeRankForFaction(state, faction);
  return {
    cityCount,
    ...imperialRankForCities(cityCount),
    prestige: pRank.prestige,
    prestigeRank: pRank.current,
    nextPrestigeRank: pRank.nextRank,
    rankIndex: pRank.rankIndex,
  };
}

export function approveCabinetProposal(world, state, proposalId) {
  return executeCabinetProposal(world, state, proposalId, {
    dispatchEmergencyReinforce,
    resolveCaptive,
  });
}

export function approveAllCabinet(world, state) {
  return approveAllRecommended(world, state, {
    dispatchEmergencyReinforce,
    resolveCaptive,
  });
}

export function redirectArmy(world, state, armyId, { targetCity, stance, siegeStance }) {
  const next = ensurePhase2State(structuredClone(state));
  const army = next.armies.find((a) => a.id === armyId);
  if (!army) throw new Error("未找到对应在途军团。");
  if (army.faction !== next.player) throw new Error("不可干预敌国军团军令。");

  if (siegeStance && SIEGE_STANCES[siegeStance]) {
    army.siegeStance = siegeStance;
  }

  if (stance === "retreat") {
    army.engagedWith = null;
    army.engageRounds = 0;
    const ownedCities = Object.values(next.cities).filter((c) => c.owner === army.faction);
    if (!ownedCities.length) throw new Error("我方已无撤军去处。");
    // Nearest friendly city from army.from or army.to
    let bestPath = null;
    for (const c of ownedCities) {
      if (c.key === army.from) {
        bestPath = [army.to, army.from];
        break;
      }
      const p = findRoadPath(world, next, army.faction, army.from, c.key, { allowEnemyEnd: false });
      if (p && (!bestPath || p.length < bestPath.length)) bestPath = p;
    }
    if (!bestPath) {
      // Fallback to direct hop toward army.depot or army.from
      army.stance = "retreat";
      const prevFrom = army.from;
      army.from = army.to;
      army.to = prevFrom;
      army.targetCity = prevFrom;
      army.route = [army.from, prevFrom];
      army.step = 0;
      army.progress = Math.max(0.05, 1 - army.progress);
    } else {
      // Remove from active siege if it was besieging
      if (army.stance === "besiege") {
        const s = next.sieges[army.targetCity];
        if (s) s.attackerArmyIds = s.attackerArmyIds.filter((id) => id !== army.id);
        army.from = army.targetCity;
        army.to = bestPath[0] === army.targetCity ? bestPath[1] : bestPath[0];
        army.progress = 0.08;
      } else {
        const curFrom = army.from;
        army.from = army.to;
        army.to = curFrom;
        army.progress = Math.max(0.06, 1 - army.progress);
      }
      army.stance = "retreat";
      army.route = bestPath[0] === army.from ? bestPath : [army.from, ...bestPath.filter((x) => x !== army.from)];
      army.step = 0;
      army.targetCity = army.route[army.route.length - 1];
      if (army.route.length >= 2) army.to = army.route[1];
    }
    army.edgeDekads = edgeDekadsRequired(world, army.from, army.to, army.troopType, next.weather, next.officers[army.officer], army.formation || "heyi");
    const offName = next.officers[army.officer]?.name || "大军";
    const ev = { turn: next.turn, kind: "order", faction: army.faction, text: `${offName}部受命班师回撤 ${cityNameV2(world, army.targetCity)}。` };
    next.events = [...next.events, ev].slice(-80);
    return next;
  }

  if (targetCity && targetCity !== army.targetCity) {
    const startNode = army.progress >= 0.5 ? army.to : army.from;
    const baseNode = canTransitCity(next, army.faction, startNode) ? startNode : army.from;
    const newRoute = findRoadPath(world, next, army.faction, baseNode, targetCity, { allowEnemyEnd: true });
    if (!newRoute) throw new Error("所选改道目标当前无道路可通。");
    const toCity = next.cities[targetCity];
    const isFriendly = canTransitCity(next, army.faction, targetCity);
    if (!isFriendly && activeTreaty(next, army.faction, toCity.owner)) {
      throw new Error("停战或盟约期内不可改道进攻该城。");
    }
    if (army.stance === "besiege" && next.sieges[army.targetCity]) {
      next.sieges[army.targetCity].attackerArmyIds = next.sieges[army.targetCity].attackerArmyIds.filter((id) => id !== army.id);
    }
    army.engagedWith = null;
    army.engageRounds = 0;
    army.route = newRoute;
    army.step = 0;
    army.from = newRoute[0];
    army.to = newRoute[1];
    army.targetCity = targetCity;
    army.stance = isFriendly ? "reinforce" : "attack";
    army.progress = 0.1;
    army.edgeDekads = edgeDekadsRequired(world, army.from, army.to, army.troopType, next.weather, next.officers[army.officer], army.formation || "heyi");
    const offName = next.officers[army.officer]?.name || "大军";
    const ev = { turn: next.turn, kind: "order", faction: army.faction, text: `${offName}部奉命就地改道，直趋${cityNameV2(world, targetCity)}！` };
    next.events = [...next.events, ev].slice(-80);
  }
  return next;
}

export function setCityPolicy(state, cityKey, policyId) {
  if (!CITY_POLICIES[policyId]) throw new Error("未知治城方针。");
  const next = structuredClone(state);
  const city = next.cities[cityKey];
  if (!city || city.owner !== next.player) throw new Error("仅可调整己方城池方针。");
  city.policy = policyId;
  delete city.regionalPolicy;
  return next;
}

export function setCityTroopType(state, cityKey, troopType) {
  const spec = TROOP_TYPES[troopType];
  if (!spec) throw new Error("未知兵种。");
  const next = ensurePhase2State(structuredClone(state));
  const city = next.cities[cityKey];
  if (!city || city.owner !== next.player) throw new Error("仅可整编己方城池驻军。");
  if (city.troopType === troopType) return next;
  const citySpec = CITY_SPECIALTIES[city.specialty];
  const cost = citySpec?.troopBoost === troopType ? Math.max(4, Math.round(spec.reequipCost * (citySpec.costMult ?? 1))) : spec.reequipCost;
  if (next.factions[next.player].treasury < cost) {
    throw new Error(`换装「${spec.name}」需国库 ${cost} 钱。`);
  }
  next.factions[next.player].treasury -= cost;
  city.troopType = troopType;
  return next;
}

export function layCityTrap(state, cityKey, trapId) {
  const trap = DEFENSE_TRAPS[trapId];
  if (!trap) throw new Error("未知城外伏兵/工事。");
  const next = structuredClone(state);
  const city = next.cities[cityKey];
  if (!city || city.owner !== next.player) throw new Error("仅可在己方城池外设伏。");
  if (next.sieges[cityKey]) throw new Error("城池已被围困，难以出城铺设工事。");
  if (next.factions[next.player].treasury < trap.cost) {
    throw new Error(`布设「${trap.name}」需 ${trap.cost} 钱。`);
  }
  next.factions[next.player].treasury -= trap.cost;
  city.trap = { id: trap.id, expiresTurn: next.turn + 12 };
  return next;
}

export function setCitySiegeDefense(state, cityKey, modeId) {
  if (!SIEGE_DEFENSE_MODES[modeId]) throw new Error("未知守城战法。");
  const next = structuredClone(state);
  const city = next.cities[cityKey];
  if (!city || city.owner !== next.player) throw new Error("仅可下令己方守军。");
  city.siegeDefense = modeId;
  return next;
}

export function appointOfficer(state, cityKey, role, officerKey) {
  if (!["governor", "commander"].includes(role)) throw new Error("未知官职。");
  const next = structuredClone(state);
  const city = next.cities[cityKey];
  if (!city || city.owner !== next.player) throw new Error("仅可任免己方城池官员。");
  if (!officerKey) {
    city[role] = null;
    return next;
  }
  const off = next.officers[officerKey];
  if (!off || off.faction !== next.player || off.armyId || off.capturedBy || off.transferringTo) {
    throw new Error("所选将领当前不在空闲可任状态。");
  }
  // Remove officer from old post
  for (const c of Object.values(next.cities)) {
    if (c.governor === officerKey) c.governor = null;
    if (c.commander === officerKey) c.commander = null;
  }
  off.city = cityKey;
  city[role] = officerKey;
  if (next.council) city.commission = officerKey;
  return next;
}

export function rewardOfficer(state, officerKey) {
  const next = structuredClone(state);
  const off = next.officers[officerKey];
  if (!off || off.faction !== next.player) throw new Error("仅可赏赐己方将领。");
  if (next.factions[next.player].treasury < 10) throw new Error("赏赐重臣需 10 钱。");
  next.factions[next.player].treasury -= 10;
  off.loyalty = clamp(off.loyalty + 14, 0, 100);
  if (off.armyId) {
    const army = next.armies.find((a) => a.id === off.armyId);
    if (army) army.morale = clamp(army.morale + 8, 20, 100);
  }
  return next;
}

export function dispatchEmergencyReinforce(world, state, targetCityKey, region = null) {
  const target = state.cities[targetCityKey];
  if (!target || target.owner !== state.player) throw new Error("仅可对己方城池调拨紧急援军。");
  if (!canDispatchColumn(state)) throw new Error("本月战区调拨额度已用完。");

  const candidates = [];
  for (const c of Object.values(state.cities)) {
    if (c.key === targetCityKey || c.owner !== state.player || state.sieges[c.key]) continue;
    if (region && (c.region !== region || state.armies.some(a=>a.targetCity===c.key && a.stance==="attack"))) continue;
    if (c.troops < 1300) continue;
    const availOff = availableOfficersInCity(state, c.key, state.player)[0];
    if (!availOff) continue;
    const route = findRoadPath(world, state, state.player, c.key, targetCityKey, { allowEnemyEnd: false, maxHops: 4 });
    if (!route) continue;
    candidates.push({ city: c, officer: availOff, route, surplus: c.troops - 500 });
  }
  candidates.sort((a, b) => a.route.length - b.route.length || b.surplus - a.surplus);
  const pick = candidates[0];
  if (!pick) throw new Error("邻近 4 城内暂无富余兵马及空闲将领可派援。");

  const sendTroops = clamp(Math.round(pick.surplus * 0.65), 400, 1800);
  return dispatchArmy(world, state, {
    from: pick.city.key,
    to: targetCityKey,
    officer: pick.officer.key,
    troops: sendTroops,
    troopType: pick.city.troopType,
    stance: "reinforce",
  });
}

export function executeDiplomacy(world, state, targetFaction, kind, extra = {}) {
  const next = structuredClone(state);
  const f = next.factions[next.player];
  const rival = next.factions[targetFaction];
  if (!rival || targetFaction === next.player) throw new Error("目标势力无效。");

  if (["truce","alliance"].includes(kind) && trust(state, targetFaction, state.player) < -25)
    throw Error("对方记得失约与攻城之事。先在诸侯册遣使修好。");
  if (next.council && ["truce","alliance"].includes(kind)) {
    const attacking = next.armies.filter(a=>a.troops>0 && ["attack","besiege"].includes(a.stance)
      && ((a.faction===targetFaction && next.cities[a.targetCity]?.owner===next.player)
        || (a.faction===next.player && next.cities[a.targetCity]?.owner===targetFaction)));
    const advantage = attacking.some(a=>a.faction===targetFaction && !a.supplyCut
      && (a.stance==="besiege" || a.troops>next.cities[a.targetCity].troops));
    if (advantage && (rival.fatigue||0)<48 && rival.grain>=45)
      throw Error(rival.name+"正占上风，拒绝议和。先解围、截粮或等其疲惫。");
    for (const a of attacking) {
      if (!recallColumn(world,next,a,[], "双方议和")) throw Error("尚有部队无路可撤，暂不能缔约。");
    }
  }
  if (kind === "truce") {
    if (activeTreaty(next, next.player, targetFaction)) throw new Error("双方已有有效盟约或停战条约。");
    if (f.treasury < 15) throw new Error("遣使停战需礼金 15 钱。");
    f.treasury -= 15;
    next.treaties.push({ kind: "truce", sides: [next.player, targetFaction].sort(), expires: next.turn + 18 });
    const ev = { turn: next.turn, kind: "diplomacy", text: `与「${rival.name}」缔结半年期（18 旬）停战和约，暂稳边防。` };
    next.events = [...next.events, ev].slice(-80);
    return next;
  }

  if (kind === "alliance") {
    if (activeTreaty(next, next.player, targetFaction)?.kind === "alliance") throw new Error("双方已结同盟。");
    if (f.treasury < 28) throw new Error("缔结同盟需奉玉帛 28 钱。");
    f.treasury -= 28;
    remember(next, targetFaction, next.player, 15, "会盟");
    next.treaties = next.treaties.filter((t) => !(t.sides.includes(next.player) && t.sides.includes(targetFaction)));
    next.treaties.push({ kind: "alliance", sides: [next.player, targetFaction].sort(), expires: next.turn + 36 });
    const ev = { turn: next.turn, kind: "diplomacy", text: `与「${rival.name}」会盟誓师（借道通行，36 旬有效）！` };
    next.events = [...next.events, ev].slice(-80);
    return next;
  }

  if (kind === "joint_attack") {
    const tr = activeTreaty(next, next.player, targetFaction);
    if (!tr || tr.kind !== "alliance") throw new Error("需先缔结「同盟」方可请求合击。");
    if (f.treasury < 20) throw new Error("催动盟友合兵进剿需馈军资 20 钱。");
    const targetCityKey = extra.targetCityKey;
    const tCity = next.cities[targetCityKey];
    if (!tCity || !isHostileV2(next, targetFaction, tCity.owner)) {
      throw new Error("请选择与盟友敌对的前线目标城池。");
    }
    // Find ally border city capable of attacking targetCityKey
    const allyCandidates = Object.values(next.cities)
      .filter((c) => c.owner === targetFaction && !next.sieges[c.key] && c.troops >= 1000 && cityByKey(world, c.key).links.includes(targetCityKey));
    const allyCity = allyCandidates.sort((a, b) => b.troops - a.troops)[0];
    if (!allyCity) throw new Error("盟友接壤该城兵力不足，尚难发兵响应。");
    const allyOff = availableOfficersInCity(next, allyCity.key, targetFaction)[0];
    if (!allyOff) throw new Error("盟友该城眼下无空闲将领可领军。");
    f.treasury -= 20;
    const troops = clamp(Math.round(allyCity.troops * 0.55), 400, 1800);
    allyCity.troops -= troops;
    if (allyCity.commander === allyOff.key) allyCity.commander = null;
    if (allyCity.governor === allyOff.key) allyCity.governor = null;
    allyOff.city = null;
    const allyArmy = createArmyRecord(world, next, {
      faction: targetFaction,
      from: allyCity.key,
      route: [allyCity.key, targetCityKey],
      officerKey: allyOff.key,
      troops,
      troopType: allyCity.troopType,
      stance: "attack",
      siegeStance: "storm",
    });
    allyOff.armyId = allyArmy.id;
    next.armies.push(allyArmy);
    const ev = { turn: next.turn, kind: "diplomacy", text: `盟友${rival.name}响应合击！${allyOff.name}正率 ${troops.toLocaleString()} 人自${cityNameV2(world, allyCity.key)}杀向${cityNameV2(world, targetCityKey)}！` };
    next.events = [...next.events, ev].slice(-80);
    next.lastTurnEvents = [ev];
    return next;
  }

  if (kind === "break") {
    if (!activeTreaty(next, next.player, targetFaction)) throw Error("已无有效盟约。");
    remember(next, targetFaction, next.player, -55, "单方废约");
    next.treaties = next.treaties.filter((t) => !(t.sides.includes(next.player) && t.sides.includes(targetFaction)));
    f.morale = clamp(f.morale - 8, 25, 100);
    const ev = { turn: next.turn, kind: "diplomacy", text: `废止与「${rival.name}」的盟约（全国民心 -8）。` };
    next.events = [...next.events, ev].slice(-80);
    return next;
  }

  if (kind === "persuade_surrender") {
    const myCities = Object.values(next.cities).filter((c) => c.owner === next.player);
    const theirCities = Object.values(next.cities).filter((c) => c.owner === targetFaction);
    const myTroops = myCities.reduce((s, c) => s + c.troops, 0);
    const theirTroops = theirCities.reduce((s, c) => s + c.troops, 0);
    if (theirCities.length > 2 || myCities.length < theirCities.length * 3 || myTroops < Math.max(2000, theirTroops * 2.5)) {
      throw new Error("敌方尚存实力，须压倒至其仅余 1~2 城且我方城池与兵力占绝对优势（3倍/2.5倍）方可传檄劝降。");
    }
    for (const c of theirCities) {
      c.owner = next.player;
      c.governor = null;
      c.commander = null;
      delete next.sieges[c.key];
    }
    for (const o of Object.values(next.officers)) {
      if (o.faction === targetFaction && !o.armyId) {
        o.faction = next.player;
        o.loyalty = 76;
      }
    }
    next.armies = next.armies.filter((a) => a.faction !== targetFaction);
    const ev = { turn: next.turn, kind: "capture", text: `大势归心！「${rival.name}」举族归降，所余 ${theirCities.map((c) => cityNameV2(world, c.key)).join("、")} 尽入我朝版图！` };
    next.events = [...next.events, ev].slice(-80);
    next.lastTurnEvents = [ev];
    checkOutcome(next);
    return next;
  }

  throw new Error("未知外交指令。");
}

export function resolveCaptive(state, officerKey, action) {
  const next = structuredClone(state);
  const capIdx = next.captives.findIndex((c) => c.officer === officerKey);
  if (capIdx < 0) throw new Error("牢中暂无此降将记录。");
  const cap = next.captives[capIdx];
  const off = next.officers[officerKey];
  if (!off) throw new Error("武将不存在。");

  if (action === "recruit") {
    const cost = off.loyalty > 85 ? 24 : 14;
    if (next.factions[next.player].treasury < cost) throw new Error(`劝降重礼需国库 ${cost} 钱。`);
    const playerCities = Object.values(next.cities).filter((c) => c.owner === next.player);
    if (!playerCities.length) throw new Error("我方暂无安身城池。");
    next.factions[next.player].treasury -= cost;
    off.faction = next.player;
    off.capturedBy = null;
    off.loyalty = 78;
    off.city = playerCities[0].key;
    next.captives.splice(capIdx, 1);
    const ev = { turn: next.turn, kind: "officer", text: `俘将「${off.name}」感怀恩遇，正式归顺我朝！` };
    next.events = [...next.events, ev].slice(-80);
    return next;
  }

  if (action === "ransom") {
    const gold = Math.round(14 + (off.command + off.governance) * 0.14);
    next.factions[next.player].treasury += gold;
    const origCities = Object.values(next.cities).filter((c) => c.owner === cap.origFaction);
    if (origCities.length) {
      off.faction = cap.origFaction;
      off.city = origCities[0].key;
      off.capturedBy = null;
    } else {
      delete next.officers[officerKey];
    }
    next.captives.splice(capIdx, 1);
    const ev = { turn: next.turn, kind: "diplomacy", text: `放还俘将「${off.name}」，换回赎金 ${gold} 钱。` };
    next.events = [...next.events, ev].slice(-80);
    return next;
  }

  if (action === "release") {
    const origCities = Object.values(next.cities).filter((c) => c.owner === cap.origFaction);
    next.factions[next.player].morale = clamp(next.factions[next.player].morale + 4, 0, 100);
    if (origCities.length) {
      off.city = origCities[0].key;
      off.capturedBy = null;
    } else {
      off.faction = next.player;
      off.capturedBy = null;
      off.loyalty = 84;
      const pc = Object.values(next.cities).find((c) => c.owner === next.player);
      off.city = pc?.key || null;
    }
    next.captives.splice(capIdx, 1);
    const ev = { turn: next.turn, kind: "diplomacy", text: `义释「${off.name}」，天下士林归心，民心 +4。` };
    next.events = [...next.events, ev].slice(-80);
    return next;
  }
  throw new Error("未知处置。");
}

function awardMerit(state, officerKey, { merit = 0, win = false, defense = false, capture = false }, events) {
  const off = state.officers[officerKey];
  if (!off) return;
  off.merit += merit;
  if (win) {
    off.wins += 1;
    off.loyalty = clamp(off.loyalty + 2, 0, 100);
  }
  if (defense) {
    off.defenses += 1;
    off.loyalty = clamp(off.loyalty + 3, 0, 100);
  }
  if (capture) off.captures += 1;

  for (const t of AWAKENED_TITLES) {
    if (off.awakenedTitle === t.id) continue;
    const qualified = (t.minWins && off.wins >= t.minWins)
      || (t.minDefenses && off.defenses >= t.minDefenses)
      || (t.minCaptures && off.captures >= t.minCaptures)
      || (t.minMerit && off.merit >= t.minMerit);
    if (qualified) {
      off.awakenedTitle = t.id;
      if (off.faction === state.player) {
        events.push({ turn: state.turn, kind: "officer", text: `战功觉醒！「${off.name}」获封「${t.name}」— ${t.desc}。` });
      }
      break;
    }
  }
}

function officerPowerMult(state, off, isSiege = false, isDef = false, terrain = "plain") {
  if (!off) return 1;
  const tb = officerTreasureBonus(state, off.key);
  const sat = computeOfficerSatisfaction(state, off.key);
  const doc = factionDoctrineFor(off.faction);
  const cmdEff = off.command + tb.command;
  const mightEff = off.might + tb.might;
  const intEff = (off.intellect ?? off.governance ?? 65) + (tb.governance || 0);
  let m = 1 + (cmdEff - 65) * 0.0095 + (mightEff - 65) * 0.0038 + ((terrain === "pass" || terrain === "river") ? (intEff - 65) * 0.004 : 0);
  if (off.traits.includes("charisma")) m *= 1.09;
  if (off.traits.includes("fire") && (state.weather?.fireMult ?? 1) >= 1) m *= 1.14;
  if (off.traits.includes("cavalry") && terrain === "plain") m *= 1.12;
  if (off.traits.includes("navy") && terrain === "river") m *= 1.24;
  if (isDef && off.traits.includes("fortress")) m *= 1.2;
  if (off.awakenedTitle === "vanguard" && !isDef) m *= 1.14;
  if (off.awakenedTitle === "bulwark" && isDef) m *= 1.16;
  if (off.awakenedTitle === "grand_marshal") m *= 1.18;
  if (isSiege && off.awakenedTitle === "conqueror") m *= 1.16;
  if (doc.id === "wu" && (terrain === "river" || off.traits.includes("navy"))) {
    m *= (state.navalBuffUntil || 0) >= state.turn ? 1.28 : 1.18;
  }
  if (doc.id === "cavalry" && off.traits.includes("cavalry")) m *= 1.18;
  m *= sat.combatMult;
  return clamp(m, 0.65, 2.25);
}

function releaseArmyOfficers(state, army, preferredCityKey = null) {
  if (!army) return;
  if (army.officer) returnOfficerHome(state, army.officer, preferredCityKey);
  if (army.deputy) returnOfficerHome(state, army.deputy, preferredCityKey);
}

function attemptCaptureOrReturn(state, offKey, victorFaction, cityKey, bonusProb = 0, events = []) {
  if (!offKey) return;
  const off = state.officers[offKey];
  if (!off) return;
  const fallCities = Object.values(state.cities).filter((c) => c.owner === off.faction);
  const prob = clamp(0.14 + bonusProb + (fallCities.length === 0 ? 0.35 : 0), 0.1, 0.75);
  const roll = ((hashStr(`${state.turn}:${offKey}:${victorFaction}`) % 100) / 100);
  if(captureCrown(state,off,victorFaction,prob,events))return;
  if (victorFaction === state.player && roll < prob && state.council?.realm?.nations[off.faction]?.ruler!==off.key && off.name !== state.factions[off.faction]?.name) {
    off.armyId = null;
    off.city = null;
    off.transferringTo = null;
    off.capturedBy = victorFaction;
    state.captives.push({ officer: offKey, origFaction: off.faction, turn: state.turn, city: cityKey });
    events.push({ turn: state.turn, kind: "officer", city: cityKey, text: `阵前生擒敌将「${off.name}」！可在「朝堂」处置劝降。` });
    return;
  }
  returnOfficerHome(state, offKey, fallCities[0]?.key || null);
}

function resolveFieldBattle(world, state, a, b, events, { allowEngage = true } = {}) {
  const terrain = roadTerrain(a.from, a.to);
  if (allowEngage && !a.engagedWith && !b.engagedWith && !state.pendingDuel) {
    maybeTriggerDuel(world, state, a, b, events);
  }
  const offA = a.officer ? state.officers[a.officer] : null;
  const offB = b.officer ? state.officers[b.officer] : null;
  const nameA = offA?.name || a.escortName || "我军";
  const nameB = offB?.name || b.escortName || "敌军";
  const depA = a.deputy ? state.officers[a.deputy] : null;
  const depB = b.deputy ? state.officers[b.deputy] : null;
  const formA = FORMATIONS_V2[a.formation || "heyi"] || FORMATIONS_V2.heyi;
  const formB = FORMATIONS_V2[b.formation || "heyi"] || FORMATIONS_V2.heyi;
  const cAB = troopCounterEffect(a.troopType, b.troopType, terrain, state.weather);
  const cBA = troopCounterEffect(b.troopType, a.troopType, terrain, state.weather);

  if (a.officer) a.rage = clamp((a.rage || 0) + 36, 0, 100);
  if (b.officer) b.rage = clamp((b.rage || 0) + 36, 0, 100);

  const artTriggered = [];
  if (a.officer && a.rage >= 100 && a.troops >= 240 && b.troops >= 180) {
    const firedA = triggerArmyArt(world, state, a.id, events, { manual: false });
    if (firedA) artTriggered.push(`${firedA.offName} · ${firedA.artName}`);
  }
  if (b.officer && b.rage >= 100 && b.troops >= 240 && a.troops >= 180) {
    const firedB = triggerArmyArt(world, state, b.id, events, { manual: false });
    if (firedB) artTriggered.push(`${firedB.offName} · ${firedB.artName}`);
  }

  const alliesA = [
    ...state.armies.filter((x) => x.faction === a.faction && x.id !== a.id && x.troops > 0).flatMap((x) => [x.officer, x.deputy]),
    a.deputy,
  ].filter(Boolean);
  const alliesB = [
    ...state.armies.filter((x) => x.faction === b.faction && x.id !== b.id && x.troops > 0).flatMap((x) => [x.officer, x.deputy]),
    b.deputy,
  ].filter(Boolean);
  const bondA = a.officer ? evaluateBondBonus(state, a.officer, alliesA, [b.officer, b.deputy].filter(Boolean)) : { atkMult: 1, defMult: 1, lossMult: 1, labels: [] };
  const bondB = b.officer ? evaluateBondBonus(state, b.officer, alliesB, [a.officer, a.deputy].filter(Boolean)) : { atkMult: 1, defMult: 1, lossMult: 1, labels: [] };
  const depMultA = depA ? clamp(1 + ((depA.might - 60) + (depA.command - 60)) * 0.0018, 0.96, 1.14) : 1;
  const depMultB = depB ? clamp(1 + ((depB.might - 60) + (depB.command - 60)) * 0.0018, 0.96, 1.14) : 1;
  const decMultA = (hasDecree(state, a.faction, "repeating_crossbow") && a.troopType === "archer" ? 1.18 : 1)
    * (hasDecree(state, a.faction, "grand_fleet") && a.troopType === "navy" ? 1.2 : 1);
  const decMultB = (hasDecree(state, b.faction, "repeating_crossbow") && b.troopType === "archer" ? 1.18 : 1)
    * (hasDecree(state, b.faction, "grand_fleet") && b.troopType === "navy" ? 1.2 : 1);

  const edgeCur = [a.from, a.to].sort().join(":");
  const hasFlankA = state.armies.some((x) => x.faction === a.faction && x.id !== a.id && x.troops > 0 && [x.from, x.to].sort().join(":") === edgeCur);
  const hasFlankB = state.armies.some((x) => x.faction === b.faction && x.id !== b.id && x.troops > 0 && [x.from, x.to].sort().join(":") === edgeCur);
  const flankMultA = hasFlankA ? 1.18 : 1;
  const flankMultB = hasFlankB ? 1.18 : 1;

  const fort = state.forts?.[edgeKey(a.from, a.to)];
  const wfMultA = fort?.kind === "water_fort" && fort.faction === a.faction && a.troopType === "navy" ? 1.18 : 1;
  const wfMultB = fort?.kind === "water_fort" && fort.faction === b.faction && b.troopType === "navy" ? 1.18 : 1;
  const specMultA = (a.specialtyTag === "horse" && a.troopType === "cavalry") || (a.specialtyTag === "shipyard" && a.troopType === "navy") ? 1.12 : 1;
  const specMultB = (b.specialtyTag === "horse" && b.troopType === "cavalry") || (b.specialtyTag === "shipyard" && b.troopType === "navy") ? 1.12 : 1;
  const courtMultA = computeCourtBonuses(state, a.faction).combatMult
    * computeReformBonuses(state, a.faction).combatMult
    * (a.eliteUnit && ELITE_UNITS_V7[a.eliteUnit] ? ELITE_UNITS_V7[a.eliteUnit].atkMult : 1)
    * (1 + Math.min(0.25, (state.cities[a.depot || a.from]?.buildings?.workshop || 0) * 0.05));
  const courtMultB = computeCourtBonuses(state, b.faction).combatMult
    * computeReformBonuses(state, b.faction).combatMult
    * (b.eliteUnit && ELITE_UNITS_V7[b.eliteUnit] ? ELITE_UNITS_V7[b.eliteUnit].atkMult : 1)
    * (1 + Math.min(0.25, (state.cities[b.depot || b.from]?.buildings?.workshop || 0) * 0.05));

  const widthA = effectiveEngagedTroops(a.troops, terrain, a.troopType, false);
  const widthB = effectiveEngagedTroops(b.troops, terrain, b.troopType, true);
  const trA = trainingTierFor(a.training ?? 52);
  const trB = trainingTierFor(b.training ?? 52);
  const fatA = fatigueEffectFor(a.fatigue ?? 0);
  const fatB = fatigueEffectFor(b.fatigue ?? 0);

  const powA = Math.max(1, widthA.effective) * cAB.mult * officerPowerMult(state, offA, false, false, terrain)
    * trA.mult * fatA.mult * depMultA * formA.atkMult * bondA.atkMult * wfMultA * specMultA * decMultA * flankMultA * courtMultA
    * (0.68 + a.morale * 0.0045) * (a.supplyCut ? 0.68 : 1)
    * (a.troopType === "siege" ? 0.78 : 1)
    * (a.faction !== state.player ? DIFFICULTY_MODES[state.difficulty || "standard"].aiAtkMult : 1);
  const powB = Math.max(1, widthB.effective) * cBA.mult * officerPowerMult(state, offB, false, false, terrain)
    * trB.mult * fatB.mult * depMultB * formB.atkMult * bondB.atkMult * wfMultB * specMultB * decMultB * flankMultB * courtMultB
    * (0.68 + b.morale * 0.0045) * (b.supplyCut ? 0.68 : 1)
    * (b.troopType === "siege" ? 0.78 : 1)
    * (b.faction !== state.player ? DIFFICULTY_MODES[state.difficulty || "standard"].aiAtkMult : 1);

  const ratioAB = powA / Math.max(1, powB);
  const aWins = powA >= powB;
  const winner = aWins ? a : b;
  const loser = aWins ? b : a;
  const winBond = aWins ? bondA : bondB;
  const loseBond = aWins ? bondB : bondA;
  const winForm = aWins ? formA : formB;
  const loseForm = aWins ? formB : formA;
  const winTr = aWins ? trA : trB;
  const loseTr = aWins ? trB : trA;
  const loseFat = aWins ? fatB : fatA;
  const winCounter = aWins ? cAB : cBA;
  const winFlank = aWins ? hasFlankA : hasFlankB;
  const winPow = aWins ? powA : powB;
  const losePow = aWins ? powB : powA;
  const dom = clamp(winPow / Math.max(1, losePow), 1, 3.6);

  const nextRound = Math.max(a.engageRounds || 0, b.engageRounds || 0) + 1;
  const roundPreScale = allowEngage && dom < 2.0 && nextRound <= 2 && a.stance !== "retreat" && b.stance !== "retreat" ? 0.64 : 1;

  // Casualties scale off EFFECTIVE engaged frontage + quality dominance (veterans crush militia!)
  const winEngaged = aWins ? widthA.effective : widthB.effective;
  const loseEngaged = aWins ? widthB.effective : widthA.effective;
  const rawWinLoss = Math.round(winEngaged * (0.11 + 0.13 / dom) * roundPreScale * (TROOP_TYPES[winner.troopType]?.lossMult ?? 1) * winBond.lossMult * (winForm.lossMult / Math.sqrt(winForm.defMult)));
  const rawLoseLoss = Math.round(loseEngaged * clamp(0.24 * dom, 0.24, 0.68) * roundPreScale * (TROOP_TYPES[loser.troopType]?.lossMult ?? 1) * loseBond.lossMult * (loseForm.lossMult / Math.sqrt(loseForm.defMult)));

  const winLoss = Math.min(winner.troops, clamp(rawWinLoss, 25, Math.max(25, winner.troops - 120)));
  let loseLoss = Math.min(loser.troops, clamp(rawLoseLoss, 40, loser.troops));

  // Real Morale Shock: tactical counter, flanking, training gap, fatigue & supply cut shatter morale!
  const shockBase = (roundPreScale < 1 ? 14 : 22) * Math.min(1.8, dom)
    + (winCounter.relation === "counter" || winCounter.relation === "terrain" ? 10 : 0)
    + (winFlank ? 14 : 0)
    + (winTr.value - loseTr.value >= 20 ? 12 : 0)
    + (loser.supplyCut ? 16 : 0);
  const moraleDrop = Math.round((shockBase * loseFat.moralePenalty) / Math.max(0.7, loseTr.moraleResist));

  winner.troops -= winLoss;
  loser.troops -= loseLoss;
  winner.morale = clamp(winner.morale + (roundPreScale < 1 ? 4 : 8), 20, 100);
  loser.morale = clamp(loser.morale - moraleDrop, 4, 100);

  // Morale Rout Victory: shattering enemy morale triggers catastrophic rout even if enemy outnumbered us!
  const moraleRouted = loser.morale <= 22 && loser.troops >= 180;
  let routPursuitLoss = 0;
  if (moraleRouted) {
    routPursuitLoss = Math.min(loser.troops - 120, Math.round(loser.troops * (winner.troopType === "cavalry" ? 0.3 : 0.2)));
    if (routPursuitLoss > 0) {
      loser.troops -= routPursuitLoss;
      loseLoss += routPursuitLoss;
    }
    loser.grain = Math.max(0, (loser.grain || 0) - 4);
  }

  // Post-battle combat veterancy & battle fatigue
  winner.training = clamp((winner.training ?? 52) + (moraleRouted ? 8 : 5), 0, 100);
  loser.training = clamp((loser.training ?? 52) + 2, 0, 100);
  winner.fatigue = clamp((winner.fatigue ?? 0) + 12, 0, 100);
  loser.fatigue = clamp((loser.fatigue ?? 0) + 20, 0, 100);

  const canLockOngoing = allowEngage
    && !moraleRouted
    && a.stance !== "retreat"
    && b.stance !== "retreat"
    && winner.troops >= 220
    && loser.troops >= 220
    && loser.morale > 24
    && dom < 2.0
    && nextRound <= 2;

  const posA = armyWorldPosition(world, a);
  const posB = armyWorldPosition(world, b);
  const pos = [(posA[0] + posB[0]) / 2, (posA[1] + posB[1]) / 2];
  const winName = aWins ? nameA : nameB;
  const loseName = aWins ? nameB : nameA;
  if (winner.officer) awardMerit(state, winner.officer, { merit: canLockOngoing ? 18 : 38, win: !canLockOngoing }, events);
  if (winner.deputy) awardMerit(state, winner.deputy, { merit: canLockOngoing ? 10 : 20, win: !canLockOngoing }, events);

  const counterHint = cAB.relation === "counter" ? `（${cAB.label}）`
    : cBA.relation === "counter" ? `（${cBA.label}）` : "";
  const flankNote = winFlank ? " · 友军夹击" : "";
  const routNote = moraleRouted ? " · 💥敌军士气崩盘炸营溃逃" : "";
  const locStr = `${cityNameV2(world, a.from)}—${cityNameV2(world, a.to)}`;

  const reportPayload = {
    kind: canLockOngoing ? "engaged" : "field",
    title: `${winName} ${canLockOngoing ? `阵前绞杀(第${nextRound}合)` : moraleRouted ? "以奇击溃(士气炸营)" : "野战击溃"} ${loseName}`,
    location: locStr,
    locationKey: a.to,
    terrain,
    winnerFaction: winner.faction,
    attacker: { faction: a.faction, officer: nameA, troops: a.troops + (a === winner ? winLoss : loseLoss), form: `${formA.name} · ${trA.name}`, troopType: a.troopType },
    defender: { faction: b.faction, officer: nameB, troops: b.troops + (b === winner ? winLoss : loseLoss), form: `${formB.name} · ${trB.name}`, troopType: b.troopType },
    factors: [
      (widthA.crowded || widthB.crowded) ? `${COMBAT_WIDTH_V8[terrain]?.name || "地形"}展开受限（前排宽度 ${Math.min(widthA.width, widthB.width)}）` : null,
      winTr.value - loseTr.value >= 15 ? `${winTr.icon}${winTr.name}(${winTr.value}) 压制 ${loseTr.name}(${loseTr.value})` : null,
      loseFat.fatigue >= 45 ? `敌军${loseFat.label}(疲惫${loseFat.fatigue})` : null,
      moraleRouted ? `💥 敌军士气崩盘(${loser.morale})炸营溃逃，追杀再折 ${routPursuitLoss.toLocaleString()} 人` : null,
      cAB.label || cBA.label || null,
      `${winForm.name}对阵${loseForm.name}`,
      winBond.labels?.length ? `羁绊：${winBond.labels.join("、")}` : null,
      winFlank ? "友军同道夹击 +18%" : null,
      (aWins ? decMultA : decMultB) > 1 ? "国策军械增益" : null,
      loser.supplyCut ? "敌军粮道断绝 -32%" : null,
    ].filter(Boolean),
    losses: { winner: winLoss, loser: loseLoss },
    artTriggered,
    shattered: !canLockOngoing && (loser.troops < 180 || moraleRouted),
  };
  const br = recordBattleReport(state, reportPayload);

  if (canLockOngoing) {
    a.stance = "engaged";
    b.stance = "engaged";
    a.engagedWith = b.id;
    b.engagedWith = a.id;
    a.engageRounds = nextRound;
    b.engageRounds = nextRound;
    a.reorgDekads = 0;
    b.reorgDekads = 0;

    events.push({
      turn: state.turn,
      kind: "field_battle",
      engaged: true,
      reportId: br?.id,
      faction: winner.faction,
      participants: [a.faction, b.faction],
      pos,
      city: a.to,
      winnerLoss: winLoss,
      loserLoss: loseLoss,
      shattered: false,
      text: `⚔️ 阵前绞杀(第${nextRound}合)${flankNote}！${winName}与${loseName}杀作一团${counterHint}，毙敌 ${loseLoss.toLocaleString()}、自损 ${winLoss.toLocaleString()}，两军继续对峙（下旬续战）。`,
    });
    return ratioAB;
  }

  winner.engagedWith = null;
  winner.engageRounds = 0;
  loser.engagedWith = null;
  loser.engageRounds = 0;
  if (winner.faction === state.player) {
    state.doctrinePoints = clamp((state.doctrinePoints || 0) + 6, 0, 100);
  }
  if (factionDoctrineFor(winner.faction).id === "cavalry" && state.factions?.[winner.faction]) {
    state.factions[winner.faction].treasury += 16;
    state.factions[winner.faction].grain += 12;
  }
  if (winner.stance === "engaged") {
    winner.stance = canTransitCity(state, winner.faction, winner.targetCity) ? "reinforce" : "attack";
  }
  winner.reorgDekads = 1;
  loser.reorgDekads = 1;

  if (loser.troops >= 180) {
    loser.stance = "retreat";
    const tmp = loser.from;
    loser.from = loser.to;
    loser.to = tmp;
    loser.route = [loser.from, tmp];
    loser.step = 0;
    loser.targetCity = tmp;
    loser.progress = clamp(1 - loser.progress + 0.18, 0.15, 0.85);
  }

  events.push({
    turn: state.turn,
    kind: "field_battle",
    reportId: br?.id,
    faction: winner.faction,
    participants: [a.faction, b.faction],
    pos,
    city: a.to,
    winnerLoss: winLoss,
    loserLoss: loseLoss,
    shattered: loser.troops < 180 || moraleRouted,
    text: `野战交锋！${winName}击溃${loseName}${counterHint}${flankNote}${routNote}，毙敌 ${loseLoss.toLocaleString()}、自损 ${winLoss.toLocaleString()}。`,
  });

  if (loser.troops < 180) {
    loser.troops = 0;
    attemptCaptureOrReturn(state, loser.officer, winner.faction, loser.to, 0.12, events);
    if (loser.deputy) {
      attemptCaptureOrReturn(state, loser.deputy, winner.faction, loser.to, 0.1, events);
    }
  }
  return ratioAB;
}

function handleTrapOnArrival(world, state, cityKey, army, events) {
  const city = state.cities[cityKey];
  if (!city?.trap || city.trap.expiresTurn < state.turn) {
    if (city) city.trap = null;
    return;
  }
  const trap = DEFENSE_TRAPS[city.trap.id];
  city.trap = null;
  if (!trap) return;

  const pos = cityByKey(world, cityKey)?.position || [390, 250];
  const offName = (army.officer && state.officers[army.officer]?.name) || army.escortName || "敌";
  if (trap.id === "fire_pit") {
    const wFire = state.weather?.fireMult ?? 1;
    const dmg = Math.max(80, Math.round(army.troops * trap.troopDmgPct * wFire));
    army.troops = Math.max(0, army.troops - dmg);
    army.morale = clamp(army.morale - trap.moraleDmg, 10, 100);
    events.push({ turn: state.turn, kind: "trap", faction: city.owner, participants: [city.owner, army.faction], city: cityKey, pos, dmg, text: `🔥 ${cityNameV2(world, cityKey)}「火油陷坑」烈焰轰鸣！焚毁${offName}先头部队 ${dmg.toLocaleString()} 人！` });
  } else if (trap.id === "abatis") {
    city.wall = Math.min(city.wallMax + 120, city.wall + trap.extraWall);
    army.reorgDekads = 1;
    events.push({ turn: state.turn, kind: "trap", faction: city.owner, participants: [city.owner, army.faction], city: cityKey, pos, text: `🪵 ${cityNameV2(world, cityKey)}「鹿角拒马」阻滞敌锋，城防临时加固 +${trap.extraWall}！` });
  } else if (trap.id === "ambush") {
    const dmg = Math.max(70, Math.round(army.troops * trap.troopDmgPct));
    army.troops = Math.max(0, army.troops - dmg);
    army.ambushHitBonus = trap.captureBonus;
    events.push({ turn: state.turn, kind: "trap", faction: city.owner, participants: [city.owner, army.faction], city: cityKey, pos, dmg, text: `🌿 ${cityNameV2(world, cityKey)}「城外伏兵」四起夹杀！歼敌 ${dmg.toLocaleString()} 人。` });
  }
}

function transferCityOwnership(world, state, cityKey, winnerFaction, besiegerArmies, events) {
  const city = state.cities[cityKey];
  const prevOwner = city.owner;
  const tally = state.sieges[cityKey]?.tally;
  const oldGov = city.governor;
  const oldCmd = city.commander;

  city.owner = winnerFaction;
  city.governor = null;
  city.commander = null;
  city.trap = null;
  city.siegeDefense = "hold";
  city.wall = Math.max(160, Math.round(city.wallMax * 0.42));
  city.foodReserve = 68;
  city.morale = 64;
  city.publicOrder = 62;

  const sorted = besiegerArmies.slice().sort((a, b) => b.troops - a.troops);
  for (const a of sorted) {
    if (state.council && a.faction !== winnerFaction && a.troops>0) recallColumn(world,state,a,events,"盟军接管");
  }
  const lead = sorted[0];
  let totalAdded = 0;
  for (const a of sorted) {
    if (a.faction !== winnerFaction || a.troops <= 0) continue;
    totalAdded += a.troops;
    const off = a.officer ? state.officers[a.officer] : null;
    if (off) {
      off.armyId = null;
      off.city = cityKey;
      awardMerit(state, a.officer, { merit: 60, win: true, capture: a === lead }, events);
    }
    if (a.deputy && state.officers[a.deputy]) {
      const dep = state.officers[a.deputy];
      dep.armyId = null;
      dep.city = cityKey;
      awardMerit(state, a.deputy, { merit: 32, win: true }, events);
    }
    a.troops = 0;
  }
  if (lead?.officer && state.officers[lead.officer]?.faction === winnerFaction) {
    city.commander = lead.officer;
  }
  city.troops = Math.max(state.council ? 0 : 350, city.troops + totalAdded);
  delete state.sieges[cityKey];

  if (Array.isArray(state.corps)) {
    if (prevOwner === state.player) {
      for (const co of state.corps) {
        co.cities = (co.cities || []).filter((ck) => ck !== cityKey);
      }
    }
    if (winnerFaction === state.player && lead?.corpsId) {
      for (const co of state.corps) {
        if (co.id === lead.corpsId) {
          if (!co.cities.includes(cityKey)) co.cities.push(cityKey);
        } else {
          co.cities = (co.cities || []).filter((ck) => ck !== cityKey);
        }
      }
    }
  }

  for (const defOff of [oldCmd, oldGov]) {
    if (defOff && state.officers[defOff]) {
      attemptCaptureOrReturn(state, defOff, winnerFaction, cityKey, lead?.ambushHitBonus ?? 0, events);
      const captured = Boolean(state.officers[defOff]?.capturedBy === winnerFaction);
      lootOfficerTreasures(state, defOff, winnerFaction, events, { force: captured });
    }
  }
  for (const o of Object.values(state.officers)) {
    if (o.city === cityKey && o.faction === prevOwner && !o.armyId && !o.capturedBy) {
      returnOfficerHome(state, o.key, null);
    }
  }

  const pos = cityByKey(world, cityKey)?.position || [390, 250];
  const br = recordBattleReport(state, {
    kind: "capture",
    title: `攻克「${cityNameV2(world, cityKey)}」`,
    location: cityNameV2(world, cityKey),
    locationKey: cityKey,
    terrain: "siege",
    occupied: winnerFaction,
    winnerFaction,
    attacker: { faction: winnerFaction, officer: lead?.officer ? state.officers[lead.officer]?.name : "诸路围师", troops: totalAdded + (tally?.attacker || 0), troopType: lead?.troopType },
    defender: { faction: prevOwner, officer: oldCmd ? state.officers[oldCmd]?.name : "城防守军", troops: tally?.initial || 0 },
    factors: [sorted.length >= 2 ? "多路合围攻破" : "主力克城", `留驻守军 ${city.troops.toLocaleString()} 人`],
    losses: { winner: tally?.attacker || 0, loser: tally?.defender || 0 },
  });

  events.push({
    turn: state.turn,
    kind: "capture",
    reportId: br?.id,
    faction: winnerFaction,
    participants: [winnerFaction, prevOwner],
    city: cityKey,
    pos,
    text: `🚩 攻克名城！${factionNameV2(world, state, winnerFaction)}挥师夺取「${cityNameV2(world, cityKey)}」（原属${factionNameV2(world, state, prevOwner)}）！`,
  });

  if (state.emperorCity === cityKey) {
    events.push({
      turn: state.turn,
      kind: "system",
      faction: winnerFaction,
      city: cityKey,
      pos,
      text: `👑 奉迎汉帝！「${factionNameV2(world, state, winnerFaction)}」克复帝都「${cityNameV2(world, cityKey)}」，天子龙辇已入其掌握，可于朝堂颁发天子诏书！`,
    });
  }
  if (state.sealFaction === prevOwner) {
    const prevRemains = Object.values(state.cities).some((c) => c.owner === prevOwner);
    if (!prevRemains) {
      state.sealFaction = winnerFaction;
      events.push({
        turn: state.turn,
        kind: "system",
        faction: winnerFaction,
        city: cityKey,
        pos,
        text: `💎 传国玉玺易主！「${factionNameV2(world, state, winnerFaction)}」覆灭旧主并获献受命传国玉玺！`,
      });
    }
  }
}

function resolveSieges(world, state, events) {
  for (const [cityKey, siege] of Object.entries(state.sieges)) {
    const city = state.cities[cityKey];
    if (!city) {
      delete state.sieges[cityKey];
      continue;
    }
    const attackers = (siege.attackerArmyIds || [])
      .map((id) => state.armies.find((a) => a.id === id))
      .filter((a) => a && a.troops > 0 && a.stance === "besiege" && a.targetCity === cityKey);

    if (!attackers.length) {
      // Defenders successfully held off / outlasted siege
      if (city.commander) awardMerit(state, city.commander, { merit: 45, defense: true }, events);
      events.push({
        turn: state.turn,
        kind: "siege_lifted",
        faction: city.owner,
        city: cityKey,
        pos: cityByKey(world, cityKey)?.position,
        text: `🛡️ ${cityNameV2(world, cityKey)}解围！守军力保城池未失。`,
      });
      delete state.sieges[cityKey];
      continue;
    }

    const totalAttTroops = attackers.reduce((s, a) => s + a.troops, 0);
    const defenderStart = city.troops;
    const encircleBonus = attackers.length >= 2 ? 1.15 : 1.0;
    const defCmd = city.commander ? state.officers[city.commander] : null;
    const defMode = SIEGE_DEFENSE_MODES[city.siegeDefense || "hold"] || SIEGE_DEFENSE_MODES.hold;

    // Special defender night fire raid
    if (city.siegeDefense === "fire_raid" && !siege.fireRaidUsed && city.troops >= 400) {
      siege.fireRaidUsed = true;
      city.siegeDefense = "hold";
      let burned = 0;
      for (const a of attackers) {
        const l = Math.max(40, Math.round(a.troops * 0.16 * (state.weather?.fireMult ?? 1)));
        a.troops = Math.max(0, a.troops - l);
        a.grain = Math.max(0, a.grain - 6);
        a.morale = clamp(a.morale - 14, 10, 100);
        burned += l;
      }
      events.push({
        turn: state.turn,
        kind: "trap",
        faction: city.owner,
        participants: [city.owner, attackers[0].faction],
        city: cityKey,
        pos: cityByKey(world, cityKey)?.position,
        text: `🔥 ${cityNameV2(world, cityKey)}守军「夜袭烧营」！劫毁围军兵粮并斩伤 ${burned.toLocaleString()} 人！`,
      });
    }

    // Resolve each besieger army's contribution & stance
    let avgWallDmgMult = 0;
    let maxFoodDrain = 0;
    let avgAttLossMult = 0;
    let avgDefLossMult = 0;
    let avgMoraleDrain = 0;
    let weightedAttPow = 0;
    let siegeEngineFactor = 1;

    for (const a of attackers) {
      const stance = SIEGE_STANCES[a.siegeStance] || SIEGE_STANCES.storm;
      const fac = state.factions[a.faction];
      if (stance.cost && fac && fac.treasury >= stance.cost) {
        fac.treasury -= stance.cost;
      } else if (stance.cost) {
        a.siegeStance = "storm";
      }
      if (a.officer) {
        a.rage = clamp((a.rage || 0) + 28, 0, 100);
        if (a.rage >= 100 && a.troops >= 240) {
          triggerArmyArt(world, state, a.id, events, { manual: false });
        }
      }
      const st = SIEGE_STANCES[a.siegeStance] || SIEGE_STANCES.storm;
      const form = FORMATIONS_V2[a.formation || "heyi"] || FORMATIONS_V2.heyi;
      const share = a.troops / Math.max(1, totalAttTroops);
      const tSpec = TROOP_TYPES[a.troopType] || TROOP_TYPES.infantry;
      const offObj = a.officer ? state.officers[a.officer] : null;
      const depObj = a.deputy ? state.officers[a.deputy] : null;
      const attAllies = [...attackers.flatMap((x) => [x.officer, x.deputy]), a.deputy].filter(Boolean);
      const attBond = a.officer ? evaluateBondBonus(state, a.officer, attAllies, [city.commander, city.governor].filter(Boolean)) : { atkMult: 1, defMult: 1, lossMult: 1 };
      const depMult = depObj ? clamp(1 + ((depObj.might - 60) + (depObj.command - 60)) * 0.0018, 0.96, 1.14) : 1;
      const counter = troopCounterEffect(a.troopType, city.troopType, "plain", state.weather);
      const arsenalBonus = a.specialtyTag === "arsenal" && a.troopType === "siege" ? 1.15 : 1;
      const thunderMult = hasDecree(state, a.faction, "thunder_siege") ? 1 + (NATIONAL_DECREES_V2.thunder_siege.siegeMult ?? 0.22) : 1;
      const attTr = trainingTierFor(a.training ?? 52);
      const attFat = fatigueEffectFor(a.fatigue ?? 0);
      const siegeFront = city.wall > city.wallMax * 0.35 && a.troopType !== "siege"
        ? effectiveEngagedTroops(a.troops, "pass", a.troopType, false).effective
        : a.troops;
      const pow = siegeFront * counter.mult * officerPowerMult(state, offObj, true, false, "plain")
        * attTr.mult * attFat.mult * depMult * attBond.atkMult * (0.72 + a.morale * 0.0038) * (a.supplyCut ? 0.7 : 1) * encircleBonus
        * computeCourtBonuses(state, a.faction).combatMult
        * computeReformBonuses(state, a.faction).combatMult
        * (a.eliteUnit && ELITE_UNITS_V7[a.eliteUnit] ? ELITE_UNITS_V7[a.eliteUnit].atkMult : 1)
        * (a.faction !== state.player ? DIFFICULTY_MODES[state.difficulty || "standard"].aiAtkMult : 1);
      a.fatigue = clamp((a.fatigue ?? 0) + (a.siegeStance === "storm" ? 10 : 4), 0, 100);

      weightedAttPow += pow;
      const eliteSiegeMult = a.eliteUnit && ELITE_UNITS_V7[a.eliteUnit] ? ELITE_UNITS_V7[a.eliteUnit].siegeMult : 1;
      avgWallDmgMult += st.wallDmgMult * share * tSpec.siegeMult * form.siegeMult * arsenalBonus * thunderMult * computeReformBonuses(state, a.faction).siegeMult * eliteSiegeMult;
      maxFoodDrain = Math.max(maxFoodDrain, st.foodDrain);
      avgAttLossMult += st.attLossMult * share * attBond.lossMult * form.lossMult;
      avgDefLossMult += st.defLossMult * share;
      avgMoraleDrain += st.moraleDrain * share;
      if (a.troopType === "siege") siegeEngineFactor = Math.max(siegeEngineFactor, 1.35);
    }

    const defBond = city.commander
      ? evaluateBondBonus(state, city.commander, [city.governor].filter(Boolean), attackers.flatMap((x) => [x.officer, x.deputy]).filter(Boolean))
      : { defMult: 1, lossMult: 1 };
    const wallRatioBonus = 1 + (city.wall / Math.max(1, city.wallMax)) * 0.45 + (TROOP_TYPES[city.troopType]?.wallDefBonus ?? 0);
    const workshopDefMult = 1 + (city.buildings?.workshop || 0) * CITY_BUILDINGS_V4.workshop.combatBonusPerLv;
    const courtDefMult = computeCourtBonuses(state, city.owner).combatMult;
    const defTr = trainingTierFor(city.training ?? 50);
    const defPow = Math.max(200, city.troops * defTr.mult * wallRatioBonus * workshopDefMult * courtDefMult * officerPowerMult(state, defCmd, false, true, "plain") * defBond.defMult * (0.72 + city.morale * 0.0035));

    // Calculate wall, food, morale, and troop attrition for ONE dekad
    const ironWallMitigation = hasDecree(state, city.owner, "iron_walls") ? (NATIONAL_DECREES_V2.iron_walls.wallMitigation ?? 0.88) : 1;
    const rawWallDmg = clamp(Math.round((42 + (weightedAttPow / Math.max(400, defPow)) * 46) * avgWallDmgMult * (defMode.wallMitigation ?? 1) * ironWallMitigation), 12, 185);
    const attLossesTotal = clamp(Math.round(totalAttTroops * 0.055 * (defPow / Math.max(300, weightedAttPow)) * avgAttLossMult * (defMode.sallyMult ?? 1)), 25, Math.round(totalAttTroops * 0.35));
    const defLosses = clamp(Math.round(city.troops * 0.068 * (weightedAttPow / Math.max(350, defPow)) * avgDefLossMult * defBond.lossMult * (defMode.lossMitigation ?? 1)), 30, city.troops);

    const citySpec = CITY_SPECIALTIES[city.specialty];
    const foodDrainMult = citySpec?.foodLossMult ?? 1;
    city.wall = Math.max(0, city.wall - rawWallDmg);
    city.foodReserve = Math.max(0, city.foodReserve - Math.round(maxFoodDrain * foodDrainMult * (siegeEngineFactor > 1 ? 1.05 : 1)));
    const starvationMorale = city.foodReserve === 0 ? 18 : 0;
    city.morale = clamp(city.morale - Math.round(avgMoraleDrain + starvationMorale), 5, 100);
    city.troops = Math.max(0, city.troops - defLosses);

    // Distribute attacker casualties proportionally across besieging armies
    for (const a of attackers) {
      const share = a.troops / Math.max(1, totalAttTroops);
      const loss = Math.min(a.troops, Math.round(attLossesTotal * share));
      a.troops = Math.max(0, a.troops - loss);
      if (a.troops < 140) {
        a.troops = 0;
        releaseArmyOfficers(state, a, null);
      }
    }

    const survivingAttackers = attackers.filter((a) => a.troops > 0);
    const tally = siege.tally ??= {initial:defenderStart, attacker:0, defender:0};
    tally.attacker += totalAttTroops - survivingAttackers.reduce((n,a)=>n+a.troops,0);
    tally.defender += defenderStart - city.troops;
    siege.attackerArmyIds = survivingAttackers.map((a) => a.id);

    const breachReady = city.wall <= 0 && weightedAttPow >= defPow * 0.72;
    const garrisonCrushed = city.troops <= 120;
    const moraleCollapsed = city.morale <= 16 && (!state.council || weightedAttPow >= defPow * .30)
      && (city.foodReserve <= 10 || survivingAttackers.some((army) => army.siegeStance === "persuade"));

    if (survivingAttackers.length && (garrisonCrushed || breachReady || moraleCollapsed)) {
      const winnerFaction = survivingAttackers[0].faction;
      transferCityOwnership(world, state, cityKey, winnerFaction, survivingAttackers, events);
    } else if (!survivingAttackers.length) {
      recordBattleReport(state,{kind:"siege",title:cityNameV2(world,cityKey)+"守城告捷", location:cityNameV2(world,cityKey),
        locationKey:cityKey, terrain:"siege", winnerFaction:city.owner,
        attacker:{ faction:attackers[0].faction, troops:tally.attacker, officer:state.officers[attackers[0].officer]?.name || "围军" },
        defender:{ faction:city.owner, troops:city.troops+tally.defender, officer:defCmd?.name || "守军" },
        factors:["守军坚持至围军溃散","城粮余 "+city.foodReserve+"%"], losses:{winner:tally.defender,loser:tally.attacker} });
      if (city.commander) awardMerit(state, city.commander, { merit: 45, defense: true }, events);
      delete state.sieges[cityKey];
    } else {
      events.push({
        turn: state.turn,
        kind: "siege_tick",
        faction: survivingAttackers[0].faction,
        participants: [survivingAttackers[0].faction, city.owner],
        city: cityKey,
        pos: cityByKey(world, cityKey)?.position,
        wallDmg: rawWallDmg,
        defLoss: defLosses,
        attLoss: attLossesTotal,
        text: `⚔️ ${cityNameV2(world, cityKey)}围城拉锯：城防 -${rawWallDmg}（余 ${city.wall}），守军折 ${defLosses.toLocaleString()}，围军损 ${attLossesTotal.toLocaleString()}。`,
      });
    }
  }
}

import {settleLocalOrder,guardPledge,diversion,owedCampaign} from "./balance-of-power.js";

function applyMonthlyGovernance(world, state, events, journal) {
  settlePopulation(world, state);
  settleFields(world,state,events);
  settlePacts(world,state,events);
  if(state.council?.dynasty)reap(world,state,events);
  // 1. Update each city's recruitment, wall repair, reserve food & public order
  for (const city of Object.values(state.cities)) {
    const pol = CITY_POLICIES[city.policy || "balanced"] || CITY_POLICIES.balanced;
    const fac = state.factions[city.owner];
    if (!fac) continue;
    const b = city.buildings || { farm: 1, market: 1, workshop: 0, academy: 0 };
    const tier = cityTierInfo(city);
    city.level = tier.level;

    const tax = TAX_LEVELS_V4[fac.taxLevel || "normal"] || TAX_LEVELS_V4.normal;
    const court = computeCourtBonuses(state, city.owner);
    const refB = computeReformBonuses(state, city.owner);
    const regGov = computeRegionalGovernorBonus(state, city);
    const gov = city.governor ? state.officers[city.governor] : null;
    const govBonus = 1 + ((gov?.governance ?? 55) - 55) * 0.004 + (gov?.traits?.includes("farming") ? 0.08 : 0);
    const underSiege = Boolean(state.sieges[city.key]);

    const orderShift = tax.orderDelta + (b.academy || 0) * CITY_BUILDINGS_V4.academy.orderPerLv + court.orderBonus + regGov.orderBonus + (refB.orderBonus || 0) + (underSiege ? -8 : 0);
    if(state.council?.realm)settleLocalOrder(state,city,court.orderBonus + regGov.orderBonus + (refB.orderBonus||0));
    else city.publicOrder = clamp((Number.isFinite(city.publicOrder) ? city.publicOrder : 78) + orderShift, 0, 100);

    if (!underSiege) {
      const standingMult = hasDecree(state, city.owner, "standing_army") ? (1 + (NATIONAL_DECREES_V2.standing_army.recruitMult ?? 0.3)) : 1;
      const ironWallRepairMult = hasDecree(state, city.owner, "iron_walls") ? (1 + (NATIONAL_DECREES_V2.iron_walls.wallRepairMult ?? 0.35)) : 1;
      const moraleFloor = Math.max(refB.moraleFloor || 40, hasDecree(state, city.owner, "imperial_edict") ? (NATIONAL_DECREES_V2.imperial_edict.moraleFloor ?? 75) : 40);

      const cap = 2400 + tier.level * 480 + (b.farm || 0) * CITY_BUILDINGS_V4.farm.troopCapPerLv + (refB.troopCapFlat || 0);
      const workshopRecMult = 1 + (b.workshop || 0) * CITY_BUILDINGS_V4.workshop.recruitPerLv;
      tickCityManpowerAndTrainingMonthly(state, city);
      if (!state.council && city.troops < cap && (city.manpower ?? 500) > 60) {
        const rawRec = Math.round(92 * pol.recruitRate * govBonus * workshopRecMult * court.recruitMult * regGov.recruitMult * standingMult * (refB.recruitMult || 1));
        const rec = Math.min(cap - city.troops, Math.max(0, Math.round((city.manpower ?? rawRec) * 0.5)), rawRec);
        if (rec > 0) {
          city.training = blendTraining(city.troops, city.training ?? 50, rec, 42 + (b.workshop || 0) * 5);
          city.troops = Math.min(cap, city.troops + rec);
          city.manpower = Math.max(0, (city.manpower ?? rec) - rec);
        }
      }
      city.wall = Math.min(city.wallMax, city.wall + Math.round(pol.wallRepair * ironWallRepairMult));
      city.foodReserve = Math.min(100, city.foodReserve + pol.foodRefill + (b.farm || 0) * CITY_BUILDINGS_V4.farm.foodRefillPerLv);
      city.morale = Math.max(moraleFloor, clamp(city.morale + 2, 40, 100));

      if (!state.council && city.publicOrder < 25 && city.troops > 450) {
        const loss = Math.max(60, Math.round(city.troops * 0.12));
        city.troops = Math.max(300, city.troops - loss);
        city.publicOrder = 45;
        if (city.owner === state.player) {
          events.push({
            turn: state.turn,
            kind: "trap",
            faction: city.owner,
            city: city.key,
            pos: cityByKey(world, city.key)?.position,
            text: `🔥 治安告急！「${cityNameV2(world, city.key)}」怨声载道爆发流民骚乱，折损守军 ${loss.toLocaleString()} 人（建议下调税率或兴建郡学）！`,
          });
        }
      }
    }
  }

  // 2. Apply tax yield minus troop upkeep & corruption per faction
  for (const fk of Object.keys(state.factions)) {
    const fac = state.factions[fk];
    if (!fac) continue;
    const econ = estimateFactionEconomy(state, fk);
    if (!econ.cityCount) continue;

    if (fk === state.player) journal.economy = econ;
    fac.treasury = Math.max(0, fac.treasury + econ.netTreasury);
    fac.grain = Math.max(0, fac.grain + econ.netGrain);
    if (state.council && econ.netGrain < 0 && fac.grain === 0) {
      for (const city of Object.values(state.cities)) if (city.owner === fk) {
        city.foodReserve = Math.max(0, city.foodReserve - 10);
        city.morale = Math.max(20, city.morale - 7);
      }
    }
    if (fac.key === state.player && ((fac.treasury === 0 && econ.netTreasury < 0) || (fac.grain === 0 && econ.netGrain < 0))) {
      fac.morale = clamp(fac.morale - 4, 20, 100);
      events.push({
        turn: state.turn,
        kind: "economy",
        faction: fk,
        text: `⚠️ 【府库/军粮入不敷出】大军维持耗费过重，建议调整税率、兴建农商或适度裁兵！`,
      });
    }
    if (hasDecree(state, fk, "imperial_edict")) {
      fac.morale = Math.max(fac.morale, NATIONAL_DECREES_V2.imperial_edict.moraleFloor ?? 75);
    }
  }

  // 3. Apply monthly officer loyalty adjustments (Heir + Nine Ranks + Tax)
  for (const off of Object.values(state.officers)) {
    if (off.capturedBy) continue;
    const fac = state.factions[off.faction];
    if (!fac) continue;
    const court = computeCourtBonuses(state, off.faction);
    const tax = TAX_LEVELS_V4[fac.taxLevel || "normal"] || TAX_LEVELS_V4.normal;
    const nineRanksDelta = hasDecree(state, off.faction, "nine_ranks") ? (NATIONAL_DECREES_V2.nine_ranks.monthlyLoyalty ?? 2) : 0;
    const reformLoyaltyDelta = computeReformBonuses(state, off.faction).loyaltyMonthly || 0;
    const totalLoyaltyDelta = nineRanksDelta + reformLoyaltyDelta + court.heirLoyaltyMonthly + tax.loyaltyDelta;
    if (totalLoyaltyDelta !== 0) {
      off.loyalty = clamp(off.loyalty + totalLoyaltyDelta, 0, 100);
    }
  }

  const pEcon = journal.economy || estimateFactionEconomy(state, state.player);
  const signT = pEcon.netTreasury >= 0 ? `+${pEcon.netTreasury}` : `${pEcon.netTreasury}`;
  const signG = pEcon.netGrain >= 0 ? `+${pEcon.netGrain}` : `${pEcon.netGrain}`;
  events.push({
    turn: state.turn,
    kind: "economy",
    text: `【月度税赋与军饷结算】国库净 ${signT} 钱（扣军饷 ${pEcon.upkeepTreasury}/腐败 ${pEcon.corruptionLoss}），军粮净 ${signG} 石，平均治安 ${pEcon.avgOrder}。`,
  });
}

function planAiDekad(world, state, events) {
  const diff = DIFFICULTY_MODES[state.difficulty || "standard"];
  const factions = Object.keys(state.factions).filter((fk) => fk !== state.player);

  for (const fk of factions) {
    const ownedCities = Object.values(state.cities).filter((c) => c.owner === fk);
    if (!ownedCities.length) continue;
    const pers = aiPersonalityFor(fk);
    const view=fieldView(state,fk);
    const strategy = state.council?.plans?.[fk];
    const posture = state.council?.rivals[fk]?.choice;
    const intent = posture === "reserve" ? .84 : posture === "bargain" ? .92 : posture === "pressure" ? 1.07 : 1;
    const aggMult = diff.aiAggression * (pers.aggression ?? 1) * (state.coalitionAlertLevel > 0 ? 1.14 : 1) * intent;
    const account = state.factions[fk];

    if (state.council && state.turn % 3 === 0) {
      staffRivalFront(world, state, fk, ownedCities, strategy?.base);
      const objective = state.cities[strategy?.target];
      const prepare = objective && ["balance","muster","march"].includes(strategy.kind);
      const need = prepare ? clamp(Math.ceil(sighting(state,fk,objective).number * 1.65) + 580, 2100, 4650) : 1650;
      const fronts = new Set([strategy?.base,strategy?.support].filter(Boolean));
      const target = c => {
        if (prepare && fronts.has(c.key)) return need;
        const adjacent = cityByKey(world,c.key).links.some(k=>isHostileV2(state,fk,state.cities[k].owner));
        return adjacent ? 1800 : 1050;
      };
      const priorities = ownedCities.map(city=>({city,gap:target(city)-city.troops}))
        .filter(({city,gap})=>gap>=80 && (strategy?.kind!=="recover" || city.troops<750)
          && (city.unrest||0)<30 && city.publicOrder>=60)
        .sort((a,b)=>Number(b.city.troops<950)-Number(a.city.troops<950) || b.gap-a.gap);
      const monthly = Math.min(4,Math.ceil(ownedCities.length/4));
      const economy = estimateFactionEconomy(state,fk);
      const keepGold = 24 + Math.max(0,-economy.netTreasury)*2;
      const keepGrain = 36 + Math.max(0,-economy.netGrain)*2;
      let lots=0;
      for (const {city} of priorities) {
        const draft = previewCityRecruit(state, city.key, fk);
        if (!draft.ok || account.treasury < keepGold+draft.goldCost || account.grain < keepGrain+draft.grainCost) continue;
        applyCityRecruitment(state,city,draft);
        if (++lots>=monthly) break;
      }
      if (prepare) for (const key of fronts) {
        const city=state.cities[key];
        if (city.owner!==fk || state.sieges[key] || city.troops<200 || city.training>=82
          || state.turn-(city.lastDrillTurn??-3)<3 || account.treasury<keepGold+18 || account.grain<keepGrain+12) continue;
        const trained=drillCityTroops(world,state,key,{actorFaction:fk,silent:true});
        Object.assign(city,trained.cities[key]);
        Object.assign(account,trained.factions[fk]);
      }
    }

    // 0. AI infrastructure development (farm/market/academy/workshop)
    const devCadence = account.grain < 120 || account.treasury < 110 ? 2 : 3;
    if ((state.turn + hashStr(fk)) % devCadence === 0 && (state.factions[fk]?.treasury ?? 0) >= 48) {
      const econ = estimateFactionEconomy(state, fk);
      const track = econ.netGrain < 45 || state.factions[fk].grain < 120 ? "farm"
        : econ.avgOrder < 62 ? "academy"
          : (state.factions[fk].treasury < 110 || econ.netTreasury < 30 ? "market"
            : ((state.turn % 2 === 0) ? "farm" : "workshop"));
      const buildCity = ownedCities
        .filter((c) => !state.sieges?.[c.key] && !c.construction && !c.recruitment && (c.buildings?.[track] ?? 0) < 5)
        .sort((a, b) => (a.buildings?.[track] ?? 0) - (b.buildings?.[track] ?? 0) || b.troops - a.troops)[0];
      if (buildCity) {
        const nextLv = (buildCity.buildings?.[track] ?? 0) + 1;
        const cost = buildingUpgradeCost(state, fk, track, nextLv);
        if (account.treasury >= cost + (state.council ? 24 : 0)) {
          try {
            const built = upgradeCityBuilding(world, state, buildCity.key, track, { actorFaction: fk, silent: true });
            // Later dispatches debit the same city objects captured in ownedCities.
            Object.assign(buildCity, built.cities[buildCity.key]);
            state.factions[fk].treasury = built.factions[fk].treasury;
          } catch {
            // Skip invalid build state
          }
        }
      }
    }

    // 1. Update besieging AI stances intelligently
    const myArmies = state.armies.filter((a) => a.faction === fk && a.troops > 0);
    for (const a of myArmies) {
      if (state.council && withdrawCutColumn(world,state,a,events)) continue;
      if (a.stance === "besiege") {
        const target = state.cities[a.targetCity];
        if (!target) continue;
        if (a.troops < 340 || a.morale < 25) {
          const safe = findRoadPath(world, state, fk, a.targetCity, ownedCities[0].key, { allowEnemyEnd: false });
          if (safe && safe.length >= 2) {
            if (state.sieges[a.targetCity]) {
              state.sieges[a.targetCity].attackerArmyIds = state.sieges[a.targetCity].attackerArmyIds.filter((id) => id !== a.id);
            }
            a.stance = "retreat";
            a.route = safe;
            a.step = 0;
            a.from = safe[0];
            a.to = safe[1];
            a.targetCity = safe[safe.length - 1];
            a.progress = 0.08;
          }
        } else if (target.wall > target.wallMax * 0.55 && a.troopType !== "siege") {
          a.siegeStance = target.foodReserve > 45 ? "surround" : "storm";
        } else {
          a.siegeStance = "storm";
        }
      }
    }

    const maxAiArmies = clamp(Math.ceil(ownedCities.length / 2) + 1, 2, 4);
    if (myArmies.length >= maxAiArmies) continue;

    // 2. Priority defense: rescue own besieged cities!
    const besiegedMine = state.council ? threatsTo(state,ownedCities).map(t=>t.city) :
      ownedCities.filter((c) => state.sieges[c.key]);
    const promise = owedCampaign(state,fk);
    // A reorganising army may move reserves on its own roads. Recovery still
    // blocks all offensive orders and actual relief always takes precedence.
    const regroup = promise && account.regroup && account.fatigue<28 && account.treasury>=55 &&
      ownedCities.every(c=>c.publicOrder>=50&&!(c.unrest>=30))&&!myArmies.some(a=>a.supplyCut);
    const muster = musterTarget(state, fk, Boolean(regroup));
    const staging = promise && (regroup || strategy?.kind==="muster"&&state.turn%3===0) && state.cities[strategy?.target]?.owner===promise.enemy &&
      account.grain>=130 && !myArmies.some(a=>a.stance==="reinforce"||a.supplyCut) &&
      myArmies.length+1<maxAiArmies && !besiegedMine.length && (strategy.kind!=="recover"||regroup);
    if (!besiegedMine.length && muster && account.grain >= 95 &&
        (staging || strategy?.kind!=="recover" && !myArmies.length && state.turn % 3 === 0)) besiegedMine.push(muster);
    let dispatchedThisTurn = false;
    for (const cryCity of besiegedMine) {
      if (state.armies.some((a) => a.faction === fk && a.targetCity === cryCity.key && a.stance === "reinforce")) continue;
      const gather=cryCity===muster;
      const response = state.council ? (gather?gatherBehindLine(world,state,fk,ownedCities,cryCity):findRelief(world,state,fk,ownedCities,cryCity)) : null;
      if (state.council && !response) continue;
      const helper = response?.helper ?? ownedCities
        .filter((c) => c.key !== cryCity.key && !state.sieges[c.key] && c.troops >= (cryCity === muster ? 2100 : 1350) && cityByKey(world, c.key).links.includes(cryCity.key)
          && (cryCity !== muster || !cityByKey(world, c.key).links.some(k => isHostileV2(state,fk,state.cities[k].owner))))
        .sort((a, b) => b.troops - a.troops)[0];
      const helperOff = response?.helperOff ?? (helper && availableOfficersInCity(state, helper.key, fk)[0]);
      if (helper && helperOff && account.grain >= 14) {
        const troops = response?.troops ?? clamp(Math.round((helper.troops - (state.council ? expeditionGarrison(state, helper) : 450)) * 0.65), 400, 1600);
        const distance = state.council ? computeMarchDekads(world, [helper.key, cryCity.key], helper.troopType, state.weather, helperOff, "changshe") : 0;
        const grain = response?.grain ?? (state.council ? campaignMarchGrain(troops, distance, true, state.weather) : 10);
        if (account.grain < grain || gather && staging &&
            (account.grain-grain<95 || state.turn+response.eta+1>promise.until)) continue;
        if(helper.troops-troops<guardPledge(state,helper))continue;
        helper.troops -= troops;
        if (helper.commander === helperOff.key) helper.commander = null;
        if (helper.governor === helperOff.key) helper.governor = null;
        helperOff.city = null;
        account.grain -= grain;
        const relief = createArmyRecord(world, state, {
          faction: fk,
          from: helper.key,
          route: response?.route ?? [helper.key, cryCity.key],
          officerKey: helperOff.key,
          troops,
          troopType: helper.troopType,
          stance: "reinforce",
          formation: "changshe",
        });
        relief.homeGuard=Boolean(response);
        if(response&&!gather){cryCity.reliefAt=state.turn;cryCity.reliefFor=fk;}
        helperOff.armyId = relief.id;
        state.armies.push(relief);
        if (strategy) strategy.action = cityNameV2(world,helper.key)+"发 "+troops+" 人"+(gather?"集结于":"驰援")+cityNameV2(world,cryCity.key);
        dispatchedThisTurn = true;
        break;
      }
    }
    if (dispatchedThisTurn || strategy?.standDown || strategy?.kind === "recover" || strategy?.kind === "relieve") continue;

    // 3. Compare viable expeditions after accounting for defended cities and marching supply.
    let bestAttack = null;
    const viable=[];
    const joint = new Map();
    for (const c of ownedCities) {
      if (state.sieges[c.key] || state.council && columnsAgainst(state,c.key).length) continue;
      const off = availableOfficersInCity(state, c.key, fk).sort((a,b)=>b.command-a.command)[0];
      if (!off) continue;
      for (const nbKey of cityByKey(world, c.key).links) {
        const target = state.cities[nbKey];
        if (!target || !isHostileV2(state, fk, target.owner)) continue;
        if (state.sieges[target.key] || myArmies.some((army) => army.targetCity === target.key && army.stance !== "retreat")) continue;
        if (state.council && columnsAgainst(view,target.key).some(a=>a.faction!==fk
          && activeTreaty(state,fk,a.faction)?.kind!=="alliance")) continue;
        const keep = state.council ? Math.max(guardPledge(state,c),defensiveFloor(world,state,c,target.key)) : expeditionGarrison(state,c);
        const troops = Math.min(strategy?.target===target.key?5900:3400, Math.round((c.troops - keep) * .83));
        if (troops < MIN_DISPATCH_TROOPS) continue;
        const plan = assessExpedition(world, view, { from: c.key, to: target.key, troops, troopType: c.troopType,
          officer: off, formation: pers.formation, initiative: aggMult });
        if (!plan.ready) {
          if (strategy && myArmies.length+2<=maxAiArmies && plan.forecast.ok && plan.advantage>=.43
            && c.training>=62 && c.publicOrder>=66 && !c.recruitment && account.treasury>=70
            && account.grain>=120 && state.weather.marchMult>=.88) {
            if (!joint.has(target.key)) joint.set(target.key,[]);
            joint.get(target.key).push({from:c,to:target,off,troops,forecast:plan.forecast,advantage:plan.advantage});
          }
          continue;
        }
        const score = plan.advantage - plan.forecast.dekads * .025 + (strategy?.target === target.key ? .55 : 0)
          + (promise?.enemy===target.owner ? 1.2 : 0)
          - trust(state, fk, target.owner) / 150
          + (!state.council?.realm && target.owner === state.player && state.coalitionAlertLevel > 0 ? .1 : 0);
        const option={from:c,to:target,off,score,troops,forecast:plan.forecast,reserve:plan.reserve};
        viable.push(option);
        if (!bestAttack || score > bestAttack.score) bestAttack=option;
      }
    }

    // Two trained armies may take a target neither could face alone. Both must pass the
    // normal expedition checks with the other column's actual strength and a shared reserve.
    const orders = bestAttack ? [bestAttack] : [];
    const second=diversion(view,fk,bestAttack,viable,maxAiArmies-myArmies.length);
    if(second)orders.push(second);
    if (!bestAttack) for (const candidates of joint.values()) {
      if (candidates.length < 2) continue;
      const pair = candidates.sort((a,b)=>b.advantage-a.advantage).slice(0,2);
      if (Math.abs(pair[0].forecast.dekads-pair[1].forecast.dekads)>2) continue;
      const plans = pair.map(({from,to,off,troops},i)=>assessExpedition(world,view,{
        from:from.key,to:to.key,troops,officer:off,troopType:from.troopType,formation:pers.formation,
        initiative:aggMult,jointTroops:pair[1-i].troops
      }));
      if (plans.some(p=>!p.ready) || plans.reduce((n,p)=>n+p.reserve+p.forecast.grainCost,0)>account.grain) continue;
      orders.push(...pair);
      break;
    }
    if (strategy && orders.length) strategy.action = orders.map(o=>cityNameV2(world,o.from.key)).join("、")
      + (orders.length>1?"合兵":"发兵") + "攻"+cityNameV2(world,orders[0].to.key);
    if(second&&strategy)strategy.action=orders.map(o=>cityNameV2(world,o.from.key)+"攻"+cityNameV2(world,o.to.key)).join("，");
    const latest = Math.max(0,...orders.map(o=>o.forecast.dekads));
    for (const order of orders) {
      const { troops, forecast } = order;
      order.from.troops -= troops;
      if (order.from.commander === order.off.key) order.from.commander = null;
      if (order.from.governor === order.off.key) order.from.governor = null;
      order.off.city = null;
      account.grain -= forecast.grainCost;
      const army = createArmyRecord(world, state, {
        faction: fk,
        from: order.from.key,
        route: forecast.route,
        officerKey: order.off.key,
        troops,
        troopType: order.from.troopType,
        stance: "attack",
        siegeStance: order.to.wall > 320 ? "storm" : "surround",
        formation: pers.formation || "heyi",
      });
      if(state.council)army.training=Math.max(12,(order.from.training||52)-equip(order.from,order.from.troopType,troops));
      army.delayDekads = second ? 0 : latest - forecast.dekads;
      order.off.armyId = army.id;
      state.armies.push(army);
      recordCouncilOffensive(world, state, army, events);
    }
  }
}

function trainFrontier(world, state, events) {
  const city = Object.values(state.cities).filter(c => c.owner === state.player && !state.sieges[c.key]
    && c.troops >= 200 && c.training < 80 && state.turn - (c.lastDrillTurn ?? -3) >= 3
    && cityByKey(world, c.key).links.some(k => isHostileV2(state, c.owner, state.cities[k].owner)))
    .sort((a, b) => a.training - b.training || b.troops - a.troops)[0];
  if (!city) return state;
  const stock = state.factions[state.player];
  const ready = stock.treasury >= 18 && stock.grain >= 12;
  const next = ready ? drillCityTroops(world, state, city.key, { silent: true }) : state;
  const result = ready ? "训练 " + city.training + " → " + next.cities[city.key].training + " · 18 钱 12 粮"
    : "本月余款不足 18 钱或 12 粮，暂缓操练";
  events.push({ turn: state.turn, kind: "cabinet-work", faction: state.player, city: city.key,
    text: cityNameV2(world, city.key) + "边军 · " + result });
  return next;
}

export function checkOutcome(state) {
  let playerCities = 0;
  let vassalCities = 0;
  let totalCities = 0;
  for (const c of Object.values(state.cities)) {
    totalCities += 1;
    if (c.owner === state.player) playerCities += 1;
    else if (c.owner && state.vassals?.[c.owner]?.overlord === state.player) vassalCities += 1;
  }
  if (playerCities === 0) state.outcome = "defeat";
  else if (state.council?.conclusion || playerCities + vassalCities >= totalCities && !state.council?.continued) state.outcome = "victory";
  else state.outcome = "ongoing";
  return state.outcome;
}

/**
 * 核心推进函数：推进一旬
 */
export function advanceDekad(world, state, { skipAi = false, skipCorps = false, allowTacticalPrompt = false, rivalOrders = {} } = {}) {
  if (state.outcome !== "ongoing") return state;
  let next = ensureV8State(ensurePhase2State(structuredClone(state)));
  for (const ck of Object.keys(next.cities || {})) {
    if (!next.cities[ck].region) {
      next.cities[ck].region = cityByKey(world, ck)?.region || "中原与淮北";
    }
  }
  const journal = {};
  next.turn += 1;
  openMonth(next);
  next.edictCooldown = Math.max(0, (next.edictCooldown || 0) - 1);
  next.doctrineCooldown = Math.max(0, (next.doctrineCooldown || 0) - 1);
  // Auto-expire unclicked tactical/duel offers when player keeps advancing turns (zero blocking!)
  if (next.pendingTacticalBattle && (next.turn - (next.pendingTacticalBattle.turn ?? 0)) >= 2) {
    next.pendingTacticalBattle = null;
  }
  if (next.pendingDuel && (next.turn - (next.pendingDuel.turn ?? 0)) >= 2) {
    next.pendingDuel = null;
  }
  const events = [];

  tickOfficerTransfers(world, next, events);
  tickCityConstructions(world, next, events);
  tickSpiesDekad(world, next, events);

  beginRealm(world,next);
  if (!skipAi) {
    setCouncilRivals(next, rivalOrders, world);
    reviewStrategies(world, next, events);
    enemyRuses(world,next,events);
    planAiDekad(world, next, events);
    planAiPhase2Dekad(world, next);
  }
  next=commandDefence(world,next,events,dispatchArmy,skipCorps);
  if(!skipCorps){
    next=watchCouncil(world,next,events);
    next=runFronts(world,next,events,dispatchArmy);
    next=reserveOrder(world,next,events,dispatchArmy,fundCouncilWork);
  }
  const personal=next.council?.mode==="direct";
  if (!skipCorps && !personal) {
    if (next.council?.policy) {
      for (const corps of orderedFronts(next)) {
        next = fundCouncilWork(next, corps.id, (draft) => runPlayerCorpsDekad(world, draft, events, corps.id), { dispatch: true });
      }
    } else runPlayerCorpsDekad(world, next, events);
  }
  next = councilEmergencySupply(world, next, events);

  // Allocate convoy supply in the same priority order as mobilization.
  const rations = new Map();
  if (next.council?.policy) {
    const corpsRank = new Map(orderedFronts(next).map(({ id }, index) => [id, index]));
    const ownArmies = next.armies.filter((army) => army.faction === next.player && army.troops > 0)
      .sort((a, b) => (corpsRank.get(a.corpsId) ?? 999) - (corpsRank.get(b.corpsId) ?? 999));
    for (const army of ownArmies) {
      const cost = Math.max(1, Math.ceil(Math.round(army.troops / 550) * (next.weather?.grainMult ?? 1)));
      let received = false;
      if (checkSupplyLine(world, next, army)) fundCouncilWork(next, army.corpsId ?? "field", (draft) => {
        const stocks = draft.factions[army.faction];
        if (stocks.grain < cost) return;
        stocks.grain -= cost;
        received = true;
      }, { coins: 0, grain: cost });
      rations.set(army.id, { cost, received });
    }
  }
  // 1. Update positions, advance marching armies & check supply lines
  for (const a of next.armies) {
    a.lastPos = armyWorldPosition(world, a);
    if (a.reorgDekads > 0) a.reorgDekads -= 1;

    if (a.stance === "engaged") {
      const partner = next.armies.find((x) => x.id === a.engagedWith && x.troops > 0 && x.stance === "engaged");
      if (!partner) {
        a.stance = canTransitCity(next, a.faction, a.targetCity) ? "reinforce" : "attack";
        a.engagedWith = null;
        a.engageRounds = 0;
      }
    }

    // Supply drain & check
    const ration = rations.get(a.id);
    a.supplyCut = ration ? !ration.received : !checkSupplyLine(world, next, a);
    const grainUse = ration?.cost ?? Math.max(1, Math.round(a.troops / 550) * (next.weather?.grainMult ?? 1));
    if (!a.supplyCut) {
      if (ration || (next.factions[a.faction]?.grain ?? 0) >= grainUse) {
        if (!ration) next.factions[a.faction].grain -= grainUse;
        a.grain = Math.min(20, a.grain + 1);
      } else {
        a.grain = Math.max(0, a.grain - grainUse);
      }
    } else {
      a.grain = Math.max(0, a.grain - grainUse);
      if (a.grain === 0 && a.troops > 0) {
        const starve = Math.max(40, Math.round(a.troops * 0.14));
        a.troops = Math.max(0, a.troops - starve);
        a.morale = clamp(a.morale - 14, 10, 100);
        if (a.faction === next.player || a.targetCity && next.cities[a.targetCity]?.owner === next.player) {
          const offName = (a.officer && next.officers[a.officer]?.name) || a.escortName || "孤军";
          events.push({
            turn: next.turn,
            kind: "supply_cut",
            faction: a.faction,
            pos: armyWorldPosition(world, a),
            text: `⚡ 粮道断绝！${offName}部缺粮逃散 ${starve.toLocaleString()} 人、士气骤跌！`,
          });
        }
      }
    }

    if (a.troops <= 0) {
      releaseArmyOfficers(next, a, null);
      continue;
    }

    if ((a.delayDekads || 0) > 0) {
      a.delayDekads -= 1;
      continue;
    }

    if (a.stance !== "besiege" && a.stance !== "engaged" && a.reorgDekads === 0) {
      const req = edgeDekadsRequired(world, a.from, a.to, a.troopType, next.weather, a.officer ? next.officers[a.officer] : null, a.formation || "heyi");
      a.edgeDekads = req;
      a.progress = Math.min(1, a.progress + 1 / req);
      const inOwnLand = canTransitCity(next, a.faction, a.to);
      if (a.supplyCut) a.fatigue = clamp((a.fatigue ?? 0) + 18, 0, 100);
      else if (inOwnLand) a.fatigue = clamp((a.fatigue ?? 0) - 16, 0, 100);
      else a.fatigue = clamp((a.fatigue ?? 0) + 8, 0, 100);
    }
    resolveFortsOnMove(world, next, a, events);
    if (a.troops <= 0) {
      releaseArmyOfficers(next, a, null);
    }
  }

  // 2. Open-road opposing army field encounters
  const processedPairs = new Set();
  const activeField = next.armies.filter((a) => a.troops > 0 && a.stance !== "besiege" && a.reorgDekads === 0);
  for (let i = 0; i < activeField.length; i += 1) {
    const a = activeField[i];
    if (a.troops <= 0) continue;
    const edgeA = [a.from, a.to].sort().join(":");
    for (let j = i + 1; j < activeField.length; j += 1) {
      const b = activeField[j];
      if (b.troops <= 0 || !isHostileV2(next, a.faction, b.faction)) continue;
      const edgeB = [b.from, b.to].sort().join(":");
      if (edgeA !== edgeB) continue;
      const pairId = [a.id, b.id].sort().join("|");
      if (processedPairs.has(pairId)) continue;

      const opposing = a.from === b.to && a.to === b.from;
      const directlyLocked = a.engagedWith === b.id || b.engagedWith === a.id;
      const clash = directlyLocked || (opposing ? (a.progress + b.progress >= 0.9) : (Math.abs(a.progress - b.progress) <= 0.25));
      if (clash) {
        processedPairs.add(pairId);
        resolveFieldBattle(world, next, a, b, events);
      }
    }
  }
  for (const a of next.armies) {
    if (a.stance === "engaged") {
      const partner = next.armies.find((x) => x.id === a.engagedWith && x.troops > 0 && x.stance === "engaged");
      if (!partner || a.troops <= 0) {
        a.stance = canTransitCity(next, a.faction, a.targetCity) ? "reinforce" : "attack";
        a.engagedWith = null;
        a.engageRounds = 0;
      }
    }
  }

  // 3. Process road segment advances and city arrivals (siege/relief/trap/garrison)
  for (const a of next.armies) {
    if (a.troops <= 0 || a.stance === "besiege" || a.stance === "engaged" || a.progress < 1) continue;

    // Reached `a.to` node
    const arrivedNode = a.to;
    if (a.step < a.route.length - 2) {
      // Check if an unallied hostile city unexpectedly blocks multi-hop transit mid-way
      if (!canTransitCity(next, a.faction, arrivedNode)) {
        a.targetCity = arrivedNode;
      } else {
        a.step += 1;
        a.from = a.route[a.step];
        a.to = a.route[a.step + 1];
        a.progress = 0.05;
        continue;
      }
    }

    // Final destination reached!
    const dest = next.cities[arrivedNode];
    if (!dest) continue;

    if (a.stance === "retreat" && !canTransitCity(next, a.faction, arrivedNode)) {
      releaseArmyOfficers(next, a, null);
      a.troops = 0;
      continue;
    }

    if (canTransitCity(next, a.faction, arrivedNode) && (a.stance === "reinforce" || a.stance === "retreat")) {
      // If city is under siege by an enemy -> immediate Relief Field Battle outside the gate!
      const siege = next.sieges[arrivedNode];
      if (siege && (dest.owner === a.faction || next.council?.aid?.army === a.id && dest.owner === next.player)) {
        const besiegers = siege.attackerArmyIds
          .map((id) => next.armies.find((x) => x.id === id))
          .filter((x) => x && x.troops > 0);
        if (besiegers.length) {
          const aidName = (a.officer && next.officers[a.officer]?.name) || a.escortName || "援军";
          events.push({
            turn: next.turn,
            kind: "relief",
            faction: a.faction,
            city: arrivedNode,
            pos: cityByKey(world, arrivedNode)?.position,
            text: `🎺 援军疾至！${aidName}杀抵${cityNameV2(world, arrivedNode)}外围，直扑围城敌营！`,
          });
          resolveFieldBattle(world, next, a, besiegers[0], events, { allowEngage: false });
        }
      }
      if (councilArrival(next, a, dest, events)) continue;
      if (a.troops > 0 && dest.owner === a.faction) {
        dest.training = blendTraining(dest.troops, dest.training ?? 50, a.troops, a.training ?? 52);
        dest.troops += a.troops;
        const off = a.officer ? next.officers[a.officer] : null;
        releaseArmyOfficers(next, a, arrivedNode);
        if (off && !dest.commander) dest.commander = off.key;
        if (a.faction === next.player) {
          const aidName = off?.name || a.escortName || "援师";
          events.push({
            turn: next.turn,
            kind: "reinforce",
            faction: a.faction,
            city: arrivedNode,
            pos: cityByKey(world, arrivedNode)?.position,
            text: `${aidName}率 ${a.troops.toLocaleString()} 人顺利进驻「${cityNameV2(world, arrivedNode)}」。`,
          });
        }
        a.troops = 0;
      } else if (a.troops > 0 && dest.owner !== a.faction) {
        // Allied destination merge or redirect back
        releaseArmyOfficers(next, a, null);
        a.troops = 0;
      }
      continue;
    }

    // Hostile arrival at target city!
    if (isHostileV2(next, a.faction, dest.owner)) {
      const camp = next.sieges[arrivedNode]?.attackerFaction;
      if (next.council && camp && camp!==a.faction && activeTreaty(next,camp,a.faction)?.kind!=="alliance"
        && recallColumn(world,next,a,events,"他军先至")) continue;
      handleTrapOnArrival(world, next, arrivedNode, a, events);
      if (a.troops < 140) {
        a.troops = 0;
        attemptCaptureOrReturn(next, a.officer, dest.owner, arrivedNode, 0.15, events);
        if (a.deputy) attemptCaptureOrReturn(next, a.deputy, dest.owner, arrivedNode, 0.12, events);
        continue;
      }

      // Immediate sally clash if defender opted for出城突击 and has troops
      if (dest.siegeDefense === "sally" && dest.troops >= 600) {
        const sallyDummy = {
          id: "garrison-sally",
          faction: dest.owner,
          officer: dest.commander,
          troops: Math.round(dest.troops * 0.6),
          troopType: dest.troopType,
          morale: dest.morale,
          from: a.from,
          to: arrivedNode,
          progress: 1,
          supplyCut: false,
          stance: "hold",
        };
        const offAtt = a.officer ? next.officers[a.officer] : null;
        const offDef = dest.commander ? next.officers[dest.commander] : null;
        const counter = troopCounterEffect(a.troopType, dest.troopType, "plain", next.weather);
        const attP = a.troops * counter.mult * officerPowerMult(next, offAtt, false, false, "plain");
        const defP = sallyDummy.troops * officerPowerMult(next, offDef, false, true, "plain") * 1.18;
        const attLoss = clamp(Math.round(a.troops * 0.16 * (defP / Math.max(200, attP))), 35, Math.round(a.troops * 0.45));
        const defLoss = clamp(Math.round(sallyDummy.troops * 0.18 * (attP / Math.max(200, defP))), 30, Math.round(dest.troops * 0.4));
        a.troops = Math.max(0, a.troops - attLoss);
        dest.troops = Math.max(0, dest.troops - defLoss);
        events.push({
          turn: next.turn,
          kind: "field_battle",
          faction: a.faction,
          participants: [a.faction, dest.owner],
          city: arrivedNode,
          pos: cityByKey(world, arrivedNode)?.position,
          text: `⚔️ ${cityNameV2(world, arrivedNode)}守军「出城迎击」！城外野战双方各折 ${attLoss.toLocaleString()} / ${defLoss.toLocaleString()}。`,
        });
        if (a.troops < 140) {
          a.troops = 0;
          releaseArmyOfficers(next, a, null);
          continue;
        }
      }

      // Empty/undefended city with low wall falls immediately; fortified cities ALWAYS enter multi-turn siege!
      if (dest.troops <= 120 && dest.wall <= 80) {
        transferCityOwnership(world, next, arrivedNode, a.faction, [a], events);
      } else {
        a.stance = "besiege";
        a.from = a.route[Math.max(0, a.route.length - 2)] || a.from;
        a.to = arrivedNode;
        a.targetCity = arrivedNode;
        a.progress = 1;
        const siege = next.sieges[arrivedNode] ??= {
          city: arrivedNode,
          attackerFaction: a.faction,
          startedTurn: next.turn,
          attackerArmyIds: [],
          fireRaidUsed: false,
        };
        if (!siege.attackerArmyIds.includes(a.id)) siege.attackerArmyIds.push(a.id);
        const leadName = (a.officer && next.officers[a.officer]?.name) || a.escortName || "大军";
        events.push({
          turn: next.turn,
          kind: "siege_start",
          faction: a.faction,
          participants: [a.faction, dest.owner],
          city: arrivedNode,
          pos: cityByKey(world, arrivedNode)?.position,
          text: `🔥 兵临城下！${leadName}率 ${a.troops.toLocaleString()} 人合围「${cityNameV2(world, arrivedNode)}」！`,
        });
      }
    }
  }

  // 4. Resolve ongoing multi-turn sieges
  resolveSieges(world, next, events);

  // Clean up disbanded/zero-troop armies
  next.armies = next.armies.filter((a) => a.troops > 0);
  for (const off of Object.values(next.officers)) {
    if (off.armyId && !next.armies.some((a) => a.id === off.armyId)) {
      returnOfficerHome(next, off.key, null);
    }
    if (off.injuredDekads > 0) off.injuredDekads -= 1;
  }

  if (events.some((e) => e.kind === "capture")) {
    recordHistorySnapshot(world, next);
  }

  // 4.5 Offer non-blocking Tactical Battle notice ONLY for genuinely decisive battles (with 12-dekad cooldown)
  if (allowTacticalPrompt && next.tacticalMode !== "auto" && !next.pendingTacticalBattle && (next.turn - (next.lastTacticalPromptTurn ?? -20)) >= 12) {
    const newMajorSiege = events.find((e) => (
      e.kind === "siege_start"
      && e.city
      && next.sieges?.[e.city]
      && (e.faction === next.player || next.cities[e.city]?.owner === next.player)
    ));
    if (newMajorSiege) {
      const spec = buildTacticalBattleSpec(world, next, { kind: "siege", cityKey: newMajorSiege.city });
      if (spec && spec.playerSide.troops >= 900 && spec.enemySide.troops >= 750) {
        spec.turn = next.turn;
        next.pendingTacticalBattle = spec;
        next.lastTacticalPromptTurn = next.turn;
      }
    }
    if (!next.pendingTacticalBattle) {
      const pEngaged = next.armies.find((a) => a.faction === next.player && a.stance === "engaged" && a.engagedWith && a.troops >= 950);
      if (pEngaged) {
        const foe = next.armies.find((x) => x.id === pEngaged.engagedWith && x.troops >= 800);
        if (foe) {
          const spec = buildTacticalBattleSpec(world, next, { kind: "field", playerArmyId: pEngaged.id, enemyArmyId: foe.id });
          if (spec) {
            spec.turn = next.turn;
            next.pendingTacticalBattle = spec;
            next.lastTacticalPromptTurn = next.turn;
          }
        }
      }
    }
  }

  // 5. Monthly governance, auto-governance, logistics links, hero spawns, coalition & Three Kingdoms climax (every 3 dekads)
  if (next.turn % 3 === 0) {
    next.dismissedCabinetIds = [];
    next.doctrinePoints = clamp((next.doctrinePoints || 0) + 6, 0, 100);
    tickReformPointsMonthly(next);
    if (factionDoctrineFor(next.player).id === "shu") {
      for (const c of Object.values(next.cities)) {
        if (c.owner === next.player) c.publicOrder = clamp((c.publicOrder ?? 78) + 4, 0, 100);
      }
    }
    warCabinet(next,events);
    applyMonthlyGovernance(world, next, events, journal);
    const funded = Boolean(next.council?.policy);
    next=supervise(world,next,events);
    if (next.council&&!personal) runPrefectures(world,next,events);
    if(!personal) next = fundCouncilWork(next, "court", (draft) => runAutoGovernanceMonthly(world, draft, events,
      { dispatchEmergencyReinforce:next.council?null:dispatchEmergencyReinforce, resolveCaptive, funded }), { civil: true });
    if (!next.council) runRegionalGovernorsMonthly(world,next,events);
    if (!personal && funded && next.autoGovernance?.autoDrill) {
      next = fundCouncilWork(next, "drill", draft => trainFrontier(world, draft, events), { coins: 18, grain: 12 });
    }
    processVassalsMonthly(world, next, events);
    if (Object.keys(next.supplyLinks ?? {}).length) {
      next = fundCouncilWork(next, "logistics", (draft) => processSupplyLinksMonthly(world, draft, events), { dispatch: true });
    }
    spawnWanderingHeroes(world, next, events);
    tickOfficerSatisfactionMonthly(world, next, events);
    next = settleHouse(world,next,events);
    settleUnrest(world,next,events);
    updateAntiHegemonCoalition(world, next, events);
    checkThreeKingdomsClimax(world, next, events);
    refreshCabinetInbox(world, next);
    recordHistorySnapshot(world, next);
    if (!skipAi) {
      maybeTriggerEvent(world, next, events);
      if (!next.pendingEvent && !next.pendingDuel && !next.pendingTacticalBattle) {
        maybeTriggerAiEnvoy(world, next, events);
      }
    }
  }

  // 6. Quarterly season/weather & treaty expiration tick (every 9 dekads)
  if (next.turn % DEKADS_PER_SEASON === 0) {
    const cal = formatCalendar(next.year, next.turn);
    next.weather = chooseSeasonalWeather(cal.seasonKey, next.turn);
    next.treaties = next.treaties.filter((t) => t.expires > next.turn);
    for (const c of Object.values(next.cities)) {
      if (c.trap && c.trap.expiresTurn <= next.turn) c.trap = null;
    }
    events.push({
      turn: next.turn,
      kind: "weather",
      text: `${cal.seasonName}季来临，天时转为「${next.weather.icon} ${next.weather.name}」— ${next.weather.summary}`,
    });
  }

  settleBattles(state, next);
  recordBorderChanges(next, state);
  if(next.council?.dynasty&&next.turn%3===0)reign(world,next,events);
  registerCouncilTransfers(world, state, next, events);
  if(next.council?.mode==="full")for(const r of Object.values(next.council.transitions))if(!r.signed&&r.finished==null){
    r.signed=true;
    r.policy="shared";
  }
  next = settleCouncilAdministration(world, next, events);
  if (next.council) tickCityRecruitment(world, next, events);
  settleCouncilStory(world, next, events);
  if(next.council)for(const c of Object.values(next.cities))reduceGroups(c);
  finishRealm(world,next,state,events,!skipAi);
  closeAccounts(next, state, journal);
  evaluateCampaignMissions(world, next, events);
  checkOutcome(next);
  next.lastTurnEvents = events;
  next.events = [...next.events, ...events].slice(-80);
  if (next.council) ensureV8State(next);
  return next;
}

export function armyEtaDekads(world, state, army) {
  if (!army || army.stance === "besiege") return 0;
  let rem = (army.delayDekads || 0) + Math.max(1, Math.ceil((1 - (army.progress ?? 0)) * (army.edgeDekads || 2)));
  const off = army.officer ? state?.officers?.[army.officer] : null;
  for (let i = (army.step ?? 0) + 1; i < (army.route?.length ?? 0) - 1; i += 1) {
    rem += edgeDekadsRequired(world, army.route[i], army.route[i + 1], army.troopType, state?.weather, off, army.formation || "heyi");
  }
  return rem;
}

export function computeThreats(world, state) {
  const threats = [];
  // Active incoming hostile armies targeting player cities
  for (const a of state.armies || []) {
    if (a.troops <= 0 || !isHostileV2(state, state.player, a.faction)) continue;
    if (a.stance !== "attack" && a.stance !== "besiege") continue;
    const tCity = state.cities[a.targetCity];
    if (!tCity || tCity.owner !== state.player) continue;
    threats.push({
      kind: a.stance === "besiege" ? "siege" : "marching",
      armyId: a.id,
      from: a.from,
      to: a.targetCity,
      enemyFaction: a.faction,
      officerName: (a.officer && state.officers[a.officer]?.name) || a.escortName || "敌将",
      troops: a.troops,
      troopType: a.troopType,
      etaDekads: a.stance === "besiege" ? 0 : Math.max(1, Math.round((1 - a.progress) * (a.edgeDekads || 2)) + Math.max(0, (a.route.length - 2 - a.step) * 2)),
    });
  }
  // Border disparities
  for (const c of Object.values(state.cities)) {
    if (c.owner !== state.player) continue;
    const links = cityByKey(world, c.key)?.links || [];
    for (const nb of links) {
      const enemy = state.cities[nb];
      if (!enemy || !isHostileV2(state, state.player, enemy.owner)) continue;
      if (enemy.troops >= Math.max(1850, c.troops * 1.45)) {
        threats.push({
          kind: "border",
          from: nb,
          to: c.key,
          enemyFaction: enemy.owner,
          troops: enemy.troops,
          troopType: enemy.troopType,
          etaDekads: 3,
        });
      }
    }
  }
  return threats.sort((a, b) => {
    const rank = { siege: 0, marching: 1, border: 2 };
    return (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3) || b.troops - a.troops;
  });
}

export function factionSummary(state, factionKey = state.player) {
  let cityCount = 0;
  let garrisonTroops = 0;
  for (const c of Object.values(state.cities)) {
    if (c.owner === factionKey) {
      cityCount += 1;
      garrisonTroops += c.troops;
    }
  }
  let fieldTroops = 0;
  let armyCount = 0;
  for (const a of state.armies || []) {
    if (a.faction === factionKey && a.troops > 0) {
      fieldTroops += a.troops;
      armyCount += 1;
    }
  }
  const fac = state.factions[factionKey] || { treasury: 0, grain: 0, morale: 0 };
  return {
    cityCount,
    garrisonTroops,
    fieldTroops,
    totalTroops: garrisonTroops + fieldTroops,
    armyCount,
    treasury: fac.treasury,
    grain: fac.grain,
    morale: fac.morale,
  };
}

export function serializeStateV2(state) {
  return JSON.stringify(state);
}

export function deserializeStateV2(world, raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!parsed || parsed.version !== V2_VERSION || !parsed.cities || !parsed.factions || !parsed.officers) {
    throw new Error("存档不是有效的经略三国 2.0 战局文件。");
  }
  if (Object.keys(parsed.cities).length !== world.cities.length) {
    throw new Error("存档城池数目与舆图不一致。");
  }
  if (!parsed.factions[parsed.player]) {
    throw new Error("存档玩家势力无效。");
  }
  if (!Number.isSafeInteger(parsed.turn) || parsed.turn < 0 || !world.scenarios.some(e=>e.year===parsed.year)
    || !Array.isArray(parsed.armies) || !Array.isArray(parsed.events) || !Array.isArray(parsed.treaties)
    || !world.cities.every(({key})=>{
      const c=parsed.cities[key];
      return c && c.key===key && Object.hasOwn(parsed.factions,c.owner) && Number.isFinite(c.troops) && c.troops>=0
        && (c.unrest == null || Number.isInteger(c.unrest) && c.unrest >= 0 && c.unrest <= 100)
        && [c.warnedUnrest,c.lastAid].every(t=>t==null || Number.isInteger(t) && t>=0 && t<=parsed.turn)
        && ["civilians","registered","lostLabor","devastation"].every(field=>c[field]==null || Number.isFinite(c[field]) && c[field]>=0);
    }) || !Object.values(parsed.factions).every(f=>f && Number.isFinite(f.treasury) && Number.isFinite(f.grain)
      && (f.law==null || ["ordinary","relief","transport"].includes(f.law)) && (f.fatigue==null || Number.isFinite(f.fatigue)))
    || parsed.battleReports?.some(r=>r.aftermath && !Array.isArray(r.aftermath.sides))) throw Error("战局年月、城池或财政记录损坏。");
  if (Object.values(parsed.cities).some(({ recruitment: lot }) => lot && (!parsed.factions[lot.faction]
    || ![lot.amount, lot.cap, lot.training, lot.remaining, lot.orderedAt].every(Number.isSafeInteger)
    || lot.amount < 1 || lot.amount > lot.cap || lot.training < 0 || lot.training > 100 || lot.remaining < 1 || lot.remaining > (lot.mode==="household"?4:lot.mode==="farm"?5:3)
    || lot.orderedAt < 0 || lot.orderedAt > parsed.turn))) throw new Error("存档的征募记录无效。");
  if (!validateCouncil(parsed)||!validDynasty(parsed)||!validRealm(parsed)) throw new Error("存档的全国预算、军报或战后治理资料无效。");
  const restored = ensureV8State(ensurePhase2State(parsed));
  for (const ck of Object.keys(restored.cities || {})) {
    if (!restored.cities[ck].region) {
      restored.cities[ck].region = cityByKey(world, ck)?.region || "中原与淮北";
    }
  }
  initTreasuresV6(restored);
  initCampaignMissions(world, restored);
  return restored;
}

export function setTacticalMode(state, mode = "major") {
  const next = ensureV7State(structuredClone(state));
  next.tacticalMode = mode === "auto" ? "auto" : "major";
  return next;
}

export function setWeatherFxEnabled(state, enabled = true) {
  const next = ensureV7State(structuredClone(state));
  next.weatherFxEnabled = Boolean(enabled);
  return next;
}

export function launchTacticalBattleForCity(world, state, cityKey) {
  const next = ensureV7State(structuredClone(state));
  const spec = buildTacticalBattleSpec(world, next, { kind: "siege", cityKey });
  if (!spec) throw new Error("该城池当前暂无正在进行的围城决战。");
  next.pendingTacticalBattle = spec;
  return next;
}

export function launchTacticalBattleForArmy(world, state, armyId) {
  const next = ensureV7State(structuredClone(state));
  const army = next.armies.find((a) => a.id === armyId && a.troops > 0);
  if (!army) throw new Error("未找到可亲临督战的在役军团。");
  if (army.stance === "besiege" && army.targetCity) {
    return launchTacticalBattleForCity(world, next, army.targetCity);
  }
  if (army.engagedWith) {
    const pId = army.faction === next.player ? army.id : army.engagedWith;
    const eId = army.faction === next.player ? army.engagedWith : army.id;
    const spec = buildTacticalBattleSpec(world, next, { kind: "field", playerArmyId: pId, enemyArmyId: eId });
    if (spec) {
      next.pendingTacticalBattle = spec;
      return next;
    }
  }
  throw new Error("仅可对正在交锋或围城中的军团发动亲临会战指挥。");
}

export function resolvePendingTacticalBattle(world, state, result = null) {
  const next = ensureV7State(structuredClone(state));
  const spec = next.pendingTacticalBattle;
  if (!spec) throw new Error("当前暂无待决的战术会战。");
  const outcome = result || autoResolveTacticalSpec(spec);
  const resolved = applyTacticalBattleOutcome(world, next, spec, outcome);
  if (resolved.council) {
    const reports = [];
    settleBattles(next, resolved);
    recordBorderChanges(resolved, next);
    registerCouncilTransfers(world, next, resolved, reports);
    resolved.lastTurnEvents = [...resolved.lastTurnEvents, ...reports];
    resolved.events = [...resolved.events, ...reports].slice(-80);
  }
  checkOutcome(resolved);
  return resolved;
}

export function dismissPendingNotice(state, kind) {
  const next = ensureV7State(structuredClone(state));
  if (kind === "event") next.pendingEvent = null;
  else if (kind === "envoy") next.pendingEnvoy = null;
  else if (kind === "duel") next.pendingDuel = null;
  else if (kind === "tactical") next.pendingTacticalBattle = null;
  return next;
}
