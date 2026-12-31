"""Verify the first serve under a browser policy requiring user activation."""
import shutil
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=[
        '--enable-unsafe-swiftshader', '--autoplay-policy=document-user-activation-required'])
    for touch in [True, False]:
        page = browser.new_page(viewport={'width': 700, 'height': 480}, has_touch=touch, is_mobile=touch)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("""
          window.samples = []
          window.AudioContext = class extends AudioContext {
            constructor() { super(); window.ac = this }
          }
          const start = AudioBufferSourceNode.prototype.start
          AudioBufferSourceNode.prototype.start = function(...args) {
            samples.push([this.context.state, this.buffer.getChannelData(0).some(x => Math.abs(x) > 0.01)])
            return start.apply(this, args)
          }
        """)
        page.goto(url)
        tap = page.touchscreen.tap if touch else page.mouse.click
        for attempt in range(2):
            if attempt:
                page.reload()
            page.wait_for_selector('canvas')
            tap(320, 132)
            page.wait_for_function('samples.length > 0', timeout=15000)
            assert page.evaluate('samples') == [['running', True]]
            print('first serve OK', touch, attempt, flush=True)
        page.evaluate('() => ac.suspend()')
        page.evaluate("window.dispatchEvent(new Event('pageshow'))")
        page.wait_for_function("ac.state === 'running'")
        page.keyboard.press('m')
        page.reload()
        tap(320, 132)
        assert page.evaluate("localStorage.getItem('aeris.sound') === 'off' && !window.ac")
        assert not errors, errors
        page.close()
    browser.close()
