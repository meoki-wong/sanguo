import {sovereignDesk} from "./realm-ui.js";
import {dynastyDesk} from "./dynasty-desk.js";
import {endings as reignTitles} from "./succession.js";
import {dilemma,settleDilemma,assessment} from "./annals.js";
import { imperialDesk } from "./imperial-ui.js";
import { allowancePanel } from "./allowance.js";
import { installAssignments, recommendAssignments } from "./assignments.js";
import { proceedings } from "./proceedings.js";
import { chapter } from "./chapters.js";
import { cityNameV2, formatCalendar, isHostileV2 } from "./constants.js";
import { advanceDekad } from "./engine.js";
import { estimateFactionEconomy } from "./court.js";
import {
  mandates, recommendedMandates, campaignRoutes, assumeDefense, chooseRecovery, councilBalance, councilPresets, handOverCouncil, issueCouncilPlan, jiangxiaPeaceIssue, mobilizeJiangxiaReserve,
  negotiateJiangxiaPeace, orderedFronts, pickCouncilHeir, readCouncilReceipt, recordCouncilEnding, recoveryPolicies,
  resumeCouncilCampaign, setCouncilFront, startJiangxiaRoute,
} from "./national-council.js";

function node(tag, text, style) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (style) result.className = style;
  return result;
}

function group(...items) {
  const line = node("div", null, "national-row");
  line.append(...items);
  return line;
}

function card(title, ...items) {
  const box = node("section", null, "national-card");
  box.append(node("h3", title), ...items);
  return box;
}

function button(text, id, action, mode = "secondary") {
  const control = node("button", text, "v2-btn " + mode);
  control.type = "button";
  control.dataset.national = id;
  control.onclick = action;
  return control;
}

function labeled(label, input) {
  const result = node("label", null, "national-field");
  result.append(node("span", label), input);
  return result;
}

