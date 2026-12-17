"""Rendering fixtures for real canvas code, separate from campaign smoke tests."""
import sys, tempfile, os
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(os.environ.get("SAN_EVIDENCE",tempfile.gettempdir()))
def battle(page,place,unit,enemy,weather,width):
    page.evaluate("""async ([place,unit,enemy,weather])=>{
      const {mountTacticalBattleCanvas,autoResolveTacticalSpec}=await import('./v2/tactical.js');
      const canvas=document.getElementById('stage');
      delete canvas.dataset.art;delete canvas.dataset.formations;
      const side={troops:4200,troopType:unit,command:74,training:74,fatigue:5,stance:'heyi',morale:82,color:'#b75843'};
      const spec={kind:place==='siege'?'siege':'field',terrain:place==='siege'?'plain':place,
        wall:350,wallMax:480,weather:{key:weather},playerSide:{...side,role:'attacker'},enemySide:{...side,role:'defender',troopType:enemy,color:'#497da3'}};
      const orders=[{tick:19,id:'fire_attack'}];
      window.expected=autoResolveTacticalSpec(spec,orders);
      window.outcome=null;
      window.controller=mountTacticalBattleCanvas(canvas,spec,{replay:orders,
        onHudUpdate:r=>canvas.dataset.clock=r.elapsed,onFinish:r=>window.outcome=r});
      window.controller.toggleSpeed();
    }""",[place,unit,enemy,weather])
    page.wait_for_function("k=>{let c=document.getElementById('stage');return c.dataset.art===k&&c.dataset.formations&&+c.dataset.clock>=3}",arg=place,timeout=10000)
    page.evaluate("()=>window.controller.pause()")
    data=page.locator('#stage').screenshot(path=out/f'{width}-{place}.png')
    assert len(data)>14000
    assert page.evaluate("""()=>{controller.autoFinish();controller.destroy();
      return outcome&&outcome.timeline.length===1&&JSON.stringify(expected)===JSON.stringify(outcome)}""")
if __name__=="__main__":
    with sync_playwright() as pw:
        for browser,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852)]:
            b=browser.launch()
            try:
                ctx=b.new_context(viewport={"width":w,"height":h},is_mobile=w<700,has_touch=w<700)
                page=ctx.new_page()
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("response",lambda r:errors.append(r.url) if r.status>=400 else None)
                page.goto(sys.argv[1]+"credits.html")
                page.evaluate("""()=>{document.body.innerHTML='<canvas id="stage" style="width:min(100%,900px);aspect-ratio:2"></canvas>'}""")
                for args in [('plain','cavalry','infantry','clear'),('pass','archer','cavalry','snow'),('river','navy','navy','rain'),('siege','siege','archer','wind')]:
                    battle(page,*args,w)
                assert not errors,errors
                print(browser.name,w,"四场景画布、五兵种、军令与速算一致",flush=True)
            finally:b.close()
