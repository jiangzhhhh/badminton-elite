"""Exercise the editor through Chromium's touch input on the built canvas."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright
from touch import DRAWING

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000/?mode=studio'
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

    wait('沿球路拖动')
    # The near-side cork should move right with the finger and back on reversal.
    def cork_x():
        return page.evaluate("drawing.rings.find(a=>a[3]==='#ffdb65' && a[2]>18)[0]")

    start_x=cork_x()
    drag(870,480,95,0)
    assert cork_x()>start_x+2
    drag(965,480,-95,0)
    assert abs(cork_x()-start_x)<1
    print('touch orbit verified',flush=True)

    def gaps():
        return page.evaluate("drawing.circles.filter(a=>a[1]>685 && a[2]>16 && a[2]<17).map(a=>a.slice(0,2))")

    assert len(gaps())==8,(words(),gaps())
    assert not any(label.endswith(' ms') for label in words())
    for i,label in [(5,'过渡'),(0,'起势'),(-1,'收拍')]:
        act(lambda:page.touchscreen.tap(*gaps()[i]))
        wait(label)
        assert len(gaps())==9
        drag(*coords('手肘'),-24,23)
        wait('顶肘节奏')
        tap('移除')
        assert label not in words(),words()
        assert len(gaps())==8
    tap('复原')
    # Grab the cork itself where it overlaps the racket. Slide outside
    # the line then release. No timing slider or internal game API.
    x,y=page.evaluate("drawing.rings.find(a=>a[3]==='#ffdb65' && a[2]>18).slice(0,2)")
    drag(x,y,-54,118)
    selected=page.evaluate("drawing.rings.find(a=>a[3]==='#ffdb65' && a[2]>18).slice(0,2)")
    assert selected[1]>y+60,selected
    tap('播放')
    wait('挥空')
    tap('继续编辑')
    tap('复原')
    tap('架拍')
    drag(*coords('架拍'),48,0)
    drag(*coords('手肘'),14,-25)
    tap('顶肘节奏')
    wait('全身')
    peaks=page.evaluate("drawing.rings.filter(a=>a[3]==='#ffdb65' && a[1]>695)")
    assert peaks
    drag(*peaks[0][:2],25,0)
    tap('全身')
    wait('架拍')
    tap('复原')
    tap('播放')
    wait('后场落点')
    assert '12.3 m/s' in words(),words()
    tap('触球')
    wait('继续')
    tap('继续编辑')
    tap('上次对照')
    tap('正手高远球')
    tap('自由对练')
    wait('挥拍')
    assert not errors,errors
    b.close()
