import {observable} from "./recon.js";
import {sighting} from "./signals.js";
import {hinterland} from "./terrain-details.js";
import { landscape } from "./landscape.js";
// 经略三国 2.0 — 九州高性能离屏缓存沙盘与 GPU 流畅演播引擎

import {
  DEFENSE_TRAPS, FORT_CATALOG, HISTORICAL_PASSES, SIEGE_STANCES,
  TERRAIN_LABELS, TROOP_TYPES, edgeDisplayName, edgeKey, factionColor, roadTerrain,
} from "./constants.js";
import {
  ELITE_UNITS_V7, armyEtaDekads, armyWorldPosition, checkSupplyLine, computeThreats, eraByYearV2,
} from "./engine.js";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

const boxOverlap = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// Preserve the geographic anchor and move only its flag. Never steal a city's tap target.
function markerPosition(px, py, hw, hh, rect, boxes) {
  for (let r = 0; r <= 120; r += 12) {
    const n = r ? 16 : 1;
    for (let i = 0; i < n; i++) {
      const x = px + Math.sin(i * Math.PI / 8) * r;
      const y = py - Math.cos(i * Math.PI / 8) * r;
      if (x < hw || x > rect.width - hw || y < hh || y > rect.height - hh) continue;
      const box = [x - hw, y - hh, x + hw, y + hh];
      if (!boxes.some(other => boxOverlap(other, box))) return [x, y];
    }
  }
  return [px, py];
}

const SEASON_BG = {
  spring: ["#92ab96", "#709b94", "#487477", "#e6d6b1"],
  summer: ["#b5bf9f", "#8eb3ad", "#67969e", "#dad1a6"],
  autumn: ["#cebe99", "#b2ba9a", "#859f9b", "#e6cfa0"],
  winter: ["#cfd5ce", "#abbec4", "#8aa2b1", "#dedcce"],
};

