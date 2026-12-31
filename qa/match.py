"""Exercise court taps, retargeting and pause on the built single canvas."""
import os
import shutil
import sys
from playwright.sync_api import sync_playwright
from touch import DRAWING

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                 args=['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'])
    for touch in [True, False]:
        page = browser.new_page(viewport=dict(width=1194, height=834),has_touch=touch,is_mobile=touch)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script(DRAWING.replace('SEED', '123'))
        page.add_init_script('Math.random=()=>0.37')
        page.add_init_script("""
          // Cap frame gaps on software WebGL so a full-speed return has
          // enough rendered frames to dispatch both pointer gestures.
          const requestFrame = window.requestAnimationFrame.bind(window)
          let previous = 0, clock = 0
          window.requestAnimationFrame = callback => requestFrame(now => {
            clock += Math.min(now - previous, 1000 / (drawing.marks ? 60 : 30))
            previous = now
            callback(clock)
          })
          // Track projected near and far edges of the selectable court.
          const ctx = CanvasRenderingContext2D.prototype
          const move = ctx.moveTo, line = ctx.lineTo, stroke = ctx.stroke
          ctx.moveTo = function(x,y) {
            this.corner = [x,y]
            this.farY = y
            return move.call(this,x,y)
          }
          ctx.lineTo = function(x,y) {
            this.farY = Math.min(this.farY, y)
            return line.call(this,x,y)
          }
          ctx.stroke = function(...args) {
            // Read the two white torso brackets during an attackable return.
            if (this.canvas.isConnected && this.strokeStyle.startsWith('rgba(255, 255, 255, 0.68')) {
              drawing.marks = [drawing.marks?.[1], this.corner]
            }
            if (this.canvas.isConnected && this.strokeStyle.startsWith('rgba(213, 255, 74,'))
              drawing.corner = this.corner?.concat(this.farY)
            return stroke.apply(this,args)
          }
          window.impacts = []
          window.shoes = []
          const start = AudioBufferSourceNode.prototype.start
          AudioBufferSourceNode.prototype.start = function(...args) {
            if (this.buffer && Math.abs(this.buffer.duration - 0.32) < 0.001) {
              const signal = this.buffer.getChannelData(0)
              impacts.push(signal.some(v => Math.abs(v) > 0.1) && this.context.state === 'running')
            }
            if (this.buffer && Math.abs(this.buffer.duration - 0.18) < 0.001) {
              const signal = this.buffer.getChannelData(0)
              shoes.push(signal.some(v => Math.abs(v) > 0.02) && this.context.state === 'running')
            }
            return start.apply(this, args)
          }
        """)
        page.add_init_script("localStorage.setItem('aeris.view', '俯视')")
        page.goto(url)
        tap = page.touchscreen.tap if touch else page.mouse.click

        def wait(label):
            page.wait_for_function('s=>drawing.has(s)',arg=label,timeout=90000)
            assert not errors, errors
            print('touch' if touch else 'mouse', label, flush=True)

        wait('点击对角区发球')
        assert not page.evaluate("['底线','斜侧','边线','俯视'].some(label => drawing.has(label))")
        if touch:
            cdp = page.context.new_cdp_session(page)
            cdp.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[
                dict(id=1,x=510,y=215), dict(id=2,x=645,y=215)]))
            cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        else:
            page.mouse.click(620, 340, button='right')
        wait('已暂停')
        tap(597, 420)
        wait('点击对角区发球')
        assert page.evaluate("shoes") == []
        # Derive targets from the projected court instead of a fixed zoom.
        def target(depth):
            _, near, far = page.evaluate('drawing.corner')
            return round(near + (far - near) * depth)

        # Tap beyond the back line to serve to the nearest legal point.
        tap(530, target(1.3))
        wait('发球')
        wait('点击对方半场回球')
        assert page.evaluate("impacts") == [True, True]
        wait('点对手上身打追身球')
        a, b = page.evaluate('drawing.marks')
        tap((a[0] + b[0]) / 2, a[1] + 10)
        wait('追身杀')
        # Hold an incoming shot for several rendered frames. The floor
        # must stay still even as the shuttle and players keep moving.
        short_y = target(0.24)
        if touch:
            cdp.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[dict(id=1,x=657,y=short_y)]))
        else:
            page.mouse.move(657, short_y)
            page.mouse.down()
        wait('松手确认')
        # Leave the highlighted half while holding. For mouse also leave
        # the canvas, so release depends on native pointer capture.
        if touch:
            cdp.send('Input.dispatchTouchEvent', dict(type='touchMove', touchPoints=[dict(id=1,x=657,y=705)]))
        else:
            page.mouse.move(-30, 705)
        frame, corner = page.evaluate('[drawing.id,drawing.corner]')
        assert corner
        page.wait_for_function('n=>drawing.id>=n+3', arg=frame, timeout=60000)
        assert page.evaluate('drawing.corner') == corner
        assert page.evaluate("drawing.has('松手确认')")
        if touch:
            cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        else:
            page.mouse.up()
        wait('轻吊')
        tap(525, target(1.25))
        wait('高远')
        wait('已瞄准 · 可改点')
        page.wait_for_function("()=>drawing.has('高远') && !drawing.has('已瞄准 · 可改点')", timeout=90000)
        assert not errors, errors
        assert page.evaluate("impacts") == [True, True, True]
        assert page.evaluate("shoes") == []
        page.close()
    browser.close()
