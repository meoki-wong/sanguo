"""Exercise the national campaign, migration and real battle canvas in desktop and touch browsers."""
import json
import os
import runpy
import subprocess
from pathlib import Path
from tempfile import gettempdir

from playwright.sync_api import sync_playwright

shared = runpy.run_path(str(Path(__file__).with_name("campaign-smoke.py")))
slot = "jinglue-sanguo:v2:autosave"
setup = """
import fs from 'node:fs';
import {enrichWorld} from './dist/personnel.js';
import {createGameV2,launchTacticalBattleForCity} from './dist/v2/engine.js';
import {createGame} from './dist/engine.js';
const world=enrichWorld(JSON.parse(fs.readFileSync('./dist/assets/world.json')));
"""


def make_state(body):
    raw = subprocess.check_output(["node", "--input-type=module", "-e", setup + body], cwd=shared["ROOT"], encoding="utf8")
    return raw


def playing(browser, url, width, height, fixture=None):
    mobile = width < 700
    context = browser.new_context(viewport={"width": width, "height": height}, is_mobile=mobile, has_touch=mobile, accept_downloads=True)
    bypass = os.environ.get("SAN_VERIFY_BYPASS")
    if bypass:
        for _ in range(3):
            result = context.request.get(url + "/api/ai", headers={
                "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true", "Accept": "application/json",
            }, max_redirects=0)
            if result.ok and context.cookies(url):
                break
        else:
            raise AssertionError(f"预发布鉴权失败，HTTP {result.status}")
    page = context.new_page()
    page.set_default_timeout(14000)
    if fixture:
        page.add_init_script("if(!sessionStorage.getItem('seed')){localStorage.setItem("
                             + json.dumps(slot) + "," + json.dumps(fixture) + ");sessionStorage.setItem('seed','1')}")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.locator(".v2-city-pin:not([hidden])").first.wait_for()
    tap = lambda element: element.tap() if mobile else element.click()
    return context, page, tap, errors


def save(page):
    return page.evaluate("(key) => JSON.parse(localStorage.getItem(key))", slot)


def main_route(browser, url, width, height, route="alliance"):
    context, page, tap, errors = playing(browser, url, width, height)
    desk = page.locator("#national-dialog")
    action = lambda id_: desk.locator(f'[data-national="{id_}"]')
    opener = page.locator("#open-national" if width > 780 else "#mob-nav-cabinet")
    tap(page.locator("#national-map-note"))
    tap(action("route-" + route))
    if route == "alliance":
        assert desk.get_by_text("柴桑", exact=False).count()
    tap(action("choose-route"))
    state = save(page)
    assert state["council"]["route"]["kind"] == route
    if route == "alliance":
        assert state["council"]["aid"]["phase"] == "march"
    tap(action("policy"))
    tap(action("budget-preview"))
    assert desk.get_by_text("三旬对照").is_visible()
    tap(action("budget-apply"))
    assert save(page)["council"]["policy"]["objective"] == "defend"
    shared["fit"](page, "#national-dialog")
    tap(desk.locator("[data-national-close]"))
    for turn in range(1, 43):
        if route == "conserve" and not state["council"]["route"].get("truce") and "jiangxia" not in state["sieges"]:
            tap(opener)
            tap(action("peace"))
            assert save(page)["council"]["route"]["truce"]
            tap(desk.locator("[data-national-close]"))
        page.wait_for_timeout(310)
        tap(page.locator("#advance-dekad"))
        state = save(page)
        assert state["turn"] == turn
        if route == "conserve" and state["council"]["route"].get("truce", 0) > turn:
            assert not any(army["stance"] == "attack" and army["faction"] == "cao" and army["targetCity"] == "jiangxia"
                           for army in state["armies"])
        if state["council"]["route"]["secured"]:
            break
    assert state["council"]["route"]["secured"]
    if route == "alliance":
        assert state["council"]["aid"]["phase"] == "fulfilled"
    if route == "conserve":
        assert state["council"]["route"]["truce"]
    assert len(state["cities"]) == 44
    tap(opener)
    tap(action("tab-journal"))
    tap(action("end-security"))
    assert save(page)["outcome"] == "victory"
    tap(action("continue"))
    assert save(page)["outcome"] == "ongoing"
    tap(action("tab-model"))
    assert desk.locator('[name="apiKey"]').get_attribute("type") == "password"
    assert desk.locator('[name="baseUrl"]').input_value() == ""
    page.reload()
    page.locator(".v2-city-pin:not([hidden])").first.wait_for()
    assert save(page)["council"]["victories"][0]["kind"] == "security"
    shared["fit"](page, "html")
    assert not errors, errors
    context.close()
    print(width, height, route, "江夏开局、三旬推演、路线达成、立足结卷、原局继续及存档重读", flush=True)


def recruitment(browser, url, width, height):
    fresh = make_state("console.log(JSON.stringify(createGameV2(world,208,'liu',{council:true})));")
    context, page, tap, errors = playing(browser, url, width, height, fresh)
    tap(page.locator('.v2-city-pin[data-city="jiangxia"]'))
    button = page.locator("#btn-city-recruit")
    initial = save(page)["cities"]["jiangxia"]
    assert page.locator("#btn-city-recruit-emergency").is_disabled()
    tap(button)
    pending = save(page)["cities"]["jiangxia"]
    muster = pending["recruitment"]["amount"]
    assert pending["troops"] == initial["troops"]
    assert button.is_disabled()
    assert page.get_by_text(f"编练 {muster} 人 · 余 3 旬", exact=True).is_visible()
    for _ in range(3):
        page.wait_for_timeout(310)
        tap(page.locator("#advance-dekad"))
    final = save(page)["cities"]["jiangxia"]
    assert final["troops"] == initial["troops"] + muster and "recruitment" not in final
    assert not errors, errors
    context.close()
    print(width, height, "地图募兵、三旬编练入伍、未受敌时急募关闭", flush=True)


