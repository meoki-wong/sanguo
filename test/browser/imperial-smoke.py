"""Start through the public scenario picker, delegate a real campaign, and verify an encrypted round trip."""
import os
import runpy
from pathlib import Path
from tempfile import gettempdir
from contextlib import nullcontext
from playwright.sync_api import sync_playwright

routes = runpy.run_path(str(Path(__file__).with_name("mandate-smoke.py")))
save = routes["save"]
fit = routes["assert_fit"]

def exercise(browser, url, width, height, cloud):
    ctx, page, errors, hit = routes["new_session"](browser,url,width,height)
    mobile = width < 700
    act = lambda k:hit('[data-national="'+k+'"]')
    shot = lambda k:page.screenshot(path=str(Path(gettempdir()) / f"san5-{k}{width}.png"))
    def check():
        fit(page)
        assert not errors,errors
        assert page.evaluate("""() => [...document.querySelectorAll('dialog[open] .national-body')].every(x=>x.scrollWidth<=x.clientWidth+2)""")
    hit("#entry-new")
    page.select_option("#choose-era","199")
    page.select_option("#choose-side","cao")
    # Reproduce the original pre-delegation campaign with its historical rules.
    page.select_option("#choose-mode","classic")
    hit("#entry-start")
    hit('[data-desk="memorial"]')
    act("govern-full")
    assert save(page)["council"]["mode"]=="full"
    check()
    shot("petitions")
    act("tab-fronts")
    cap = page.locator('select[aria-label$="州牧月额"]').first
    region = cap.get_attribute("aria-label").removesuffix("州牧月额")
    cap.select_option("22")
    assert save(page)["governors"][region]["spendingCap"] == 22
    cap.select_option("")
    assert "spendingCap" not in save(page)["governors"][region]
    check()
    act("tab-policy")
    act("service-farm")
    assert save(page)["council"]["service"]=="farm"
    act("service-regular")
    act("tab-people")
    assert page.locator(".harvest-bars span").count()==12
    act("tab-embassies")
    act("deal-pledge")
    check()
    act("tab-house")
    assert page.locator('[data-national="court-audit"]').count()==1
    hit("[data-national-close]")
    hit('.v2-city-pin[data-city="ye"]')
    hit("#city-war")
    assert page.locator('select[aria-label="目标"]').input_value()=="ye"
    act("posture-raid")
    act("posture-concert")
    check()
    shot("general")
    act("op-authorize")
    assert save(page)["council"]["operation"]["city"]=="ye"
    act("op-pause")
    act("op-pause")
    hit("[data-national-close]")
    hit("#command-back")
    for turn in range(1,36):
        page.wait_for_timeout(315)  # Observe the 300 ms double-tap guard.
        hit("#advance-dekad")
        page.wait_for_function("([key,turn]) => JSON.parse(localStorage.getItem(key)).turn >= turn && !document.querySelector('#advance-dekad').disabled", arg=[routes["suite"]["slot"],turn], timeout=5000)
        s=save(page)
        if s["turn"]!=turn:
            raise AssertionError((turn,s["turn"],errors))
        if turn==1:
            assert page.evaluate("""() => {const r=document.querySelector('#imperial-tools').getBoundingClientRect();
              return ['#v2-alert-strip','#v2-mission-strip'].every(k=>{const b=document.querySelector(k).getBoundingClientRect();return !b.width||b.bottom<=r.top||b.top>=r.bottom||b.right<=r.left||b.left>=r.right;})}""")
        if turn==13:
            shot("battlefront")
        if not s["council"].get("operation"):
            break
    assert s["cities"]["ye"]["owner"]=="cao" and s["council"]["transitions"]["ye"]["finished"]
    assert s["council"]["wars"][0]["phase"]=="功成"
    hit('[data-desk="campaign"]')
    act("tab-journal")
    act("annal-1")
    assert save(page)["council"]["annal"]["name"]=="河北军市"
    assert page.locator('[data-national="annal-0"]').count()==0
    check()
    hit("[data-national-close]")
    print(browser.browser_type.name,width,height,"full authority → map Ye → war → occupation → integration",turn,flush=True)
    if cloud:
        # An in-memory fixture intercepts all requests. No external credentials or saves.
        stored={}
        def webdav(route):
            req=route.request
            headers={"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Methods":"GET, PUT, OPTIONS",
              "Access-Control-Allow-Headers":"authorization, content-type, if-none-match, if-match","Access-Control-Expose-Headers":"ETag","ETag":'"first"'}
            if req.method=="PUT":
                stored["value"]=req.post_data_buffer
            route.fulfill(status=404 if req.method=="GET" and not stored else 200,headers=headers,body=stored.get("value",b""))
        ctx.route("https://saves.invalid/**",webdav)
        hit("#mob-nav-menu" if mobile else "#open-menu")
        hit('[data-menu="saves"]')
        hit("#cloud-save summary")
        page.locator('#cloud-save input[type="url"]').fill("https://saves.invalid/war.jl")
        page.locator('#cloud-save input').last.fill("test key for automated browser")
        hit("#cloud-save button:nth-child(1)")
        page.get_by_text("已上传加密备份",exact=False).wait_for(timeout=6000)
        # The first GET must miss on an empty remote. Keep every other resource failure.
        if "404 https://saves.invalid/war.jl" in errors:
            errors.remove("404 https://saves.invalid/war.jl")
        assert stored and b'"player":"cao"' not in stored["value"]
        hit("#cloud-save button:nth-child(2)")
        page.locator("#cloud-save button:nth-child(3)").wait_for()
        hit("#cloud-save button:nth-child(3)")
        assert not page.locator("#menu-dialog").is_visible()
        print("encrypted WebDAV fixture upload → check → restore",flush=True)
    page.reload()
    hit("#entry-continue")
    assert save(page)["council"]["wars"][0]["phase"]=="功成"
    assert save(page)["council"]["annal"]["name"]=="河北军市"
    check()
    ctx.close()

if __name__=="__main__":
    live=os.getenv("SAN_VERIFY_URL")
    with (nullcontext(live) if live else routes["suite"]["shared"]["isolated_game"]()) as url, sync_playwright() as pw:
        for engine,w,h in [(pw.chromium,1920,1080),(pw.chromium,390,844),(pw.webkit,393,852)]:
            browser=engine.launch(headless=True)
            exercise(browser,url,w,h,w==1920)
            browser.close()
