import { cityNameV2, formatCalendar, isHostileV2 } from "./constants.js";
import { advanceDekad } from "./engine.js";
import { estimateFactionEconomy } from "./court.js";
import {
  campaignRoutes, chooseRecovery, councilBalance, councilPresets, handOverCouncil, issueCouncilPlan, jiangxiaPeaceIssue, mobilizeJiangxiaReserve,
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
  let expanded = false;
  let proposedRoute;
  let comparison;
  const routesLabel = { security: "江夏立足", conquest: "拓土立制", reunite: "重整疆土", handover: "交班守成" };
  const select = (name) => { tab = name; message.textContent = ""; render(); content.scrollTop = 0; };
  const desc = (text) => node("p", text, "national-copy");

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

  function open(pane = "brief", city) {
    if (!dialog.open) dialog.showModal();
    focusCity = city;
    select(pane);
  }

  function leave(callback, ...args) {
    dialog.close();
    callback(...args);
  }

  function brief(state) {
    const data = state.council;
    const key = "jiangxia";
    const port = state.cities[key];
    const stock = state.factions[state.player];
    const balance = councilBalance(state);
    const economy = estimateFactionEconomy(state, state.player);
    const opening = state.year === 208 && state.player === "liu" && port.owner === state.player;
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
          : "已守 " + (state.turn - data.route.turn) + " 旬 · 立足要求至少 18 旬、连续三个月安定。"),
        ...(aid ? [desc(({ march: "援军在途", stationed: "援军已并入江夏", fulfilled: "聘援条款已结清", default: "吴方因欠粮终止条款", failed: "援军未到" })[aid.phase]
          + " · 待付 " + aid.remaining * 4 + " 粮")] : []),
        ...(data.route.kind === "conserve" ? [group(
          button("召回军府预备兵", "recall-reserve", () => mutate(mobilizeJiangxiaReserve, "预备兵已归城。")),
          peaceButton), desc(data.route.truce > state.turn ? "停战尚余 " + (data.route.truce - state.turn) + " 旬" : issue || "议和需 24 钱与 12 粮。")] : [])));
      }
    }
    const policy = data.policy;
    const signed = (n) => (n > 0 ? "+" : "") + n;
    content.append(card(policy ? councilPresets[policy.objective].label : "全国方略待颁",
      desc("国库 " + stock.treasury + " 钱 · 国粮 " + stock.grain + " 石"
        + (balance ? " · 本月余 " + balance.coins + " 钱 / " + balance.grain + " 粮" : "")),
      desc("月度净收 " + signed(economy.netTreasury) + " 钱 / " + signed(economy.netGrain) + " 粮，已计军饷与工程用工"),
      group(button(policy ? "调整方略" : "制定方略", "policy", () => select("policy"), "primary"),
        button("推进一旬", "advance", () => leave(api.advance)),
        button("地图定位", "locate-brief", () => leave(api.locate, opening ? key : Object.values(state.cities).find(({ owner }) => owner === state.player)?.key)))));
  }

  function policy(state) {
    limitDraft ??= { ...(state.council.policy ?? councilPresets.defend), objective: state.council.policy?.objective ?? "defend" };
    const row = group(...Object.entries(councilPresets).map(([key, preset]) => {
      const control = button(preset.label, "policy-" + key, () => {
      limitDraft = { ...preset, objective: key }; comparison = undefined; render();
      });
      control.setAttribute("aria-pressed", String(limitDraft.objective === key));
      return control;
    }));
    const values = { coins: "月度钱", grain: "月度粮", civil: "民政钱上限", retainCoins: "钱底线", retainGrain: "粮底线", recruits: "委任募兵", columns: "委任调度" };
    const inputs = Object.entries(values).map(([key, label]) => {
      const input = node("input");
      input.type = "number";
      input.min = 0;
      input.max = key === "columns" ? 20 : key === "recruits" ? 9999 : 999;
      input.value = limitDraft[key];
      input.onchange = () => { limitDraft[key] = input.valueAsNumber; comparison = undefined; };
      return labeled(label, input);
    });
    content.append(card("全国月度方略", row, desc("钱粮由战区按优先级支用，州牧与军机处共享民政份额。守土方略可以调用战备仓。"),
      ...(expanded ? [group(...inputs)] : [desc(Object.entries(values).map(([key, label]) => label + " " + limitDraft[key]).join(" · "))]),
      group(button(expanded ? "收起额度" : "修改额度", "budget-edit", () => { expanded = !expanded; render(); }),
        button("推演三旬", "budget-preview", () => {
          try {
            const settle = (initial) => {
              let next = initial;
              for (let i = 0; i < 3 && next.outcome === "ongoing"; i++) next = advanceDekad(world, next);
              const stock = next.factions[next.player];
              const limited = Object.values(next.council.month?.lines ?? {}).filter(({ constrained }) => constrained).length;
              const ownCities = Object.values(next.cities).filter(({ owner }) => owner === next.player);
              const troops = ownCities.reduce((sum, city) => sum + city.troops, 0);
              const recruits = ownCities.reduce((sum, city) => sum + (city.recruitment?.amount ?? 0), 0);
              return stock.treasury + " 钱 / " + stock.grain + " 粮 · 驻军 " + troops + " · 编练 " + recruits + " · 拨付受限 " + limited + " 项";
            };
            comparison = [settle(state), settle(issueCouncilPlan(state, limitDraft.objective, limitDraft))];
            render();
          } catch (error) { message.textContent = error.message; }
        }),
        button("颁布方略", "budget-apply", () => mutate((current) => issueCouncilPlan(current, limitDraft.objective, limitDraft),
          "全国拨款与储备线已生效。", () => { tab = "brief"; limitDraft = undefined; comparison = undefined; }), "primary"))));
    if (comparison) content.append(card("三旬对照", desc("现行 · " + comparison[0]), desc("新案 · " + comparison[1]),
      desc("按当前局势和规则对手推演。新情报、外交变动或模型决策会影响实际结果。")));
  }

  function pending(state) {
    const rows = state.council.receipts.filter(({ seen }) => !seen).slice().sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.turn - a.turn);
    const row = rows[0];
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
      desc((work.finished == null ? "待执约 " : "已完成 ") + work.progress + " 月 · 地方压力 " + work.pressure
        + " · " + (work.signed ? recoveryPolicies[work.policy].label : "等待择定接管方案")),
      ...(work.finished == null ? Object.entries(recoveryPolicies).map(([id, terms]) => group(
        desc(terms.coins + " 钱 / " + terms.grain + " 粮 · 驻军 ≥ " + terms.minimum),
        button(terms.label, "recovery-" + id, () => mutate((value) => chooseRecovery(value, key, id), "接管协议已签订。")))) : [])));
  }

  function fronts(state) {
    const ledger = state.council.month;
    const rows = orderedFronts(state);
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
    content.append(card("全国拨付", desc(ledger ? "本月实拨 " + ledger.coins + " 钱 / " + ledger.grain + " 粮，民政使用 " + ledger.civil
      + " 钱，委任征募 " + ledger.recruits + " 人、调度 " + ledger.columns + " 支。"
      : "本月尚无拨付，编组军团后可调整战区优先级。"), group(button("编组军团与州牧", "corps", () => leave(api.fronts)),
      button("详细军机处", "cabinet", () => leave(api.cabinet)))));
  }

  function journal(state) {
    const data = state.council;
    const law = data.rule;
    const candidates = Object.values(state.officers).filter(({ faction, key, capturedBy }) => faction === state.player && key !== law.ruler && !capturedBy);
    const choices = node("select");
    choices.append(new Option("请选择继任者", ""));
    for (const row of candidates) choices.append(new Option(row.name + " · 忠诚 " + row.loyalty, row.key));
    choices.value = law.heir ?? "";
    choices.onchange = () => { if (choices.value) mutate((value) => pickCouncilHeir(value, choices.value), "继任者已登记。"); };
    content.append(card("国统交班", desc("第 " + law.generation + " 代 · 连续安定 " + law.stable + " 月"),
      labeled("继任者", choices), button("移交政务", "handover", () => mutate(
        (value) => handOverCouncil(world, value), "国库、条约与委任已交接。"))));
    const available = { security: data.route?.secured != null,
      conquest: Object.values(state.cities).filter(({ owner }) => owner === state.player).length >= data.initialCities + 3
        && Object.values(data.transitions).filter((item) => item.finished !== null).length >= 2 && law.stable >= 3,
      reunite: data.crisis?.resolved != null, handover: Boolean(law.handedAt) && law.stable >= 3 };
    const endings = Object.entries(available).filter(([, ready]) => ready).map(([id]) => button(routesLabel[id], "end-" + id,
      () => mutate((value) => recordCouncilEnding(value, id), "本章已结卷。"), "primary"));
    content.append(card("战役结卷",
      ...data.victories.map(({ kind, turn }) => desc(routesLabel[kind] + " · " + formatCalendar(state.year, turn).short)),
      state.outcome === "victory" ? button("在原局继续", "continue", () => mutate(resumeCouncilCampaign, "原局继续。"))
        : endings.length ? group(...endings) : desc("守稳江夏、拓土立制、平乱复地或交班守成后可结卷。"),
      button("详细战报与疆域", "history", () => leave(api.journal))));
  }

  function render() {
    const state = api.getState();
    if (mobile) mobile.firstChild.textContent = "国策";
    const urgent = state.council.receipts.filter(({ urgent, seen }) => urgent && !seen).length;
    const field = state.year === 208 && state.player === "liu" && state.cities.jiangxia?.owner === state.player;
    callout.hidden = !field && !urgent;
    callout.textContent = urgent ? "待决 " + urgent : state.council.route ? "江夏战役" : "江夏 · 择定立足方略";
    callout.onclick = () => open(urgent ? "pending" : "brief");
    if (!dialog.open) return;
    tabs.replaceChildren(...Object.entries({ brief: "国势", policy: "方略", pending: "待决", fronts: "战区", journal: "纪事", model: "模型" })
      .map(([key, label]) => {
        const control = button(label, "tab-" + key, () => select(key), "quiet");
        control.setAttribute("aria-current", tab === key ? "page" : "false");
        return control;
      }));
    content.replaceChildren();
    if (tab === "model") {
      content.append(api.model());
      const sources = Object.entries(state.council.rivals).filter(([, aim]) => aim.through > state.turn);
      const names = { model: "模型拟令", rules: "规则拟令", fallback: "模型异常，由规则接手" };
      if (sources.length) content.append(card("本月决策来源", ...sources.map(([key, aim]) => desc((state.factions[key]?.name ?? key) + " · " + names[aim.source]))));
    }
    else ({ brief, policy, pending, fronts, journal })[tab](state);
  }

  dialog.querySelector("[data-national-close]").onclick = () => dialog.close();
  return { open, render, reset() { dialog.close(); tab = "brief"; limitDraft = undefined; proposedRoute = undefined; comparison = undefined; } };
}
