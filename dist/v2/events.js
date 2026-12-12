import { population, settleVolunteers } from "./households.js";
// 经略三国 3.0 — 历史大事件分支抉择 / 汉帝奉迎 / 传国玉玺系统

import {
  activeTreaty, cityByKey, cityNameV2, clamp, factionNameV2, hashStr, isHostileV2,
} from "./constants.js";

export const EMPEROR_EDICTS_V3 = {
  edict_truce: {
    id: "edict_truce",
    name: "奉诏敕和",
    icon: "🕊️",
    cost: 28,
    requiresTarget: true,
    summary: "挟天子圣旨强令指定诸侯与我方停战 12 旬（无视对方谈判意愿）。",
  },
  edict_crusade: {
    id: "edict_crusade",
    name: "矫诏讨逆",
    icon: "⚔️",
    cost: 32,
    requiresTarget: true,
    summary: "宣诏指斥敌方为国贼：削弱其全军民心 -10 与诸将忠义 -6，若曾有旧约亦可无损废除。",
  },
  edict_levy: {
    id: "edict_levy",
    name: "天子募义",
    icon: "🚩",
    cost: 24,
    requiresTarget: false,
    summary: "号召天下忠义义士响应勤王：汉帝所在都城与首都各募精锐 +600、士气 +10。",
  },
};

export function initialSealFaction(state, year = 199) {
  const y = Number(year) || 199;
  if (y <= 191 && state.factions?.dong) return "dong";
  if (y <= 200 && state.factions?.ce) return "ce";
  if (y <= 219 && state.factions?.wu) return "wu";
  if (state.emperorCity && state.cities?.[state.emperorCity]) {
    return state.cities[state.emperorCity].owner;
  }
  return Object.keys(state.factions || {})[0] || null;
}

function ownedCount(state, faction) {
  return Object.values(state.cities).filter((c) => c.owner === faction).length;
}

