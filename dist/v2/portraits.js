// 经略三国 7.0 — 名将水墨肖像资源映射、古风印章头像卡与势力旗徽渲染

import { factionColor } from "./constants.js";
import { officerArchetype } from "./treasures.js";

export const HERO_PORTRAIT_FILES = {
  曹操: "caocao.webp",
  刘备: "liubei.webp",
  孙权: "sunquan.webp",
  诸葛亮: "zhugeliang.webp",
  关羽: "guanyu.webp",
  吕布: "lvbu.webp",
  周瑜: "zhouyu.webp",
  赵云: "zhaoyun.webp",
  张飞: "zhangfei.webp",
};

function escAttr(s = "") {
  return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function heroPortraitUrl(name = "") {
  const file = HERO_PORTRAIT_FILES[String(name || "").trim()];
  return file ? `./assets/portraits/${file}` : null;
}

/**
 * 渲染名将水墨头像（九位名将使用原创肖像画 + 优雅印章兜底，其余百余将领使用国风朱文将印徽卡）
 */
export function renderOfficerAvatarHtml(officerOrName, factionKey = null, { size = "md", extraClass = "" } = {}) {
  const isObj = officerOrName && typeof officerOrName === "object";
  const name = isObj ? (officerOrName.name || "将") : String(officerOrName || "将");
  const fk = factionKey || (isObj ? officerOrName.faction : null) || "cao";
  const col = factionColor(fk);
  const arch = isObj ? officerArchetype(officerOrName) : null;
  const sealChar = [...name][0] || "将";
  const url = heroPortraitUrl(name);
  const archBadge = arch ? `<i class="v7-av-badge" title="${escAttr(arch.name)}">${arch.icon}</i>` : "";
  const cls = `v7-avatar v7-avatar-${size} ${url ? "has-art" : "is-seal"} ${extraClass}`.trim();

  if (url) {
    return `<span class="${cls}" style="--av-col:${col}" title="${escAttr(name)}">`
      + `<img src="${url}" alt="${escAttr(name)}" loading="lazy" decoding="async" onerror="this.hidden=true;if(this.nextElementSibling)this.nextElementSibling.hidden=false;">`
      + `<span class="v7-seal-inner" hidden><b>${escAttr(sealChar)}</b></span>`
      + `${archBadge}</span>`;
  }
  return `<span class="${cls}" style="--av-col:${col}" title="${escAttr(name)}">`
    + `<span class="v7-seal-inner"><b>${escAttr(sealChar)}</b></span>`
    + `${archBadge}</span>`;
}

/**
 * 渲染势力古风旗徽
 */
export function renderFactionCrestHtml(factionKey, factionName = "", size = "sm") {
  const col = factionColor(factionKey);
  const ch = [...String(factionName || factionKey || "汉")][0] || "汉";
  return `<span class="v7-crest v7-crest-${size}" style="--crest-col:${col}" title="${escAttr(factionName || factionKey)}"><b>${escAttr(ch)}</b></span>`;
}
