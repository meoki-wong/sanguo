"""A live commission, map orders, a funded fort and its permanent record."""
import runpy,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
walk=runpy.run_path(str(Path(__file__).with_name("quanheng-smoke.py")))
suite=walk["suite"]
def exercise(b,url,w,h):
    ctx,p,errors,hit=walk["q"]["new_session"](b,url,w,h)
    p.set_default_timeout(4500)
    def state():return suite['save'](p)
    def q(k):hit('[data-q="'+k+'"]')
    def pin(css):
        return p.locator(css).evaluate_all("""items=>items.filter(e=>{
          let r=e.getBoundingClientRect();
          return r.width&&r.height&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
        }).map(e=>({...e.dataset}))""")
    try:
        hit('#entry-sampler');hit('#entry-sample-go');p.wait_for_timeout(430)
        q('hold');q('campaign');q('review-front');q('authorize')
        assert state()['council']['operation']
        q('map')
        for t in range(1,10):
            suite['turn'](p,t,hit);p.wait_for_timeout(380)
            visible=pin('.v2-army-pin')
            if visible:break
        assert visible
        hit('.v2-army-pin[data-army-id="'+visible[0]['armyId']+'"]')
        if p.locator('body').get_attribute('data-qh-page')=='group':q('column')
        assert p.locator('body').get_attribute('data-qh-page')=='column'
        p.wait_for_timeout(390);walk['verify'](p);walk['shot'](p,'army',w)
        q('map');hit('#tool-layers');hit('#tool-forts');p.wait_for_timeout(390)
        s=state()
        near=[v['edgeKey'] for v in pin('.v2-fort-pin') if v['edgeKey'] not in s['forts'] and any(s['cities'][k]['owner']=='biao' for k in v['edgeKey'].split(':'))]
        assert near,'no usable fort in the map view'
        hit('.v2-fort-pin[data-edge-key="'+near[0]+'"]')
        if p.locator('body').get_attribute('data-qh-page')=='group':q('edge')
        p.wait_for_timeout(390);walk['verify'](p)
        q('build-edge');p.wait_for_timeout(410)
        n=state()
        assert n['factions']['biao']['treasury']==s['factions']['biao']['treasury']-24 and n['forts'][near[0]]['kind']=='gate'
        walk['shot'](p,'pass',w)
        p.reload();hit('#entry-continue')
        assert state()['forts'][near[0]]['kind']=='gate'
        assert not errors,errors
        print(b.browser_type.name,w,'军团、工事图层、建关扣款和重载通过',flush=True)
    except Exception:
        print(errors,p.locator('body').inner_text()[:400])
        walk['shot'](p,'map-failed',w);raise
    finally:ctx.close()
with sync_playwright() as pw:
    for api,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852)]:
        b=api.launch()
        try:exercise(b,sys.argv[1],w,h)
        finally:b.close()