function firstHostileFaction(state) {
  const counts = {};
  for (const c of Object.values(state.cities)) {
    if (c.owner !== state.player && isHostileV2(state, state.player, c.owner)) {
      counts[c.owner] = (counts[c.owner] || 0) + 1;
    }
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

function topPlayerCity(state) {
  return Object.values(state.cities).filter((c) => c.owner === state.player).sort((a, b) => b.troops - a.troops)[0] || null;
}

export const HISTORICAL_EVENTS_V3 = [
  {
    id: "coalition_dongzhuo",
    title: "诸侯讨董 · 虎牢会盟",
    icon: "🚩",
    speakerName: "曹操",
    speakerRole: "讨董盟军先锋",
    eraMin: 189,
    eraMax: 193,
    condition: (_w, s) => Boolean(s.factions?.dong && ownedCount(s, "dong") > 0),
    text: (_w, s) => s.player === "dong"
      ? "关东十八路诸侯联军陈兵函谷，天下物议沸腾。是死守洛阳天险迎战，还是迁都关中焚洛阳以避锐气？"
      : "董卓乱政擅废立，天下诸侯共传矫诏讨贼！此刻顺应忠义号召高举义旗，必获海内响应。",
    choices: [
      {
        label: "整备义军直指强敌",
        volunteers: true, hint: "全军士气 +10，首都增兵 650，与主要强敌进入厉兵秣马态势",
        apply: (_w, s) => {
          const pc = topPlayerCity(s);
          if (pc) {
            settleVolunteers(s,pc,650);
            pc.morale = clamp(pc.morale + 10, 40, 100);
          }
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 10, 20, 100);
          return "高举大义旗帜，三军士气暴涨并募得义从 650 人！";
        },
      },
      {
        label: "深挖广积厚植粮饷",
        hint: "国库 +45 钱，军粮 +70 石，首都城防 +90",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 45;
          s.factions[s.player].grain += 70;
          const pc = topPlayerCity(s);
          if (pc) pc.wall = Math.min(pc.wallMax + 90, pc.wall + 90);
          return "先筹钱粮稳固根本，国库进账 45 钱、军粮增储 70 石。";
        },
      },
    ],
  },
  {
    id: "luoyang_burning",
    title: "火焚洛阳 · 西凉之变",
    icon: "🔥",
    speakerName: "吕布",
    speakerRole: "飞将前锋",
    eraMin: 190,
    eraMax: 195,
    condition: (_w, s) => (s.triggeredEvents || []).includes("coalition_dongzhuo") && Boolean(s.cities.luoyang),
    text: () => "关东诸侯各怀异志停滞不前，洛阳宫室烽烟骤起！是遣轻骑疾驰抢救图籍招抚流民，还是趁乱兼并邻郡扩充地盘？",
    choices: [
      {
        label: "抢救洛阳流民与汉室典籍",
        hint: "变法点 +14，全境治安 +8，全军将领忠义 +5",
        apply: (_w, s) => {
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 14;
          for (const c of Object.values(s.cities)) {
            if (c.owner === s.player) c.publicOrder = clamp((c.publicOrder ?? 78) + 8, 0, 100);
          }
          for (const o of Object.values(s.officers)) {
            if (o.faction === s.player) o.loyalty = clamp(o.loyalty + 5, 0, 100);
          }
          return "迎抚洛阳旧臣与流民，获变法点 +14、全境治安与群臣忠义齐升！";
        },
      },
      {
        label: "截获西凉辎重充实军备",
        volunteers: true, hint: "国库 +60 钱，首都换装并增补骑兵 +500",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 60;
          const pc = topPlayerCity(s);
          if (pc) {
            pc.troopType = "cavalry";
            settleVolunteers(s,pc,500);
          }
          return "奇袭夺获西凉战马辎重，进账 60 钱并扩充铁骑 500 人！";
        },
      },
    ],
  },
  {
    id: "emperor_welcome",
    title: "汉室东归 · 奉迎天子",
    icon: "👑",
    speakerName: "曹操",
    speakerRole: "司空幕府",
    eraMin: 194,
    eraMax: 215,
    condition: (_w, s) => Boolean(s.emperorCity && s.cities[s.emperorCity]?.owner !== s.player),
    text: (w, s) => `献帝车驾辗转播迁，眼下尚驻于「${cityNameV2(w, s.emperorCity)}」。荀彧进言：「奉天子以令不臣，天下大义在兹一举！」`,
    choices: [
      {
        label: "尊奉汉室礼送重贡 (-35钱)",
        hint: "若能夺取天子所在之城可名正言顺号令群雄；先行获取全军将领忠义 +5 与民心 +6",
        apply: (_w, s) => {
          if (s.factions[s.player].treasury >= 35) s.factions[s.player].treasury -= 35;
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 6, 20, 100);
          for (const o of Object.values(s.officers)) {
            if (o.faction === s.player) o.loyalty = clamp(o.loyalty + 5, 0, 100);
          }
          return "遣使朝觐汉室，海内士林归心，麾下忠义齐升！";
        },
      },
      {
        label: "厉兵秣马准备直取帝都",
        volunteers: true, hint: "最接近前线城池募兵 +500、国库充盈 +30 钱备战",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 30;
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,500);
          return "厚积甲兵直指中原枢要，前线增兵 500 人。";
        },
      },
    ],
  },
  {
    id: "guandu_wuchao",
    title: "官渡决战 · 乌巢劫粮",
    icon: "🔥",
    speakerName: "曹操",
    speakerRole: "官渡中军",
    eraMin: 198,
    eraMax: 204,
    condition: (_w, s) => Boolean(s.factions?.cao && s.factions?.yuan && ownedCount(s, "yuan") > 0 && ownedCount(s, "cao") > 0),
    text: () => "袁曹官渡对峙日久！探马报敌将淳于琼重兵囤粮于乌巢。此战系北方霸权一战而决，主公作何定夺？",
    choices: [
      {
        label: "亲率死士星夜火焚乌巢 (-20钱)",
        hint: "大创敌国军粮 -120 石、削弱敌方主力士气 -14，己方兵精粮足",
        apply: (_w, s) => {
          const enemyKey = s.player === "yuan" ? "cao" : "yuan";
          if (s.factions[s.player].treasury >= 20) s.factions[s.player].treasury -= 20;
          s.factions[enemyKey].grain = Math.max(0, s.factions[enemyKey].grain - 120);
          s.factions[enemyKey].morale = clamp(s.factions[enemyKey].morale - 14, 20, 100);
          for (const a of s.armies) {
            if (a.faction === enemyKey) {
              a.grain = 0;
              a.supplyCut = true;
              a.morale = clamp(a.morale - 16, 15, 100);
            }
          }
          return `雪夜火光冲天！${s.factions[enemyKey].name}粮草辎重灰飞烟灭，外野大军断粮哗变！`;
        },
      },
      {
        label: "稳筑高垒以待其疲",
        hint: "各城池城防 +80、前线驻军余粮恢复满值，国库 +25 钱",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 25;
          for (const c of Object.values(s.cities)) {
            if (c.owner === s.player) {
              c.wall = Math.min(c.wallMax + 60, c.wall + 80);
              c.foodReserve = 100;
            }
          }
          return "全线深沟高垒固若金汤，各城墙防与余粮齐充。";
        },
      },
    ],
  },
  {
    id: "hebei_aftermath",
    title: "平定河北 · 袁氏余波",
    icon: "⚔️",
    speakerName: "曹操",
    speakerRole: "冀州行营",
    eraMin: 200,
    eraMax: 208,
    condition: (_w, s) => (s.triggeredEvents || []).includes("guandu_wuchao") && ownedCount(s, s.player) >= 6,
    text: () => "官渡余震未消，河北士族与边郡乌桓蠢蠢欲动。郭嘉进言：「宜一鼓作气轻骑北定幽冀，还是先颁免赋安抚河北世家？」",
    choices: [
      {
        label: "安抚河北世家 · 减免田租",
        hint: "变法点 +16，国库 +55 钱，全境治安 +10",
        apply: (_w, s) => {
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 16;
          s.factions[s.player].treasury += 55;
          for (const c of Object.values(s.cities)) {
            if (c.owner === s.player) c.publicOrder = clamp((c.publicOrder ?? 78) + 10, 0, 100);
          }
          return "免租安民得河北望族归心，变法点 +16、银饷充盈！";
        },
      },
      {
        label: "轻骑突袭白狼山 · 威震塞北",
        volunteers: true, hint: "国运点 +22，前线主力增兵 +650、在野军团士气全满",
        apply: (_w, s) => {
          s.doctrinePoints = clamp((s.doctrinePoints || 0) + 22, 0, 100);
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,650);
          for (const a of s.armies || []) {
            if (a.faction === s.player) a.morale = 100;
          }
          return "铁骑千里奔袭大破边患，国运大涨 +22，三军士气鼎沸！";
        },
      },
    ],
  },
  {
    id: "three_visits",
    title: "三顾茅庐 · 隆中定策",
    icon: "📜",
    speakerName: "诸葛亮",
    speakerRole: "卧龙先生",
    eraMin: 204,
    eraMax: 212,
    condition: (_w, s) => Boolean(s.cities.xiangyang && s.cities.jiangling && (s.cities.xiangyang.owner === s.player || s.cities.xinye?.owner === s.player || s.player === "liu")),
    text: () => "水镜先生力荐襄阳南阳卧龙岗高士：「伏龙凤雏，得一可安天下！」是否倾诚礼遇，迎请辅政？",
    choices: [
      {
        label: "虔诚折节延揽俊才 (-25钱)",
        hint: "全军武将忠义 +6，我方获得军粮 +65、变法点 +15 与治政威望加成",
        apply: (_w, s) => {
          if (s.factions[s.player].treasury >= 25) s.factions[s.player].treasury -= 25;
          s.factions[s.player].grain += 65;
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 8, 20, 100);
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 15;
          for (const o of Object.values(s.officers)) {
            if (o.faction === s.player) {
              o.loyalty = clamp(o.loyalty + 6, 0, 100);
              o.merit += 15;
            }
          }
          return "名士归心献策三分天下大略，全军士气与将领忠义齐升，获变法点 +15！";
        },
      },
      {
        label: "广招乡勇先充前营",
        volunteers: true, hint: "首都立即募兵 +750 人",
        apply: (_w, s) => {
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,750);
          return "大募荆楚精锐 750 人充实战阵。";
        },
      },
    ],
  },
  {
    id: "changban_bridge",
    title: "当阳长坂 · 单骑救主",
    icon: "🐎",
    speakerName: "赵云",
    speakerRole: "常山勇将",
    eraMin: 207,
    eraMax: 213,
    condition: (_w, s) => (s.turn || 0) >= 6 && Boolean(s.cities.xiangyang && s.cities.jiangling),
    text: () => "当阳道上铁骑如潮，数十万百姓随军南渡危在旦夕！赵子龙七进七出杀透重围，张翼德横矛怒吼当阳桥，此际当如何应变？",
    choices: [
      {
        label: "携民共渡 · 仁义感天",
        hint: "国运点 +20，全境民心士气 +12，全军将领忠义 +6",
        apply: (_w, s) => {
          s.doctrinePoints = clamp((s.doctrinePoints || 0) + 20, 0, 100);
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 12, 20, 100);
          for (const o of Object.values(s.officers)) {
            if (o.faction === s.player) o.loyalty = clamp(o.loyalty + 6, 0, 100);
          }
          return "宁死不弃苍生！义声震动荆楚，国运 +20、三军死志愈坚！";
        },
      },
      {
        label: "断桥阻敌 · 轻骑突围",
        volunteers: true, hint: "首都立即整编精骑 +600、在野军团战意 +50",
        apply: (_w, s) => {
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,600);
          for (const a of s.armies || []) {
            if (a.faction === s.player) a.rage = clamp((a.rage || 0) + 50, 0, 100);
          }
          return "据水断桥慑退追兵，突围重整精锐 +600！";
        },
      },
    ],
  },
  {
    id: "red_cliffs_fire",
    title: "赤壁之战 · 借东风起",
    icon: "⛵",
    speakerName: "周瑜",
    speakerRole: "江东大都督",
    eraMin: 207,
    eraMax: 214,
    condition: (_w, s) => Boolean(s.cities.chaisang && s.cities.jiangxia),
    text: () => "大江南北舟楫如林，偏逢东南风大作！若乘此天时倾水师顺风施放连环火船，必令北军楼船惨烈受创。",
    choices: [
      {
        label: "东南顺风 · 火船焚江",
        hint: "天时转为「秋高顺风(火+24%)」，若江渡有敌军立即折损兵马 25%",
        apply: (w, s) => {
          s.weather = { key: "wind", name: "秋高顺风", icon: "💨", marchMult: 1.05, archerMult: 1.05, fireMult: 1.24, riverMult: 1.15, landRiverMult: 0.9, grainMult: 0.96, summary: "东南顺风怒号，火攻水师战力激增。" };
          let burnt = 0;
          for (const a of s.armies) {
            if (isHostileV2(s, s.player, a.faction) && a.troops > 200) {
              const dmg = Math.round(a.troops * 0.25);
              a.troops -= dmg;
              a.morale = clamp(a.morale - 18, 10, 100);
              burnt += dmg;
            }
          }
          return burnt > 0
            ? `赤壁烈焰映红大江！顺风焚毁在野敌军共 ${burnt.toLocaleString()} 人！`
            : "天时转为「秋高顺风」，大江之上火攻与水师威力飙升！";
        },
      },
      {
        label: "水寨增筑楼船备战",
        volunteers: true, hint: "首都重配「水师」且兵力 +550、国库 +30 钱",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 30;
          const pc = topPlayerCity(s);
          if (pc) {
            pc.troopType = "navy";
            settleVolunteers(s,pc,550);
          }
          return "水师整编就绪，艨艟战舰新增 550 精锐！";
        },
      },
    ],
  },
  {
    id: "jingzhou_dispute",
    title: "荆州风波 · 孙刘合离",
    icon: "📜",
    speakerName: "孙权",
    speakerRole: "江东之主",
    eraMin: 209,
    eraMax: 218,
    condition: (_w, s) => (s.triggeredEvents || []).includes("red_cliffs_fire") && Boolean(s.cities.jiangling),
    text: () => "赤壁战后天下三分初现，荆襄四郡归属却令江东与汉室暗生龃龉。鲁肃力主湘水划界共抗强敌，吕蒙则暗筹白衣渡江奇策。",
    choices: [
      {
        label: "湘水划界 · 稳固盟好",
        hint: "国库 +45 钱、军粮 +60 石，全境治安 +6",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 45;
          s.factions[s.player].grain += 60;
          for (const c of Object.values(s.cities)) {
            if (c.owner === s.player) c.publicOrder = clamp((c.publicOrder ?? 78) + 6, 0, 100);
          }
          return "暂以大局为重稳固荆江边界，赢得充裕钱粮备战中原！";
        },
      },
      {
        label: "密遣暗桩 · 谋取要冲",
        volunteers: true, hint: "变法点 +18，国运点 +15，前线重镇增兵 +450",
        apply: (_w, s) => {
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 18;
          s.doctrinePoints = clamp((s.doctrinePoints || 0) + 15, 0, 100);
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,450);
          return "暗度陈仓蓄谋江汉，获变法点 +18、兵力增厚 +450！";
        },
      },
    ],
  },
  {
    id: "hanzhong_dingjun",
    title: "定军山斩将 · 汉中称王",
    icon: "⚔️",
    speakerName: "刘备",
    speakerRole: "汉中王",
    eraMin: 216,
    eraMax: 222,
    condition: (_w, s) => Boolean(s.cities.hanzhong),
    text: () => "汉中乃益州咽喉、关中门户！定军山老将黄忠居高临下破敌中军，秦川震动。此刻当顺势进位称王以振军心，还是屯田汉中积蓄北伐粮草？",
    choices: [
      {
        label: "进位称王 · 传檄天下",
        hint: "国运点 +25，全军士气 +12，全将忠义 +7",
        apply: (_w, s) => {
          s.doctrinePoints = clamp((s.doctrinePoints || 0) + 25, 0, 100);
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 12, 20, 100);
          for (const o of Object.values(s.officers)) {
            if (o.faction === s.player) o.loyalty = clamp(o.loyalty + 7, 0, 100);
          }
          return "设坛进位威振海内！国运大增 +25、三军归心！";
        },
      },
      {
        label: "汉中广屯军粮修栈道",
        hint: "军粮 +120 石、国库 +50 钱，变法点 +12",
        apply: (_w, s) => {
          s.factions[s.player].grain += 120;
          s.factions[s.player].treasury += 50;
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 12;
          return "蜀道栈道焕然一新，大军获粮 +120 石、银 +50 钱！";
        },
      },
    ],
  },
  {
    id: "xiangfan_flood",
    title: "襄樊决战 · 水淹七军",
    icon: "🌊",
    speakerName: "关羽",
    speakerRole: "前将军",
    eraMin: 218,
    eraMax: 224,
    condition: (_w, s) => Boolean(s.cities.xiangyang),
    text: () => "秋霖连绵汉水暴涨！关云长屯兵襄樊，乘暴雨决堤水淹敌军七营，威震华夏，许都几欲迁徙！主公如何乘势运筹？",
    choices: [
      {
        label: "乘汉水暴涨 · 全线压境",
        hint: "天时转为「江河暴涨」，所有敌方在野军团折兵 20%、士气 -16",
        apply: (_w, s) => {
          s.weather = { key: "flood", name: "江河暴涨", icon: "🌊", marchMult: 0.9, archerMult: 0.92, fireMult: 0.85, riverMult: 1.25, landRiverMult: 0.82, grainMult: 1.05, summary: "汉水泛滥水师纵横，陆军强渡受挫。" };
          let hit = 0;
          for (const a of s.armies || []) {
            if (isHostileV2(s, s.player, a.faction) && a.troops > 200) {
              const dmg = Math.round(a.troops * 0.2);
              a.troops -= dmg;
              a.morale = clamp(a.morale - 16, 10, 100);
              hit += dmg;
            }
          }
          return hit > 0
            ? `汉水滔天水淹敌营！共冲溃在野敌军 ${hit.toLocaleString()} 人，威震华夏！`
            : "汉水暴涨水师大盛，敌军北线闻风胆寒！";
        },
      },
      {
        label: "慎防后翼 · 严备白衣渡江",
        volunteers: true, hint: "全境城防 +90，首都增兵 +550、国库 +40 钱",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 40;
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,550);
          for (const c of Object.values(s.cities)) {
            if (c.owner === s.player) c.wall = Math.min(c.wallMax + 60, c.wall + 90);
          }
          return "严密沿江烽火哨卡，江防固若铁桶且兵备充足！";
        },
      },
    ],
  },
  {
    id: "yiling_campaign",
    title: "夷陵烽火 · 火烧连营",
    icon: "🔥",
    speakerName: "张飞",
    speakerRole: "车骑将军",
    eraMin: 221,
    eraMax: 226,
    condition: (_w, s) => (s.turn || 0) >= 6 && Boolean(s.cities.jiangling && s.cities.yongAn),
    text: () => "三峡七百里连营林木密布，盛夏燥热难耐！若孤军深入恐遭火攻反噬，若持重以逸待劳则可一战破敌。",
    choices: [
      {
        label: "火攻破连营 · 奇袭建功",
        hint: "我方全在野军团战意 +55，强敌军粮 -80 石",
        apply: (_w, s) => {
          const fk = firstHostileFaction(s);
          if (fk && s.factions[fk]) s.factions[fk].grain = Math.max(0, s.factions[fk].grain - 80);
          for (const a of s.armies || []) {
            if (a.faction === s.player) a.rage = clamp((a.rage || 0) + 55, 0, 100);
          }
          return "巧用天时烈火破敌辎重，我军全军战意激增！";
        },
      },
      {
        label: "白帝托孤 · 休养生息",
        hint: "军粮 +90 石、国库 +60 钱、变法点 +18",
        apply: (_w, s) => {
          s.factions[s.player].grain += 90;
          s.factions[s.player].treasury += 60;
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 18;
          return "止戈息民重构内政，国力与变法积蓄迅速回升！";
        },
      },
    ],
  },
  {
    id: "nanman_pacify",
    title: "南中平定 · 七擒孟获",
    icon: "🛡️",
    speakerName: "诸葛亮",
    speakerRole: "武乡侯",
    eraMin: 224,
    eraMax: 235,
    condition: (_w, s) => (s.turn || 0) >= 6,
    text: () => "南中蛮夷反复叛乱，攻城为下、攻心为上！若以德怀柔七擒七纵，可保后方数十年无忧并得南中精锐藤甲劲弩。",
    choices: [
      {
        label: "攻心为上 · 怀柔定南中",
        hint: "全境治安 +12，国库 +65 钱，变法点 +15",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 65;
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 15;
          for (const c of Object.values(s.cities)) {
            if (c.owner === s.player) c.publicOrder = clamp((c.publicOrder ?? 78) + 12, 0, 100);
          }
          return "南中豪酋心悦诚服献贡金银战象，后方永固！";
        },
      },
      {
        label: "编练无当飞军充实前线",
        volunteers: true, hint: "首都立即添兵 +700（劲弩），全军士气 +8",
        apply: (_w, s) => {
          const pc = topPlayerCity(s);
          if (pc) {
            pc.troopType = "archer";
            settleVolunteers(s,pc,700);
          }
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 8, 20, 100);
          return "收编南中精锐劲弩 700 人直赴北伐前营！";
        },
      },
    ],
  },
  {
    id: "northern_expedition",
    title: "出师北伐 · 六出祁山",
    icon: "🚩",
    speakerName: "诸葛亮",
    speakerRole: "汉丞相",
    eraMin: 227,
    eraMax: 264,
    condition: (_w, s) => (s.turn || 0) >= 6,
    text: () => "「今南方已定，兵甲已足，当奖率三军，北定中原！」木牛流马运粮就绪，是全军大举压上决战关陇，还是以屯田持久战消耗强敌？",
    choices: [
      {
        label: "木牛流马 · 奖率三军大举进击",
        hint: "军粮 +110 石，所有在野军团粮满且士气 +15，国运点 +20",
        apply: (_w, s) => {
          s.factions[s.player].grain += 110;
          s.doctrinePoints = clamp((s.doctrinePoints || 0) + 20, 0, 100);
          for (const a of s.armies || []) {
            if (a.faction === s.player) {
              a.grain = 20;
              a.supplyCut = false;
              a.morale = clamp(a.morale + 15, 30, 100);
            }
          }
          return "木牛流马源源运粮！三军士气如虹誓复中原！";
        },
      },
      {
        label: "渭滨屯田 · 厉兵持久",
        volunteers: true, hint: "国库 +70 钱、变法点 +20、首都增兵 +550",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 70;
          s.reformPoints = s.reformPoints || {};
          s.reformPoints[s.player] = (s.reformPoints[s.player] || 0) + 20;
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,550);
          return "分兵屯田自给自足，国力根基稳如泰山！";
        },
      },
    ],
  },
  {
    id: "imperial_seal_rumor",
    title: "和氏传国玉玺 · 威震九州",
    icon: "💎",
    speakerName: "孙权",
    speakerRole: "九州秘报",
    eraMin: 189,
    eraMax: 280,
    condition: (_w, s) => s.sealFaction !== s.player && ownedCount(s, s.player) >= 8,
    text: (_w, s) => `传闻汉室「传国玉玺」流落民间消息再现，${s.sealFaction && s.factions[s.sealFaction] ? `现藏于${s.factions[s.sealFaction].name}之手` : "亟待有德者奉迎"}。是否遣死士暗夺玉玺，还是以德服众暂缓显露锋芒？`,
    choices: [
      {
        label: "重赏奇士奉迎传国玉玺 (-50钱)",
        hint: "传国玉玺归属我方（全将忠义 +8、全国民心 +10），唯恐引强敌警惕",
        apply: (_w, s) => {
          if (s.factions[s.player].treasury < 50) throw new Error("需国库 50 钱方能暗中购回/奇取传国玉玺。");
          s.factions[s.player].treasury -= 50;
          s.sealFaction = s.player;
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 10, 20, 100);
          for (const o of Object.values(s.officers)) {
            if (o.faction === s.player) o.loyalty = clamp(o.loyalty + 8, 0, 100);
          }
          return "「受命于天，既寿永昌」— 传国玉玺终归我主，举国上下士气忠义暴涨！";
        },
      },
      {
        label: "韬光养晦专务内政",
        hint: "规避强敌锋芒，国库 +40 钱、军粮 +50 石",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 40;
          s.factions[s.player].grain += 50;
          return "隐而不发厚积国力，获银 40 钱、军粮 50 石。";
        },
      },
    ],
  },
  {
    id: "drought_locusts",
    title: "关中蝗旱 · 开仓赈灾",
    icon: "🌾",
    speakerName: "诸葛亮",
    speakerRole: "大司农急奏",
    eraMin: 189,
    eraMax: 280,
    repeatableCooldown: 45,
    chancePct: 35,
    condition: (_w, s) => (s.turn || 0) >= 12,
    text: () => "岁逢久旱兼生蝗蝻，数郡流民起于野。若开官仓赈济可安万民军心；若强行督税充军恐生内患。",
    choices: [
      {
        label: "开仓放粮赈抚流民 (-45石粮)",
        volunteers: true, hint: "全国民心 +10，各城守军士气 +6，募入青壮 +300",
        apply: (_w, s) => {
          s.factions[s.player].grain = Math.max(0, s.factions[s.player].grain - 45);
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 10, 20, 100);
          const pc = topPlayerCity(s);
          if (pc) settleVolunteers(s,pc,300);
          for (const c of Object.values(s.cities)) {
            if (c.owner === s.player) c.morale = clamp(c.morale + 6, 30, 100);
          }
          return "仁政赈民化危为安，流民感德投效军伍 +300！";
        },
      },
      {
        label: "严令督缴军赋先济前线",
        hint: "国库 +55 钱，但全国民心 -6",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 55;
          s.factions[s.player].morale = clamp(s.factions[s.player].morale - 6, 20, 100);
          return "强征租赋得银 55 钱充军，唯民间微有怨声。";
        },
      },
    ],
  },
  {
    id: "merchant_convoy",
    title: "豪商献饷 · 军械特购",
    icon: "💰",
    speakerName: "周瑜",
    speakerRole: "商贸府急报",
    eraMin: 189,
    eraMax: 280,
    repeatableCooldown: 36,
    chancePct: 35,
    condition: (_w, s) => (s.turn || 0) >= 9,
    text: () => "江南与朔北豪商感慕我朝商道安宁，愿倾私财助军。正值战事吃紧，主公意下如何筹措？",
    choices: [
      {
        label: "购置霹雳冲车充前线 (-22钱)",
        volunteers: true, hint: "国库略支即刻添配高战力「攻城械」兵员 +450 与随军军粮 +50",
        apply: (_w, s) => {
          if (s.factions[s.player].treasury >= 22) s.factions[s.player].treasury -= 22;
          s.factions[s.player].grain += 50;
          const pc = topPlayerCity(s);
          if (pc) {
            pc.troopType = "siege";
            settleVolunteers(s,pc,450);
          }
          return "豪商运抵良木铁石，前线添置攻城重械 450 人份及军粮 50 石！";
        },
      },
      {
        label: "通商免关优待商队",
        hint: "国库增收 +50 钱，城内余粮小幅增加",
        apply: (_w, s) => {
          s.factions[s.player].treasury += 50;
          return "商旅络绎输税，国库进账 50 钱！";
        },
      },
    ],
  },
  {
    id: "border_truce_envoy",
    title: "邻邦秘使 · 纵横合议",
    icon: "📜",
    speakerName: "刘备",
    speakerRole: "边疆秘使",
    eraMin: 189,
    eraMax: 280,
    repeatableCooldown: 42,
    chancePct: 35,
    condition: (_w, s) => (s.turn || 0) >= 12 && Boolean(firstHostileFaction(s)),
    text: (w, s) => {
      const fk = firstHostileFaction(s);
      return `「${factionNameV2(w, s, fk)}」密使夜入幕府，称若我方愿各退一步暂罢兵戈，可暂免腹背受敌之忧。`;
    },
    choices: [
      {
        label: "厚礼安抚暂缔停战 (-20钱)",
        hint: "立刻与该主要敌手停战 12 旬，专心经营他线战局",
        apply: (w, s) => {
          const fk = firstHostileFaction(s);
          if (!fk) return "敌邦已无寸土，无需和议。";
          if (s.factions[s.player].treasury >= 20) s.factions[s.player].treasury -= 20;
          s.treaties.push({ kind: "truce", sides: [s.player, fk].sort(), expires: s.turn + 12 });
          return `与「${factionNameV2(w, s, fk)}」达成密约停战 12 旬！`;
        },
      },
      {
        label: "斩使示威传檄全军",
        hint: "国力士气 +8，前线在野大军士气 +10",
        apply: (_w, s) => {
          s.factions[s.player].morale = clamp(s.factions[s.player].morale + 8, 20, 100);
          for (const a of s.armies) {
            if (a.faction === s.player) a.morale = clamp(a.morale + 10, 20, 100);
          }
          return "严词拒和誓扫六合，三军将士倍添破敌决意！";
        },
      },
    ],
  },
];

