"""Walk the release via public controls only. Inspect real saves after every decision."""
import os,runpy,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
suite=runpy.run_path(str(Path(__file__).with_name('shanhe-smoke.py')))
q=suite['q']
out=Path(os.environ.get("SAN_EVIDENCE",tempfile.gettempdir()))
def shot(p,n,w):
    p.screenshot(path=out/f"{w}-{n}.png")
def verify(p):
    q["assert_fit"](p)
    issues=p.evaluate("""()=> {
      const q=document.querySelector('.qh-page');
      const result=[];
      if(q.clientHeight&&q.scrollHeight>q.clientHeight+2)result.push('overflow '+q.scrollHeight+'/'+q.clientHeight);
      for (const x of document.querySelectorAll('.qh button, .qh select, .qh input, .qh-nav button,.qh-run,.qh-vault')) {
        const r=x.getBoundingClientRect();
        if(!r.width||!r.height||x.disabled)continue;
        if(r.left<-.5||r.right>innerWidth+1||r.bottom>innerHeight+1||r.height<43.9||r.width<43.9||
          !x.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) result.push([x.innerText, r.toJSON()]);
      }
      return result;
    }""")
    assert not issues,issues
def play(b,url,w,h):
    ctx,p,errors,hit=q['new_session'](b,url,w,h)
    p.set_default_timeout(7000)
    def choice(name,area=''):
        selector=area+'[data-q="'+name+'"]'
        if p.locator(selector).count()==0:raise AssertionError((name,p.locator('.qh').inner_text()[:250]))
        for _ in range(10):
            if p.locator(selector).is_visible():break
            hit('[data-q="after"]')
        hit(selector)
    def state():return suite['save'](p)
    try:
        hit('#entry-sampler');hit('#entry-sample-go');p.wait_for_timeout(500)
        verify(p);shot(p,'opening',w)
        assert p.locator('.qh-field select').input_value()
        choice('cover');p.wait_for_function("()=>document.querySelector('.qh-convoy')?.textContent.includes('24 石')")
        choice('attack');choice('sign')
        assert state()['factions']['biao']['grain']==140
        choice('vault');choice('caps');choice('lock')
        assert state()['council']['realm']['caps']['coins']==139
        choice('office','.qh-nav ');choice('edicts');choice('grant-talent')
        assert state()['council']['realm']['orders']['talent']
        choice('back');choice('governor');verify(p)
        if p.locator('[data-q="charter"]').count():
            if not p.locator('.qh-field select').last.is_visible():hit('[data-q="after"]')
            p.locator('.qh-field select').last.select_option('civil')
            choice('charter')
            assert any(g.get('charter')=='civil' for g in state()['governors'].values())
        choice('office','.qh-nav ');choice('court');choice('heir')
        assert state()['council']['rule']['heir']
        choice('council','.qh-nav ');choice('project');choice('enact')
        assert state()['council']['realm']['project']
        choice('council','.qh-nav ');choice('mandate');choice('mandate-start')
        assert state()['council']['realm']['pursuit']
        choice('run');p.wait_for_function("()=>document.querySelector('.qh-run').textContent==='推至要事'",timeout=20000)
        assert state()['turn']>0
        while state()['turn']<3:suite['turn'](p,state()['turn']+1,hit)
        shot(p,'receipt',w);verify(p)
        s=state();assert s['council']['policy']['coins']<=139
        assert s['council']['month']['coins']<=139
        choice('vault');choice('book')
        assert '期末实存' in p.locator('.qh-page').text_content()
        shot(p,'ledger',w)
        choice('history','.qh-nav ');verify(p)
        choice('council','.qh-nav ');choice('campaign')
        choice('raid');choice('concert');p.wait_for_timeout(380);shot(p,'campaign',w);verify(p)
        choice('review-front');choice('authorize')
        assert state()['council']['operation']
        choice('pause');assert state()['council']['operation']['paused']
        choice('recall');choice('confirm-recall')
        assert not state()['council'].get('operation')
        choice('map','.qh-nav ');p.wait_for_timeout(380)
        hit('#tool-cities')
        hit('.v2-city-pin[data-city="shangyong"]')
        if p.locator('[data-q="object-shangyong"]').count():choice('object-shangyong')
        p.wait_for_timeout(360);verify(p)
        assert '上庸' in p.locator('.qh-title').inner_text()
        shot(p,'city',w)
        choice('relief');choice('back')
        choice('manual')
        p.wait_for_selector('.qh-advanced');hit('.qh-return')
        choice('council','.qh-nav ')
        while state()['turn']<9:suite['turn'](p,state()['turn']+1,hit)
        p.reload();hit('#entry-continue')
        assert state()['turn']==9 and state()['council']['realm']['writs']
        choice('season');choice('continue');assert state()['council']['realm']['prologue']['done']
        assert not errors,errors
        print(b.browser_type.name,w,'议约、限额、礼聘、州牧、立储、交办、三季施政、查账、地图、读档与续局通过',flush=True)
    except Exception:
        print('failure',w,errors,p.locator('body').inner_text()[-430:],flush=True);shot(p,"failed",w);raise
    finally:ctx.close()
if __name__=='__main__':
    url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:5173/'
    with sync_playwright() as pw:
        for browser,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852),(pw.chromium,360,800),(pw.chromium,320,680)]:
            b=browser.launch()
            try:
                suite['battle'].__globals__['shot']=shot
                if w in (1366,393):suite['battle'](b,url,w,h,reserve=True)
                play(b,url,w,h)
            finally:b.close()
