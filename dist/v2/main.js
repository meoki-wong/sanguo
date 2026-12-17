import {createPrivy} from "./privy.js";
import { mountEntrance } from "./entrance.js";
import { observations } from "./observations.js";
import {installFolios} from "./folios.js";
import {fieldStudy} from "./field-study.js";
// 经略三国 2.0 — 入口与旬制主循环编排

import { CITY_SPECIALTIES, TROOP_TYPES } from "./constants.js";
import {
  advanceDekad, armyEtaDekads, cityNameV2, computeThreats, createGameV2,
  deserializeStateV2, factionNameV2, forecastDispatch, getCorpsForCity, serializeStateV2,
} from "./engine.js";
import { createMapV2 } from "./map.js";
import { createUiV2 } from "./ui.js";
import { enrichWorld } from "../personnel.js";
import { createSoundController } from "../sound.js";
import { createCouncilDesk } from "./council-desk.js";
import { createCouncilModels } from "./model-panel.js";
import { enableCouncil } from "./national-council.js";

import {countReport} from "./signals.js";
import {offThread} from "./turn-runner.js";
const AUTOSAVE_KEY = "jinglue-sanguo:v2:autosave";

const recoveryKey = AUTOSAVE_KEY + ":unreadable";
let autoBlocked = false;
let observedSave;
function staleCampaign(){
  if(autoBlocked)return true;
  if(localStorage.getItem(AUTOSAVE_KEY)===observedSave)return false;
  autoBlocked=true;
  warnSave("其他页面已更新存档。此局暂停自动保存，请先导出，再刷新查看另一局。");
  return true;
}
let hadAutosave = false;
let entrance;
const stats = observations();
const study = fieldStudy();
const previous = AUTOSAVE_KEY + ":previous";
function backup() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if(staleCampaign())return false;
    if (raw) localStorage.setItem(previous,raw);
    return true;
  } catch { return false; }
}

function warnSave(text) {
  const warning = document.getElementById("save-warning");
  warning.textContent = text;
  warning.hidden = !text;
}

function loadAutosave(world) {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    observedSave=raw;
    if (raw) {
      try {
        const restored = enableCouncil(deserializeStateV2(world, raw));
        hadAutosave = true;
        return restored;
      }
      catch {
        // Do not let the first action, refresh or unload destroy an unreadable campaign.
        const previous = localStorage.getItem(recoveryKey);
        if (previous && previous !== raw) throw new Error("已有未取回的备份");
        localStorage.setItem(recoveryKey, raw);
        warnSave("原自动存档无法读取，已保留原件。点此打开菜单下载。");
      }
    }
  } catch {
    autoBlocked = true;
    warnSave("自动存档不可用。请从菜单导出当前战局后再离开。");
  }
  return createGameV2(world, 208, "liu", { difficulty: "standard", council: true });
}

function saveAutosave(state) {
  if (autoBlocked) return;
  try {
    const raw=serializeStateV2(state);
    if(staleCampaign())return false;
    localStorage.setItem(AUTOSAVE_KEY, raw);
    observedSave=raw;
    if(staleCampaign())return false;
    return true;
  } catch {
    stats.hit("storage");
    study.mark("storage");
    warnSave("自动存档失败，请从菜单导出当前战局后再离开。");
  }
}

