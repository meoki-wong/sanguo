"""Wall-clock frame probe during repeated playbacks. Keep physical-device results separate."""
import os, sys, json, runpy
from pathlib import Path
from contextlib import nullcontext
from playwright.sync_api import sync_playwright

tests=runpy.run_path(str(Path(__file__).with_name("shanhe-smoke.py")))
q=tests["q"]

def run(b,url,w,h,seconds):
    ctx,p,errors,hit=q["new_session"](b,url,w,h)
    hit("#entry-new")
    p.select_option("#choose-era","199")
    p.select_option("#choose-side","cao")
    p.select_option("#choose-mode","classic")
    hit("#entry-start")
    for t in range(1,7):
        tests["turn"](p,t,hit)
        if q["save"](p).get("pendingTacticalBattle"):break
    start=q["save"](p)
    dock=p.locator("#v2-pending-dock button").filter(has_text="亲临督战")
    dock.tap() if w<700 else dock.click()
    hit("#btn-tac-enter")
    p.wait_for_selector("#v7-tactical-canvas[data-art][data-formations]")
    hit("[data-tac-cmd=fire_attack]")
    # Collect in-page frame intervals only while the application is animating.
    p.evaluate("""() => {
        const probe = window.frameTest={running:true, frames:[], hidden:0, started:performance.now()};
        let last;
        function frame(now){
          if(!probe.running)return;
          const play=document.querySelector('#v7-tactical-canvas')&&!document.querySelector('#tac-replay');
          if(document.hidden){last=null;probe.hidden++;}
          else if(play){if(last!=null&&now>last)probe.frames.push(now-last); last=now;}
          else last=null;
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    }""")
    summary=None
    iterations=0
    while True:
        p.locator("#tac-replay").wait_for(timeout=160000)
        result=p.locator("#tac-result-slot p").inner_text()
        if summary is None:summary=result
        assert result==summary,(result,summary)
        iterations+=1
        progress=p.evaluate("""()=>[window.frameTest.frames.length,window.frameTest.frames.reduce((a,b)=>a+b,0)/1000]""")
        print(w,iterations,progress,flush=True)
        if progress[1]>=seconds:break
        hit("#tac-replay")
    info=p.evaluate("""()=>{const q=window.frameTest;q.running=false;
        const a=q.frames.sort((a,b)=>a-b), ms=a.reduce((x,y)=>x+y,0);
        return {frames:a.length,hidden:q.hidden,activeSec:ms/1000,wallSec:(performance.now()-q.started)/1000,
          fps:a.length*1000/ms,p95ms:a[Math.ceil(a.length*.95)-1],p99ms:a[Math.ceil(a.length*.99)-1]}}""")
    assert not errors,errors
    assert q["save"](p)["battleReports"]==start["battleReports"]
    hit("#tac-confirm-return")
    assert q["save"](p)["battleReports"]!=start["battleReports"]
    print(json.dumps(dict(browser=b.browser_type.name,width=w,height=h,iterations=iterations,**info)),flush=True)
    ctx.close()

if __name__=="__main__":
    width=int(sys.argv[1]) if len(sys.argv)>1 else 1366
    seconds=int(sys.argv[2]) if len(sys.argv)>2 else 600
    live=os.getenv("SAN_VERIFY_URL")
    with (nullcontext(live) if live else q["suite"]["shared"]["isolated_game"]()) as url,sync_playwright() as pw:
        b=(pw.webkit if width==393 else pw.chromium).launch(headless=True)
        run(b,url,width,{393:852,390:844}.get(width,768),seconds)
        b.close()
