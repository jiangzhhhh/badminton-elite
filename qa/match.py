"""Exercise court taps, retargeting and pause on the built single canvas."""
import os
import shutil
import sys
import time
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
            clock += Math.min(now - previous, 1000 / 30)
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
            if (this.canvas.isConnected && this.strokeStyle === '#ffa472') {
              const frame = drawing.focus[drawing.id] ??= []
              frame.push(this.corner[1])
              if (frame.length === 4 && !drawing.focusDepth) {
                const [, near, far] = drawing.corner
                drawing.focusDepth = (near - (frame[0] + frame[1]) / 2) / (near - far)
              }
            }
            // Record forbidden overlays even if they only flash for one frame.
            if (this.canvas.isConnected && this.strokeStyle.startsWith('rgba(255, 255, 255, 0.68')) {
              drawing.brackets = true
            }
            if (this.canvas.isConnected && this.strokeStyle.startsWith('rgba(213, 255, 74,')) {
              drawing.corner = this.corner?.concat(this.farY, drawing.id)
              if (impacts.length) drawing.opacity.push([drawing.id, this.globalAlpha])
            }
            return stroke.apply(this,args)
          }
          drawing.focus = {}
          drawing.opacity = []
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
            _, near, far, _ = page.evaluate('drawing.corner')
            return round(near + (far - near) * depth)

        # Tap beyond the back line to serve to the nearest legal point.
        tap(530, target(1.3))
        wait('发球')
        page.wait_for_function('()=>impacts.length===1', timeout=90000)
        assert page.evaluate('drawing.opacity.at(-1)[1]') == 1
        deep = target(0.85)
        # Use actual input timestamps independent of slow software WebGL frames.
        if touch:
            start = time.time()
            for i in range(2):
                cdp.send('Input.dispatchTouchEvent', dict(type='touchStart', timestamp=start + i * 0.15,
                    touchPoints=[dict(id=1, x=525 + i * 8, y=deep + i * 3)]))
                cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', timestamp=start + i * 0.15 + 0.06,
                    touchPoints=[]))
        else:
            page.mouse.dblclick(525, deep)
        page.wait_for_function('()=>Object.keys(drawing.focus).length >= 8')
        frames = page.evaluate('Object.values(drawing.focus)')
        assert not page.evaluate("drawing.has('杀')")
        # The camera follows play between taps. Compare court-relative depth.
        assert page.evaluate('drawing.focusDepth') > 0.7
        assert max(frames[0]) - min(frames[0]) > max(frames[-1]) - min(frames[-1]) + 12
        assert page.evaluate('impacts') == [True]
        # Drag a new target across the opponent's contact.
        short_y = target(0.24)
        if touch:
            cdp.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[dict(id=1,x=657,y=short_y)]))
        else:
            page.mouse.move(657, short_y)
            page.mouse.down()
        page.wait_for_function('()=>impacts.length===2', timeout=90000)
        assert page.evaluate('drawing.rings.some(r=>r[2]>18)')
        assert not page.evaluate('drawing.brackets')
        assert not page.evaluate("drawing.has('杀')")
        last = page.evaluate('drawing.corner')
        assert page.evaluate('drawing.id') > last[3]
        opacity = page.evaluate('drawing.opacity.map(pair=>pair[1])')
        assert any(0.2 < a < 0.8 for a in opacity) and opacity[-1] < 0.05
        # Leave the opponent’s half while holding. For mouse also leave
        # the canvas, so release depends on native pointer capture.
        if touch:
            cdp.send('Input.dispatchTouchEvent', dict(type='touchMove', touchPoints=[dict(id=1,x=657,y=705)]))
        else:
            page.mouse.move(-30, 705)
        frame, corner = page.evaluate('[drawing.id,drawing.rings]')
        assert corner
        page.wait_for_function('n=>drawing.id>=n+3', arg=frame, timeout=60000)
        assert page.evaluate('drawing.rings') == corner
        assert page.evaluate('drawing.corner') == last
        if touch:
            cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        else:
            page.mouse.up()
        tap(525, target(1.25))
        page.wait_for_function('()=>drawing.rings.some(r=>r[2]>18 && r[0]<597)')
        page.wait_for_function('()=>impacts.length===3', timeout=90000)
        assert not page.evaluate('drawing.rings.some(r=>r[2]>18) || drawing.brackets')
        assert page.evaluate('drawing.corner') == last
        assert not errors, errors
        assert page.evaluate("impacts") == [True, True, True]
        assert page.evaluate("shoes") == []
        page.close()
    browser.close()
