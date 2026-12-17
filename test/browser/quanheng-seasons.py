"""Commission all six first-year mandates from the UI, use opposite policies on touch."""
import runpy,sys
from pathlib import Path
from playwright.sync_api import sync_playwright

walk=runpy.run_path(str(Path(__file__).with_name("quanheng-smoke.py")))
suite=walk["suite"]
cases=[("190","jiu","trade","wall"),("194","yuan","court","train"),("199","biao","trade","farm"),
       ("208","liu","farm","wall"),("234","shu","train","rest"),("265","jin","rest","train")]

def play(browser,url,width,height,year,side,path):
    ctx,page,errors,hit=walk['q']['new_session'](browser,url,width,height)
    def save():return suite['save'](page)
    def q(key,area=".qh "):
        selector=area+'[data-q="'+key+'"]'
        for _ in range(8):
            if page.locator(selector).is_visible():break
            page.locator('[data-q="after"]:enabled').wait_for(timeout=3000)
            hit('[data-q="after"]')
        hit(selector)
    try:
        hit("#entry-new")
        page.select_option("#choose-era",year)
        page.select_option("#choose-side",side)
        page.select_option("#choose-mode","sovereign")
        page.select_option("#choose-aim","balance")
        hit("#entry-start")
        assert save()['player']==side
        assert len(save()['cities'])==44
        q('council','.qh-nav ');q('mandate');q(path)
        page.wait_for_timeout(290)
        walk['verify'](page)
        walk['shot'](page,"mandate-"+year+"-"+path,width)
        q("mandate-start")
        assert save()["council"]["realm"]["pursuit"]["kind"]==path
        for i in range(1,28):
            suite['turn'](page,i,hit)
            if i in (9,18,27):
                snapshot=save()
                x=snapshot['council']['realm']['pursuit']
                assert x['phase']>=i//9 and len(x['results'])>=1
                if i==9:
                    page.reload()
                    hit("#entry-continue")
                    assert save()['council']['realm']['pursuit']==x
                    q("council",".qh-nav ");q("mandate")
        page.wait_for_timeout(360)
        walk['verify'](page)
        assert save()["council"]["realm"]["pursuit"]["phase"]==3
        walk['shot'](page,"conclusion-"+year+"-"+path,width)
        q("history",".qh-nav ");q("report")
        if page.locator('[data-q="report-details"]').count():
            page.locator('[data-q="report-details"]').first.click()
            assert page.locator("body").get_attribute("data-qh-page")=="report-details"
            walk["verify"](page)
        assert not errors,errors
        print(browser.browser_type.name,width,year,side,path,snapshot["turn"],len(x['results']),flush=True)
    except Exception:
        print("failed",browser.browser_type.name,year,path,errors,page.locator("body").inner_text()[:390],flush=True)
        walk['shot'](page,'season-error',width)
        raise
    finally:ctx.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        for api,w,h,index in [(pw.chromium,1366,768,0),(pw.webkit,393,852,1)]:
            for year,key,a,b in cases:
                browser=api.launch()
                try:play(browser,sys.argv[1],w,h,year,key,(a,b)[index])
                finally:browser.close()
