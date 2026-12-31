"""Exercise the match through Chromium's keyboard input on the built canvas."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright
from touch import DRAWING

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000/'
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                           args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    page = b.new_page(viewport=dict(width=1194,height=834),has_touch=False)
    errors = []
    page.on('pageerror', lambda error:errors.append(str(error)))
    page.add_init_script(DRAWING.replace("SEED", "123"))
    # Fix the opponent's choice to a deep clear for repeatable timing.
    page.add_init_script('Math.random=()=>0.37')
    page.goto(url)


    def wait(label):
        page.wait_for_function('s=>drawing.has(s)',arg=label,timeout=90000)
        assert not errors,errors
        print('visible',label,flush=True)

    wait('空格发球')
    assert not page.evaluate("drawing.has('辅助跑位')")
    page.keyboard.press('Escape')
    wait('Esc 继续比赛')
    page.keyboard.press('Escape')
    wait('空格发球')
    page.keyboard.down('Space')
    wait('松开发短球')
    page.keyboard.up('Space')
    wait('瞄准')
    page.keyboard.down('a')
    page.keyboard.down('ArrowLeft')
    page.keyboard.down('ArrowUp')
    page.keyboard.down('Space')
    wait('高远 · 左路')
    page.keyboard.up('Space')
    page.keyboard.up('ArrowUp')
    page.keyboard.up('ArrowLeft')
    page.keyboard.up('a')
    assert not errors,errors
    print('keyboard controls passed')
    b.close()