def expedition(browser, url):
    fixture = make_state("""
      const scenario=createGameV2(world,208,'liu',{council:true});
      Object.assign(scenario.cities.jiangling,{troops:4400,training:82,morale:86,troopType:'navy'});
      Object.assign(scenario.cities.jiangxia,{troops:1000,training:47});
      console.log(JSON.stringify(scenario));
    """)
    context, page, tap, errors = playing(browser, url, 390, 844, fixture)
    tap(page.locator("#advance-dekad"))
    state = save(page)
    assert state["turn"] == 1
    assert any(a["faction"] == "cao" and a["targetCity"] == "jiangxia" for a in state["armies"])
    assert any(e["kind"] == "council-invasion" and e["city"] == "jiangxia" for e in state["council"]["receipts"])
    assert not errors, errors
    context.close()
    print("备战充足时江夏首旬收到真实来敌与军报", flush=True)


def battlefield(browser, url, width, height):
    old = make_state("""
      const state=createGameV2(world,199,'cao',{council:true});
      const from=world.cities.find(c=>state.cities[c.key].owner==='cao'&&c.links.some(k=>state.cities[k].owner!=='cao'));
      const target=from.links.find(k=>state.cities[k].owner!=='cao');
      const officer=Object.values(state.officers).find(o=>o.faction==='cao'&&!o.armyId);
      officer.armyId='audit-army';
      state.armies.push({id:'audit-army',faction:'cao',officer:officer.key,from:from.key,to:target,targetCity:target,route:[from.key,target],
        step:0,progress:1,troops:2600,maxTroops:2600,troopType:'cavalry',eliteUnit:'hubao',morale:90,grain:24,stance:'besiege',siegeStance:'storm',formation:'fengshi',rage:40});
      state.sieges[target]={city:target,attackerFaction:'cao',startedTurn:0,attackerArmyIds:['audit-army'],fireRaidUsed:false};
      console.log(JSON.stringify(launchTacticalBattleForCity(world,state,target)));
    """)
    context, page, tap, errors = playing(browser, url, width, height, old)
    tap(page.locator("#v2-pending-dock button").filter(has_text="亲临督战"))
    tap(page.locator("#btn-tac-enter"))
    page.locator("#v7-tactical-canvas[data-art][data-formations]").wait_for()
    page.screenshot(path=str(Path(gettempdir()) / f"san-national-battle-{width}.png"))
    command = page.locator('[data-tac-cmd="fire_attack"]')
    tap(command)
    command.get_by_text("秒后可用", exact=False).wait_for()
    tap(page.locator("#tac-autofinish"))
    assert page.locator(".v7-tactical-cmds").is_hidden()
    tap(page.locator("#tac-result-slot button").first)
    assert save(page)["battleReports"][0]["terrain"]
    assert not errors, errors
    context.close()
    print(width, height, "写实会战浏览器渲染、速决和战报落盘", flush=True)


def migration(browser, url):
    old = make_state("console.log(JSON.stringify({format:'jinglue-sanguo-save',version:1,game:{state:createGame(world,199,'cao',{century:true})}}));")
    context, page, tap, errors = playing(browser, url, 1440, 900)
    tap(page.locator("#open-menu"))
    page.locator("#menu-import-file").set_input_files({"name": "old-save.json", "mimeType": "application/json", "buffer": old.encode("utf-8")})
    page.wait_for_function("(key) => JSON.parse(localStorage.getItem(key)).council.legacy", arg=slot)
    assert save(page)["player"] == "cao"
    tap(page.locator("#open-menu"))
    assert page.locator("#menu-export-quarterly").is_visible()
    with page.expect_download() as transfer:
        tap(page.locator("#menu-export-quarterly"))
    assert transfer.value.path().read_bytes() == old.encode("utf-8")
    assert not errors, errors
    context.close()
    print("15.0 实际旧档导入，迁移前原样备份可下载", flush=True)


def run(address):
    edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("SAN_CHROMIUM_PATH") or (str(edge) if edge.is_file() else None), headless=True)
        for width, height in [(1440, 900), (390, 844)]:
            main_route(browser, address, width, height)
            recruitment(browser, address, width, height)
            battlefield(browser, address, width, height)
        main_route(browser, address, 1440, 900, "defense")
        main_route(browser, address, 390, 844, "conserve")
        expedition(browser, address)
        migration(browser, address)
        context, page, tap, errors = playing(browser, address, 320, 440)
        tap(page.locator("#mob-nav-cabinet"))
        shared["fit"](page, "html")
        shared["fit"](page, "#national-dialog")
        assert not errors, errors
        context.close()
        browser.close()


if __name__ == "__main__":
    if os.environ.get("SAN_VERIFY_URL"):
        run(os.environ["SAN_VERIFY_URL"])
    else:
        with shared["isolated_game"]() as local:
            run(local)
