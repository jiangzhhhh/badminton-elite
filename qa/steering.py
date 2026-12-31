"""Check actual projected court movement using the player's ground ring."""
import shutil
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'),
                                 args=['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    page = browser.new_page(viewport=dict(width=1194, height=834), is_mobile=True, has_touch=True)
    page.add_init_script("""(() => {
      const proto = CanvasRenderingContext2D.prototype
      const move = proto.moveTo, stroke = proto.stroke
      proto.moveTo = function(x,y) {
        this.start = x
        return move.call(this,x,y)
      }
      proto.stroke = function(...args) {
        if (this.canvas.isConnected && this.strokeStyle === '#79f9ee' && this.start > 400)
          window.playerX = this.start
        return stroke.apply(this,args)
      }
    })()""")
    page.goto(url)
    page.wait_for_function("Number.isFinite(window.playerX)")
    start = page.evaluate('playerX')
    cdp = page.context.new_cdp_session(page)
    cdp.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[dict(id=1,x=225,y=670)]))
    page.wait_for_function('x=>playerX>x+44', arg=start)
    right = page.evaluate('playerX')
    cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    page.keyboard.down('a')
    page.wait_for_function('x=>playerX<x-25', arg=start)
    page.keyboard.up('a')
    print('Projected positions before serve (start, touch right, keyboard left)',
          start, right, page.evaluate('playerX'))
    browser.close()