export function createCouncilDesk(world, api) {
  const dialog = document.querySelector("#national-dialog");
  const content = dialog.querySelector(".national-body");
  const message = dialog.querySelector(".national-status");
  const tabs = dialog.querySelector("nav");
  const callout = document.querySelector("#national-map-note");
  const mobile = document.querySelector("#mob-nav-cabinet small");
  let tab = "brief";
  let focusCity;
  let limitDraft;
  let permissions;
  let expanded = false;
  let proposedRoute;
  let comparison;
  const pages = proceedings(world,{ content, desc:(text)=>desc(text), group, card, button, mutate, select:(name)=>select(name), api, leave, node });
  const routesLabel = { ...reignTitles,chapter:"郡国立业", security: "江夏立足", conquest: "拓土立制", reunite: "重整疆土", handover: "交班守成" };
  const select = (name,city,section) => { if(city)focusCity=city; if(name==="dynasty"&&section)throne.reset(focusCity,section); pages.reset(); tab = name; message.textContent = ""; render(); content.scrollTop = 0; };
  const desc = (text) => node("p", text, "national-copy");

  const imperial=imperialDesk(world,{content,desc,group,card,button,mutate,select,api,leave,node,rerender:render});
  const cabinet=sovereignDesk(world,{content,desc,group,card,button,mutate,select,api,leave,node,render});
  const throne=dynastyDesk(world,{content,desc,group,card,button,mutate,select,api,leave,node,rerender:render});
  function mutate(action, status, then) {
    try {
      const next = action(api.getState());
      then?.();
      api.commit(next);
      message.textContent = status;
    } catch (error) {
      message.textContent = error.message;
    }
  }

  function open(pane = "brief", city, initial) {
    if (!dialog.open) {
      limitDraft = comparison = permissions = proposedRoute = undefined;
      expanded = false;
      dialog.showModal();
    }
    focusCity = city;
    imperial.reset(city);
    throne.reset(city,pane==="dynasty"?initial:undefined);
    cabinet.reset(city,initial);
    select(pane);
  }

  function leave(callback, ...args) {
    const nested=api.getState().council?.realm&&[api.offices,api.fronts,api.foreign,api.journal,api.cabinet].includes(callback);
    if(!nested)dialog.close();
    callback(...args);
  }

  function brief(state) {
    const data = state.council;
    const key = "jiangxia";
    const port = state.cities[key];
    const stock = state.factions[state.player];
    const balance = councilBalance(state, state.council.policy, state.turn+1);
    const economy = estimateFactionEconomy(state, state.player);
    const opening = !data.continued && state.year === 208 && state.player === "liu" && port.owner === state.player;
    if (opening) {
      const title = data.route ? campaignRoutes[data.route.kind].label : "江夏立足 · 208";
      const forces = state.armies.filter((unit) => unit.targetCity === key && unit.stance !== "retreat" && isHostileV2(state, state.player, unit.faction));
      const row = card(title, desc("守城 " + port.troops + " 兵 · 城粮 " + port.foodReserve + "% · 治安 " + port.publicOrder
        + " · " + (forces.length ? forces.length + " 支敌军在途或接战" : "暂无敌军逼近")));
      row.classList.add("national-hero");
      content.append(row);
      if (!data.route) {
        const selections = Object.entries(campaignRoutes).map(([id, route]) => {
          const choose = button(route.label, "route-" + id, () => { proposedRoute = id; render(); });
          choose.setAttribute("aria-pressed", String(id === proposedRoute));
          return choose;
        });
        content.append(card("请选择立足方略", group(...selections),
          ...(proposedRoute ? [desc(campaignRoutes[proposedRoute].text), button("确认方略", "choose-route", () => mutate(
            (current) => startJiangxiaRoute(world, current, proposedRoute), "方略已执行。", () => { proposedRoute = undefined; }), "primary")] : [])));
      } else {
        const aid = data.aid;
        const issue = data.route.kind === "conserve" ? jiangxiaPeaceIssue(state) : "";
        const peaceButton = button("遣使议和", "peace", () => mutate(negotiateJiangxiaPeace, "停战已签。"));
        peaceButton.disabled = Boolean(issue);
        content.append(card("战役进展", desc(data.route.secured !== null ? "江夏已稳，可结卷或安排后续交班。"
          : "已守 " + (state.turn - data.route.turn) + " 旬 · 连续安定 " + data.rule.stable + " 月，下方可查本章目标。"),
        ...(aid ? [desc(({ march: "援军在途", stationed: "援军已并入江夏", fulfilled: "聘援条款已结清", default: "吴方因欠粮终止条款", failed: "援军未到" })[aid.phase]
          + " · 待付 " + aid.remaining * 4 + " 粮")] : []),
        ...(["failed","default"].includes(aid?.phase) ? [button("转为自守 · 12 钱 18 粮","assume-defense",
          ()=>mutate(s=>assumeDefense(world,s),"改由本国修堤，吴方仍会记得失约。"))] : []),
        ...(data.route.kind === "conserve" ? [group(
          button("召回军府预备兵", "recall-reserve", () => mutate(mobilizeJiangxiaReserve, "预备兵已归城。")),
          peaceButton), desc(data.route.truce > state.turn ? "停战尚余 " + (data.route.truce - state.turn) + " 旬" : issue || "议和需 24 钱与 12 粮。")] : [])));
      }
    }
    const policy = data.policy;
    const signed = (n) => (n > 0 ? "+" : "") + n;
    content.append(card(policy ? councilPresets[policy.objective].label : "全国方略待颁",
      desc("国库 " + stock.treasury + " 钱 · 国粮 " + stock.grain + " 石"
        + (balance ? " · 下旬可拨 " + balance.coins + " 钱 / " + balance.grain + " 粮" : "")),
      desc("月度净收 " + signed(economy.netTreasury) + " 钱 / " + signed(economy.netGrain) + " 粮，已计军饷与工程用工"),
      desc("月末委任 · " + (Object.keys(mandates).filter(k => state.autoGovernance[k]).map(k => mandates[k]).join("、") || "尚未授权")),
      group(button(policy ? "调整方略" : "制定方略", "policy", () => select("policy"), "primary"),
        button("推进一旬", "advance", () => leave(api.advance)),
        button("推至月结", "settle-month", () => leave(api.month)),
        button("地图定位", "locate-brief", () => leave(api.locate, opening ? key : Object.values(state.cities).find(({ owner }) => owner === state.player)?.key)))));
    if (!data.continued && (!opening || data.route)) content.append(pages.goals(state));
  }

  function policy(state) {
    limitDraft ??= { ...(state.council.policy ?? councilPresets.defend), objective: state.council.policy?.objective ?? "defend" };
    permissions ??= state.council.policy || Object.values(state.autoGovernance).some(Boolean)
      ? Object.fromEntries(Object.keys(mandates).map(k => [k, Boolean(state.autoGovernance[k])]))
      : recommendedMandates(limitDraft.objective);
    permissions.autoRecruit ??= state.council.officialLevy !== false;
    const draftPlan = current => issueCouncilPlan(current, limitDraft.objective, limitDraft, permissions);
    const authority = group(...Object.entries({...mandates,autoRecruit:"官员征募"}).map(([key, name]) => {
      const toggle = button(name, "permit-" + key, () => {
        permissions[key] = !permissions[key];
        comparison = undefined;
        render();
      });
      toggle.setAttribute("aria-pressed", String(permissions[key]));
      return toggle;
    }));
    authority.classList.add("mandate-switches");
    const row = group(...Object.entries(councilPresets).map(([key, preset]) => {
      const control = button(preset.label, "policy-" + key, () => {
        limitDraft = { ...preset, objective: key }; permissions = {...recommendedMandates(key),autoRecruit:permissions.autoRecruit}; comparison = undefined; render();
      });
      control.setAttribute("aria-pressed", String(limitDraft.objective === key));
      return control;
    }));
    const allowance = allowancePanel(state,limitDraft,expanded,permissions,()=>{
      comparison = undefined;
      content.querySelector(".comparison")?.remove();
    },node);
    const advice = {
      steward: "重臣理政，州牧统筹本州。官员按防务缺口补兵，不擅自攻城。",
      defend: "优先在江夏或受威胁的城市备粮。礼聘一名在野人才需 24 钱。",
      restore: "优先投资城建。民政开支与州牧共享，工程和征兵争用同一城的劳力。",
      advance: "为战区预留更多军粮。进攻由你指定目标的军团择机执行。",
    };
    content.append(card("全国月度方略", row, desc(advice[limitDraft.objective]),
      node("strong", "中枢委任 · 颁布后生效"), authority,
      desc("官员征募适用于州牧、太守、守将和大将军。军团另行授权，共用人数上限。州牧另有地方职权。"),
      desc("每月额度是全境委任上限，按实扣款。下月重算，余额不累加。民政包含在用钱额度内。"),
      allowance,
      desc("常募一批 22 钱 16 粮 · 操练一次 18 钱 12 粮 · 礼聘一人 24 钱"),
      group(button(expanded ? "收起额度" : "修改额度", "budget-edit", () => { expanded = !expanded; render(); const grid=content.querySelector(".allowance-grid"); if (expanded) grid.scrollIntoView({block:"start"}); else content.scrollTop=0; }),
        button("推演三旬", "budget-preview", () => {
          try {
            const settle = (initial) => {
              let next = initial;
              const work = [];
              for (let i = 0; i < 3 && next.outcome === "ongoing"; i++) {
                next = advanceDekad(world, next);
                work.push(...next.lastTurnEvents.filter(e => ["cabinet-work", "council-provisions-stock"].includes(e.kind)).map(e => e.text.replace("军机自动理政 · ", "")));
                if(next.turn%3===0) work.push(...(next.council.officeReports||[]).filter(r=>!r.done).slice(0,2).map(r=>r.text));
              }
              const stock = next.factions[next.player];
              const limited = Object.values(next.council.month?.lines ?? {}).filter(({ constrained }) => constrained).length;
              const ownCities = Object.values(next.cities).filter(({ owner }) => owner === next.player);
              const troops = ownCities.reduce((sum, city) => sum + city.troops, 0);
              const recruits = ownCities.reduce((sum, city) => sum + (city.recruitment?.amount ?? 0), 0);
              return stock.treasury + " 钱 / " + stock.grain + " 粮 · 驻军 " + troops + " · 编练 " + recruits + " · 拨付受限 " + limited + " 项" + (work.length ? "。 " + [...new Set(work)].join("，") : "");
            };
            comparison = [settle(state), settle(draftPlan(state))];
            render();
          } catch (error) { message.textContent = error.message; }
        }),
        button("颁布方略", "budget-apply", () => mutate(draftPlan,
          "全国预算与委任已生效。", () => { tab = "brief"; limitDraft = permissions = comparison = undefined; content.scrollTop = 0; }), "primary"))));
    const controls = content.querySelector('[data-national="budget-apply"]').parentElement;
    controls.classList.add("budget-actions");
    content.append(controls);
    content.append(imperial.armyLaw(state));
    if (comparison) {
      const preview = card("三旬对照", desc("现行 · " + comparison[0]), desc("新案 · " + comparison[1]),
      desc("按当前局势和规则对手推演。新情报、外交变动或模型决策会影响实际结果。"));
      preview.classList.add("comparison");
      content.insertBefore(preview,controls);
      content.scrollTop = content.scrollHeight;
    }
  }

  function pending(state) {
    const rows = state.council.receipts.filter(({ seen }) => !seen).slice().sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.turn - a.turn);
    const row = rows[0];
    if (row?.kind === "civil-warning") content.append(pages.unrest(state,row.city));
    if (row) content.append(card(row.urgent ? "待决急报" : "本旬奏报", desc(row.text),
      group(button("定位地图", "locate", () => leave(api.locate, row.city)),
        button("阅知", "read", () => mutate((value) => readCouncilReceipt(value, row.id), "已阅。"))),
      ...(rows.length > 1 ? [desc("其余 " + (rows.length - 1) + " 份待阅")] : [])));
    else content.append(card("暂无新增待决", desc("已授权事务随推演执行。")));
    if (state.cities.jiangxia?.owner === state.player && state.council.route?.kind === "conserve" && !(state.council.route.truce > state.turn)) {
      const issue = jiangxiaPeaceIssue(state);
      const offer = button("发出议案", "peace", () => mutate(negotiateJiangxiaPeace, "停战条款已生效。"));
      offer.disabled = Boolean(issue);
      content.append(card("保军议和", desc(issue || "交付 24 钱与 12 粮，换取二十四旬停战。"), offer));
    }
    const works = Object.keys(state.council.transitions);
    const key = works.includes(focusCity) ? focusCity : works[0];
    if (!key) return;
    const chooser = node("select");
    for (const value of works) chooser.append(new Option(cityNameV2(world, value), value));
    chooser.value = key;
    chooser.onchange = () => { focusCity = chooser.value; render(); };
    const work = state.council.transitions[key];
    content.append(card("战后接管", labeled("城池", chooser),
      desc("压力从 24 起。接管中断每月 +11，治安低于 52 时 +19。达 52 预警，预警满六旬且压力达 92、未被围时自立。"),
      desc((work.finished == null ? "待执约 " : "已完成 ") + work.progress + " 月 · 地方压力 " + work.pressure
        + " · " + (work.signed ? recoveryPolicies[work.policy].label : "等待择定接管方案")),
      ...(work.finished == null ? Object.entries(recoveryPolicies).map(([id, terms]) => group(
        desc(terms.coins + " 钱 / " + terms.grain + " 粮 · 驻军 ≥ " + terms.minimum),
        button(terms.label, "recovery-" + id, () => mutate((value) => chooseRecovery(value, key, id), "接管协议已签订。")))) : [])));
  }

  function fronts(state) {
    const ledger = state.council.month;
    const rows = orderedFronts(state);
    const dispatch=state.council.defence;
    if(dispatch?.lines.length)content.append(card("防线军报 · "+formatCalendar(state.year,dispatch.turn).short,
      ...dispatch.lines.map(x=>desc(x.text))));
    const jobs = recommendAssignments(state);
    if (jobs.length) content.append(card("就地分任州牧与都督",
      desc("保留原有任命。州牧补官、赈济、营建、练兵、州内驰援，按征募授权补防。都督只守备，征兵与进攻须另授。"),
      ...jobs.map(job=>desc(job.region+"　"+(job.governor ? "州牧 "+job.governor.name+"　":"")
        +(job.commander ? "都督 "+job.commander.name+" · "+job.available.length+" 城":""))),
      button(state.council.policy?"按此任命":"先颁国策","assign-regions",()=>state.council.policy ?
        mutate(s=>installAssignments(world,s),"任命已生效。") : select("policy"),"primary")));
    const reports=state.council.officeReports || [];
    const lines = Object.entries(ledger?.lines || {}).filter(([,l])=>l.coins || l.grain);
    const names={royal:"丞相赏赐",campaign:"战役",reliefArmy:"统筹驰援",levies:"官员征募",regionalDrill:"州牧操练",governors:"地方营建",court:"中枢理政",relief:"地方赈济",
      recovery:"新郡接管",reserve:"城粮预储",drill:"边军操练",logistics:"粮道",field:"行军续粮",provincialAid:"州内驰援",muster:"边境补防"};
    content.append(card("州郡履职 · 最近月结",
      desc("州牧统筹辖区，优先安民与补防。国库留存和州牧留备取较高值。官员征募、操练不占民政钱。"),
      ...(reports.length ? reports.slice().sort((a,b)=>Number(b.done)-Number(a.done)).map(row=>desc((row.done?"已办　":"待办　")+row.text))
        : [desc("月结后列出执行人、各城结果和未办原因。")]),
      group(button("委任州牧与军团","post-offices",()=>leave(api.fronts)),button("修改预算与授权","edit-plan",()=>select("policy")))));
    if (lines.length) content.append(card("最近拨付明细",...lines.map(([k,l])=>desc((names[k]||rows.find(c=>c.id===k)?.name||"军团")
      +"　"+l.coins+" 钱 · "+l.grain+" 粮"))));
    for (const entry of rows) {
      const payment = ledger?.lines[entry.id];
      const priority = state.council.fronts[entry.id] ?? 2;
      content.append(card(entry.name, desc((entry.lastStatus || "待部署") + " · " + (payment ? "拨付 " + payment.coins + " 钱 / " + payment.grain + " 粮" : "本月尚未拨付")
        + (payment?.constrained ? " · 预算受限" : "")), group(...[3, 2, 1].map((level) => {
        const control = button(["", "后拨", "常额", "优先"][level], "front-" + level, () => mutate(
          (value) => setCouncilFront(value, entry.id, level), "战区拨付次序已调整。"));
        control.setAttribute("aria-pressed", String(priority === level));
        return control;
      }), button("定位", "front-map", () => leave(api.locate, entry.targetCity || entry.cities[0])))));
    }
    const offices=Object.entries(state.governors).map(([region,gov])=>{
      const record=state.council.districts?.[region],name=state.officers[gov.officer]?.name;
      if(!name)return null;
      const cap=node("select");cap.setAttribute("aria-label",region+"州牧月额");
      for(const [amount,title] of [["","随全国预算"],["0","暂停地方用钱"],["22","每月 22 钱"],["44","每月 44 钱"],["88","每月 88 钱"]])
        cap.append(new Option(title,amount));
      cap.value=gov.spendingCap??"";
      cap.onchange=()=>mutate(x=>{
        const next=structuredClone(x);
        if(cap.value==="")delete next.governors[region].spendingCap;
        else next.governors[region].spendingCap=Number(cap.value);
        return next;
      },"州牧用钱上限已更改。");
      return card(region+" · "+name,
        ...(record?.officer===gov.officer?[desc("上次月结　治安 "+record.order+"　辖 "+record.towns+" 城　办妥 "+record.handled+" 项　暂缓 "+record.delayed+" 项"),
          desc("州牧实拨 "+record.coins+" 钱 "+record.grain+" 粮，开工 "+record.projects+" 项。")]:[]),
        labeled("州牧月额",cap));
    }).filter(Boolean);
    if(offices.length)content.append(card("地方考绩与限额",desc("在全国额度内限制州牧月结用钱。中枢、军团与已签接管协议单独记账。"),...offices));
    content.append(card("全国拨付", desc(ledger ? "本月实拨 " + ledger.coins + " 钱 / " + ledger.grain + " 粮，民政使用 " + ledger.civil
      + " 钱，委任征募 " + ledger.recruits + " 人、调度 " + ledger.columns + " 支。"
      : "本月尚无拨付，编组军团后可调整战区优先级。"), group(button("编组军团与州牧", "corps", () => leave(api.fronts)),
      button("详细军机处", "cabinet", () => leave(api.cabinet)))));
  }

  function journal(state) {
    const data = state.council;
    const law = data.rule;
    const victory = data.victories.at(-1);
    const verdict=assessment(state);
    content.append(card("治世评议 · "+verdict.theme,
      desc(verdict.scores.map(([title,n])=>title+" "+n).join("　")+"　疆域净增 "+verdict.gain+" 城"),
      desc("民生取治安与生产力均值，安定根据疲惫与动荡郡县计算，守土以开局辖城为准。")));
    if(data.annal)content.append(card(data.annal.name,desc(cityNameV2(world,data.annal.city)+" · "+data.annal.choice)));
    if (data.conclusion && victory?.cities) {
      const fates = {...reignTitles,alliance:"盟书犹在，三度运粮皆如期而至。江东借出的将士，如今也守在江夏城头。",
        defense:"堤防七段连成一线。青壮卸下土筐，城下的集市又开了起来。",
        conserve:"两军暂息，户籍上多出了归乡的姓名。城头还有守备，田间已有人耕种。",
        conquest:"新郡重编户册，收回的第一笔钱粮已经入库。边界以外，诸侯正另作打算。",
        reunite:"失土复归，朝廷再度掌握了地方的税册与兵符。",
        handover:"新君接过印绶，旧臣依然奉令。"},
        end=card(chapter(state).name+" · "+formatCalendar(state.year,victory.turn).short,
          desc(fates[victory.kind] || fates[victory.route] || "有土、有民、有仓廪。朝廷渡过了立国初年的危局。"),
          desc("辖 "+victory.cities+" 城　民籍 "+victory.people.toLocaleString()+"　钱 "+victory.money+"　粮 "+victory.grain),
          desc(victory.hero ? "重臣 "+victory.hero+" · 功勋 "+victory.merit : "本章已记入国史"));
      end.classList.add("chapter-finale");
      content.append(end);
    }
    const candidates = Object.values(state.officers).filter(({ faction, key, capturedBy }) => faction === state.player && key !== law.ruler && !capturedBy && !state.officers[key].retired);
    const choices = node("select");
    choices.append(new Option("请选择继任者", ""));
    for (const row of candidates) choices.append(new Option(row.name + " · 忠诚 " + row.loyalty, row.key));
    choices.value = law.heir ?? "";
    choices.onchange = () => { if (choices.value) mutate((value) => pickCouncilHeir(value, choices.value), "继任者已登记。"); };
    if (state.outcome==="ongoing") content.append(card("国统交班", desc("第 " + law.generation + " 代 · 连续安定 " + law.stable + " 月"),
      desc("继任者须忠诚至少 60。新君亲族忠诚提高 8，功高于新君的其他臣属降低 9。"),
      labeled("继任者", choices), button("移交政务", "handover", () => mutate(
        (value) => handOverCouncil(world, value), "国库、条约与委任已交接。"))));
    routesLabel.chapter = chapter(state).name;
    const available = { chapter: Boolean(data.chapterAt && !data.route && !data.continued), security: data.route?.secured != null,
      conquest: Object.values(state.cities).filter(({ owner }) => owner === state.player).length >= data.initialCities + 3
        && Object.values(data.transitions).filter((item) => item.finished !== null).length >= 2 && law.stable >= 3,
      reunite: data.crisis?.resolved != null, handover: Boolean(law.handedAt) && law.stable >= 3 };
    const endings = Object.entries(available).filter(([, ready]) => ready).map(([id]) => button(routesLabel[id], "end-" + id,
      () => mutate((value) => recordCouncilEnding(value, id), "本章已结卷。"), "primary"));
    content.append(card("战役结卷",
      ...data.victories.map(({ kind, turn }) => desc(routesLabel[kind] + " · " + formatCalendar(state.year, turn).short)),
      state.outcome === "victory" ? button("在原局继续", "continue", () => mutate(resumeCouncilCampaign, "原局继续。"))
        : endings.length ? group(...endings) : desc("达成国势页的战役目标，或新增三城并完成两处接管、平乱复地、交班守成后可结卷。"),
      button("详细战报与疆域", "history", () => leave(api.journal))));
  }

  function render() {
    const state = api.getState();
    document.body.toggleAttribute("data-shanhe",!!state.council.realm);
    if (mobile) mobile.firstChild.textContent = "国策";
    const urgent = state.council.receipts.filter(({ urgent, seen }) => urgent && !seen).length;
    const field = state.year === 208 && state.player === "liu" && state.cities.jiangxia?.owner === state.player;
    callout.hidden = false;
    const choosingRoute = field && !state.council.route && !state.council.continued;
    callout.textContent = urgent ? "待决 " + urgent : choosingRoute ? "江夏 · 择定方略" : !state.council.policy ? "制定国策与委任" : councilPresets[state.council.policy.objective].label + " · 国策";
    if(!urgent&&!choosingRoute&&state.council.realm){
      const x=state.council.realm.project;
      callout.textContent=x?"国事 · 余 "+(x.end-state.turn)+" 旬":"本月国用";
    }
    callout.onclick=()=>{
      api.pause();
      if(urgent)open("pending");
      else if(choosingRoute)open("brief");
      else if(state.council.realm)open("realm",null,state.council.realm.project?"affairs":"budget");
      else open(state.council.policy?"brief":"policy");
    };
    if (!dialog.open) return;
    const titles={brief:"国势",memorial:"奏议",policy:"方略",pending:"待决",campaign:"战役",fronts:"战区", people:"民生",house:"群臣",rivals:"诸侯",embassies:"盟约",journal:"纪事",model:"模型"};
    tabs.replaceChildren(...Object.entries({ brief:"国势",memorial:"奏议",policy:"方略",pending:"待决",campaign:"战役",fronts:"战区", people:"民生",house:"群臣",rivals:"诸侯",embassies:"盟约",journal:"纪事",model:"模型" })
      .map(([key, label]) => {
        const control = button(label, "tab-" + key, () => select(key), "quiet");
        control.setAttribute("aria-current", tab === key ? "page" : "false");
        return control;
      }));
    if(state.council.realm&&titles[tab]){
      const menu=node("select");menu.setAttribute("aria-label","切换军政事务");
      for(const [id,label] of Object.entries(titles))menu.append(new Option(label,id));
      menu.value=tab;menu.onchange=()=>select(menu.value);tabs.replaceChildren(menu);
    }
    content.replaceChildren();
    if(tab==="realm")cabinet.decisions(state);
    else if(tab==="dynasty")throne.dynasty(state);
    else if (tab === "model") {
      content.append(api.model());
      const sources = Object.entries(state.council.rivals).filter(([, aim]) => aim.through > state.turn);
      const names = { model: "模型拟令", rules: "规则拟令", fallback: "模型异常，由规则接手" };
      if (sources.length) content.append(card("本月决策来源", ...sources.map(([key, aim]) => desc((state.factions[key]?.name ?? key) + " · " + names[aim.source]))));
    }
    else ({ brief, policy, pending, fronts, journal, ...pages, ...imperial })[tab](state,focusCity);
    if(tab==="people")content.append(imperial.economy(state));
    if(tab==="memorial"||tab==="journal"){
      const item=dilemma(world,state);
      if(item)content.append(card(state.year+" · "+item.name,desc(cityNameV2(world,item.town.key)+"来报。"+item.story),
        group(...item.choices.map((txt,i)=>button(txt,"annal-"+i,()=>mutate(s=>settleDilemma(world,s,i),"诏令已颁，见纪事。"))))));
    }
    dialog.dataset.page=tab;
    dialog.querySelector("#national-title").textContent=tab==="realm"?"御前议事":tab==="dynasty"?"中书台":state.council.realm?titles[tab]:"全国统筹";
  }

  dialog.querySelector("[data-national-close]").onclick = () => dialog.close();
  return { open, render, reset() { dialog.close(); tab = "brief"; limitDraft = undefined; proposedRoute = undefined; comparison = undefined; } };
}
