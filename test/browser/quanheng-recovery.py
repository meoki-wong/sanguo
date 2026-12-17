"""Storage failure, second-tab safety and landscape touch play on an isolated origin."""
import runpy,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
walk=runpy.run_path(str(Path(__file__).with_name("quanheng-smoke.py")))
slot=walk["suite"]["slot"]
save=walk["suite"]["save"]
verify=walk["verify"]
shot=walk["shot"]
def run(browser,url):
    context=browser.new_context(is_mobile=True,has_touch=True,viewport={"width":844,"height":390},locale="zh-CN")
    errors=[]
    def new():
        p=context.new_page()
        p.set_default_timeout(7000)
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(url);p.wait_for_selector('#entry-new')
        return p
    p=new()
    try:
        p.tap("#entry-sampler");p.tap("#entry-sample-go");p.wait_for_timeout(410)
        shot(p,'landscape',844);verify(p)
        p.tap('[data-q="sign"]')
        for i in range(1,4):walk["suite"]["turn"](p,i,p.tap)
        p.tap('[data-q="counter"]')
        assert "退盟" in p.locator(".qh").inner_text()
        before=save(p)
        p.tap('[data-q="accept"]')
        assert save(p)['factions']['biao']['treasury']>before['factions']['biao']['treasury']
        verify(p)
        p.set_viewport_size({"width":390,"height":844});p.wait_for_timeout(430)
        verify(p)
        p.set_viewport_size({"width":844,"height":390});p.wait_for_timeout(430)
        verify(p)
        other=new();other.tap('#entry-continue')
        walk['suite']['turn'](p,4,p.tap)
        after=save(p)
        other.wait_for_selector('#save-warning')
        assert "其他页面" in other.inner_text('#save-warning')
        other.tap('[data-q="office"]');other.tap('[data-q="edicts"]')
        other.tap('[data-q="grant-talent"]')
        assert save(other)==after
        other.close()
        p.evaluate("""key=>{
          const save=Storage.prototype.setItem;
          Storage.prototype.setItem=function(k,v){
            if(k===key)throw new DOMException("test","QuotaExceededError");
            return save.call(this,k,v);
          };
        }""",slot)
        p.tap('[data-q="office"]');p.tap('[data-q="edicts"]');p.tap('[data-q="grant-talent"]')
        p.wait_for_selector("#save-warning")
        assert "自动存档失败" in p.inner_text("#save-warning")
        assert save(p)==after
        p.reload();p.tap("#entry-continue")
        assert save(p)==after
        p.evaluate("key=>localStorage.setItem(key,'bad-save')",slot)
        p.reload();p.wait_for_selector('#entry-new')
        assert p.evaluate("key=>localStorage.getItem(key+':unreadable')",slot)=="bad-save"
        assert not errors,errors
        print(browser.browser_type.name,"横竖屏切换、受金退盟、双页冲突、容量不足、坏档隔离通过")
    except Exception:
        shot(p,'recovery-failed',844)
        print(errors,p.locator('body').inner_text()[:350]);raise
    finally:context.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        for api in (pw.chromium,pw.webkit):
            browser=api.launch()
            try:run(browser,sys.argv[1])
            finally:browser.close()
