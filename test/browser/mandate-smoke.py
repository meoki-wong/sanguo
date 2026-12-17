"""Exercise a full cabinet and transfer an exported campaign to a fresh touch context."""
import json
import os
import runpy
from contextlib import nullcontext
from pathlib import Path
from tempfile import gettempdir

from playwright.sync_api import sync_playwright

suite = runpy.run_path(str(Path(__file__).with_name("national-smoke.py")))
save = suite["save"]


def new_session(browser, url, width, height):
    mobile = width < 700
    context = browser.new_context(viewport=dict(width=width, height=height), is_mobile=mobile,
                                  has_touch=mobile, accept_downloads=True, locale="zh-CN")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
    page.set_default_timeout(15000)
    page.goto(url)
    page.locator("#entry-new").wait_for()
    def press(selector):
        target = page.locator(selector)
        target.tap() if mobile else target.click()
    return context, page, errors, press


def assert_fit(page):
    assert page.evaluate("""() => {
        const html = document.documentElement;
        const modal = document.querySelector('dialog[open]');
        const r = modal?.getBoundingClientRect();
        return html.scrollWidth <= innerWidth + 1 && html.scrollHeight <= innerHeight + 1
          && (!r || r.bottom <= innerHeight + 2 && r.right <= innerWidth + 1 && r.left >= -1);
    }""")


