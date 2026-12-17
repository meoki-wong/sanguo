"""National decisions, escrow, government, succession and same-tape battle playback."""
import os, sys, runpy, tempfile, json
from contextlib import nullcontext
from pathlib import Path
from playwright.sync_api import sync_playwright

q=runpy.run_path(str(Path(__file__).with_name("mandate-smoke.py")))
slot=q["suite"]["slot"]
save=q["save"]
def shot(page,name,w):
    page.screenshot(path=str(Path(tempfile.gettempdir())/f"san-shanhe-{name}-{w}.png"))
def verify(p):
    q["assert_fit"](p)
    assert p.evaluate("""() => [...document.querySelectorAll("dialog[open] .sh-scroll")].every(e=>e.clientHeight>60 && e.scrollWidth<=e.clientWidth+1)""")
def turn(p,t,hit):
    p.wait_for_timeout(315)
    hit("#advance-dekad")
    p.wait_for_function("([key,t])=>JSON.parse(localStorage.getItem(key)).turn===t",arg=[slot,t],timeout=5000)
def play(b,url,w,h):
    ctx,p,errors,hit=q["new_session"](b,url,w,h)
    def act(a):hit('[data-national="sh-'+a+'"]')
    try:
        hit("#entry-new")
        p.select_option("#choose-era","199")
        p.select_option("#choose-side","biao")
        p.select_option("#choose-aim","commerce")
        hit("#entry-start")
        initial=save(p)
        hit("[data-desk=realm]")
        act("less")
        assert "24 石" in p.locator(".sh-cost").inner_text()
        act("local")
        assert "30 石" in p.locator(".sh-cost").inner_text()
        act("full")
        verify(p)
        shot(p,"agenda",w)
        act("sign")
        a=save(p)
        assert a["factions"]["biao"]["grain"]==initial["factions"]["biao"]["grain"]-45
        trip=a["council"]["realm"]["cargo"][0]["id"]
        verify(p)
        hit("[data-national-close]")
        hit("#national-map-note")
        assert "互市与军粮" in p.locator(".sh-payments").inner_text()
        assert "45 石" in p.locator(".sh-payments").inner_text()
        verify(p)
        shot(p,"book",w)
        act("affairs")
        hit('[data-national="sh-project-6"]')
        assert save(p)["council"]["realm"]["project"]["id"]==6
        verify(p)
        act("ministers")
        act("edict-divert")
        assert not save(p)["council"]["realm"]["orders"]["divert"]
        verify(p)
        act("line")
        hit('[data-national^="sh-guardian-"]')
        assert save(p)["council"]["realm"]["nations"]["biao"]["guardian"]
        verify(p)
        act("politics")
        p.select_option('[aria-label="立储人选"]',index=1)
        hit('[data-national="dyn-heir"]')
        assert save(p)["council"]["rule"]["heir"]
        hit("[data-national-close]")
        hit("[data-desk=realm]")
        act("news")
        act("run")
        p.wait_for_function("key=>JSON.parse(localStorage.getItem(key)).turn>0",arg=slot)
        p.wait_for_timeout(1800)
        t=save(p)["turn"]
        assert 1<=t<=9
        if p.locator("#national-dialog[open]").count():hit("[data-national-close]")
        for i in range(t+1,11):turn(p,i,hit)
        assert len([x for x in save(p)["council"]["realm"]["history"] if x["id"]==trip])==1
        assert len(save(p)["council"]["realm"]["decisions"])==1
        shot(p,"campaign",w)
        p.reload()
        hit("#entry-continue")
        assert save(p)["turn"]==10
        hit("[data-desk=realm]")
        act("foreign")
        verify(p)
        assert not errors,errors
        print(b.browser_type.name,w,h,"刘表通商、三案、签约、授权、托孤、立储、推至要事、履约和续档通过",flush=True)
    except Exception:
        shot(p,"failure",w)
        print(errors)
        raise
    finally:ctx.close()

def prologue(b,url,w,h):
    ctx,p,errors,hit=q["new_session"](b,url,w,h)
    try:
        hit("#entry-settings")
        assert not p.locator("#entry-export-stats").count()
        hit("#entry-stats")
        hit("#title-back")
        hit("#entry-sampler")
        hit("#entry-sample-go")
        verify(p)
        hit('[data-national="sh-affairs"]')
        hit('[data-national="sh-project-6"]')
        shot(p,"project",w)
        hit("[data-national-close]")
        for t in range(1,10):
            turn(p,t,hit)
            if t==3:
                hit("[data-desk=realm]")
                hit('[data-national="sh-affairs"]')
                hit('[data-national="sh-reinforce-6"]')
                assert save(p)["council"]["realm"]["project"]["revised"]
                hit("[data-national-close]")
        hit("[data-desk=realm]")
        verify(p)
        shot(p,"quarter",w)
        hit('[data-national="sh-graduate-tour"]')
        assert save(p)["council"]["realm"]["prologue"]["done"]
        p.reload()
        hit("#entry-settings")
        with p.expect_download() as saved:hit("#entry-export-stats")
        summary=json.loads(Path(saved.value.path()).read_text(encoding="utf8"))
        assert sorted(summary)==["combat","counts","edition","input","ordinary","schema"]
        assert summary["counts"]["graduate"]==1 and summary["counts"]["tour"]==1 and summary["counts"]["quarter"]==1
        assert summary["combat"]["samples"]+summary["ordinary"]["samples"]==9
        hit("#entry-stats")
        assert not p.evaluate("localStorage.getItem('jinglue:local-observations')")
        hit("#title-back")
        hit("#entry-restore")
        hit("#entry-season-1")
        hit("#entry-import")
        assert save(p)["turn"]==9
        assert not save(p)["council"]["realm"]["prologue"].get("done")
        assert not errors,errors
        print(b.browser_type.name,w,"序章、复议、结卷、导出、清除和季度档通过",summary["ordinary"],flush=True)
    except Exception:
        shot(p,"failure",w)
        print(errors)
        raise
    finally:ctx.close()

