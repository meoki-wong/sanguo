"""Instrument pointer contact through the second rendered frame after navigation.
Uses an isolated profile. Measures browser processing, not hardware latency.
"""
import json,math,runpy,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
walk=runpy.run_path(str(Path(__file__).with_name("quanheng-smoke.py")))
def measure(b,w,h,url):
    ctx,p,errors,hit=walk["q"]["new_session"](b,url,w,h)
    try:
        hit('#entry-sampler');hit('#entry-sample-go')
        p.wait_for_timeout(500)
        p.evaluate("""()=>{
          window.measurements=[];
          let started;
          document.addEventListener("pointerdown",e=>{
            if(e.target.closest(".qh-nav button,.qh-vault"))started=performance.now();
          },true);
          document.addEventListener("click",e=>{
            const button=e.target.closest(".qh-nav button,.qh-vault");
            if(!button)return;
            const t=started, name=button.dataset.q;
            requestAnimationFrame(()=>requestAnimationFrame(()=>{
              measurements.push({name,delay:performance.now()-t});
            }));
          },true);
        }""")
        for i in range(100):
            key=["office","history","council","vault","map"][i%5]
            hit((".qh-nav " if key!="vault" else "")+'[data-q="'+key+'"]')
            p.wait_for_function("n=>measurements.length>=n",arg=i+1)
            if key=="map":
                assert p.locator('.qh').is_hidden()
            else:
                assert p.locator('body').get_attribute('data-qh-page')==('money' if key=='vault' else key)
            if i<5:walk["verify"](p)
        values=p.evaluate("measurements")
        assert len(values)==100 and not errors,errors
        delays=sorted(row['delay'] for row in values)
        print(json.dumps({"engine":b.browser_type.name,"width":w,"p95ms":round(delays[94],1),"values":values}),flush=True)
    finally:ctx.close()
if __name__=="__main__":
    with sync_playwright() as pw:
        for api,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852)]:
            b=api.launch()
            try:measure(b,w,h,sys.argv[1])
            finally:b.close()