def run_campaign(browser, url, width, height, side):
    ctx, page, errors, press = new_session(browser, url, width, height)
    nat = lambda k: press(f'[data-national="{k}"]')
    menu = "#open-menu" if width > 700 else "#mob-nav-menu"
    assert_fit(page)
    press("#entry-settings")
    press("#entry-stats")
    press("#title-back")
    press("#entry-help")
    for _ in range(5):
        press("#guide-next")
    assert_fit(page)
    year = {"cao":199,"wu":208,"shu":262}[side]
    page.select_option("#choose-era", str(year))
    page.select_option("#choose-side", side)
    # This route tests the original empty policy and manual appointment flow.
    page.select_option("#choose-mode","classic")
    press("#entry-start")
    assert len(save(page)["cities"]) == 44 and save(page)["player"] == side
    press("#national-map-note")
    nat("policy-steward")
    nat("budget-preview")
    assert save(page)["council"]["policy"] is None
    nat("budget-apply")
    nat("tab-fronts")
    nat("assign-regions")
    s = save(page)
    assert s["governors"] and s["corps"] and s["council"]["policy"]["objective"] == "steward"
    nat("tab-people")
    nat("law-relief")
    assert save(page)["factions"][side]["law"] == "relief"
    nat("tab-house")
    nat("honour")
    assert any(o.get("lastHonour") == 0 for o in save(page)["officers"].values())
    nat("tab-rivals")
    opponent = "yuan" if side == "cao" else "cao" if side == "wu" else "wei"
    nat("truce-" + opponent)
    assert any(opponent in t["sides"] for t in save(page)["treaties"])
    nat("tab-brief")
    nat("settle-month")
    # An invasion or a tactical battle interrupts fast-forward before closing the month.
    if not page.locator("#national-dialog").is_visible():
        current = save(page)
        assert current["pendingTacticalBattle"] or any(e["kind"] in ("council-invasion","council-city-lost","court-warning","council-secession") for e in current["lastTurnEvents"])
        for _ in range(3 - current["turn"]):
            page.wait_for_timeout(410)
            press("#advance-dekad")
        press("#national-map-note")
        nat("tab-people")
    page.locator(".book-lines").wait_for()
    assert_fit(page)
    assert save(page)["turn"] == 3 and len(save(page)["council"]["books"]) == 1
    nat("tab-rivals")
    assert "已执行" in page.locator(".national-body").inner_text()
    press("[data-national-close]")
    if width < 700 and browser.browser_type.name == "chromium":
        session=ctx.new_cdp_session(page)
        def pinch(kind, separation):
            points = [] if not separation else [{"x":int(width/2)+i*separation,"y":height // 2,"id":n+1} for n,i in enumerate([-1,1])]
            session.send("Input.dispatchTouchEvent", {"type":kind,"touchPoints":points})
            page.wait_for_timeout(80)
        pinch("touchStart",36)
        for gap in [48,60,78,92]:
            pinch("touchMove",gap)
        pinch("touchEnd",0)
        page.wait_for_timeout(300)
        assert page.locator(".v2-marker-layer").get_attribute("data-zoom-lod") == "near"
        assert page.locator("#v2-inspector").get_attribute("data-mode")=="command"
        press("#tool-fit")
        page.wait_for_timeout(400)
    press("#tool-zoom-in")
    page.wait_for_timeout(350)
    assert page.locator(".v2-marker-layer").get_attribute("data-zoom-lod") != "far"
    for _ in range(3):
        page.wait_for_timeout(390)
        press("#advance-dekad")
    assert save(page)["turn"] == 6
    assert_fit(page)
    page.screenshot(path=str(Path(gettempdir()) / f"sanview-reign{width}.png"))
    press(menu)
    press('[data-menu="saves"]')
    press('[data-slot-save="slot2"]')
    with page.expect_download() as download:
        press("#menu-export-save")
    raw = download.value.path().read_bytes()
    assert json.loads(raw)["turn"] == 6
    press("#back-to-title")
    press("#entry-new")
    press("#entry-start")
    assert save(page)["turn"] == 0
    press(menu)
    press("#back-to-title")
    press("#entry-restore")
    press("#entry-previous")
    press("#entry-import")
    assert save(page)["turn"] == 6 and save(page)["player"] == side
    page.reload()
    press("#entry-continue")
    assert save(page)["turn"] == 6 and save(page)["council"]["policy"]["objective"] == "steward"
    assert not errors, errors
    ctx.close()
    print(browser.browser_type.name, width, side, "guide → national mandate → appointments → law → rewards → truce → ledger → backup and reload", flush=True)
    return raw


def receive(browser, url, raw):
    ctx, page, errors, press = new_session(browser, url, 393, 852)
    press("#entry-restore")
    for content in [b"{bad save", raw]:
        page.set_input_files("#entry-file", {"name":"test.json","mimeType":"application/json","buffer":content})
        if content != raw:
            page.locator(".entry-status").filter(has_text="无法读取").wait_for()
            assert not save(page)
    press("#entry-import")
    assert save(page)["turn"] == 6 and save(page)["player"] == "cao"
    press("#advance-dekad")
    assert save(page)["turn"] == 7
    page.wait_for_timeout(420)
    ctx.set_offline(True)
    try:
        press("#advance-dekad")
        assert save(page)["turn"] == 8
    finally:
        ctx.set_offline(False)
    page.reload()
    press("#entry-continue")
    assert save(page)["turn"] == 8
    page.wait_for_load_state("networkidle")
    assert not errors, errors
    ctx.close()
    print(browser.browser_type.name, "desktop JSON → fresh touch profile → offline turn → reconnect and reload", flush=True)


def shouchun(browser, url, width, height):
    """Play a full siege from the title screen without inserting a fixture."""
    ctx, page, errors, press = new_session(browser, url, width, height)
    press("#entry-new")
    page.select_option("#choose-era", "199")
    page.select_option("#choose-side", "cao")
    page.select_option("#choose-mode","classic")
    press("#entry-start")
    for _ in range(6):
        page.wait_for_timeout(400)
        press("#advance-dekad")
        if save(page).get("pendingTacticalBattle"):
            break
    assert "寿春" in save(page)["pendingTacticalBattle"]["title"]
    dock = page.locator("#v2-pending-dock button").filter(has_text="亲临督战")
    dock.tap() if width < 700 else dock.click()
    press("#btn-tac-enter")
    page.wait_for_selector("#v7-tactical-canvas[data-art][data-formations]")
    press("[data-tac-cmd='fire_attack']")
    press("#tac-speed")
    page.wait_for_timeout(2800)
    assert_fit(page)
    page.screenshot(path=str(Path(gettempdir()) / f"sanview-battle{width}.png"))
    page.locator("#tac-confirm-return").wait_for(timeout=60000)
    press("#tac-confirm-return")
    result = save(page)["battleReports"][0]["aftermath"]
    assert {side["faction"] for side in result["sides"]} == {"cao", "ce"}
    assert sum(side["losses"] for side in result["sides"]) > 0
    assert all(0 <= side["paid"] <= side["due"] for side in result["sides"])
    page.wait_for_load_state("networkidle")
    assert not errors, errors
    ctx.close()
    print(browser.browser_type.name, width, "199 Cao → Shouchun → command → battle report", flush=True)


if __name__ == "__main__":
    address = os.getenv("SAN_VERIFY_URL")
    with (nullcontext(address) if address else suite["shared"]["isolated_game"]()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        raw = run_campaign(browser, url, 1366, 768, "cao")
        run_campaign(browser, url, 390, 844, "wu")
        receive(browser, url, raw)
        shouchun(browser, url, 1440, 900)
        browser.close()
        safari = pw.webkit.launch(headless=True, executable_path=os.getenv("SAN_WEBKIT_PATH"))
        run_campaign(safari, url, 393, 852, "shu")
        receive(safari, url, raw)
        shouchun(safari, url, 393, 852)
        suite["battlefield"](safari, url, 393, 852)
        safari.close()