def scout(b,url,w,h):
    ctx,p,errors,hit=q["new_session"](b,url,w,h)
    try:
        hit("#entry-new")
        p.select_option("#choose-era","199")
        p.select_option("#choose-side","cao")
        hit("#entry-start")
        if w<781 or h<=520:
            hit("#tool-layers")
            assert p.locator("#tool-layers").get_attribute("aria-expanded")=="true"
            hit("#tool-supply")
            assert p.locator("#tool-supply").get_attribute("aria-pressed")=="true"
            hit("#tool-layers")
            hit("#tool-supply")
            assert p.locator("#tool-layers").get_attribute("aria-expanded")=="false"
            assert p.evaluate("""()=>[...document.querySelectorAll("#v2-map-tools button")].every(el=>{
                const r=el.getBoundingClientRect();return !r.width||r.width>=44&&r.height>=44})""")
        s=save(p)
        hit('.v2-city-pin[data-city="ye"]')
        hit("#city-espionage")
        assert save(p)["council"]["dynasty"]["scouts"]["ye"]==5
        assert save(p)["factions"]["cao"]["treasury"]==s["factions"]["cao"]["treasury"]-10
        shot(p,"intel",w)
        verify(p)
        assert not errors,errors
        print(b.browser_type.name,w,"地图切换图层、侦察邺城及扣款通过",flush=True)
    except Exception:
        shot(p,"failure",w)
        print(errors)
        raise
    finally:ctx.close()

def battle(b,url,w,h,reserve=False):
    ctx,p,errors,hit=q["new_session"](b,url,w,h)
    try:
        hit("#entry-new")
        p.select_option("#choose-era","199")
        p.select_option("#choose-side","cao")
        p.select_option("#choose-mode","classic")
        hit("#entry-start")
        for t in range(1,7):
            turn(p,t,hit)
            if save(p).get("pendingTacticalBattle"):break
        before=save(p)
        assert "寿春" in before["pendingTacticalBattle"]["title"]
        dock=p.locator("#v2-pending-dock button").filter(has_text="亲临督战")
        dock.tap() if w<700 else dock.click()
        if reserve:
            p.select_option('#tac-plan','reserve')
            shot(p,"briefing",w)
        hit("#btn-tac-enter")
        p.wait_for_selector("#v7-tactical-canvas[data-art][data-formations]")
        if reserve:
            hit('#tac-pause')
            p.wait_for_timeout(120)
            clock=p.locator('#tac-timer').inner_text()
            p.wait_for_timeout(560)
            assert clock==p.locator('#tac-timer').inner_text()
            hit('#tac-pause')
        hit("[data-tac-cmd=fire_attack]")
        hit("#tac-speed")
        p.wait_for_timeout(1000)
        shot(p,"siege",w)
        hit("#tac-autofinish")
        result=p.locator("#tac-result-slot p").inner_text()
        assert "士气" in result and "城防" in result
        if reserve:
            marks=p.locator('.qh-chronicle').inner_text()
            assert "后军投入" in marks
            assert '我军剩余 '+p.locator('#tac-p-troops').inner_text() in result
            assert '敌军剩余 '+p.locator('#tac-e-troops').inner_text() in result
            assert p.locator('#tac-wall').inner_text() in result
            shot(p,"result",w)
        hit("#tac-replay")
        p.wait_for_timeout(600)
        hit("#tac-autofinish")
        assert result==p.locator("#tac-result-slot p").inner_text()
        if reserve:assert marks==p.locator('.qh-chronicle').inner_text()
        assert save(p)["battleReports"]==before["battleReports"]
        hit("#tac-confirm-return")
        assert not save(p).get("pendingTacticalBattle")
        assert sum(r["losses"] for r in save(p)["battleReports"][0]["aftermath"]["sides"])>0
        assert not errors,errors
        print(b.browser_type.name,w,"寿春火攻、速决、回放一致、战报已记",result,flush=True)
    except Exception:
        shot(p,"failure",w)
        raise
    finally:ctx.close()

if __name__=="__main__":
    live=os.getenv("SAN_VERIFY_URL")
    with (nullcontext(live) if live else q["suite"]["shared"]["isolated_game"]()) as url,sync_playwright() as pw:
        for engine,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852),(pw.chromium,360,800),(pw.chromium,390,844),(pw.chromium,844,390),(pw.chromium,1920,1080)]:
            if sys.argv[1:] and str(w) not in sys.argv[1:]:continue
            b=engine.launch(headless=True)
            if w in (1366,390,393):scout(b,url,w,h)
            play(b,url,w,h)
            if w in (1366,390,393):
                prologue(b,url,w,h)
                battle(b,url,w,h)
            b.close()
