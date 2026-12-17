"""Play through the visible trial controls and the detail views; each browser gets an empty profile."""
import json, os, runpy, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
walk=runpy.run_path(str(Path(__file__).with_name('quanheng-smoke.py')))
q,suite=walk['q'],walk['suite']
out=Path(os.environ.get("SAN_EVIDENCE",tempfile.gettempdir()))
def play(b,url,w,h):
    ctx,p,errors,hit=q["new_session"](b,url,w,h)
    p.set_default_timeout(5500)
    def choice(k):
        a='[data-q="'+k+'"]'
        for _ in range(12):
            if p.locator(a).first.is_visible():break
            hit('[data-q="after"]')
        hit(a)
    def check(d):
        p.wait_for_timeout(130)
        q['assert_fit'](p)
        assert p.locator(d).evaluate("""e=>{
            const box=e.querySelector('.v2-dialog-body,.national-body,#inspector-body');
            if(box.scrollWidth>box.clientWidth+2 || box.clientHeight<100)return false;
            return [...e.querySelectorAll('button,select')].every(b=>!b.offsetHeight||b.disabled||b.offsetHeight>=44);
        }"""),(w,d,p.locator(d).inner_text()[:90])
    try:
        hit('#entry-settings');hit('#entry-study');hit('#trial-device');hit('#trial-home')
        hit('#entry-sampler');hit('#entry-sample-go');p.wait_for_timeout(500)
        hit('.qh-nav [data-q="office"]');choice('open-offices')
        check('#court-dialog')
        hit('#court-dialog .folio-bar button:last-child')
        p.wait_for_function("()=>document.querySelector('#court-body').scrollTop>100")
        p.screenshot(path=out/f'{w}-offices.png')
        p.select_option('#court-dialog .folio-menu','delegation')
        check('#court-dialog');hit('#court-dialog .folio-prior')
        p.wait_for_function("()=>document.querySelector('#court-body').scrollTop>100 && document.querySelector('#court-dialog .folio-menu').value==='offices'")
        for tab in ['cities','roster','diplomacy','reforms','chronicle']:
            p.select_option('#court-dialog .folio-menu',tab);check('#court-dialog')
        hit('[data-close="court-dialog"]')
        hit('.qh-nav [data-q="office"]');choice('open-house');check('#national-dialog')
        hit('[data-national="appointments"]')
        check('#court-dialog');hit('[data-close="court-dialog"]')
        assert p.locator('#national-dialog[open][data-page="house"]').count()
        for tab in ['people','policy','fronts','model','rivals','embassies','journal']:
            p.select_option('#national-dialog .folio-menu',tab);check('#national-dialog')
        hit('[data-national-close]')
        hit('.qh-nav [data-q="office"]');choice("edicts");choice("grant-talent")
        assert suite['save'](p)['council']['realm']['orders']['talent']
        hit('.qh-nav [data-q="history"]');hit('.qh-page [data-q^="writ-"]:visible >> nth=0')
        assert "诏令编号" in p.locator('.qh-page').text_content()
        choice('back')
        hit('#seal-btn');check('#menu-dialog')
        for tab in ['saves','settings','campaign']:
            p.select_option('#menu-dialog .folio-menu',tab);check('#menu-dialog')
        hit('[data-close="menu-dialog"]')
        hit('.qh-nav [data-q="map"]');hit('#tool-cities');hit('.v2-city-pin[data-city="shangyong"]')
        if p.locator('[data-q="object-shangyong"]').count():choice("object-shangyong")
        choice('manual');p.wait_for_timeout(300);check('#v2-inspector')
        for tab in ['出征','城防','人事','详情','治理']:
            hit('#city-sections button:text-is("'+tab+'")')
            check('#v2-inspector')
        p.screenshot(path=out/f'{w}-manual.png')
        hit('.qh-return')
        assert '上庸' in p.locator('.qh-title').inner_text()
        for t in range(1,4):suite['turn'](p,t,hit)
        choice('vault');choice('book')
        assert "期末实存" in p.locator(".qh-page").text_content()
        for t in range(4,10):suite['turn'](p,t,hit)
        hit('.qh-nav [data-q="council"]');choice('season');choice('continue')
        p.reload();hit('#entry-continue')
        assert suite['save'](p)['council']['realm']['prologue']['done']
        hit('#seal-btn');hit('#back-to-title');hit('#entry-settings');hit('#entry-study')
        with p.expect_download() as download:hit('#trial-download')
        r=json.loads(Path(download.value.path()).read_text(encoding='utf8'))
        assert r['graduated'] and r['mode']=='device' and 'run' not in r and all(t is not None for t in r['seconds'].values()),r
        hit('#trial-clear')
        assert p.evaluate("()=>!localStorage.getItem('jinglue:quanheng:trial:1')")
        assert not errors,errors
        print(b.browser_type.name,w,'朝堂、中书台、战局菜单、亲理五栏、返回原页、授权回执、九旬续档和本机报告通过',flush=True)
    except Exception:
        print(w,errors,p.locator('body').inner_text()[-245:],flush=True)
        p.screenshot(path=out/f'{w}-folio-failed.png')
        raise
    finally:ctx.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        for browser,w,h in [(pw.chromium,1366,768),(pw.webkit,393,852),(pw.chromium,320,680)]:
            b=browser.launch()
            try:play(b,sys.argv[1],w,h)
            finally:b.close()
