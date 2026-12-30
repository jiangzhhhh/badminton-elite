"""Exercise the editor through Chromium's touch input on the built canvas."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright
from touch import DRAWING

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000/?mode=coach'
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                           args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page = b.new_page(viewport=dict(width=1194,height=834),has_touch=True,is_mobile=True)
    errors = []
    page.on('pageerror', lambda error:errors.append(str(error)))
    # Only the full court starts a new canvas frame. Smaller drawImage calls
    # are live pictures of the player inside the strip.
    page.add_init_script(DRAWING.replace('SEED','123').replace(
        "if(key==='drawImage')", "if(key==='drawImage' && a[1]===0 && a[2]===0)"))
    page.goto(url)
    cdp=page.context.new_cdp_session(page)

    def wait(label):
        page.wait_for_function('s=>drawing.has(s)',arg=label,timeout=90000)
        assert not errors,errors
        print('visible',label,flush=True)

    def words():
        return page.evaluate('drawing.words.map(a=>a[0])')

    def coords(label):
        wait(label)
        return page.evaluate('s=>[...drawing.words].reverse().find(a=>a[0]===s).slice(1)',label)

    def act(fn):
        before=page.evaluate('drawing.id')
        fn()
        page.wait_for_function('n=>drawing.id>n',arg=before)

    def tap(label):
        x,y=coords(label)
        act(lambda:page.touchscreen.tap(x,y))

    def drag(x,y,dx,dy):
        for kind,k in [('Start',0),('Move',.5),('Move',1),('End',None)]:
            points=[] if k is None else [dict(x=x+dx*k,y=y+dy*k)]
            act(lambda:cdp.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=points)))

    wait('直接试试')
    wait('手肘')
    wait('后场')
    drag(*coords('手肘'), 40, -20)
    wait('我的动作')
    drag(*coords('手肘时机'), -51, 0)
    assert any('早' in s and 'ms' in s for s in words()), words()
    tap('还原')
    tap('试一试')
    tap('提前伸肘')
    wait('下网')
    tap('挥拍')
    wait('重播')
    tap('触球')
    wait('继续')
    tap('改动作')
    tap('击球')
    drag(*coords('沿球路拖动'), 60, -85)
    assert '挥空' in words(), words()
    tap('还原')
    tap('试一试')
    tap('减少转体')
    wait('界内')
    assert not errors,errors
    print('coach touch passed')
    b.close()
