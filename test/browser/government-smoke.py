"""Run the public budget, local authority and revolt controls with low-garrison saves."""
import os
import runpy
from contextlib import nullcontext
from pathlib import Path
from tempfile import gettempdir

from playwright.sync_api import sync_playwright

suite = runpy.run_path(str(Path(__file__).with_name("national-smoke.py")))


def exercise(browser, url, width, height):
    state = suite["make_state"]("""
    const state = createGameV2(world,208,"liu",{council:true});
    state.cities.jiangxia.troops=750;
    // Isolate a peacetime levy. An undefended Jiangxia is otherwise besieged by the second dekad.
    for (const fk of ["cao","wu"]) state.treaties.push({sides:["liu",fk],kind:"truce",expires:9});
    console.log(JSON.stringify(state));
    """)
    ctx, page, hit, errors = suite["playing"](browser,url,width,height,state)
    get = lambda: suite["save"](page)
    click = lambda selector: hit(page.locator(selector))
    act = lambda name: click(f'[data-national="{name}"]')
    shot = lambda name: page.screenshot(path=str(Path(gettempdir()) / f"san5-{name}{width}.png"))
    opener = "#open-national" if width>780 else "#mob-nav-cabinet"
    click(opener)
    act("tab-policy")
    act("policy-steward")
    shot("allowance")
    act("budget-edit")
    assert page.locator("[data-limit]").count() == 7
    for field, value in [("civil",0),("coins",44),("recruits",90),("retainCoins",110)]:
        page.locator(f'[data-limit="{field}"]').fill(str(value))
    assert "12 钱" in page.locator(".allowance-summary").inner_text()
    assert "不足" in page.locator(".allowance p").inner_text()
    page.locator('[data-limit="retainCoins"]').fill("60")
    assert get()["council"]["policy"] is None
    act("permit-autoRecruit")
    act("budget-preview")
    assert get()["council"]["policy"] is None
    act("permit-autoRecruit")
    act("budget-apply")
    act("tab-fronts")
    act("assign-regions")
    assert get()["governors"]["荆襄"]["directive"]=="balanced"
    click("[data-national-close]")
    for _ in range(3):
        page.wait_for_timeout(420)
        click("#advance-dekad")
    assert get()["council"]["month"]["recruits"] == 90
    assert get()["cities"]["jiangxia"]["recruitment"]["remaining"]==3
    click(opener)
    act("tab-fronts")
    assert "征 90 人" in page.locator(".national-body").inner_text()
    shot("report")
    act("tab-rivals")
    assert "自主研判" in page.locator(".national-body").inner_text()
    assert not errors,errors
    ctx.close()
    urgent = suite["make_state"]("""
    const s=createGameV2(world,208,"liu",{council:true});
    s.cities.jiangxia.publicOrder=36;
    s.cities.jiangxia.unrest=66;
    s.cities.jiangxia.warnedUnrest=0;
    console.log(JSON.stringify(s));
    """)
    ctx, page, hit, errors = suite["playing"](browser,url,width,height,urgent)
    click('.v2-city-pin[data-city="jiangxia"]')
    hit(page.locator("#city-sections button").get_by_text("治理", exact=True))
    click("#city-unrest")
    click(".national-card summary")
    assert "满六旬" in page.locator(".national-body").inner_text()
    shot("aid")
    act("aid-jiangxia")
    s=get()
    assert s["cities"]["jiangxia"]["unrest"]==34 and "warnedUnrest" not in s["cities"]["jiangxia"]
    assert s["factions"]["liu"]["treasury"]==110 and s["factions"]["liu"]["grain"]==184
    assert page.locator('[data-national="aid-jiangxia"]').is_disabled()
    assert page.evaluate("""() => document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.national-body')].every(e=>e.scrollWidth<=e.clientWidth+1)""")
    assert not errors,errors
    ctx.close()
    print(browser.browser_type.name,width,"budget → hire → 90 in training → review → map → emergency aid",flush=True)


if __name__=="__main__":
    url=os.getenv("SAN_VERIFY_URL")
    with (nullcontext(url) if url else suite["shared"]["isolated_game"]()) as address, sync_playwright() as pw:
        for engine,w,h in [(pw.chromium,1366,768),(pw.chromium,390,844),(pw.webkit,393,852)]:
            browser=engine.launch(headless=True)
            exercise(browser,address,w,h)
            browser.close()