export function maybeTriggerEvent(world, state, events = []) {
  if (!state || state.pendingEvent || state.outcome !== "ongoing") return null;
  if ((state.turn || 0) < 3) return null;
  if ((state.nextEventAllowedTurn || 0) > state.turn) return null;

  const triggered = (state.triggeredEvents ??= []);
  const cooldowns = (state.eventCooldowns ??= {});
  const curYear = state.year + Math.floor((state.turn || 0) / 36);

  for (const def of HISTORICAL_EVENTS_V3) {
    if (curYear < (def.eraMin || 180) || curYear > (def.eraMax || 290)) continue;
    if (def.repeatableCooldown) {
      if ((cooldowns[def.id] || 0) > state.turn) continue;
    } else if (triggered.includes(def.id)) {
      continue;
    }
    if (def.condition && !def.condition(world, state)) continue;
    if (def.chancePct && (hashStr(`${state.year}:${state.turn}:${def.id}`) % 100) >= def.chancePct) continue;

    if (def.repeatableCooldown) {
      cooldowns[def.id] = state.turn + def.repeatableCooldown;
    } else {
      triggered.push(def.id);
    }
    state.nextEventAllowedTurn = state.turn + 27;
    state.envoyCooldown = Math.max(state.envoyCooldown || 0, state.turn + 21);

    const bodyText = typeof def.text === "function" ? def.text(world, state) : def.text;
    state.pendingEvent = {
      id: def.id,
      title: def.title,
      icon: def.icon,
      speakerName: def.speakerName || null,
      speakerRole: def.speakerRole || null,
      turn: state.turn,
      text: bodyText,
      choices: def.choices.map((c) => ({ label: c.label, hint: state.council && c.volunteers ? c.hint.replace(/立即|即刻/g,"")+"（义勇先入民籍，须另行征募）" : c.hint })),
    };
    if (Array.isArray(events)) {
      events.push({
        turn: state.turn,
        kind: "dilemma",
        faction: state.player,
        text: `${def.icon} 朝野重大抉择：「${def.title}」，请主公定夺！`,
      });
    }
    return state.pendingEvent;
  }
  return null;
}

