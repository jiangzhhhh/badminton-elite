"""Exercise the match through Chromium's touch input on the built canvas."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright
from touch import DRAWING

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000/'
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
    # Fix the opponent's choice to a deep clear for repeatable timing.
    page.add_init_script('Math.random=()=>0.37')
    page.goto(url)
    cdp=page.context.new_cdp_session(page)

    def wait(label):
        page.wait_for_function('s=>drawing.has(s)',arg=label,timeout=90000)
        assert not errors,errors
        print('visible',label,flush=True)

    def touch(kind,*pts):
        cdp.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=[
            dict(id=i,x=x,y=y) for i,x,y in pts]))

    wait('发球')
    page.touchscreen.tap(1150,52)
    wait('继续比赛')
    page.touchscreen.tap(597,518)
    wait('发球')
    touch('Start',(1,160,650))
    touch('Move',(1,160,583))
    touch('Start',(1,160,583),(2,1010,630))
    wait('发高球')
    touch('End',(2,1010,630))
    # Keep the left thumb down through the return, then reverse it.
    wait('挥拍！')
    assert not page.evaluate("drawing.has('辅助跑位')")
    touch('Move',(1,226,650))
    touch('Start',(1,226,650),(2,1020,640))
    touch('End',(2,1020,640))
    page.wait_for_function("()=>drawing.words.some(a=>a[0].startsWith('你 · ')||a[0]==='3 拍')",timeout=45000)
    touch('End')
    print('touch rally passed',flush=True)
    assert not errors,errors
    b.close()
