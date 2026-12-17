"""Exercise government, heirs, actual campaign commands, and annual history on the public UI."""
from contextlib import nullcontext
from pathlib import Path
from tempfile import gettempdir
from playwright.sync_api import sync_playwright
import os, runpy, sys

suite = runpy.run_path(str(Path(__file__).with_name("mandate-smoke.py")))
save = suite["save"]
cases = [(199,"cao","balance"),(199,"yuan","hold"),(184,"yellow","peace"),(190,"jian","commerce"),
         (208,"liu","scholars"),(219,"liu","north"),(234,"shu","fields"),(234,"wu","remote")]

def play(browser,url,w,h,case):
    year,side,aim=case
    ctx,p,errors,hit=suite["new_session"](browser,url,w,h)
    act=lambda k:hit('[data-national="'+k+'"]')
    close=lambda:hit("[data-national-close]")
    def check():
        suite["assert_fit"](p)
        assert not errors,errors
        assert p.evaluate("""()=>[...document.querySelectorAll("dialog[open] .national-body")].every(el=>el.scrollWidth<=el.clientWidth+2)""")
    hit("#entry-new")
    p.select_option("#choose-era",str(year))
    p.select_option("#choose-side",side)
    hit("#entry-start")
    hit('[data-desk="dynasty"]')
    p.select_option('[aria-label="国家战略"]',aim)
    act("dyn-enact")
    s=save(p)
    assert s["council"]["dynasty"]["aim"]==aim
    check()
    if side=="cao":
        p.screenshot(path=str(Path(gettempdir())/f"san5-new-{w}.png"))
        for tab in ["money","market","local","politics","years"]:
            act("dyn-tab-"+tab)
            if tab=="local":
                p.select_option('[aria-label="地方职权"]',"civil")
                assert any(g.get("charter")=="civil" for g in save(p)["governors"].values())
            if tab=="politics":
                p.select_option('[aria-label="立储人选"]',index=1)
                act("dyn-heir")
                assert save(p)["council"]["rule"]["heir"]
                p.select_option('[aria-label="选才"]',"military")
            check()
        close()
        hit('[data-desk="campaign"]')
        p.select_option('select[aria-label="目标"]',"ye")
        act("march-scout")
        act("op-authorize")
        assert save(p)["council"]["operation"]["city"]=="ye"
        act("theatre-new")
        act("op-authorize")
        data=save(p)["council"]
        assert len(data["wings"])==1
        second=data["wings"][0]["id"]
        act("op-lead")
        assert save(p)["council"]["operation"]["id"]==second
        act("op-pause")
        assert save(p)["council"]["operation"]["paused"]
        act("op-recall")
        assert save(p)["council"]["operation"]["city"]=="ye"
        check()
    elif side=="yuan":
        act("dyn-tab-local")
        act("dyn-decoy")
        assert any(c.get("decoyUntil") for c in save(p)["cities"].values())
    close()
    for t in range(1,37):
        p.wait_for_timeout(315)  # Observe the 300 ms double-tap guard.
        hit("#advance-dekad")
        p.wait_for_function("([key,turn]) => JSON.parse(localStorage.getItem(key)).turn >= turn && !document.querySelector('#advance-dekad').disabled", arg=[suite["suite"]["slot"],t], timeout=5000)
        state=save(p)
        assert state["turn"]==t,(year,side,t,state["turn"],errors)
    p.reload()
    hit("#entry-continue")
    hit('[data-desk="dynasty"]')
    assert save(p)["council"]["dynasty"]["aim"]==aim
    act("dyn-tab-years")
    assert save(p)["council"]["dynasty"]["history"][0]["turn"]==36
    assert p.locator("canvas.dyn-map").count()==1
    if side=="cao":
        p.screenshot(path=str(Path(gettempdir())/f"san5-history-{w}.png"))
    check()
    print(browser.browser_type.name,w,year,side,aim,t,"turns and reload ok",flush=True)
    ctx.close()

if __name__=="__main__":
    live=os.getenv("SAN_VERIFY_URL")
    with (nullcontext(live) if live else suite["suite"]["shared"]["isolated_game"]()) as url,sync_playwright() as pw:
        for engine,w,h in [(pw.chromium,1440,900),(pw.chromium,390,844),(pw.webkit,393,852)]:
            if len(sys.argv)>1 and str(w)!=sys.argv[1]:continue
            b=engine.launch(headless=True)
            for case in cases:play(b,url,w,h,case)
            b.close()
