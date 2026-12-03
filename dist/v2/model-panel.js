import { eligibleCouncilRivals } from "./national-council.js";

export function createCouncilModels() {
  let configuration;

  async function post(path, body, timeout = 12500) {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || "模型请求失败。");
    return value;
  }

  function panel() {
    const form = document.createElement("form");
    form.className = "national-card";
    form.autocomplete = "off";
    const heading = document.createElement("h3");
    heading.textContent = "势力模型设置";
    form.append(heading);
    const fields = {};
    for (const [key, label, type] of [["baseUrl", "Base URL", "url"], ["apiKey", "API Key", "password"], ["model", "模型 ID", "text"]]) {
      const wrapper = document.createElement("label");
      wrapper.className = "national-field";
      const title = document.createElement("span");
      title.textContent = label;
      const input = document.createElement("input");
      input.name = key;
      input.type = type;
      input.required = key !== "apiKey";
      input.maxLength = key === "apiKey" ? 8192 : key === "model" ? 160 : 1024;
      input.value = key === "apiKey" ? "" : configuration?.[key] ?? "";
      input.autocomplete = key === "apiKey" ? "new-password" : "off";
      wrapper.append(title, input);
      form.append(wrapper);
      fields[key] = input;
    }
    const values = () => ({ baseUrl: fields.baseUrl.value.trim(), model: fields.model.value.trim(),
      apiKey: fields.apiKey.value.trim() || (configuration?.baseUrl === fields.baseUrl.value.trim() ? configuration.apiKey : "") });
    const row = document.createElement("div");
    row.className = "national-row";
    const status = document.createElement("p");
    status.className = "national-copy";
    status.setAttribute("role", "status");
    status.textContent = configuration ? "已启用。模型每三旬为各势力独立拟定方略。" : "规则 AI 已就绪。可选填自己的模型服务，密钥只在此页面会话中使用。";
    const control = (label, action) => {
      const button = document.createElement("button");
      button.className = "v2-btn secondary";
      button.type = "button";
      button.textContent = label;
      button.onclick = action;
      return button;
    };
    const test = control("测试连接", async () => {
      if (!form.reportValidity()) return;
      test.disabled = true;
      status.textContent = "正在测试模型服务…";
      try {
        await post("/api/ai/test", values());
        status.textContent = "连接成功，可以启用。";
      } catch (error) { status.textContent = error.message || "测试连接失败。"; }
      finally { test.disabled = false; }
    });
    const save = control("启用模型", () => {
      if (!form.reportValidity()) return;
      configuration = values();
      fields.apiKey.value = "";
      status.textContent = "已启用。单个势力的服务异常会独立回退。";
    });
    row.append(test, save, control("使用规则 AI", () => {
      configuration = undefined;
      fields.apiKey.value = "";
      status.textContent = "已切换规则 AI。";
    }));
    form.onsubmit = (event) => { event.preventDefault(); save.click(); };
    form.append(row, status);
    return form;
  }

  return {
    panel,
    isDue(state) {
      return Boolean(configuration && state.council && eligibleCouncilRivals({ ...state, turn: state.turn + 1 }).length);
    },
    async plan(state) {
      const due = eligibleCouncilRivals({ ...state, turn: state.turn + 1 });
      try {
        const reply = await post("/api/council", { state, modelConfig: configuration });
        if (reply.turn !== state.turn || reply.player !== state.player) throw new Error();
        return reply.orders;
      } catch {
        return Object.fromEntries(due.map((faction) => [faction, { source: "fallback" }]));
      }
    },
  };
}
