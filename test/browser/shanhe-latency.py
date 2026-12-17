"""Player-input benchmark. Reopen the same first turn with an empty campaign in a warm browser."""
from contextlib import nullcontext
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, runpy, sys

q=runpy.run_path(str(Path(__file__).with_name("mandate-smoke.py")))
slot=q["suite"]["slot"]
def test(b,url,w,h,count):
    ctx,p,errors,hit=q["new_session"](b,url,w,h)
    hit("#entry-settings")
    hit("#entry-stats")
    hit("#title-back")
    visible=[]
    for i in range(count):
        if i:
            p.reload()
        hit("#entry-new")
        p.select_option("#choose-era","199")
        p.select_option("#choose-side","biao")
        p.select_option("#choose-aim","commerce")
        hit("#entry-start")
        assert q["save"](p)["turn"]==0
        p.evaluate("""() => {
          const b=document.querySelector("#advance-dekad");
          window.turnPaint=null;
          b.addEventListener("click",()=>{
            const start=performance.now();
            requestAnimationFrame(()=>requestAnimationFrame(()=>{window.turnPaint=performance.now()-start}));
          },{once:true,capture:true});
        }""")
        hit("#advance-dekad")
        p.wait_for_function("key=>window.turnPaint!=null && JSON.parse(localStorage.getItem(key)).turn===1",arg=slot)
        visible.append(p.evaluate("window.turnPaint"))
        assert not errors,errors
    stats=p.evaluate("JSON.parse(localStorage.getItem('jinglue:local-observations'))")
    assert len(stats.get("ordinary",[]))==count,stats
    def digest(values):
        values=sorted(values)
        return {"n":len(values),"p95ms":round(values[(len(values)*95+99)//100-1],2),"maxms":round(max(values),2)}
    print(json.dumps({"engine":b.browser_type.name,"width":w,"ordinary":digest(stats["ordinary"]),"twoFrames":digest(visible)}),flush=True)
    ctx.close()

if __name__=="__main__":
    live=os.getenv("SAN_VERIFY_URL")
    with (nullcontext(live) if live else q["suite"]["shared"]["isolated_game"]()) as url,sync_playwright() as pw:
        for engine,w,h in [(pw.chromium,1366,768),(pw.chromium,390,844),(pw.webkit,393,852)]:
            if sys.argv[1:] and str(w) not in sys.argv[1:]:continue
            b=engine.launch(headless=True)
            test(b,url,w,h,20)
            b.close()
