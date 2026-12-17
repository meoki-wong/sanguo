import {pressure} from "./balance-of-power.js";
import {fieldView,compareFronts} from "./recon.js";
import {sighting,theatreScore} from "./signals.js";
import { threatsTo, targetValue } from "./general-staff.js";
import { canAid, payAid } from "./unrest.js";
import { activeTreaty, cityByKey, clamp, isHostileV2 } from "./constants.js";

const priorities={
  cao:["中原与淮北","河北"],yuan:["河北","中原与淮北"],wu:["江东","荆襄"],ce:["江东","中原与淮北"],
  liu:["荆襄","巴蜀"],biao:["荆襄"],ma:["关陇"],shu:["巴蜀","关陇"],wei:["关陇","荆襄"]
};
export function theatreBias(fk,target){
  const index=(priorities[fk]||[]).findIndex(n=>target.region?.includes(n.slice(0,2)));
  return index<0?0:index===0?680:380;
}
export const intentions = { recover: "休养补损", relieve: "驰援解围", muster: "合兵备战", balance: "联合制衡", march: "谋取边郡", trade: "通商修好" };

export function remember(state, who, other, shift, cause) {
  if (!state.council || who === other || !state.factions[who] || !state.factions[other]) return;
  const memory = (state.council.relations ??= {});
  const row = (memory[who] ??= {});
  const prior = row[other];
  row[other] = { trust: clamp((prior?.trust || 0) + shift,-100,100), cause, turn: state.turn };
}

export function trust(state, who, other) {
  return state.council?.relations?.[who]?.[other]?.trust ?? 0;
}

export function recordBorderChanges(state, before) {
  if (!state.council) return;
  for (const city of Object.values(state.cities)) {
    const prior = before.cities[city.key].owner;
    if (prior === city.owner) continue;
    city.devastation = Math.min(90, (city.devastation || 0) + 20);
    remember(state, prior, city.owner, -38, "夺取我境");
    for (const side of Object.keys(state.factions)) {
      if (side === prior || activeTreaty(state, side, city.owner)) continue;
      remember(state, side, city.owner, -6, "攻城扩张");
    }
    const injured = state.factions[prior];
    const scale = Object.values(before.cities).filter(c=>c.owner===prior).length;
    injured.fatigue = Math.min(100, (injured.fatigue || 0) + Math.ceil(22 / Math.sqrt(scale)));
    injured.regroup = city.key;
  }
}

function negotiate(state, fk, leader, strengths, events) {
  const fac = state.factions[fk];
  const partner = Object.keys(strengths).find(k => ![fk,leader,state.player].includes(k)
    && strengths[k] < strengths[leader] && !activeTreaty(state,k,fk) && isHostileV2(state,k,fk)
    && !activeTreaty(state,k,leader) && trust(state,k,fk) >= -8 && trust(state,fk,k) >= -8
    && !state.armies.some(a => [fk,k].includes(a.faction) && [k,fk].includes(state.cities[a.targetCity]?.owner)
      && a.stance === "attack"));
  if (!partner || fac.treasury < 65 || state.treaties.some(t => t.sides.includes(fk) && t.kind === "alliance" && t.expires > state.turn)) return;
  fac.treasury -= 16;
  state.factions[partner].treasury += 16;
  state.treaties.push({ sides: [fk,partner], kind: "alliance", expires: state.turn + 27 });
  state.council.coalitions??={};
  for(const side of [partner,fk])state.council.coalitions[side]={enemy:leader,until:state.turn+27};
  remember(state, partner, fk, 18, "互为声援");
  remember(state, fk, partner, 12, "共拒强邻");
  events.push({ kind: "diplomacy", faction: fk, turn: state.turn, text: fac.name + "与" + state.factions[partner].name
    + "相约通行二十七旬，共同牵制" + state.factions[leader].name + "。" });
}