export function createMapV2(world, stage, callbacks = {}) {
  const {
    onSelectCity,
    onSelectArmy,
    onSelectEdge,
    onDragDispatch,
    onPreviewDispatch,
    onQuickTarget,
    onAssignCorpsTarget,
    onHover,
  } = callbacks;

  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const markerLayer = stage.querySelector(".v2-marker-layer");
  const [width, height] = world.view;
  const center = [width / 2, height / 2];

  const cityPositions = new Map(world.cities.map((c) => [c.key, c.position]));
  const cityByKey = new Map(world.cities.map((c) => [c.key, c]));

  const field = [0, 1].map((axis) => {
    const coords = world.cities.map((c) => c.position[axis]);
    const min = Math.min(...coords);
    const max = Math.max(...coords);
    return { center: (min + max) / 2, span: max - min + (axis === 0 ? 116 : 86) };
  });

  // Static terrain geometry (parsed once)
  const landPath = new Path2D(world.land);
  const coastPath = new Path2D(world.coast);
  const gridPath = new Path2D(world.graticule);
  const majorRivers = new Path2D(world.rivers.major);
  const minorRivers = new Path2D(world.rivers.minor);

  const sceneZones = new Map(
    world.scenarios.map((era) => [
      era.year,
      Object.fromEntries(Object.entries(era.zones || {}).map(([k, d]) => [k, new Path2D(d)])),
    ]),
  );

  const roadEdges = [];
  for (const c of world.cities) {
    for (const nb of c.links) {
      if (c.key < nb) roadEdges.push([c.key, nb, roadTerrain(c.key, nb)]);
    }
  }

  // Offscreen static map canvas (2x resolution for crisp retina scaling; rebuilt ONLY on territory/weather/relief changes)
  const BASE_SCALE = 2;
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = width * BASE_SCALE;
  baseCanvas.height = height * BASE_SCALE;
  const baseCtx = baseCanvas.getContext("2d");
  let baseSig = "";

  const paintTraffic = landscape(cityPositions,roadEdges,()=>scheduleDraw());
  const relief = new Image();
  relief.addEventListener("load", () => {
    baseSig = "";
    scheduleDraw(true);
  });
  relief.src = "./assets/relief.webp";

  const camera = { zoom: 1, x: field[0].center, y: field[1].center };
  let cameraFrame = 0;
  let state = null;
  let threatsRefState = null;
  let cachedThreats = [];
  let selectedCity = null;
  let selectedArmyId = null;
  let selectedEdgeKey = null;
  let overlayMode = "standard";
  let corpsOrderMode = null;

  // Lightweight ambient weather & siege fire particles (v7.0)
  const ambientParticles = Array.from({ length: 42 }, (_, idx) => ({
    x: ((idx * 173) % 1000) / 1000,
    y: ((idx * 317) % 1000) / 1000,
    size: 1.2 + (idx % 4) * 0.7,
    speed: 0.018 + (idx % 5) * 0.009,
    phase: idx * 0.85,
  }));
  let lastAmbientTs = performance.now();

  // Cached layout & fit (zero getBoundingClientRect inside rAF/draw)
  let cachedRect = null;
  let cachedFit = null;

  // Frame scheduling & animations (ONLY runs when actively animating!)
  let scheduledDrawId = 0;
  let staticPinsDirty = true;
  let armyAnim = null;
  let fxList = [];
  let pulseFrame = 0;

  // Pointer drag / pan / pinch / direct dispatch arrow
  const pointers = new Map();
  let panState = null;
  let dragOrder = null;
  let suppressClickUntil = 0;

  // Reusable DOM pins
  let trace;
  const convoy=document.createElement("button");
  convoy.type="button";convoy.className="qh-convoy";convoy.hidden=true;
  convoy.addEventListener("click",()=>{if(trace)callbacks.onCargo?.(trace);});
  stage.append(convoy);
  const cityPins = new Map();
  const armyPins = new Map();
  let mapExclusions = [];
  const fortPins = new Map();

  // Performance instrumentation
  const perfStats = { lastDrawMs: 0, drawCount: 0, baseRebuilds: 0, idleRafActive: false };
  if (typeof window !== "undefined") window.__v2PerfStats = perfStats;

  for (const c of world.cities) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "v2-city-pin";
    btn.dataset.city = c.key;
    btn.setAttribute("aria-label", c.name);
    btn.innerHTML = `<span class="city-hit" aria-hidden="true"></span><span class="v2-city-badge"><i class="v2-city-dot"></i><em class="v2-city-crown" hidden title="汉帝驻跸">帝</em><em class="v2-city-hero" hidden title="在野名士">贤</em><em class="v2-city-spy" hidden title="潜伏暗桩">谍</em><em class="v2-city-siege" hidden>围</em></span><span class="v2-city-label"><b>${c.name}</b><small class="v2-city-meta"></small></span><span class="v2-city-wall" hidden><i></i></span>`;

    btn.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 || !state) return;
      if (state.cities[c.key]?.owner === state.player) {
        dragOrder = {
          pointerId: ev.pointerId,
          fromKey: c.key,
          startX: ev.clientX,
          startY: ev.clientY,
          active: false,
          snapKey: null,
          worldPt: c.position,
          preview: null,
        };
      }
    });

    btn.addEventListener("contextmenu", (ev) => {
      if (!state) return;
      ev.preventDefault();
      ev.stopPropagation();
      onHover?.(null);
      onQuickTarget?.(c.key);
    });

    btn.addEventListener("pointerenter", (ev) => {
      if (ev.pointerType === "mouse" && !dragOrder?.active && state) {
        onHover?.({ type: "city", key: c.key, x: ev.clientX, y: ev.clientY });
      }
    });
    btn.addEventListener("pointerleave", () => onHover?.(null));

    btn.addEventListener("click", (ev) => {
      if (performance.now() < suppressClickUntil) {
        ev.preventDefault();
        return;
      }
      onHover?.(null);
      if (corpsOrderMode) {
        onAssignCorpsTarget?.(corpsOrderMode, c.key);
        return;
      }
      onSelectCity?.(c.key);
    });

    markerLayer.append(btn);
    cityPins.set(c.key, {
      btn,
      hit: btn.querySelector(".city-hit"),
      dot: btn.querySelector(".v2-city-dot"),
      crownTag: btn.querySelector(".v2-city-crown"),
      heroTag: btn.querySelector(".v2-city-hero"),
      spyTag: btn.querySelector(".v2-city-spy"),
      siegeTag: btn.querySelector(".v2-city-siege"),
      meta: btn.querySelector(".v2-city-meta"),
      wallWrap: btn.querySelector(".v2-city-wall"),
      wallBar: btn.querySelector(".v2-city-wall i"),
      label: btn.querySelector(".v2-city-label"),
      lastTransform: "",
      lastHidden: null,
    });
  }

  function computeLayoutCache() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    cachedRect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };

    let topInset = 0;
    let bottomInset = 0;
    if (window.innerWidth <= 900 && document.body.dataset.immersive !== "true" && !document.body.classList.contains("quanheng")) {
      const topbar = document.querySelector(".v2-topbar");
      if (topbar) {
        const tb = topbar.getBoundingClientRect();
        if (tb.height > 0 && tb.bottom > r.top) {
          topInset = Math.min(r.height * 0.28, Math.max(0, tb.bottom - r.top) + 8);
        }
      }
      const insp = document.querySelector(".v2-inspector");
      if (insp) {
        const ib = insp.getBoundingClientRect();
        const visibleBottomCover = Math.max(0, r.bottom - ib.top);
        bottomInset = clamp(visibleBottomCover + 10, 48, r.height * 0.44);
      } else {
        bottomInset = 64;
      }
    }
    const availH = Math.max(180, r.height - topInset - bottomInset);
    const scale = Math.min((r.width - 16) / field[0].span, (availH - Math.min(96, availH * .18)) / field[1].span);
    cachedFit = { scale, left: (r.width - width * scale) / 2, top: topInset + (availH - height * scale) / 2 };
    return { rect: cachedRect, fit: cachedFit };
  }

  function getLayout() {
    if (cachedRect && cachedFit) return { rect: cachedRect, fit: cachedFit };
    return computeLayoutCache();
  }

  function invalidateLayout() {
    cachedRect = null;
    cachedFit = null;
    staticPinsDirty = true;
  }

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      invalidateLayout();
      scheduleDraw(true);
    });
    ro.observe(stage);
  }

  function toView([x, y]) {
    return [(x - camera.x) * camera.zoom + center[0], (y - camera.y) * camera.zoom + center[1]];
  }

  function viewToWorld([vx, vy]) {
    return [(vx - center[0]) / camera.zoom + camera.x, (vy - center[1]) / camera.zoom + camera.y];
  }

  function clientToView(clientX, clientY, rect, fit) {
    return [(clientX - rect.left - fit.left) / fit.scale, (clientY - rect.top - fit.top) / fit.scale];
  }

  function restrictCamera() {
    const xMargin = field[0].span / (2 * camera.zoom);
    const yMargin = field[1].span / (2 * camera.zoom);
    camera.x = clamp(camera.x, xMargin, width - xMargin);
    camera.y = clamp(camera.y, yMargin, height - yMargin);
  }

  function cancelCameraAnim() {
    if (cameraFrame) {
      cancelAnimationFrame(cameraFrame);
      cameraFrame = 0;
    }
  }

  function animateCamera(toZoom, toX, toY, duration = 260) {
    cancelCameraAnim();
    const z = clamp(toZoom, 1, state?.council?.realm?8:4.5);
    const xm = field[0].span / (2 * z);
    const ym = field[1].span / (2 * z);
    const tx = clamp(toX, xm, width - xm);
    const ty = clamp(toY, ym, height - ym);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || duration <= 0) {
      camera.zoom = z;
      camera.x = tx;
      camera.y = ty;
      staticPinsDirty = true;
      draw();
      return;
    }
    const fz = camera.zoom;
    const fx = camera.x;
    const fy = camera.y;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      camera.zoom = fz + (z - fz) * e;
      camera.x = fx + (tx - fx) * e;
      camera.y = fy + (ty - fy) * e;
      restrictCamera();
      staticPinsDirty = true;
      draw();
      if (p < 1) {
        cameraFrame = requestAnimationFrame(step);
      } else {
        cameraFrame = 0;
      }
    };
    cameraFrame = requestAnimationFrame(step);
  }

  function seasonKeyFor(s) {
    if (s.weather?.key === "snow") return "winter";
    if (["rain", "flood", "wind"].includes(s.weather?.key)) {
      const idx = Math.floor((s.turn % 36) / 9);
      return idx === 1 ? "summer" : idx === 2 ? "autumn" : "spring";
    }
    return ["spring", "summer", "autumn", "winter"][Math.floor((s.turn % 36) / 9)];
  }

  function ensureBaseCanvas(s, seasonKey) {
    let ownerSig = "";
    for (let i = 0; i < world.cities.length; i += 1) {
      const k = world.cities[i].key;
      const c = s.cities[k];
      ownerSig += `${c?.owner || ""}`;
      if (overlayMode === "economy") {
        const b = c?.buildings || {};
        ownerSig += `:${(b.farm || 0) + (b.market || 0) + (b.workshop || 0) + (b.academy || 0)}:${Math.floor((c?.publicOrder ?? 78) / 20)}`;
      }
      ownerSig += ",";
    }
    const corpsSig = overlayMode === "corps"
      ? (s.corps || []).map((co) => `${co.id}=${(co.cities || []).join(".")}`).join(";")
      : "";
    const vasSig = Object.entries(s.vassals || {}).map(([k, v]) => `${k}>${v.overlord}`).join(",");
    const sig = `${s.year}|${seasonKey}|${s.weather?.key || ""}|${relief.naturalWidth > 0 ? 1 : 0}|${overlayMode}|${ownerSig}|${corpsSig}|${vasSig}`;
    if (sig === baseSig) return;
    baseSig = sig;
    perfStats.baseRebuilds += 1;

    const CORPS_PALETTE = ["#e0b354", "#56b898", "#6aa4e8", "#d97766", "#b482e0"];
    const cityCorpsIdx = new Map();
    if (overlayMode === "corps") {
      (s.corps || []).forEach((co, idx) => {
        for (const ck of co.cities || []) cityCorpsIdx.set(ck, idx);
      });
    }

    const pal = SEASON_BG[seasonKey] || SEASON_BG.spring;
    baseCtx.save();
    baseCtx.setTransform(BASE_SCALE, 0, 0, BASE_SCALE, 0, 0);
    baseCtx.clearRect(0, 0, width, height);
    baseCtx.lineJoin = "round";
    baseCtx.lineCap = "round";

    // Land & Graticule
    baseCtx.fillStyle = pal[3];
    baseCtx.fill(landPath, "evenodd");
    baseCtx.strokeStyle = "rgba(110, 128, 112, 0.28)";
    baseCtx.lineWidth = 0.65;
    if (overlayMode === "corps") baseCtx.stroke(gridPath);

    // 44 dynamic territories painted live by current ownership / corps / prosperity overlay
    const zones = sceneZones.get(s.year) || {};
    for (const c of world.cities) {
      const zPath = zones[c.key];
      const cityState = s.cities[c.key];
      const owner = cityState?.owner;
      if (!zPath || !owner) continue;
      let fillCol = factionColor(owner);
      let strokeCol = fillCol;
      let fillAlpha = owner === s.player ? 0.62 : 0.39;
      let strokeAlpha = owner === s.player ? 0.85 : 0.44;
      let lineW = owner === s.player ? 1.45 : 0.68;

      if (s.vassals?.[owner]?.overlord === s.player && overlayMode === "standard") {
        fillAlpha = 0.46;
        strokeCol = "#e0b354";
        strokeAlpha = 0.72;
        lineW = 1.1;
      } else if (overlayMode === "corps") {
        if (owner === s.player) {
          const ci = cityCorpsIdx.get(c.key);
          fillCol = ci !== undefined ? CORPS_PALETTE[ci % CORPS_PALETTE.length] : "#9e937d";
          strokeCol = ci !== undefined ? fillCol : "#d4c8ae";
          fillAlpha = ci !== undefined ? 0.66 : 0.44;
          lineW = 1.35;
        } else {
          fillAlpha = 0.24;
          strokeAlpha = 0.3;
        }
      } else if (overlayMode === "economy") {
        const b = cityState?.buildings || { farm: 1, market: 1, workshop: 0, academy: 0 };
        const dev = (b.farm || 0) + (b.market || 0) + (b.workshop || 0) + (b.academy || 0);
        const ord = Number.isFinite(cityState?.publicOrder) ? cityState.publicOrder : 78;
        fillCol = dev >= 12 ? "#3bd186" : dev >= 8 ? "#6bb87a" : dev >= 4 ? "#c89f48" : "#786b54";
        fillAlpha = owner === s.player ? 0.68 : 0.36;
        if (owner === s.player && ord < 40) {
          strokeCol = "#e05344";
          strokeAlpha = 0.95;
          lineW = 1.65;
        }
      }

      baseCtx.save();
      baseCtx.globalAlpha = fillAlpha;
      baseCtx.fillStyle = fillCol;
      baseCtx.fill(zPath, "evenodd");
      baseCtx.globalAlpha = strokeAlpha;
      baseCtx.strokeStyle = strokeCol;
      baseCtx.lineWidth = lineW;
      baseCtx.stroke(zPath);
      baseCtx.restore();
    }

    // Terrain relief image
    if (relief.naturalWidth) {
      baseCtx.save();
      baseCtx.clip(landPath, "evenodd");
      baseCtx.globalAlpha = 0.9;
      baseCtx.drawImage(relief, 0, 0, width, height);
      baseCtx.restore();
    }

    // Coastline & rivers
    baseCtx.strokeStyle = "rgba(92, 102, 82, 0.85)";
    baseCtx.lineWidth = 0.9;
    baseCtx.stroke(coastPath);
    baseCtx.strokeStyle = "rgba(74, 116, 114, 0.55)";
    baseCtx.lineWidth = 0.75;
    baseCtx.stroke(minorRivers);
    baseCtx.strokeStyle = s.weather?.key === "flood" ? "rgba(56, 120, 146, 0.88)" : "rgba(70, 114, 112, 0.78)";
    baseCtx.lineWidth = s.weather?.key === "flood" ? 1.65 : 1.2;
    baseCtx.stroke(majorRivers);

    // All 87 road edges baked cleanly into static buffer
    for (const [a, b, ter] of roadEdges) {
      const pa = cityPositions.get(a);
      const pb = cityPositions.get(b);
      if (!pa || !pb) continue;
      baseCtx.save();
      baseCtx.beginPath();
      baseCtx.moveTo(pa[0], pa[1]);
      const bend = (ter === "river" ? .09 : .05) * (a < b ? 1 : -1);
      baseCtx.quadraticCurveTo((pa[0]+pb[0])/2+(pb[1]-pa[1])*bend, (pa[1]+pb[1])/2+(pa[0]-pb[0])*bend, ...pb);
      if (overlayMode === "standard") baseCtx.globalAlpha = .72;
      if (ter === "river") {
        baseCtx.setLineDash([3.2, 2.5]);
        baseCtx.strokeStyle = s.weather?.key === "flood" ? "rgba(62, 145, 198, 0.85)" : "rgba(62, 126, 152, 0.62)";
        baseCtx.lineWidth = 1.35;
      } else if (ter === "pass") {
        baseCtx.strokeStyle = "rgba(154, 96, 44, 0.65)";
        baseCtx.lineWidth = 1.5;
      } else {
        baseCtx.strokeStyle = "rgba(112, 92, 62, 0.34)";
        baseCtx.lineWidth = 0.9;
      }
      baseCtx.stroke();
      baseCtx.restore();
    }

    // Fade the finite terrain layer into the seasonal paper beyond the map's extent.
    baseCtx.globalCompositeOperation = "destination-in";
    const fade = baseCtx.createLinearGradient(0, 0, 0, height);
    fade.addColorStop(0, "transparent");
    fade.addColorStop(.09, "#000");
    fade.addColorStop(.90, "#000");
    fade.addColorStop(1, "transparent");
    baseCtx.fillStyle = fade;
    baseCtx.fillRect(0, 0, width, height);
    baseCtx.restore();
  }

  function drawCurvedArrow(fromPos, toPos, color, { dashed = false, lineWidth = 2.4, alpha = 0.9 } = {}) {
    if (!fromPos || !toPos) return;
    const z = camera.zoom;
    const mx = (fromPos[0] + toPos[0]) * 0.5;
    const my = (fromPos[1] + toPos[1]) * 0.5 - 12 / z;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (dashed) ctx.setLineDash([4.5 / z, 3.5 / z]);
    ctx.beginPath();
    ctx.moveTo(fromPos[0], fromPos[1]);
    ctx.quadraticCurveTo(mx, my, toPos[0], toPos[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth / z;
    ctx.stroke();

    ctx.setLineDash([]);
    const ang = Math.atan2(toPos[1] - my, toPos[0] - mx);
    const head = 6 / z;
    ctx.beginPath();
    ctx.moveTo(toPos[0], toPos[1]);
    ctx.lineTo(toPos[0] - head * Math.cos(ang - 0.45), toPos[1] - head * Math.sin(ang - 0.45));
    ctx.lineTo(toPos[0] - head * Math.cos(ang + 0.45), toPos[1] - head * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function interpolatedArmyPos(army) {
    const targetPos = armyWorldPosition(world, army);
    if (!armyAnim) return targetPos;
    const t = clamp((performance.now() - armyAnim.start) / armyAnim.duration, 0, 1);
    const e = 1 - Math.pow(1 - t, 2.2);
    const prev = armyAnim.fromMap.get(army.id) || army.lastPos || targetPos;
    return [prev[0] + (targetPos[0] - prev[0]) * e, prev[1] + (targetPos[1] - prev[1]) * e];
  }

  function syncArmyPins(rect, fit) {
    if (!state) return;
    const activeIds = new Set();
    const placedBoxes = mapExclusions.slice();
    for (const army of state.armies || []) {
      if (army.troops <= 0 || !observable(state,state.player,army)) continue;
      activeIds.add(army.id);
      let pin = armyPins.get(army.id);
      if (!pin) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "v2-army-pin";
        btn.dataset.armyId = army.id;
        btn.innerHTML = `<span class="v2-army-icon"></span><span class="v2-army-text"></span><em class="v2-army-supply" hidden title="粮道中断">⚡</em>`;
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onHover?.(null);
          onSelectArmy?.(army.id);
        });
        btn.addEventListener("pointerenter", (ev) => {
          if (ev.pointerType === "mouse") onHover?.({ type: "army", armyId: army.id, x: ev.clientX, y: ev.clientY });
        });
        btn.addEventListener("pointerleave", () => onHover?.(null));
        markerLayer.append(btn);
        pin = {
          btn,
          icon: btn.querySelector(".v2-army-icon"),
          text: btn.querySelector(".v2-army-text"),
          supply: btn.querySelector(".v2-army-supply"),
          lastTransform: "",
          lastHidden: null,
        };
        armyPins.set(army.id, pin);
      }

      const off = army.officer ? state.officers[army.officer] : null;
      const spec = TROOP_TYPES[army.troopType] || TROOP_TYPES.infantry;
      const elite = army.eliteUnit ? ELITE_UNITS_V7[army.eliteUnit] : null;
      const surname = off?.name ? [...off.name][0] : (army.escortName ? "辎" : "军");
      const troopsK = army.troops >= 1000 ? `${(army.troops / 1000).toFixed(1)}k` : String(army.troops);
      const waitMark = (army.delayDekads || 0) > 0 ? "⏳" : "";
      pin.text.textContent = `${waitMark}${surname} ${troopsK}`;
      pin.supply.hidden = !army.supplyCut;
      pin.btn.style.setProperty("--force", factionColor(army.faction));
      pin.btn.dataset.stance = army.stance;
      pin.btn.dataset.elite = String(Boolean(elite));
      pin.btn.dataset.selected = String(selectedArmyId === army.id);
      pin.btn.setAttribute("aria-label", `${off?.name || army.escortName || "军团"} ${elite ? elite.name : spec.name} ${army.troops}人`);

      const [wx, wy] = interpolatedArmyPos(army);
      const [vx, vy] = toView([wx, wy]);
      const px = fit.left + vx * fit.scale;
      const py = fit.top + vy * fit.scale;
      const compact = camera.zoom < (rect.width < 700 ? 1.85 : 1.32) && army.id !== selectedArmyId;
      pin.btn.dataset.compact = String(compact);
      pin.icon.textContent = compact ? surname : spec.name[0];
      const hidden = px < 0 || px > rect.width || py < 0 || py > rect.height;
      if (pin.lastHidden !== hidden) {
        pin.btn.hidden = hidden;
        pin.lastHidden = hidden;
      }
      if (!hidden) {
        const hw = compact ? 13 : 44;
        const hh = compact ? 14 : 13;
        const [x, y] = markerPosition(px, py, hw, hh, rect, placedBoxes);
        placedBoxes.push([x - hw, y - hh, x + hw, y + hh]);
        if (x !== px || y !== py) {
          ctx.save();
          const scale = canvas.width / rect.width;
          ctx.setTransform(scale, 0, 0, scale, 0, 0);
          ctx.strokeStyle = "#332616b0";
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.restore();
        }
        const tf = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) translate(-50%,-50%)";
        if (pin.lastTransform !== tf) {
          pin.btn.style.transform = tf;
          pin.lastTransform = tf;
        }
      }
    }

    for (const [id, pin] of armyPins.entries()) {
      if (!activeIds.has(id)) {
        pin.btn.remove();
        armyPins.delete(id);
      }
    }
  }

  function syncFortPins(rect, fit) {
    if (!state) return;
    const shownKeys = new Set();
    for (const [a, b] of roadEdges) {
      const eKey = edgeKey(a, b);
      const fort = state.forts?.[eKey];
      const isPass = Boolean(HISTORICAL_PASSES[eKey]);
      const ownAdj = state.cities[a]?.owner === state.player || state.cities[b]?.owner === state.player;
      const showAnchor = overlayMode === "forts" && (isPass || ownAdj);
      if(state.council?.realm&&overlayMode==="forts"&&!ownAdj&&!fort&&!isPass)continue;
      if(trace?.inspect&&!fort&&trace.edge!==eKey)continue;
      const showZoomPass = isPass && camera.zoom >= (state.council?.realm?4.35:1.9);
      if(state.council?.realm&&overlayMode==="standard"&&trace&&!fort)continue;
      if (camera.zoom < 1.35 && !showAnchor && selectedEdgeKey !== eKey && fort?.faction !== state.player) continue;
      if (!fort && !showAnchor && !showZoomPass && selectedEdgeKey !== eKey) continue;

      shownKeys.add(eKey);
      let pin = fortPins.get(eKey);
      if (!pin) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "v2-fort-pin";
        btn.dataset.edgeKey = eKey;
        btn.innerHTML = `<span class="v2-fort-icon"></span><span class="v2-fort-name"></span><span class="v2-fort-hp" hidden><i></i></span>`;
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onHover?.(null);
          onSelectEdge?.(eKey, a, b);
        });
        markerLayer.append(btn);
        pin = {
          btn,
          icon: btn.querySelector(".v2-fort-icon"),
          name: btn.querySelector(".v2-fort-name"),
          hpWrap: btn.querySelector(".v2-fort-hp"),
          hpBar: btn.querySelector(".v2-fort-hp i"),
          lastTransform: "",
          lastHidden: null,
        };
        fortPins.set(eKey, pin);
      }

      const pa = cityPositions.get(a);
      const pb = cityPositions.get(b);
      const [vx, vy] = toView([(pa[0] + pb[0]) * 0.5, (pa[1] + pb[1]) * 0.5]);
      const px = fit.left + vx * fit.scale;
      const py = fit.top + vy * fit.scale;
      const out = px < 10 || px > rect.width - 10 || py < 10 || py > rect.height - 10;
      if (pin.lastHidden !== out) {
        pin.btn.hidden = out;
        pin.lastHidden = out;
      }
      if (out) continue;

      const spread=state.council?.realm&&overlayMode==="forts";
      const small=spread&&!fort;
      const [mx,my]=spread?markerPosition(px,py,small?15:31,small?15:22,rect,mapExclusions):[px,py];
      const tf = `translate3d(${mx.toFixed(1)}px,${my.toFixed(1)}px,0) translate(-50%,-50%)`;
      if (pin.lastTransform !== tf) {
        pin.btn.style.transform = tf;
        pin.lastTransform = tf;
      }
      pin.btn.classList.toggle("qh-works",!!spread);
      pin.btn.style.setProperty("--pin-length",Math.hypot(px-mx,py-my)+"px");
      pin.btn.style.setProperty("--pin-angle",Math.atan2(py-my,px-mx)+"rad");
      mapExclusions.push(small?[mx-15,my-15,mx+15,my+15]:[mx-31, my-22, mx+31, my+22]);
      pin.btn.dataset.selected = String(selectedEdgeKey === eKey||trace?.edge===eKey);
      pin.btn.dataset.built = String(Boolean(fort));

      if (fort) {
        const fSpec = FORT_CATALOG[fort.kind] || FORT_CATALOG.gate;
        pin.icon.textContent = state.council?.realm?"":fSpec.icon;
        pin.name.textContent = HISTORICAL_PASSES[eKey] ? HISTORICAL_PASSES[eKey].split("·")[0] : fSpec.name.slice(0, 2);
        pin.btn.style.setProperty("--force", factionColor(fort.faction));
        pin.hpWrap.hidden = false;
        pin.hpBar.style.width = `${Math.max(6, Math.round((fort.hp / Math.max(1, fort.hpMax)) * 100))}%`;
        pin.btn.setAttribute("aria-label", `${edgeDisplayName(world, a, b)} ${fSpec.name}`);
      } else {
        pin.icon.textContent = state.council?.realm?"＋":"⚒️";
        pin.name.textContent = HISTORICAL_PASSES[eKey] ? HISTORICAL_PASSES[eKey].split("·")[0] : "筑堡";
        pin.btn.style.removeProperty("--force");
        pin.hpWrap.hidden = true;
        pin.btn.setAttribute("aria-label", `${edgeDisplayName(world, a, b)} 关隘要冲`);
      }
    }

    for (const [k, pin] of fortPins.entries()) {
      if (!shownKeys.has(k)) {
        pin.btn.remove();
        fortPins.delete(k);
      }
    }
  }

  function syncCityPins(rect, fit) {
    if (!state) return;
    const isH5 = window.innerWidth <= 900;
    const placedLabels = [];
    const occupied = [];
    const entries = [];

    for (const c of world.cities) {
      const city = state.cities[c.key];
      const pin = cityPins.get(c.key);
      if (!city || !pin) continue;

      const [vx, vy] = toView(c.position);
      const px = fit.left + vx * fit.scale;
      const py = fit.top + vy * fit.scale;
      const outOfView = px < 6 || px > rect.width - 6 || py < 6 || py > rect.height - 6;
      if (pin.lastHidden !== outOfView) {
        pin.btn.hidden = outOfView;
        pin.lastHidden = outOfView;
      }
      if (outOfView) continue;

      const tf = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) translate(-50%,-50%)`;
      if (pin.lastTransform !== tf) {
        pin.btn.style.transform = tf;
        pin.lastTransform = tf;
      }
      const seen=sighting(state,state.player,city);
      pin.btn.dataset.rank = state.emperorCity === c.key || city.level >= 3 || seen.number >= 3000 ? "seat"
        : city.level >= 2 || seen.number >= 1900 ? "town" : "village";
      pin.dot.style.backgroundColor = factionColor(city.owner);
      pin.btn.dataset.own = String(city.owner === state.player);
      pin.btn.dataset.active = String(selectedCity === c.key);

      const besieged = Boolean(state.sieges?.[c.key]);
      pin.siegeTag.hidden = !besieged;
      pin.btn.dataset.besieged = String(besieged);

      if (pin.crownTag) {
        pin.crownTag.hidden = state.emperorCity !== c.key;
      }
      if (pin.heroTag) {
        const hasHero = (state.wanderingOfficers || []).some((w) => w.city === c.key);
        pin.heroTag.hidden = !hasHero;
      }
      if (pin.spyTag) {
        const hasSpy = (state.spies || []).some((s) => s.cityKey === c.key);
        pin.spyTag.hidden = !hasSpy;
      }

      if (besieged) {
        pin.wallWrap.hidden = false;
        const pct = Math.max(4, Math.round((city.wall / Math.max(1, city.wallMax)) * 100));
        pin.wallBar.style.width = `${pct}%`;
      } else {
        pin.wallWrap.hidden = true;
      }

      const tSpec = TROOP_TYPES[city.troopType] || TROOP_TYPES.infantry;
      const trapIcon = (!state.council?.realm||seen.exact)&&city.trap && DEFENSE_TRAPS[city.trap.id] ? DEFENSE_TRAPS[city.trap.id].icon : "";
      const kText=seen.at===null?"未明":(seen.exact?"":"约")+(seen.number>=1000?(seen.number/1000).toFixed(1)+"k":String(seen.number));
      const relevant=trace&&(trace.from===c.key||trace.to===c.key);
      pin.btn.dataset.route=String(!!relevant);
      if (overlayMode === "troops" || !trace&&(selectedCity === c.key || besieged || camera.zoom >= (state.council?.realm?4.35:1.38))) {
        pin.meta.textContent = (trapIcon ? "伏 " : "") + kText;
      } else {
        pin.meta.textContent = trapIcon || "";
      }

      occupied.push([px - 10, py - 10, px + 10, py + 10]);
      entries.push({ c, city, pin, px, py, besieged, seen });
    }

    // Clip the invisible tap surface at the perpendicular bisector between neighbours.
    // Label and badge rendering stay independent of hit order and ownership.
    for (const a of entries) {
      let poly=[[-18,-18],[18,-18],[18,18],[-18,18]];
      for(const b of entries){
        if(a===b)continue;
        const x=b.px-a.px,y=b.py-a.py;
        if(Math.abs(x)>50||Math.abs(y)>50)continue;
        const side=v=>v[0]*x+v[1]*y-(x*x+y*y)*.5;
        const next=[];
        for(let i=0;i<poly.length;i++){
          const v=poly[i],q=poly[(i+1)%poly.length],m=side(v),n=side(q);
          if(m<=0)next.push(v);
          if((n<=0)!==(m<=0)){
            const f=m/(m-n);
            next.push([v[0]+f*(q[0]-v[0]),v[1]+f*(q[1]-v[1])]);
          }
        }
        poly=next;
      }
      a.pin.hit.style.clipPath="polygon("+poly.map(v=>(v[0]+18).toFixed(2)+"px "+(v[1]+18).toFixed(2)+"px").join(",")+")";
    }
    entries.sort((a, b) => {
      const p = (it) => (it.pin.btn.dataset.route==="true"?15:it.c.key === selectedCity ? 10 : it.besieged ? 8 : it.city.owner === state.player ? 5 : 1);
      return p(b) - p(a);
    });

    const strategic = camera.zoom < 1.15 && overlayMode === "standard";
    const labeledOwners = new Set();
    if (strategic) entries.sort((a, b) => Number(b.c.key === selectedCity) - Number(a.c.key === selectedCity)
      || b.seen.number - a.seen.number);
    for (const item of entries) {
      const { c, city, pin, px, py } = item;
      const anchor = strategic && !labeledOwners.has(city.owner) && c.key !== selectedCity;
      const name = anchor ? state.factions[city.owner]?.name || c.name : c.name;
      pin.btn.dataset.anchor = String(anchor);
      pin.btn.style.setProperty("--force", factionColor(city.owner));
      pin.btn.setAttribute("aria-label", anchor ? name + " · " + c.name : c.name);
      pin.label.querySelector("b").textContent = name;
      if (strategic) pin.meta.textContent = "";
      if (strategic && !anchor && c.key !== selectedCity && !item.besieged && (isH5 || city.owner !== state.player)) {
        pin.label.hidden = true;
        continue;
      }
      if(trace?.inspect&&pin.btn.dataset.route!=="true"&&isH5){pin.label.hidden=true;continue;}
      if(state.council?.realm&&overlayMode==="forts"&&pin.btn.dataset.route!=="true"&&c.key!==selectedCity&&!item.besieged&&city.owner!==state.player){pin.label.hidden=true;continue;}
      if(trace&&overlayMode==="standard"&&pin.btn.dataset.route!=="true"&&isH5){pin.label.hidden=true;continue;}
      const w = name.length * (anchor ? 14 : 12) + (pin.meta.textContent ? 58 : 16);
      const candidates = [
        ["right", [px + 12, py - 12, px + 12 + w, py + 12]],
        ["left", [px - 12 - w, py - 12, px - 12, py + 12]],
        ["bottom", [px - w / 2, py + 12, px + w / 2, py + 36]],
        ["top", [px - w / 2, py - 36, px + w / 2, py - 12]],
      ];
      const chosen = candidates.find(([, box]) => (
        box[0] >= 2 && box[2] <= rect.width - 2 && box[1] >= 4 && box[3] <= rect.height - 4
        && !occupied.some(ob => boxOverlap(ob, box))
        && !placedLabels.some(ob => boxOverlap(ob, box))
      ));
      pin.label.hidden = !chosen && c.key !== selectedCity&&pin.btn.dataset.route!=="true";
      if (anchor) {
        if (chosen) labeledOwners.add(city.owner);
        else {
          pin.btn.dataset.anchor = "false";
          pin.btn.setAttribute("aria-label", c.name);
        }
      }
      if (!pin.label.hidden) {
        const [side, box] = chosen || candidates[py > rect.height / 2 ? 3 : 2];
        pin.btn.dataset.side = side;
        placedLabels.push(box);
      }
    }
    mapExclusions = occupied.concat(placedLabels);
  }

  function draw() {
    if (!state) return;
    const layout = getLayout();
    if (!layout) return;
    const { rect, fit } = layout;
    const tStart = performance.now();

    const ratio = Math.min(window.devicePixelRatio || 1, state.lowDetail?1:2);
    const pw = Math.round(rect.width * ratio);
    const ph = Math.round(rect.height * ratio);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;

    const seasonKey = seasonKeyFor(state);
    ensureBaseCanvas(state, seasonKey);
    const pal = SEASON_BG[seasonKey] || SEASON_BG.spring;

    // Ocean gradient fill
    ctx.resetTransform();
    const bgGrad = ctx.createLinearGradient(0, 0, pw, ph);
    bgGrad.addColorStop(0, pal[0]);
    bgGrad.addColorStop(0.55, pal[1]);
    bgGrad.addColorStop(1, pal[2]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, pw, ph);

    ctx.save();
    ctx.setTransform(fit.scale * ratio, 0, 0, fit.scale * ratio, fit.left * ratio, fit.top * ratio);
    ctx.translate(...center);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Blit pre-rendered static map buffer in ONE single GPU call (<0.5ms!)
    ctx.drawImage(baseCanvas, 0, 0, width, height);

    const z = camera.zoom;
    const lod = z >= 1.5 ? "near" : z >= 1.15 ? "mid" : "far";
    if (markerLayer.dataset.zoomLod !== lod) {
      markerLayer.dataset.zoomLod = lod;
    }

    if(!state.council?.realm||overlayMode==="economy"||(!trace&&z>=4.35))hinterland(ctx,state,cityPositions,z,fit.scale,seasonKey,overlayMode);
    const theatres=[state.council?.operation,...state.council?.wings||[]].filter(Boolean);
    for(const [rank,march] of theatres.entries()){
      const target=cityPositions.get(march.city);
      const pixel=1/(z*fit.scale);
      ctx.save();
      const stroke=march.paused?"#ded2af":["#ffdb81","#65d3dd","#e59883","#c7c2fa"][rank];
      for(const a of march.axes){
        if(state.cities[a].owner!==state.player)continue;
        const origin=cityPositions.get(a);
        drawCurvedArrow(origin,target,"#452619",{lineWidth:6,alpha:.75});
        drawCurvedArrow(origin,target,stroke,{lineWidth:3.5,dashed:march.phase==="备战",alpha:.98});
      }
      ctx.translate(...target);
      ctx.scale(pixel,pixel);
      if(theatres.length>1){
        ctx.fillStyle="#162621";ctx.fillRect(-13,-43,26,17);
        ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.strokeRect(-13,-43,26,17);
        ctx.textAlign="center";ctx.fillStyle=stroke;ctx.font="bold 11px serif";
        ctx.fillText(["主攻","二路","三路","四路"][rank],0,-30);
      }
      for(const [color,width] of [["#46220b",5],[stroke,2]]){
        ctx.strokeStyle=color;ctx.lineWidth=width;
        for(let j=0;j<4;j++){
          ctx.rotate(Math.PI/2);ctx.beginPath();ctx.arc(0,0,26,.2,1.37);ctx.stroke();
        }
      }
      ctx.restore();
    }
    // Selected city neighbor links highlight
    if (!trace&&selectedCity && cityByKey.has(selectedCity)) {
      const sc = cityByKey.get(selectedCity);
      const sp = cityPositions.get(selectedCity);
      for (const nb of sc.links) {
        const np = cityPositions.get(nb);
        if (!np) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sp[0], sp[1]);
        ctx.lineTo(np[0], np[1]);
        ctx.strokeStyle = "rgba(232, 192, 94, 0.72)";
        ctx.lineWidth = 2.0 / z;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Player automated logistics supply links (rear -> front) in supply overlay
    if (overlayMode === "supply" && state.supplyLinks) {
      for (const [rearKey, frontKey] of Object.entries(state.supplyLinks)) {
        const rp = cityPositions.get(rearKey);
        const fp = cityPositions.get(frontKey);
        if (rp && fp) {
          drawCurvedArrow(rp, fp, "#84e1a7", { dashed: true, lineWidth: 1.9, alpha: 0.78 });
        }
      }
    }

    // Delegated Military Corps strategic arrows on map
    if ((overlayMode === "corps" || overlayMode === "standard") && Array.isArray(state.corps) && state.corps.length) {
      const alpha = overlayMode === "corps" ? 0.92 : 0.48;
      const lw = overlayMode === "corps" ? 2.6 : 1.7;
      for (const co of state.corps) {
        if (!co.cities?.length) continue;
        let toKey = null;
        let arrowCol = "#e85c4a";
        let dashed = false;
        let tag = `${co.name}`;
        if (co.mission === "conquer_city" && co.targetCity && state.cities[co.targetCity]?.owner !== state.player) {
          toKey = co.targetCity;
          tag = `🎯 ${co.name}`;
        } else if (co.mission === "conquer_faction" && co.targetFaction) {
          const foeCities = Object.values(state.cities).filter((c) => c.owner === co.targetFaction);
          if (foeCities.length) {
            const c0 = cityPositions.get(co.cities[0]);
            foeCities.sort((x, y) => {
              const px = cityPositions.get(x.key);
              const py = cityPositions.get(y.key);
              return Math.hypot(px[0] - c0[0], px[1] - c0[1]) - Math.hypot(py[0] - c0[0], py[1] - c0[1]);
            });
            toKey = foeCities[0].key;
            dashed = true;
            tag = `⚔️ ${co.name}`;
          }
        } else if (co.mission === "logistics" && co.supplyToCity) {
          toKey = co.supplyToCity;
          arrowCol = "#6bd698";
          dashed = true;
          tag = `🚚 ${co.name}`;
        }
        if (!toKey) continue;
        const tp = cityPositions.get(toKey);
        const fromKey = co.cities.slice().sort((kA, kB) => {
          const pA = cityPositions.get(kA);
          const pB = cityPositions.get(kB);
          return Math.hypot(pA[0] - tp[0], pA[1] - tp[1]) - Math.hypot(pB[0] - tp[0], pB[1] - tp[1]);
        })[0];
        const fp = cityPositions.get(fromKey);
        if (!fp || !tp || fromKey === toKey) continue;
        drawCurvedArrow(fp, tp, arrowCol, { dashed, lineWidth: lw, alpha });
        if (overlayMode === "corps") {
          const mx = (fp[0] + tp[0]) * 0.5;
          const my = (fp[1] + tp[1]) * 0.5 - 12 / z;
          ctx.save();
          ctx.font = `700 ${Math.max(7.2, 8.6 / z)}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(18,14,10,0.86)";
          const tw = ctx.measureText(tag).width + 8 / z;
          ctx.fillRect(mx - tw / 2, my - 6.5 / z, tw, 13 / z);
          ctx.fillStyle = arrowCol === "#6bd698" ? "#bcefd0" : "#ffd6cc";
          ctx.textBaseline = "middle";
          ctx.fillText(tag, mx, my);
          ctx.restore();
        }
      }
    }

    paintTraffic(ctx,state,z,fit.scale,overlayMode,interpolatedArmyPos);
    // Dynamic army supply & movement arrows
    for (const army of state.armies || []) {
      if (army.troops <= 0 || !observable(state,state.player,army)) continue;
      const showSupply = overlayMode === "supply" || selectedArmyId === army.id;
      if (showSupply && (army.faction === state.player || selectedArmyId === army.id)) {
        const depotPos = cityPositions.get(army.depot);
        const armyPos = interpolatedArmyPos(army);
        if (depotPos && armyPos) {
          ctx.save();
          ctx.setLineDash([4 / z, 3 / z]);
          ctx.beginPath();
          ctx.moveTo(depotPos[0], depotPos[1]);
          ctx.lineTo(armyPos[0], armyPos[1]);
          ctx.strokeStyle = army.supplyCut ? "rgba(220, 62, 54, 0.9)" : "rgba(224, 186, 86, 0.82)";
          ctx.lineWidth = 1.8 / z;
          ctx.stroke();
          ctx.restore();
        }
      }

      if (army.stance !== "besiege") {
        const curPos = interpolatedArmyPos(army);
        const toPos = cityPositions.get(army.to);
        const col = army.stance === "engaged" ? "#ff5240"
          : army.stance === "reinforce" ? "#4ea8de"
            : army.stance === "retreat" ? "#a69c88"
              : army.faction === state.player ? "#f0a942" : "#e35b49";
        drawCurvedArrow(curPos, toPos, col, { dashed: army.stance === "retreat", lineWidth: 2.0, alpha: 0.84 });
      }
    }

    // Threat radar arrows (cached per state object!)
    if (threatsRefState !== state) {
      threatsRefState = state;
      cachedThreats = computeThreats(world, state);
    }
    for (const th of cachedThreats.slice(0, 6)) {
      if (th.kind === "marching") continue;
      const pa = cityPositions.get(th.from);
      const pb = cityPositions.get(th.to);
      if (pa && pb) {
        drawCurvedArrow(pa, pb, th.kind === "siege" ? "#ff5240" : "#e05344", {
          dashed: true,
          lineWidth: th.kind === "siege" ? 2.5 : 1.7,
          alpha: 0.62,
        });
      }
    }

    // Combat floating particles & battle popups
    const now = performance.now();
    fxList = fxList.filter((fx) => now - fx.start < fx.duration);
    // Fast-forward can resolve several clashes at one spot. Keep the latest
    // notices legible at a constant screen size, independent of map zoom.
    const notices = [];
    const unit = 1 / (fit.scale * z);
    for (let i = fxList.length - 1; i >= 0; i--) {
      const fx = fxList[i];
      if (!fx.pos) continue;
      const p = clamp((now - fx.start) / fx.duration, 0, 1);
      const [fxX, fxY] = fx.pos;
      ctx.save();
      const ringR = (5 + p * 22) / z;
      ctx.beginPath();
      ctx.arc(fxX, fxY, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = fx.color;
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.lineWidth = 2.4 / z;
      ctx.stroke();
      if (fx.text && p < .96) {
        const label = fx.text.replace(/^[^\p{L}\d]+/u, "").replace(/[!！]$/, "");
        ctx.font = `700 ${12 * unit}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const half = Math.min(90 * unit, ctx.measureText(label).width / 2 + 6 * unit);
        const x = fxX;
        const y = fxY - (25 + 14 * p) * unit;
        const repeated = notices.some(n => n.label === label && Math.abs(n.x-x) < 14*unit && Math.abs(n.origin-fxY) < 14*unit);
        const top = [0, 22, 44].map(d => y - d * unit).find(v =>
          !notices.some(n => Math.abs(n.x-x) < n.half+half && Math.abs(n.y-v) < 21*unit));
        if (!repeated && top !== undefined) {
          notices.push({ label, x, y: top, origin: fxY, half });
          ctx.globalAlpha = Math.min(.96, (1-p)*2);
          ctx.fillStyle = "rgba(24, 22, 18, .92)";
          ctx.fillRect(x-half, top - 9*unit, half*2, 18*unit);
          ctx.fillStyle = fx.color;
          ctx.fillText(label, x, top, half*2 - 10*unit);
        }
      }
      ctx.restore();
    }

    // Interactive Drag-to-March preview arrow
    if (dragOrder?.active && dragOrder.worldPt) {
      const fp = cityPositions.get(dragOrder.fromKey);
      const col = dragOrder.preview?.ok ? (dragOrder.preview.isFriendlyDest ? "#4ea8de" : "#f2af48") : "#9f9585";
      drawCurvedArrow(fp, dragOrder.worldPt, col, { dashed: !dragOrder.snapKey, lineWidth: 2.8, alpha: 0.95 });

      const label = dragOrder.preview?.label || `从「${cityByKey.get(dragOrder.fromKey)?.name}」拖往目标城池发兵`;
      ctx.save();
      ctx.font = `700 ${Math.max(7.5, 9.2 / z)}px sans-serif`;
      const tw = ctx.measureText(label).width + 12 / z;
      const th = 16 / z;
      const bx = clamp(dragOrder.worldPt[0], 45, width - 45);
      const by = clamp(dragOrder.worldPt[1] - 16 / z, 18, height - 18);
      ctx.fillStyle = "rgba(18, 15, 11, 0.92)";
      ctx.fillRect(bx - tw / 2, by - th / 2, tw, th);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.1 / z;
      ctx.strokeRect(bx - tw / 2, by - th / 2, tw, th);
      ctx.fillStyle = "#fbf2dc";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, bx, by);
      ctx.restore();
    }

    // Besieged city glowing embers & smoke plumes (v7.0)
    if (state.weatherFxEnabled !== false && state.sieges) {
      const tSec = now * 0.001;
      for (const ck of Object.keys(state.sieges)) {
        const cp = cityPositions.get(ck);
        if (!cp) continue;
        for (let k = 0; k < 4; k += 1) {
          const cyc = (tSec * 0.7 + k * 0.25) % 1;
          const ex = cp[0] + Math.sin(tSec * 3.1 + k * 2.1) * (4 / z);
          const ey = cp[1] - (3 + cyc * 14) / z;
          ctx.save();
          ctx.globalAlpha = (1 - cyc) * 0.85;
          ctx.fillStyle = k % 2 === 0 ? "#ff7a3c" : "#ffd266";
          ctx.beginPath();
          ctx.arc(ex, ey, (1.6 - cyc * 0.8) / z, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    ctx.restore();

    // Screen-space subtle seasonal weather particles (snow / rain / wind gusts) (v7.0)
    if (state.weatherFxEnabled !== false && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const wKey = state.weather?.key || seasonKey;
      const dtSec = Math.min(0.06, Math.max(0.008, (now - lastAmbientTs) / 1000));
      lastAmbientTs = now;
      const isSnow = wKey === "snow" || seasonKey === "winter";
      const isRain = wKey === "rain" || wKey === "flood";
      const isWind = wKey === "wind" || seasonKey === "autumn";
      ctx.save();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      for (const pt of ambientParticles) {
        if (isSnow) {
          pt.y = (pt.y + pt.speed * dtSec * 1.45) % 1;
          pt.x = (pt.x + Math.sin(now * 0.0008 + pt.phase) * 0.015 * dtSec + 1) % 1;
          ctx.fillStyle = "rgba(248, 250, 255, 0.56)";
          ctx.beginPath();
          ctx.arc(pt.x * rect.width, pt.y * rect.height, pt.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (isRain) {
          pt.y = (pt.y + pt.speed * dtSec * 6.5) % 1;
          pt.x = (pt.x - pt.speed * dtSec * 1.6 + 1) % 1;
          const rx = pt.x * rect.width;
          const ry = pt.y * rect.height;
          ctx.strokeStyle = "rgba(182, 214, 232, 0.34)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 3.5, ry + 11);
          ctx.stroke();
        } else if (isWind) {
          pt.x = (pt.x + pt.speed * dtSec * 2.8) % 1;
          pt.y = (pt.y + Math.sin(now * 0.0012 + pt.phase) * 0.025 * dtSec + 1) % 1;
          ctx.fillStyle = "rgba(232, 186, 98, 0.38)";
          ctx.beginPath();
          ctx.ellipse(pt.x * rect.width, pt.y * rect.height, pt.size * 1.6, pt.size * 0.7, 0.4, 0, Math.PI * 2);
          ctx.fill();
        } else {
          pt.y = (pt.y + pt.speed * dtSec * 0.7) % 1;
          pt.x = (pt.x + Math.cos(now * 0.0006 + pt.phase) * 0.012 * dtSec + 1) % 1;
          ctx.fillStyle = "rgba(245, 235, 200, 0.28)";
          ctx.beginPath();
          ctx.arc(pt.x * rect.width, pt.y * rect.height, pt.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    if(state.cycleLight){
      const tone=["#13234235","#ffbb5212","#37213547"][state.turn%3];
      ctx.save();ctx.fillStyle=tone;ctx.fillRect(0,0,pw,ph);ctx.restore();
    }
    if (staticPinsDirty) {
      syncCityPins(rect, fit);
      syncFortPins(rect, fit);
      staticPinsDirty = false;
    }
    syncArmyPins(rect, fit);
    convoy.hidden=true;
    if(trace&&cityPositions.has(trace.from)&&cityPositions.has(trace.to)){
      const points=[trace.from,trace.to].map(k=>{
        const [x,y]=toView(cityPositions.get(k));
        return [fit.left+x*fit.scale,fit.top+y*fit.scale];
      });
      const [[x,y],[u,v]]=points;
      const delivered=!!trace.result;
      const at=trace.preview ? .5 : delivered?1:Math.max(0,1-(trace.due-state.turn)/(trace.rerouted?2:3));
      ctx.save();ctx.setTransform(ratio,0,0,ratio,0,0);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
      ctx.strokeStyle="#32190ddb";ctx.lineWidth=6;ctx.stroke();
      ctx.strokeStyle="#ffe3a2";ctx.lineWidth=3;ctx.setLineDash(delivered?[]:[7,4]);ctx.stroke();
      ctx.setLineDash([]);ctx.fillStyle="#8c301f";ctx.beginPath();
      ctx.arc(x+(u-x)*at,y+(v-y)*at,6,0,Math.PI*2);ctx.fill();ctx.lineWidth=2;ctx.stroke();ctx.restore();
      const left=(x+u)/2,top=state.pendingEvent&&Math.min(y,v)<118?Math.max(y,v)+23:Math.min(y,v)-57;
      if(!trace.inspect&&left>=0&&left<=rect.width&&top>=0&&top<rect.height-55){
        convoy.hidden=false;convoy.style.left=Math.max(74,Math.min(rect.width-74,left))+"px";convoy.style.top=top+"px";
        const label=trace.march?"调兵 · "+trace.size+" 人":(trace.preview?"拟运":delivered?trace.result==="履约"?"入仓":"退回":"在途")+" · "+trace.size+" 石";
        if(convoy.textContent!==label)convoy.textContent=label;
      }
    }

    perfStats.lastDrawMs = Number((performance.now() - tStart).toFixed(2));
    perfStats.drawCount += 1;
  }

  function scheduleDraw(dirtyStatic = false) {
    if (dirtyStatic) staticPinsDirty = true;
    if (scheduledDrawId) return;
    scheduledDrawId = requestAnimationFrame(() => {
      scheduledDrawId = 0;
      draw();
    });
  }

  function hasAmbientWork() {
    if (!state || state.weatherFxEnabled === false || document.getElementById("entrance")?.open) return false;
    if (typeof document !== "undefined" && document.hidden) return false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    return true;
  }

  function ensureAnimLoop() {
    if (pulseFrame) return;
    let lastDrawTs = 0;
    const loop = (ts) => {
      if (!state) {
        pulseFrame = 0;
        perfStats.idleRafActive = false;
        return;
      }
      if (armyAnim && performance.now() - armyAnim.start >= armyAnim.duration) {
        armyAnim = null;
      }
      const fastActive = Boolean(armyAnim) || fxList.length > 0;
      const ambActive = hasAmbientWork();
      perfStats.idleRafActive = fastActive || ambActive;
      if (fastActive || ts - lastDrawTs >= (state.lowDetail?110:48)) {
        lastDrawTs = ts;
        draw();
      }
      if (fastActive || ambActive) {
        pulseFrame = requestAnimationFrame(loop);
      } else {
        pulseFrame = 0;
        perfStats.idleRafActive = false;
      }
    };
    const hasWork = Boolean(armyAnim) || fxList.length > 0 || hasAmbientWork();
    if (!hasWork) {
      perfStats.idleRafActive = false;
      return;
    }
    perfStats.idleRafActive = true;
    pulseFrame = requestAnimationFrame(loop);
  }

  // Stage pointer interactions (coalesced at monitor refresh rate)
  stage.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    cancelCameraAnim();
    onHover?.(null);
    const layout = getLayout();
    if (!layout) return;
    const { rect, fit } = layout;
    const anchorView = clientToView(ev.clientX, ev.clientY, rect, fit);
    const anchorWorld = viewToWorld(anchorView);
    const nextZoom = clamp(camera.zoom * Math.exp(-ev.deltaY * (ev.deltaMode === 0 ? 0.0015 : 0.022)), 1, state?.council?.realm?8:4.5);
    camera.zoom = nextZoom;
    camera.x = anchorWorld[0] - (anchorView[0] - center[0]) / nextZoom;
    camera.y = anchorWorld[1] - (anchorView[1] - center[1]) / nextZoom;
    restrictCamera();
    scheduleDraw(true);
  }, { passive: false });

  stage.addEventListener("pointerdown", (ev) => {
    const onControl = ev.target.closest("button");
    if (onControl && ev.pointerType !== "touch") return;
    pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (pointers.size === 1) {
      cancelCameraAnim();
      panState = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, cx: camera.x, cy: camera.y, moved: false, onControl };
    } else if (pointers.size === 2) {
      const [p1, p2] = [...pointers.values()];
      dragOrder=null;
      const {rect,fit}=getLayout();
      const midpoint = clientToView((p1[0]+p2[0])/2,(p1[1]+p2[1])/2,rect,fit);
      panState = {
        anchor:viewToWorld(midpoint),
        pinch: true,
        dist: Math.hypot(p1[0] - p2[0], p1[1] - p2[1]),
        zoom: camera.zoom,
      };
    }
  });

  window.addEventListener("pointermove", (ev) => {
    if (dragOrder && ev.pointerId === dragOrder.pointerId) {
      const dPx = Math.hypot(ev.clientX - dragOrder.startX, ev.clientY - dragOrder.startY);
      if (!dragOrder.active) {
        if (dPx < 14) return;
        dragOrder.active = true;
        onHover?.(null);
      }
      if (ev.cancelable) ev.preventDefault();
      const layout = getLayout();
      if (!layout) return;
      const { rect, fit } = layout;
      const vp = clientToView(ev.clientX, ev.clientY, rect, fit);
      const wp = viewToWorld(vp);

      let bestKey = null;
      let bestPx = 40;
      for (const c of world.cities) {
        if (c.key === dragOrder.fromKey) continue;
        const cv = toView(c.position);
        const dist = Math.hypot((cv[0] - vp[0]) * fit.scale, (cv[1] - vp[1]) * fit.scale);
        if (dist <= bestPx) {
          bestPx = dist;
          bestKey = c.key;
        }
      }
      if (bestKey !== dragOrder.snapKey) {
        dragOrder.snapKey = bestKey;
        dragOrder.preview = bestKey ? onPreviewDispatch?.(dragOrder.fromKey, bestKey) || null : null;
      }
      dragOrder.worldPt = bestKey ? cityPositions.get(bestKey) : wp;
      scheduleDraw(false);
      return;
    }

    if (pointers.has(ev.pointerId)) {
      pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
      const layout = getLayout();
      if (!layout) return;
      const { fit } = layout;
      if (pointers.size === 2 && panState?.pinch) {
        const [p1, p2] = [...pointers.values()];
        const dist = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);
        if (panState.dist > 5) {
          camera.zoom = clamp(panState.zoom * (dist / panState.dist), 1, state?.council?.realm?8:4.5);
          const mid=clientToView((p1[0]+p2[0])/2,(p1[1]+p2[1])/2,layout.rect,fit);
          camera.x=panState.anchor[0]-(mid[0]-center[0])/camera.zoom;
          camera.y=panState.anchor[1]-(mid[1]-center[1])/camera.zoom;
          restrictCamera();
          scheduleDraw(true);
        }
      } else if (panState && !panState.onControl && !panState.pinch && ev.pointerId === panState.id) {
        const dx = ev.clientX - panState.x;
        const dy = ev.clientY - panState.y;
        if (Math.hypot(dx, dy) > 4) panState.moved = true;
        const scalePx = fit.scale * camera.zoom;
        camera.x = panState.cx - dx / scalePx;
        camera.y = panState.cy - dy / scalePx;
        restrictCamera();
        scheduleDraw(true);
      }
    }
  }, { passive: false });

  const endPointer = (ev) => {
    if (dragOrder && ev.pointerId === dragOrder.pointerId) {
      const fin = dragOrder;
      dragOrder = null;
      if (fin.active) {
        suppressClickUntil = performance.now() + 260;
        if (ev.type !== "pointercancel" && fin.snapKey && fin.preview?.ok) {
          onDragDispatch?.(fin.fromKey, fin.snapKey);
        }
        scheduleDraw(false);
      }
    }
    if (panState?.pinch||panState?.moved) suppressClickUntil=performance.now()+160;
    pointers.delete(ev.pointerId);
    if (pointers.size === 0) panState = null;
  };
  stage.addEventListener("click",event=>{
    if(state?.council?.realm&&event.detail&&performance.now()>=suppressClickUntil&&!corpsOrderMode&&event.target.closest(".v2-city-pin,.v2-fort-pin,.v2-army-pin")){
      const nodes=document.elementsFromPoint(event.clientX,event.clientY).map(n=>n.closest(".v2-city-pin,.v2-fort-pin,.v2-army-pin")).filter(Boolean);
      const list=[...new Set(nodes)].map(n=>{
        const {city,armyId,edgeKey}=n.dataset,box=n.getBoundingClientRect();
        const distance=Math.hypot(event.clientX-box.x-box.width/2,event.clientY-box.y-box.height/2);
        const a=state.armies.find(t=>String(t.id)===armyId);
        return {page:city?"city":edgeKey?"edge":"column",key:city||edgeKey||a?.id,
          score:distance-(state.sieges[city]||a?.supplyCut?100:0)};
      }).filter(x=>x.key!=null).sort((a,b)=>a.score-b.score);
      if(list.length>1){
        event.preventDefault();event.stopImmediatePropagation();callbacks.onGroup?.(list);return;
      }
    }
    if(performance.now()>=suppressClickUntil && !event.target.closest("button,select,input,a,[role=button],.v2-label")) callbacks.onClear?.();
    if (performance.now()<suppressClickUntil && event.detail>0 && event.target.closest(".v2-city-pin,.v2-fort-pin,.v2-army-pin")) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },true);
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  window.addEventListener("resize", () => {
    invalidateLayout();
    scheduleDraw(true);
  });

  return {
    traceSupply(trip){
      trace=trip;
      stage.classList.toggle("qh-tracing",!!trip);
      scheduleDraw(true);
    },
    focusRoute(from,to){
      const a=cityPositions.get(from),b=cityPositions.get(to);if(!a||!b)return;
      animateCamera(window.innerWidth<=900?5.25:3.2,(a[0]+b[0])/2,(a[1]+b[1])/2,240);
    },
    render(nextState, { city, armyId, edgeKey: eKey, overlay } = {}) {
      state = nextState;
      if (city !== undefined) selectedCity = city;
      if (armyId !== undefined) selectedArmyId = armyId;
      if (eKey !== undefined) selectedEdgeKey = eKey;
      if(overlay==="forts"&&overlayMode!==overlay&&state.council?.realm&&camera.zoom<2.6){
        const own=Object.values(state.cities).filter(c=>c.owner===state.player).map(c=>cityPositions.get(c.key));
        if(own.length){
          const mid=i=>own.reduce((n,t)=>n+t[i],0)/own.length;
          animateCamera(window.innerWidth<=900?4.2:3.2,mid(0),mid(1),230);
        }
      }
      if (overlay !== undefined) overlayMode = overlay;
      staticPinsDirty = true;
      draw();
      ensureAnimLoop();
    },
    invalidateLayout() {
      invalidateLayout();
      scheduleDraw(true);
    },
    flashEvents(events = []) {
      const now = performance.now();
      for (const ev of events) {
        if (!ev.pos) continue;
        if (ev.kind === "stratagem_fire") fxList.push({ pos: ev.pos, color: "#ff7238", text: "🔥 顺风火攻!", start: now, duration: 1700 });
        else if (ev.kind === "stratagem_flood") fxList.push({ pos: ev.pos, color: "#4cb8f0", text: "🌊 决水淹城!", start: now, duration: 1750 });
        else if (ev.kind === "stratagem_raid") fxList.push({ pos: ev.pos, color: "#ffd252", text: "⚡ 奇袭劫粮!", start: now, duration: 1700 });
        else if (ev.kind === "defection") fxList.push({ pos: ev.pos, color: "#76f2a2", text: "🏳️ 阵前倒戈!", start: now, duration: 1850 });
        else if (ev.kind === "battle_art") fxList.push({ pos: ev.pos, color: "#ffd866", text: ev.callout || "⚡ 名将战法!", start: now, duration: 1900 });
      }
      ensureAnimLoop();
      draw();
    },
    playTurnAnimation(prevState, nextState, events = []) {
      state = nextState;
      const fromMap = new Map();
      for (const a of prevState?.armies || []) {
        fromMap.set(a.id, armyWorldPosition(world, a));
      }
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches && nextState.armies.length) {
        armyAnim = { start: performance.now(), duration: 520, fromMap };
      }

      const now = performance.now();
      for (const ev of events) {
        if (!ev.pos) continue;
        if (ev.kind === "battle_art") {
          fxList.push({ pos: ev.pos, color: "#ffd866", text: ev.callout || "⚡ 名将战法!", start: now, duration: 1850 });
        } else if (ev.kind === "field_battle") {
          fxList.push({ pos: ev.pos, color: "#ffd166", text: `野战 -${ev.loserLoss}`, start: now, duration: 1450 });
        } else if (ev.kind === "capture") {
          fxList.push({ pos: ev.pos, color: "#76f2a2", text: "🚩 破城易帜!", start: now, duration: 1750 });
        } else if (ev.kind === "trap") {
          fxList.push({ pos: ev.pos, color: "#ff7847", text: "🔥 伏兵陷阱!", start: now, duration: 1550 });
        } else if (ev.kind === "siege_tick") {
          fxList.push({ pos: ev.pos, color: "#ff9b54", text: `城防 -${ev.wallDmg}`, start: now, duration: 1250 });
        } else if (ev.kind === "supply_cut") {
          fxList.push({ pos: ev.pos, color: "#ff5c5c", text: "⚡ 断粮危机!", start: now, duration: 1500 });
        } else if (ev.kind === "fort_fire") {
          fxList.push({ pos: ev.pos, color: "#f6c968", text: "🏹 箭楼截杀!", start: now, duration: 1350 });
        } else if (ev.kind === "fort_blocked") {
          fxList.push({ pos: ev.pos, color: "#ffb878", text: "🧱 关隘受阻!", start: now, duration: 1400 });
        } else if (ev.kind === "fort_destroyed") {
          fxList.push({ pos: ev.pos, color: "#ff6648", text: "💥 寨堡拔除!", start: now, duration: 1550 });
        } else if (ev.kind === "duel") {
          fxList.push({ pos: ev.pos, color: "#ffe074", text: "⚔️ 阵前斗将!", start: now, duration: 1800 });
        } else if (ev.kind === "vassal" || ev.kind === "doctrine" || ev.kind === "mission_done") {
          fxList.push({ pos: ev.pos, color: "#f6d27a", text: "👑 大势所趋!", start: now, duration: 1850 });
        }
      }

      staticPinsDirty = true;
      draw();
      ensureAnimLoop();
    },
    fitAll() {
      animateCamera(1, field[0].center, field[1].center, 240);
    },
    zoomBy(factor) {
      animateCamera(camera.zoom * factor, camera.x, camera.y, 170);
    },
    focusCity(cityKey, zoom = 1.95) {
      const p = cityPositions.get(cityKey);
      if (p) animateCamera(Math.max(zoom, camera.zoom), p[0], p[1], 240);
    },
    setOverlay(mode) {
      overlayMode = mode;
      staticPinsDirty = true;
      scheduleDraw(true);
    },
    setCorpsOrderMode(corpsId) {
      corpsOrderMode = corpsId || null;
      stage.dataset.corpsOrder = String(Boolean(corpsOrderMode));
    },
    destroy() {
      cancelCameraAnim();
      if (pulseFrame) cancelAnimationFrame(pulseFrame);
      if (scheduledDrawId) cancelAnimationFrame(scheduledDrawId);
    },
  };
}
