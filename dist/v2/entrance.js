import { DIFFICULTY_MODES, factionColor, formatCalendar } from "./constants.js";
import {openRealm} from "./realm.js";
import {doctrines,regimes} from "./dynasty.js";
import { createGameV2 } from "./engine.js";
import { chapter, prologues } from "./chapters.js";
import { heroPortraitUrl } from "./portraits.js";
import { importCouncilSave, quarterlyBackupSlot } from "./save-migration.js";

const el = (tag, cls="", text) => {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  if (text !== undefined) x.textContent = text;
  return x;
};
const button = (title,id,act,cls="") => {
  const x = el("button",cls,title);
  x.type = "button";
  x.id = id;
  x.onclick = act;
  return x;
};
const describe = game => game.factions[game.player].name + "  ·  " + formatCalendar(game.year,game.turn).short
  + "  ·  " + Object.values(game.cities).filter(c=>c.owner===game.player).length + " 城";

function choice(label,id,items,value,change) {
  const box = el("label");
  const input = el("select");
  input.id = id;
  for (const [key,name] of items) input.append(new Option(name,key));
  input.value = value;
  input.onchange = () => change(input.value);
  box.append(label,input);
  return box;
}

export function mountEntrance(world,api) {
  const root = document.getElementById("entrance");
  const eras = [...world.scenarios].sort((a,b) => a.year-b.year);
  const sound = api.sound;
  let year = 208, side = "liu", difficulty = "standard";
  let live = api.saved;
  let governing="sovereign",aim="balance";
  const message = el("p","entry-status");
  message.setAttribute("role","status");
  const back = () => button("‹  返回","title-back",home,"entry-back");
  const enter = (game,what) => {
    if (game && live && !api.backup()) {
      message.textContent = "浏览器无法备份当前战局，请先继续游戏并导出存档。";
      return;
    }
    root.close();
    sound.play("turn");
    api.start(game,what);
    live = true;
  };
  function home() {
    if (!root.open) root.showModal();
    const col = el("div","entry-home");
    const word = el("div","wordmark");
    word.append(el("h1","","经略三国"),el("i","","略"));
    const nav = el("nav");
    if (live) {
      const play = button("继续征程","entry-continue",()=>enter(null,"resume"),"entry-main");
      play.append(el("small","",describe(api.current())));
      nav.append(play);
    }
    nav.append(button("接掌荆州","entry-sampler",sampler,live ? "" : "entry-main"),
      button("自选天下","entry-new",choose),
      button("江夏序章","entry-quick",()=>{
        if (live) { year=208; side="liu"; choose(); }
        else enter(createGameV2(world,208,"liu",{council:true}),"begin");
      }),button("载入战局","entry-restore",restore));
    const opts = el("div","entry-options");
    opts.append(button("游戏指南","entry-help",()=>help(0)),button("声音与设置","entry-settings",settings));
    col.append(word,el("p","entry-tag","天 下 权 衡"),nav,opts);
    root.replaceChildren(col);
  }

  function choose() {
    const era = eras.find(s=>s.year===year);
    const choices = era.factions.filter(f=>Object.values(era.ownership).includes(f.key));
    if (!choices.some(f=>f.key===side)) side = choices[0].key;
    const setup = el("div","entry-stage");
    const controls = el("div","entry-picks");
    const mode = choice("难度","choose-level",Object.values(DIFFICULTY_MODES).map(d=>[d.id,d.name]),difficulty,v=>{difficulty=v;choose()});
    controls.append(choice("剧本","choose-era",eras.map(e=>[e.year,e.year+" 年　"+e.title]),year,v=>{year=+v;side=({208:"liu",199:"cao",262:"shu",265:"wu"})[year];choose()}),
      choice("势力","choose-side",choices.map(f=>[f.key,f.name+" · "+Object.values(era.ownership).filter(k=>k===f.key).length+" 城"]),side,v=>{side=v;choose()}),mode);
    const view = el("div","entry-world");
    const map = el("canvas");
    map.width = world.view[0]*2;
    map.height = world.view[1]*2;
    const ctx = map.getContext("2d");
    ctx.scale(2,2);
    const shapes = choices.map(f=>[f.key,new Path2D(f.path)]);
    for (const [k,shape] of shapes) {
      ctx.fillStyle = k===side ? "#d59a50" : factionColor(k);
      ctx.globalAlpha = k===side ? 1 : .48;
      ctx.fill(shape);
      ctx.strokeStyle = "#122120";
      ctx.stroke(shape);
    }
    ctx.globalAlpha = 1;
    for (const c of world.cities) {
      const on = era.ownership[c.key]===side;
      ctx.fillStyle = on ? "#fff0bf" : "#aeb5aa";
      ctx.beginPath();ctx.arc(...c.position,on ? 6 : 3,0,Math.PI*2);ctx.fill();
      if (on) {ctx.strokeStyle="#5c3c21";ctx.stroke()}
    }
    map.onclick = e => {
      const rect=map.getBoundingClientRect();
      const pick=shapes.find(([,shape])=>ctx.isPointInPath(shape,(e.clientX-rect.left)*map.width/rect.width,(e.clientY-rect.top)*map.height/rect.height));
      if (pick) {side=pick[0];choose()}
    };
    view.append(map,el("small","","四十四城全图　·　点选疆域更换势力"));
    const game = createGameV2(world,year,side,{difficulty,council:true});
    const fac = game.factions[side];
    const art = heroPortraitUrl(fac.name);
    const blurb = el("article","entry-blurb");
    if (art) { const portrait = el("img"); portrait.src = art; portrait.alt=fac.name; blurb.append(portrait); }
    const goal = chapter(game);
    blurb.append(el("small","",year+"  ·  "+era.title),el("h2","",fac.name),
      el("strong","",fac.trait+"　"+game.council.initialCities+" 城"),
      el("p","",prologues[year]),el("h3","",goal.name),el("p","",goal.aim),
      el("small","",DIFFICULTY_MODES[difficulty].summary));
    const authority=el("div","sh-setup");
    authority.append(choice("执政","choose-mode",[...Object.entries(regimes),["classic","经典规则"]],governing,v=>{governing=v;choose();}),
      choice("国家战略","choose-aim",Object.entries(doctrines).map(([key,v])=>[key,v[0]]),aim,v=>{aim=v;choose();}));
    authority.lastChild.querySelector("select").disabled=governing==="classic";
    const summary=el("small","sh-start-note",governing==="classic"?"采用原旬制规则，保留旧版委任与战役。":
      ({sovereign:"百官治国，你定战和。",watch:"军府可择机开战。",personal:"暂停自动调度，由你亲自发令。",marshal:"战区与接管由你亲批。"}[governing])+doctrines[aim][4]);
    blurb.append(authority,summary);
    const footer = el("footer");
    footer.append(back(),el("small","",live ? "原战局将备份至「载入战局」" : "入局后点「朝议」看要事"),button("入主天下","entry-start",()=>enter(governing==="classic"?game:openRealm(world,game,governing,aim),"begin"),"entry-main"));
    message.textContent="";
    setup.append(controls,view,blurb,message,footer);
    root.replaceChildren(setup);
  }
  function panel(title) {
    const col = el("section","entry-leaf");
    col.append(back(),el("h2","",title));
    root.replaceChildren(col);
    return col;
  }
  function sampler(){
    const col=panel("荆襄一季");
    col.append(el("small","","199 年　·　刘表　·　君主执政"),
      el("p","","荆襄八城，北邻曹操。粮在你手上，边境能否安定，要看谁肯守约。"),
      el("p","","百官已接管日常城务。由你决定要不要运粮、任哪位辅臣、把钱花在哪一件国事上。"),
      el("p","","九旬后核对钱粮与疆土。可直接在原局继续。进度存于本机，换设备前请导出。"),
      ...(live?[el("small","","当前战局会备份到「载入战局」。")]:[]),
      button("接掌荆州","entry-sample-go",()=>{
        const game=openRealm(world,createGameV2(world,199,"biao",{council:true}),"sovereign","commerce");
        const f=game.factions.biao;
        game.council.realm.prologue={cash:f.treasury,food:f.grain,seats:game.council.initialCities};
        api.stats.hit("tour");enter(game,"begin");
      },"entry-main"),message);
  }
  function restore() {
    const col = panel("载入战局");
    message.textContent="";
    const preview = el("div");
    function prepare(raw) {
      preview.replaceChildren();
      try {
        const {state,quarterly} = importCouncilSave(world,raw);
        message.textContent = describe(state);
        preview.append(button("确认载入","entry-import",()=>{
          if (quarterly) {
            try { localStorage.setItem(quarterlyBackupSlot,raw); }
            catch { message.textContent="无法保留迁移前的原档。"; return; }
          }
          enter(state,"restore");
        },"entry-main"));
      } catch (e) {message.textContent="无法读取。请检查存档内容。";}
    }
    try {
      for(const i of [0,1]){
        const data=localStorage.getItem("jinglue-sanguo:realm:season:"+i);
        if(!data)continue;
        try{const record=JSON.parse(data);col.append(button("季度备份 · "+describe(record),"entry-season-"+i,()=>prepare(data)));}catch{}
      }
      const recent=localStorage.getItem(api.previous);
      if (recent) col.append(button("上一次切换前的战局","entry-previous",()=>prepare(recent)));
      const slots=JSON.parse(localStorage.getItem("jinglue-sanguo:v6:slots") || "{}");
      for (const [key,item] of Object.entries(slots)) if (item?.data)
        col.append(button("第 "+key.at(-1)+" 档　"+item.year+" 年 · "+item.factionName,"entry-"+key,()=>prepare(item.data)));
    } catch { message.textContent="本机档位不可用，仍可导入文件。"; }
    const file=el("input");
    file.type="file"; file.accept=".json,application/json"; file.id="entry-file";
    file.onchange=async()=>{
      const f=file.files[0];
      if (!f) return;
      preview.replaceChildren();
      if (f.size > 8000000) {message.textContent="文件过大，请选择战局原档。";return;}
      try {prepare(await f.text())} catch {message.textContent="未能读取文件。"}
    };
    col.append(el("p","","在原设备的菜单中导出战局，将 JSON 文件传至此设备，再从下方载入。"),file,message,preview);
  }

  const pages = [
    ["择主与立足","先选剧本，再点地图上的疆域。初次游玩可选江夏序章，刘备只有一城。借吴兵须按时交粮，独守要留劳力修堤，议和则须安置百姓。"],
    ["授职与预算","点地图上方「大政」，选君主与国家战略，颁行国策后丞相按月调额、补任与接管。点敌城「经略此地」可开辟四个战区。只有观政允许军府自行开战。"],
    ["旬与月","推进一旬是十天。每三旬结算，在国策的民生页核对收入和开销。军费过重可让余兵还乡，百姓流散时减赋。连续推演可随时暂停。"],
    ["读图与出兵","双指缩放或使用加减键。点城池查守备，点军旗改道，开工事或粮道图层点选通路。关键战役可亲临，也可交给将领。"],
    ["人心与结局","诸侯会记住失约，重臣久失人心可能带城独立。留意待决急报。达成章节条件后，在国策的纪事页结卷或继续。换设备前先导出战局。"]
  ];
  function help(n) {
    if(!n)api.study.mark("guide");
    const col=panel(pages[n][0]);
    col.append(el("small","",(n+1)+"  /  "+pages.length),el("p","",pages[n][1]));
    if (n) col.append(button("上一步","guide-prev",()=>help(n-1)));
    col.append(button(n===4?"选择剧本":"下一步","guide-next",n===4?choose:()=>help(n+1),"entry-main"));
  }
  function settings() {
    const col=panel("声音与设置");
    col.append(button("游戏声音　"+(sound.isMuted()?"关":"开"),"entry-sound",()=>{sound.toggle();settings()}),
      button("原声配乐　"+(sound.isBgmEnabled()?"开":"关"),"entry-music",()=>{if(sound.isMuted())sound.toggle();sound.toggleBgm();settings()}),
      el("p","","自愿记录开局、委任、序章、月结、战斗、结卷、异常次数和近 120 次各类推进耗时。仅存本机，关闭即清除。导出不含战局、模型配置或身份信息。"),
      button("本机体验记录　"+(api.stats.active()?"开":"关"),"entry-stats",()=>{api.stats.toggle();settings()}),
      el("small","",api.stats.summary()));
    if(api.stats.active())col.append(button("导出诊断摘要","entry-export-stats",api.stats.diagnostics));
    const credits=el("a","entry-credits","画作、地图与许可");
    credits.href="./credits.html";credits.target="_blank";credits.rel="noopener";
    col.append(button("试玩记录与导出","entry-study",studyPanel),credits);
  }
  function studyPanel(){
    const panelEl=panel("自愿试玩记录"),study=api.study;
    const report=study.report();
    const note=el("small","entry-status");
    note.setAttribute("role","status");
    const toggle=mode=>{
      try{study.toggle(mode);studyPanel();}catch(e){note.textContent=e.message;}
    };
    if(!report){
      panelEl.append(el("p","","仅在本机记录随机编号、体验组、输入方式、游戏时长、操作用时、跨日续玩和异常次数。序章存档会带独立的随机局号，用于区分同一局。无自动上传。"),
        el("small","","随时可以清除记录。导出文件无局号、身份、具体日期、存档和模型信息。仅在愿意提供反馈时分享。"));
      for(const [key,name] of [["new","首次接触"],["veteran","策略游戏玩家"],["device","设备测试"]]){
        panelEl.append(button("同意并开始 · "+name,"trial-"+key,()=>toggle(key)));
      }
    }else{
      panelEl.append(el("p","","记录已开启，留在此设备。累计 "+report.activeMinutes+" 分钟。"),
        el("small","",report.graduated?"已完成序章 · 距结卷 "+report.observedDays+" 天":"等待完成序章"),
        button("回主菜单","trial-home",home,"entry-main"),
        button("导出本机试玩报告","trial-download",()=>{
          const link=el("a");
          link.href=URL.createObjectURL(new Blob([JSON.stringify(study.report(),null,2)],{type:"application/json"}));
          link.download="jinglue-trial-"+report.code+".json";link.click();
          setTimeout(()=>URL.revokeObjectURL(link.href),3000);
        }),button("关闭并清除记录","trial-clear",()=>toggle(null)));
    }
    panelEl.append(note);
  }
  root.oncancel=e=>{e.preventDefault();home()};
  root.addEventListener("click",e=>{if(e.target.closest("button"))sound.play("click")});
  home();
  return { home, markLive(){live=true;} };
}
