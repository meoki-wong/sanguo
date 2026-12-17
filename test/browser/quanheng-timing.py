"""Local browser samples, never physical-device certification."""
import sys,runpy,json,math
from time import perf_counter
from pathlib import Path
from playwright.sync_api import sync_playwright
suite=runpy.run_path(str(Path(__file__).with_name("shanhe-smoke.py")))
def p95(rows):
    return round(sorted(rows)[math.ceil(len(rows)*.95)-1],1)
def run(b,w,h):
    cold=[];warm=[];frames=[];ordinary=[];errors=[]
    for i in range(30):
        ctx=b.new_context(viewport={"width":w,"height":h},locale="zh-CN",is_mobile=w<700,has_touch=w<700)
        page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_default_timeout(10000)
        page.add_init_script("if(!localStorage.getItem('jinglue:local-observations'))localStorage.setItem('jinglue:local-observations','{}')")
        for seq in (cold,warm):
            start=perf_counter()
            page.goto(sys.argv[1],wait_until="domcontentloaded")
            page.wait_for_selector('#entry-sampler')
            seq.append(1000*(perf_counter()-start))
        if len(ordinary)<100:
            hit=page.tap if w<700 else page.click
            hit("#entry-new")
            page.select_option("#choose-era","234");page.select_option("#choose-side","shu")
            page.select_option("#choose-aim","balance");hit("#entry-start")
            frames+=page.evaluate("""()=>new Promise(ok=>{let r=[],last=null;
              function tick(t){if(last)r.push(t-last);last=t;if(r.length===32)ok(r);else requestAnimationFrame(tick)}
              requestAnimationFrame(tick)})""")
            for t in range(1,8):
                suite['turn'](page,t,hit)
            ordinary+=page.evaluate("()=>JSON.parse(localStorage.getItem('jinglue:local-observations')).ordinary||[]")
        ctx.close()
        if i%5==4:print(w,i+1,len(ordinary),file=sys.stderr,flush=True)
    assert len(ordinary)>=100 and not errors,(len(ordinary),errors)
    print(json.dumps(dict(browser=b.browser_type.name,width=w,cold=cold,warm=warm,ordinary=ordinary,frames=frames,
          p95=[p95(rows) for rows in (cold,warm,ordinary,frames)])),flush=True)
if __name__=="__main__":
    with sync_playwright() as pw:
        for api,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852)]:
            b=api.launch()
            try:run(b,w,h)
            finally:b.close()