export function resolveEventChoice(world, state, choiceIndex = 0) {
  const next = structuredClone(state);
  const pending = next.pendingEvent;
  if (!pending) throw new Error("当前暂无待裁决的历史重大事件。");
  const def = HISTORICAL_EVENTS_V3.find((e) => e.id === pending.id);
  const choice = def?.choices?.[choiceIndex];
  if (!choice) throw new Error("无效的事件抉择项。");

  let outcomeTxt = choice.apply(world, next);
  if (next.council) {
    const arrivals=Object.values(next.cities).reduce((sum,c)=>sum+population(c)-population(state.cities[c.key]),0);
    if (arrivals>0) outcomeTxt=choice.label+"。"+arrivals+" 名义勇已入民籍，仍须征募编练。";
  }
  next.pendingEvent = null;
  const ev = {
    turn: next.turn,
    kind: "system",
    faction: next.player,
    text: `${pending.icon} 「${pending.title}」定策：${outcomeTxt}`,
  };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}

export function issueImperialEdict(world, state, edictId, targetFaction = null) {
  const edict = EMPEROR_EDICTS_V3[edictId];
  if (!edict) throw new Error("未知天子诏令。");
  const next = structuredClone(state);
  const player = next.player;
  const holdsEmperor = Boolean(next.emperorCity && next.cities[next.emperorCity]?.owner === player);
  const holdsSeal = next.sealFaction === player;
  if (!holdsEmperor && !holdsSeal) {
    throw new Error("须先奉迎汉帝驻跸或掌控「传国玉玺」方可颁布天子诏书。");
  }
  if ((next.edictCooldown || 0) > 0) {
    throw new Error(`天子诏令尚在冷却中，请候 ${next.edictCooldown} 旬后再诏天下。`);
  }
  if ((next.factions[player]?.treasury ?? 0) < edict.cost) {
    throw new Error(`颁布「${edict.name}」需国库 ${edict.cost} 钱。`);
  }

  let msg = "";
  if (edictId === "edict_truce") {
    if (!targetFaction || !next.factions[targetFaction] || targetFaction === player) {
      throw new Error("请选择有效诏令目标势力。");
    }
    next.factions[player].treasury -= edict.cost;
    next.treaties = (next.treaties || []).filter((t) => !(t.sides.includes(player) && t.sides.includes(targetFaction)));
    next.treaties.push({ kind: "truce", sides: [player, targetFaction].sort(), expires: next.turn + 12 });
    msg = `🕊️ 奉天子明诏：「${factionNameV2(world, next, targetFaction)}」不敢违诏抗命，与我方停战休兵 12 旬！`;
  } else if (edictId === "edict_crusade") {
    if (!targetFaction || !next.factions[targetFaction] || targetFaction === player) {
      throw new Error("请选择要宣布讨逆的诸侯势力。");
    }
    next.factions[player].treasury -= edict.cost;
    next.treaties = (next.treaties || []).filter((t) => !(t.sides.includes(player) && t.sides.includes(targetFaction)));
    next.factions[targetFaction].morale = clamp(next.factions[targetFaction].morale - 10, 15, 100);
    for (const o of Object.values(next.officers)) {
      if (o.faction === targetFaction && !o.capturedBy) {
        o.loyalty = clamp(o.loyalty - 6, 0, 100);
      }
    }
    msg = `⚔️ 矫诏天下讨逆！指斥「${factionNameV2(world, next, targetFaction)}」为汉贼，其国内民心 -10、全将忠义 -6！`;
  } else if (edictId === "edict_levy") {
    next.factions[player].treasury -= edict.cost;
    const emp = next.emperorCity && next.cities[next.emperorCity]?.owner === player ? next.cities[next.emperorCity] : null;
    const bestOwn = topPlayerCity(next);
    const targets = [emp, bestOwn].filter((c, i, arr) => c && arr.indexOf(c) === i);
    for (const c of targets) {
      settleVolunteers(next,c,600);
      c.morale = clamp(c.morale + 10, 30, 100);
    }
    msg = next.council ? "勤王义勇各六百人已登记入籍，仍需编练。守军士气提高。" : `🚩 天子诏募天下勤王！${targets.map((c) => cityNameV2(world, c.key)).join("、")}各增精锐 600 人、士气大振！`;
  }

  next.edictCooldown = 9;
  const ev = { turn: next.turn, kind: "diplomacy", faction: player, text: msg };
  next.events = [...(next.events || []), ev].slice(-80);
  next.lastTurnEvents = [ev];
  return next;
}