async function boot() {
  const response = await fetch("./assets/world.json");
  const rawWorld = await response.json();
  const world = enrichWorld(rawWorld);
  const sound = createSoundController();

  let state = loadAutosave(world);
  const simulate=offThread(world,advanceDekad);
  let advancing=false;
  const SPEED_MODES = [
    { label: "1×", ms: 1100 },
    { label: "2×", ms: 550 },
    { label: "4×", ms: 280 },
  ];
  let speedIndex = 0;
  let flowing = false;
  let flowTimer = null;
  let turnInProgress = false;
  let lastManualTurn = -1000;
  let councilDesk,privy;
  const models = createCouncilModels();
  const $ = (id) => document.getElementById(id);

  window.addEventListener("storage",event=>{
    if(event.key===AUTOSAVE_KEY||event.key===null){
      try{if(staleCampaign())stopFlow();}catch{warnSave("无法读回战局，请导出文件后再离开。");}
    }
  });
  $("save-warning").onclick = () => { stopFlow(); ui.openMenuDialog("saves"); };
  try {
    const raw = localStorage.getItem(recoveryKey);
    if (raw) {
      $("save-recovery").hidden = false;
      $("save-recovery").onclick = () => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
        link.download = "jinglue-unreadable.json";
        link.click();
        if (!autoBlocked && $("save-warning").textContent.includes("原自动存档")) warnSave("");
        setTimeout(() => URL.revokeObjectURL(link.href), 0);
      };
    }
  } catch { /* Browser storage may be disabled. */ }

  function setState(next) {
    study.update(state,next);
    if (!state.council?.policy && next.council?.policy) stats.hit("policy");
    if (state.turn < next.turn && next.turn % 3 === 0) stats.hit("season");
    if (state.battleReports?.[0]?.id !== next.battleReports?.[0]?.id && next.battleReports?.length) stats.hit("war");
    if (state.outcome === "ongoing" && next.outcome !== "ongoing") stats.hit("end");
    const rotate=next.council?.realm&&next.turn===state.turn+1&&next.turn%9===0;
    state = next;
    entrance?.markLive();
    if(saveAutosave(state)&&rotate){
      try{localStorage.setItem("jinglue-sanguo:realm:season:"+(next.turn/9%2),serializeStateV2(next));}
      catch{warnSave("季度备份空间不足，请导出文件。");}
    }
    councilDesk?.render();
    privy?.render();
    sound?.setBgmMood?.(computeThreats(world, state).some((t) => t.kind === "siege" || t.kind === "marching") ? "war" : "peace");
  }

  const tooltip = $("v2-tooltip");
  let ui = null;

  const mapApi = createMapV2(world, $("v2-stage"), {
    onGroup(list){privy?.object("group",list);},
    onClear(){privy?.dismiss();},
    onCargo(trip){privy?.road(trip);},
    onSelectCity(key) {
      sound?.play?.("click");
      if(privy?.inspect(key))return;
      ui?.selectCity(key, { expandMobile: true, focusMap: false });
    },
    onSelectArmy(armyId) {
      sound?.play?.("click");
      if(privy?.active())return privy.object("column",armyId);
      ui?.selectArmy(armyId, false);
    },
    onSelectEdge(edgeKey, aKey, bKey) {
      sound?.play?.("click");
      if(privy?.active())return privy.object("edge",edgeKey);
      ui?.selectEdge(edgeKey, aKey, bKey);
    },
    onPreviewDispatch(fromKey, toKey) {
      const city = state.cities[fromKey];
      if (!city) return null;
      const fc = forecastDispatch(world, state, {
        from: fromKey,
        to: toKey,
        troops: Math.max(300, Math.round((city.troops - 300) * 0.65)),
        troopType: city.troopType,
      });
      if (!fc.ok) return { ok: false, label: fc.reason };
      const counterTxt = fc.counter.label ? ` · ${fc.counter.label}` : "";
      return {
        ok: true,
        isFriendlyDest: fc.isFriendlyDest,
        label: `${cityNameV2(world, toKey)} · ${fc.dekads}旬抵达${counterTxt}`,
      };
    },
    onDragDispatch(fromKey, toKey) {
      if(privy?.active())privy.mark();
      ui?.handleDragDispatch(fromKey, toKey);
    },
    onQuickTarget(targetCityKey) {
      ui?.quickPrimeTarget?.(targetCityKey);
    },
    onAssignCorpsTarget(corpsId, targetCityKey) {
      ui?.assignCorpsTargetFromMap?.(corpsId, targetCityKey);
    },
    onHover(info) {
      if (!tooltip) return;
      if (!info) {
        tooltip.hidden = true;
        return;
      }
      if (info.type === "city") {
        const c = state.cities[info.key];
        const sp = TROOP_TYPES[c.troopType] || TROOP_TYPES.infantry;
        const spec = CITY_SPECIALTIES[c.specialty];
        const empMark = state.emperorCity === info.key ? " 👑汉帝" : "";
        const corps = c.owner === state.player ? getCorpsForCity(state, info.key) : null;
        const reg = c.region || info.region;
        const govRec = (c.owner === state.player && reg) ? state.governors?.[reg] : null;
        const govOff = govRec?.officer ? state.officers?.[govRec.officer] : null;
        const delLine = (corps || govOff)
          ? `<br>${corps ? `🚩${corps.name}` : ""}${corps && govOff ? " · " : ""}${govOff ? `🏛️州牧:${govOff.name}` : ""}`
          : "";
        tooltip.innerHTML = `<strong>${cityNameV2(world, info.key)}</strong>（${factionNameV2(world, state, c.owner)}）${empMark}${spec ? `<br>${spec.icon} ${spec.name}` : ""}<br>${sp.icon} ${sp.name} ${countReport(state,c)} · 城防 ${c.wall}/${c.wallMax}${delLine}`;
      } else if (info.type === "army") {
        const a = state.armies.find((x) => x.id === info.armyId);
        if (!a) {
          tooltip.hidden = true;
          return;
        }
        const o = a.officer ? state.officers[a.officer] : null;
        const sp = TROOP_TYPES[a.troopType] || TROOP_TYPES.infantry;
        const eta = armyEtaDekads(world, state, a);
        const stTxt = a.stance === "besiege" ? `围攻${cityNameV2(world, a.targetCity)}`
          : a.stance === "engaged" ? `⚔️ 阵前绞杀(第${a.engageRounds || 1}合)`
            : `趋向${cityNameV2(world, a.targetCity)}(${eta}旬)`;
        tooltip.innerHTML = `<strong>${o?.name || a.escortName || "军团"}所部</strong>（${factionNameV2(world, state, a.faction)}）<br>${sp.icon} ${a.troops.toLocaleString()} · ${stTxt} · 战意 ${a.rage || 0}%`;
      }
      tooltip.hidden = false;
      tooltip.style.left = `${Math.min(window.innerWidth - 220, info.x + 14)}px`;
      tooltip.style.top = `${Math.min(window.innerHeight - 90, info.y + 14)}px`;
    },
  });

  ui = createUiV2({
    world,
    sound,
    getState: () => state,
    setState,
    mapApi,
    openNational: (...args) => { stopFlow(); councilDesk.open(...args); },
    locateObject(kind,key){
      if(!privy?.active())return false;
      $("national-dialog").close();
      if(kind==="city")return privy.inspect(key);
      const army=state.armies.find(a=>a.id===key);
      if(!army)return false;
      privy.object(kind,key);
      mapApi.focusCity(army.targetCity,1.85);
      return true;
    },
    onNewGame(fresh) {
      stopFlow();
      if (!backup()) {
        const message = "备份空间不足，请先导出战局。";
        warnSave(message);
        $("slot-status").textContent = message;
        return false;
      }
      councilDesk?.reset();
      setState(enableCouncil(fresh));
      ui.showCommand(true);
    },
  });
  const commands = {
    getState: () => state,
    commit(next) { if(next.council?.realm?.prologue?.done&&!state.council?.realm?.prologue?.done)stats.hit("graduate"); setState(next); ui.renderAll(); sound?.play?.("seal-order"); },
    advance: () => manualTurn(),
    backup,
    async important(){
      if(advancing||turnInProgress)return;
      advancing=true;
      const start=state.turn;
      try{
        while(advancing&&state.turn<start+9&&state.outcome==="ongoing"&&!document.querySelector("dialog[open]")){
          const prior=state.turn;
          const events=await stepOneDekad();
          if(state.council.realm?.prologue&&!state.council.realm.prologue.done&&state.turn>=9)break;
          if(state.council.realm?.news.some(m=>m.at===state.turn&&m.kind==="counter"))break;
          if(state.council.realm?.history.some(t=>t.closed===state.turn&&(t.seller===state.player||t.sides?.includes(state.player))))break;
          if(prior===state.turn||state.pendingTacticalBattle||state.pendingEvent||
            state.council.receipts.some(m=>m.urgent&&!m.seen&&m.turn===state.turn)||
            events.some(e=>e.faction===state.player&&["council-invasion","capture","council-city-lost","succession","dynasty","regency"].includes(e.kind)))break;
          await new Promise(done=>setTimeout(done,100));
        }
        if(!privy?.active()&&advancing&&state.outcome==="ongoing"&&!document.querySelector("dialog[open]")&&!state.pendingTacticalBattle&&!state.pendingEvent)councilDesk.open("realm");
      }finally{advancing=false;}
    },
    async month() {
      if (turnInProgress) return;
      const target = state.turn + 3 - state.turn % 3;
      while (state.turn < target && state.outcome==="ongoing" && !document.querySelector("dialog[open]")) {
        const start = state.turn;
        const notices = await stepOneDekad();
        if (state.turn===start) return;
        const urgent = notices.find(e=>e.faction===state.player && ["council-invasion","council-city-lost",
          "council-secession","civil-warning","council-discontent","court-warning","council-aid-default","ultimatum","succession","dynasty","arrears"].includes(e.kind));
        if (urgent || state.pendingTacticalBattle) { ui.showTicker(urgent?.text || "战机已现，可亲临督战。"); return; }
      }
      if (state.outcome==="ongoing" && !document.querySelector("dialog[open]")) councilDesk.open(state.council?.dynasty?"dynasty":"people");
    },
    pause: stopFlow,
    locate: (key) => { if (key&&!privy?.inspect(key)) ui.selectCity(key, { expandMobile: true, focusMap: true }); },
    foreign: () => ui.openCourtDialog("diplomacy"),
    offices: () => ui.openCourtDialog("offices"),
    fronts: () => ui.openCourtDialog("delegation"),
    cabinet: () => ui.openCabinetDialog(),
    journal: () => ui.openCourtDialog("chronicle"),
    model: models.panel,
  };
  councilDesk=createCouncilDesk(world,commands);
  installFolios();
  privy=createPrivy(world,{
    study,
    state:()=>state,commit:commands.commit,busy:()=>turnInProgress,
    run:commands.important,pause:stopFlow,
    line:trip=>mapApi.traceSupply(trip),
    pair:(a,b)=>mapApi.focusRoute(a,b),
    focus:key=>mapApi.focusCity(key,window.innerWidth<=900?5:3),fit:()=>mapApi.fitAll(),
    reset:()=>ui.showCommand(),select:key=>ui.selectCity(key,{expandMobile:true}),
    column:id=>ui.selectArmy(id,false),
    edge:key=>ui.selectEdge(key,...key.split(":")),
    more(tab,section){
      if(tab==="offices")return commands.offices();
      if(tab==="corps")return commands.fronts();
      if(tab==="foreign")return commands.foreign();
      if(tab==="archive")return commands.journal();
      councilDesk.open(tab,null,section);
    }
  });
  privy.render();

  function syncFlowUi() {
    const flowBtn = $("toggle-flow");
    const spdBtn = $("cycle-speed");
    if (flowBtn) {
      flowBtn.textContent = flowing ? "⏸ 暂停" : "▶ 推演";
      flowBtn.dataset.flowing = String(flowing);
      flowBtn.setAttribute("aria-pressed", String(flowing));
    }
    if (spdBtn) {
      spdBtn.textContent = SPEED_MODES[speedIndex].label;
    }
  }

  function stopFlow(reasonText = "") {
    advancing=false;
    flowing = false;
    clearTimeout(flowTimer);
    flowTimer = null;
    syncFlowUi();
    if (reasonText) ui?.showTicker(reasonText);
  }

  function scheduleNextFlowTick(delayMs = SPEED_MODES[speedIndex].ms) {
    clearTimeout(flowTimer);
    if (!flowing || state.outcome !== "ongoing") return;
    flowTimer = setTimeout(async () => {
      if (!flowing || state.outcome !== "ongoing") return;
      if (document.querySelector("dialog[open]")) {
        stopFlow();
        return;
      }
      const evs = await stepOneDekad(true);
      if (!flowing) return;
      if (state.outcome !== "ongoing") {
        stopFlow();
        return;
      }
      const pauseMode = state.autoPauseMode || "major";
      let hotEv = null;
      if (pauseMode === "all") {
        hotEv = evs.find((e) => (
          ["capture", "field_battle", "trap", "siege_start", "supply_cut"].includes(e.kind)
          && (e.faction === state.player || e.participants?.includes(state.player))
        ));
      } else if (pauseMode === "major") {
        // Only pause on genuine critical player city capture/loss (never interrupt for notices/events/skirmishes)
        hotEv = evs.find((e) => (
          e.kind === "capture"
          && e.participants?.includes(state.player)
          && e.faction !== state.player
        )) ?? evs.find(({ kind }) => ["civil-warning", "council-discontent", "council-secession", "council-aid-default", "council-provisions-held","court-warning","court-defection","council-secured","campaign-finish","ultimatum","succession","dynasty","arrears"].includes(kind));
      }
      if (hotEv) {
        stopFlow(`⚠️ 紧急军情：${hotEv.text}`);
        return;
      }
      scheduleNextFlowTick();
    }, delayMs);
  }

  function setFlowing(on) {
    if (!on) {
      stopFlow();
      return;
    }
    if (state.outcome !== "ongoing" || document.querySelector("dialog[open]")) return;
    flowing = true;
    syncFlowUi();
    scheduleNextFlowTick(160);
  }

  async function stepOneDekad(background = false) {
    if (state.outcome !== "ongoing" || turnInProgress) return [];
    const prev = state;
    const started=performance.now();
    let rivalOrders;
    if (models.isDue(prev)) {
      turnInProgress = true;
      $("advance-dekad").disabled = true;
      ui.showTicker("各势力正在拟定本月方略…");
      try { rivalOrders = await models.plan(prev); }
      finally {
        turnInProgress = false;
        $("advance-dekad").disabled = false;
      }
      if (state !== prev || background && !flowing || document.querySelector("dialog[open]")) return [];
    }
    turnInProgress=true;
    $("advance-dekad").disabled=true;
    let next;
    try{next=await simulate(prev,rivalOrders);}
    catch(e){ui.showTicker("本旬未提交，进度已保留。"+e.message);return [];}
    finally{turnInProgress=false;$("advance-dekad").disabled=false;}
    if(state!==prev||document.querySelector("dialog[open]")||background&&!flowing)return [];
    setState(next);

    const evs = next.lastTurnEvents || [];
    const hasCapture = evs.some((e) => e.kind === "capture");
    const hasTrap = evs.some((e) => e.kind === "trap");
    const hasBattle = evs.some((e) => e.kind === "field_battle" || e.kind === "siege_tick" || e.kind === "siege_start" || e.kind === "battle_art" || e.kind === "duel");
    sound?.play?.(evs.some(x=>x.kind==="campaign-finish"&&x.text.includes("功成"))?"victory":evs.some(x=>x.kind==="dispatch"&&x.faction===state.player)?"departure":hasCapture ? "capture" : hasTrap ? "fire" : hasBattle ? "siege" : "turn");

    const epicEv = evs.find((e) => (
      ["capture", "vassal"].includes(e.kind)
      && (!e.faction || e.faction === next.player || e.participants?.includes(next.player))
    ));
    if (epicEv) ui.showEpicBanner?.(epicEv);

    const local = evs.filter(e => e.faction === next.player || e.participants?.includes(next.player));
    const topEv = local.find(e => ["capture", "siege_start", "supply_cut", "council-invasion"].includes(e.kind))
      || local.find(e => e.kind === "cabinet-work") || local[0]
      || evs.find(e => ["weather", "capture", "vassal"].includes(e.kind));
    if (topEv) ui.showTicker(topEv.text);

    ui.renderAll();
    mapApi.playTurnAnimation(prev, next, evs);
    if(!rivalOrders)stats.sample(hasBattle||next.pendingTacticalBattle?"combat":"ordinary",performance.now()-started);
    if(prev.turn<9&&next.turn===9)stats.hit("quarter");
    return evs;
  }

  function manualTurn() {
    if(advancing){advancing=false;return;}
    if (flowing) stopFlow();
    if (performance.now() - lastManualTurn < 300 || turnInProgress) return;
    lastManualTurn = performance.now();
    return stepOneDekad();
  }
  $("advance-dekad")?.addEventListener("click", manualTurn);
  for(const btn of document.querySelectorAll("[data-desk]"))btn.onclick=()=>{stopFlow();councilDesk.open(btn.dataset.desk);};
  $("open-national")?.addEventListener("click", () => { stopFlow(); councilDesk.open(); });

  $("toggle-flow")?.addEventListener("click", () => {
    setFlowing(!flowing);
  });

  $("cycle-speed")?.addEventListener("click", () => {
    speedIndex = (speedIndex + 1) % SPEED_MODES.length;
    syncFlowUi();
    if (flowing) scheduleNextFlowTick();
  });

  $("v2-inspector").addEventListener("pointerdown", () => { if (flowing) stopFlow(); }, true);
  for (const id of ["open-cabinet", "open-court", "open-log", "open-menu", "seal-btn", "mob-nav-cabinet", "mob-nav-corps", "mob-nav-court", "mob-nav-menu"]) {
    $(id)?.addEventListener("click", () => {
      if (flowing) stopFlow();
    }, { capture: true });
  }

  function setImmersive(on) {
    document.body.dataset.immersive = String(Boolean(on));
    $("toggle-immersive")?.setAttribute("aria-pressed", String(Boolean(on)));
    $("exit-immersive").hidden = !on;
    requestAnimationFrame(() => mapApi.render(state));
  }

  $("toggle-immersive")?.addEventListener("click", () => setImmersive(document.body.dataset.immersive !== "true"));
  $("exit-immersive")?.addEventListener("click", () => setImmersive(false));

  document.addEventListener("keydown", (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const tag = (ev.target?.tagName || "").toLowerCase();
    if (["input", "textarea", "select"].includes(tag)) return;
    if (ev.key === "Escape" && document.body.dataset.immersive === "true") {
      setImmersive(false);
      return;
    }
    if (document.querySelector("dialog[open]")) return;
    const k = ev.key.toLowerCase();
    if (ev.key === " ") {
      if (!document.querySelector("dialog[open]")) {
        ev.preventDefault();
        setFlowing(!flowing);
      }
    } else if (k === "1" || k === "2" || k === "3") {
      ev.preventDefault();
      speedIndex = Number(k) - 1;
      syncFlowUi();
      if (flowing) scheduleNextFlowTick();
    } else if (k === "n") {
      if (!document.querySelector("dialog[open]")) {
        ev.preventDefault();
        manualTurn();
      }
    } else if (k === "g") {
      ev.preventDefault();
      speedIndex = (speedIndex + 1) % SPEED_MODES.length;
      syncFlowUi();
      if (flowing) scheduleNextFlowTick();
    } else if (k === "b") {
      ev.preventDefault();
      if (flowing) stopFlow();
      ui.openCabinetDialog?.();
    } else if (k === "c") {
      ev.preventDefault();
      if (flowing) stopFlow();
      ui.openCourtDialog("offices");
    } else if (k === "d") {
      ev.preventDefault();
      if (flowing) stopFlow();
      ui.openCourtDialog("diplomacy");
    } else if (k === "l") {
      ev.preventDefault();
      if (flowing) stopFlow();
      ui.openCourtDialog("chronicle");
    } else if (k === "h") {
      ev.preventDefault();
      setImmersive(document.body.dataset.immersive !== "true");
    }
  });

  syncFlowUi();
  councilDesk.render();

  entrance = mountEntrance(world, {
    study,
    sound, previous, backup, saved:hadAutosave, stats, current:()=>state,
    start(game, what) {
      study.enter(game||state,what);
      stats.hit(what);
      councilDesk.reset();
      if (game) setState(game);
      ui.showCommand(true);
      mapApi.fitAll();
      privy.start();
    }
  });
  $("back-to-title").onclick=()=>{
    study.leave();
    stopFlow();
    $("menu-dialog").close();
    entrance.home();
  };
  document.addEventListener("visibilitychange",()=>{ if (document.hidden) stopFlow(); });
}

boot().catch(() => {
  const box=document.getElementById("entrance");
  box.textContent="舆图加载失败，存档仍保留在本机。";
  const btn=document.createElement("button");
  btn.textContent="重新加载";
  btn.onclick=()=>location.reload();
  box.append(btn);
});