export function reviewStrategies(world, state, events) {
  if (!state.council) return;
  const towns = Object.values(state.cities);
  const strength = {};
  for (const c of towns) strength[c.owner] = (strength[c.owner] || 0) + 1;
  const leader = Object.keys(strength).sort((a,b) => strength[b] - strength[a])[0];
  const plans = (state.council.plans ??= {});
  for (const [fk, size] of Object.entries(strength)) {
    if (fk === state.player) continue;
    const fac = state.factions[fk];
    const last = plans[fk];
    const aim = state.council.rivals[fk];
    const here = towns.filter(c => c.owner === fk);
    const danger = threatsTo(state,here)[0];
    const siege = danger?.city;
    const trouble = here.filter(c=>c.unrest>=30 || c.publicOrder<50)
      .sort((a,b)=>(b.unrest||0)-(a.unrest||0)||a.publicOrder-b.publicOrder)[0];
    const short = state.armies.some(a => a.faction === fk && a.supplyCut && a.troops > 0);
    const tired = (fac.fatigue || 0) >= 48 || (fac.regroup && fac.fatigue > 8);
    if (!tired) delete fac.regroup;
    const recover = tired || short || Boolean(trouble) || fac.grain < 40 || fac.treasury < 12 || aim?.choice === "reserve";
    const enemy = fk !== leader && isHostileV2(state,fk,leader)
      && (strength[leader] >= Math.max(size * 1.6,15) || trust(state,fk,leader) <= -24);
    const retain = last && state.turn < last.since + 12;
    const objective=state.council.coalitions?.[fk];
    const view=fieldView(state,fk);
    const opportunities = [];
    for (const base of here) {
      for (const key of cityByKey(world, base.key).links) {
        const target = view.cities[key];
        if (!target || !isHostileV2(state,fk,target.owner)) continue;
        const seen=sighting(state,fk,target);
        const score = pressure(world,view,fk,target)+theatreBias(fk,target)+theatreScore(world,view,fk,target)+targetValue(world,view,base,target) + base.troops - seen.number - target.wall * .6 - trust(state,fk,target.owner) * 20
          + (objective?.until>=state.turn&&objective.enemy===target.owner?3800:0)
          + (state.council.realm?.nations[target.owner]?.regent?520:0)
          + (strength[target.owner]===1?1300:0) + (state.council.realm?0:Math.min(900,(state.factions[target.owner]?.fatigue||0)*15))
          + (enemy && target.owner === leader ? 1300 : 0) + (retain && last.target === key ? 1800 : 0)
          + (aim?.focus === target.owner ? 1100 : 0) + (base.commander ? 280 : 0);
        opportunities.push({ base, target, score });
      }
    }
    const best = state.council.realm?compareFronts(world,view,fk,opportunities):opportunities.sort((a,b) => b.score - a.score)[0];
    const needsMen = best && (best.hold||best.base.troops < 1.6 * sighting(state,fk,best.target).number + 650);
    const kind = siege ? "relieve" : recover ? "recover" : !best ? "trade" : enemy && best.target.owner === leader
      ? "balance" : needsMen ? "muster" : "march";
    const reason = siege ? (danger.siege ? "辖城被围" : "敌军逼近，预计缺 "+danger.shortage+" 人") : short ? "粮道被截" : tired ? (fac.regroup ? "失地整军" : "久战民疲")
      : trouble ? "安民止乱" : recover ? "优先补仓" : !best ? "边境已有和约" : kind === "balance" ? "强邻扩张"
        : trust(state,fk,best.target.owner) < -15 ? "报复旧怨" : needsMen ? "前军尚弱" : "边郡可取";
    const target = siege?.key || trouble?.key || best?.target.key || null;
    const same = last?.kind === kind && last.target === target;
    plans[fk] = { kind, reason, target, ...(best?.hold||view.council.realm?.nations[fk]?.regent&&fac.grain<160?{standDown:true}:{}), base: best?.base.key || null, since: same ? last.since : state.turn,
      before: same ? last.before : last?.kind || null, enemy: danger?.enemy ?? best?.target.owner ?? null };
    fac.law = recover || here.some(c => c.publicOrder < 55) ? "relief" : fac.grain < 75 ? "transport" : "ordinary";
    if (!state.turn || state.turn % 3) continue;
    if (trouble && !canAid(state,trouble)) payAid(state,trouble);
    if (!state.council.realm && enemy && !siege && (aim?.choice === "bargain" || strength[leader] >= size * 2)) negotiate(state, fk, leader, strength, events);
    // A campaign can prepare an independent second approach. Both cities need
    // their own command, upkeep and training. The expedition check still decides.
    if (!recover && !siege && best) {
      const partner = opportunities.filter(o=>o.target.key===best.target.key && o.base.key!==best.base.key)
        .sort((a,b)=>b.score-a.score)[0];
      if (partner && needsMen) plans[fk].support = partner.base.key;
    }
  }
}

// No free reinforcements. A concentration uses the same march and relief orders as a siege.
export function musterTarget(state, fk, reorganising=false) {
  const plan = state.council?.plans?.[fk];
  if (!plan || !["balance","muster","march"].includes(plan.kind)&&!(reorganising&&plan.kind==="recover")) return null;
  const base = state.cities[plan.base];
  if (!base || base.owner !== fk || base.troops >= Math.min(6500,Math.max(2900,(state.cities[plan.target]?sighting(state,fk,state.cities[plan.target]).number:0)*1.9+750)) || state.sieges[plan.base]) return null;
  return base;
}
