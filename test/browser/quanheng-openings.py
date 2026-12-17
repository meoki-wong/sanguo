"""Enumerate every selectable scenario and seat via the actual entry screen.
One browser context per engine deliberately exercises previous-campaign backups.
"""
from pathlib import Path
import runpy,sys
from playwright.sync_api import sync_playwright
walk=runpy.run_path(str(Path(__file__).with_name("quanheng-smoke.py")))
save=walk["suite"]["save"]
def exercise(b,w,h,url):
    ctx,page,errors,hit=walk["q"]["new_session"](b,url,w,h)
    def select(year,side=None):
        page.select_option('#choose-era',year)
        if side:page.select_option('#choose-side',side)
    def values(name):
        return page.locator('#choose-'+name+' option').evaluate_all('xs=>xs.map(x=>x.value)')
    year=side=None
    try:
        hit('#entry-new')
        choices=[]
        years=values('era')
        for year in years:
            select(year)
            choices.extend((year,k) for k in values('side'))
        assert len(years)==11 and len(choices)==len(set(choices))==73
        for i,(year,side) in enumerate(choices):
            if i:
                page.reload(wait_until='domcontentloaded')
                hit('#entry-new')
            select(year,side)
            page.select_option('#choose-mode',["sovereign","marshal","watch","personal"][i%4])
            hit('#entry-start')
            page.wait_for_selector('.qh')
            s=save(page)
            assert s["year"]==int(year) and s["player"]==side and len(s["cities"])==44
            assert len(s["council"]["realm"]["nations"])>0
            assert any(c['owner']==side for c in s['cities'].values())
            if i:
                assert page.evaluate("""([slot,y,k])=>{
                 const old=JSON.parse(localStorage.getItem(slot+':previous'));
                 return old && old.player===k && old.year===Number(y)
                }""",[walk['suite']['slot'],*choices[i-1]])
            walk["verify"](page)
            hit('.qh-nav [data-q="office"]');walk["verify"](page)
            hit('.qh-vault');walk["verify"](page)
            hit('.qh-nav [data-q="history"]');walk["verify"](page)
            assert not errors,errors
            if i%10==9 or i==72: print(b.browser_type.name,w,i+1,'/ 73',flush=True)
    except Exception:
        print("failed",w,year,side,errors,page.locator('body').inner_text()[:340],flush=True)
        walk["shot"](page,'opening-error',w)
        raise
    finally:ctx.close()
if __name__=="__main__":
    with sync_playwright() as pw:
        for api,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852)]:
            b=api.launch()
            try:exercise(b,w,h,sys.argv[1])
            finally:b.close()
