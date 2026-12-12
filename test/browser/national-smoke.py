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
    tap = lambda element: element.tap() if mobile else element.click()
    page.locator("#entry-quick").wait_for()
    tap(page.locator("#entry-continue" if page.locator("#entry-continue").count() else "#entry-quick"))
    page.locator(".v2-city-pin:not([hidden])").first.wait_for()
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
    tap(page.locator("#entry-continue"))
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
    report = save(page)["battleReports"][0]
    assert report["terrain"] and len(report["aftermath"]["sides"]) == 2
    page.wait_for_timeout(400)
    tap(page.locator('[data-city="' + report["locationKey"] + '"]'))
    tap(page.locator("#city-last-battle"))
    tap(page.locator('[data-national-battle="2"]'))
    assert "抚恤" in page.locator("#battle-body").inner_text()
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


def command_checks(browser, url, width, height):
    context, page, tap, errors = playing(browser, url, width, height)
    click = lambda selector: tap(page.locator(selector))
    desk = page.locator("#national-dialog")
    control = lambda name: desk.locator(f'[data-national="{name}"]')
    mobile = width < 700
    assert page.locator("#v2-inspector").get_attribute("data-mode") == "command"
    assert page.locator(".v2-city-pin:not([hidden])").count() == 44
    if not mobile:
        assert page.locator("#inspector-body").evaluate("el => el.scrollHeight <= el.clientHeight + 1")
        click(".cmd-decision button")
    else:
        click("#national-map-note")
    tap(control("route-alliance"))
    tap(control("choose-route"))
    tap(control("policy"))
    before = save(page)
    for key, result in [("restore", "农垦田庄"), ("advance", "训练"), ("defend", "庞统")]:
        tap(control("policy-" + key))
        tap(control("budget-preview"))
        assert result in desk.locator(".comparison").inner_text()
        assert before == save(page)
    tap(control("budget-apply"))
    click("[data-national-close]")
    for _ in range(4):
        page.wait_for_timeout(340)
        click("#advance-dekad")
    page.wait_for_timeout(800)
    state = save(page)
    assert state["turn"] == 4 and state["autoGovernance"]["autoPersonnel"]
    assert any("庞统" in ev["text"] and ev["kind"] == "cabinet-work" for ev in state["events"])
    assert page.locator("#tool-zoom-in").evaluate("""el => {
        const r = el.getBoundingClientRect()
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
    }""")
    # This exact sequence used to let a distant army swallow a tap on Jiangxia.
    click('.v2-city-pin[data-city="jiangxia"]')
    assert "江夏" in page.locator("#command-subject").inner_text()
    for name, target in [("出征", "#dispatch-to"), ("人事", "#city-set-gov"), ("治理", "#btn-city-drill")]:
        tap(page.locator("#city-sections button").get_by_text(name, exact=True))
        assert page.locator(target).is_visible()
    click("#command-back")
    page.wait_for_timeout(300)
    click('.v2-city-pin[data-city="jiangxia"] .v2-city-label')
    click("#command-back")
    page.wait_for_timeout(350)
    tap(page.locator(".v2-army-pin:not([hidden])").first)
    assert page.locator("#command-subject").is_visible()
    click("#command-back")
    page.wait_for_timeout(350)
    click("#tool-zoom-in")
    page.wait_for_timeout(260)
    assert page.locator(".v2-marker-layer").get_attribute("data-zoom-lod") != "far"
    click("#tool-fit")
    menu = "#mob-nav-menu" if mobile else "#open-menu"
    click(menu)
    click('[data-menu="saves"]')
    click('[data-slot-save="slot1"]')
    assert "已更新" in page.locator("#slot-status").inner_text()
    click('[data-menu="campaign"]')
    click('[data-sc-year="199"]')
    click('[data-sc-fac="cao"]')
    click("#menu-start-game")
    assert save(page)["year"] == 199 and save(page)["player"] == "cao"
    click("#mob-nav-corps" if mobile else ".cmd-tools button:nth-child(2)")
    if not mobile:
        tap(control("corps"))
    assert page.locator("#new-corps-mission").input_value() == "defend"
    assert not page.locator("#new-corps-recruit").is_checked()
    click("#btn-create-corps")
    assert save(page)["corps"][0]["mission"] == "defend" and not save(page)["corps"][0]["allowRecruit"]
    page.locator("[data-corps-mission]").first.select_option("conquer_city")
    assert save(page)["corps"][0]["mission"] == "defend"
    click("[data-allow-recruit]")
    click("[data-save-corps]")
    corps = save(page)["corps"][0]
    assert corps["mission"] == "conquer_city" and corps["targetCity"] and corps["allowRecruit"]
    click('[data-close="court-dialog"]')
    click(menu)
    click('[data-menu="saves"]')
    click('[data-slot-load="slot1"]')
    assert save(page)["turn"] == 4 and save(page)["player"] == "liu"
    page.reload()
    tap(page.locator("#entry-continue"))
    page.locator(".v2-city-pin:not([hidden])").first.wait_for()
    assert save(page)["autoGovernance"] == state["autoGovernance"]
    shared["fit"](page, "html")
    assert not errors, errors
    context.close()
    print(width, height, "三案推演、委任回报、军旗避让、城名与城点、缩放、剧本切换和读档", flush=True)


def storage_checks(browser, url):
    raw = "{broken"
    context, page, tap, errors = playing(browser, url, 390, 844, raw)
    tap(page.locator("#save-warning"))
    with page.expect_download() as download:
        tap(page.locator("#save-recovery"))
    assert download.value.path().read_text() == raw
    tap(page.locator('[data-close="menu-dialog"]'))
    page.evaluate("() => { Storage.prototype.setItem = () => {throw new DOMException('quota', 'QuotaExceededError')} }")
    tap(page.locator("#advance-dekad"))
    assert "自动存档失败" in page.locator("#save-warning").inner_text()
    tap(page.locator("#save-warning"))
    tap(page.locator('[data-slot-save="slot1"]'))
    assert "失败" in page.locator("#slot-status").inner_text()
    assert not errors, errors
    context.close()
    print("坏档原件保留、配额不足提示", flush=True)


def run(address):
    edge = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("SAN_CHROMIUM_PATH") or (str(edge) if edge.is_file() else None), headless=True)
        for width, height in [(1440, 900), (390, 844)]:
            command_checks(browser, address, width, height)
            main_route(browser, address, width, height)
            recruitment(browser, address, width, height)
            battlefield(browser, address, width, height)
        main_route(browser, address, 1440, 900, "defense")
        main_route(browser, address, 390, 844, "conserve")
        expedition(browser, address)
        migration(browser, address)
        storage_checks(browser, address)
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
