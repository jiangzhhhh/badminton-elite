"""Black-box touch tests against the built single-canvas page, using Playwright.

The app exposes no test API. Intercept visible text and circle drawing commands
to locate controls and aim at the same marks a user sees. Input is sent through
Chromium's touch stack. No simulation state or game functions are changed.
"""
import argparse
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

DRAWING = """
(() => {
  Date.now = () => 123;
  const ctx = CanvasRenderingContext2D.prototype;
  const watch = window.drawing = {id:0, words:[], circles:[]};
  for(const key of ['drawImage', 'fillText', 'arc']){
    const old=ctx[key];
    ctx[key]=function(...a){
      if(this.canvas.isConnected){
        if(key==='drawImage'){watch.words=[];watch.circles=[];watch.id++}
        if(key==='fillText')watch.words.push([String(a[0]),a[1],a[2]])
        if(key==='arc')watch.circles.push(a.slice(0,3))
      }
      return old.apply(this,a);
    };
  }
  watch.has = text => watch.words.some(w=>w[0]===text);
})();
"""

class Touch:
    def __init__(self, browser, url, w, h, scale, out):
        self.w, self.h, self.out = w, h, out
        self.u = min(1.55, max(.80, min(w/1110, h/796)))
        self.pad = (22 if h<540 else 21 if w<630 else 32)*self.u
        self.bottom = h-self.pad-(18 if h<540 else 29)*self.u
        self.errors = []
        self.p = browser.new_page(viewport={'width':w, 'height':h},
                 has_touch=True, is_mobile=True, device_scale_factor=scale,
                 reduced_motion='reduce')
        self.p.add_init_script(DRAWING)
        self.p.on('pageerror',lambda e:self.errors.append(str(e)))
        self.p.on('console',lambda m:self.errors.append(m.text[:500]) if m.type=='error' else None)
        self.cdp = self.p.context.new_cdp_session(self.p)
        self.p.goto(url,timeout=90000)
        assert self.p.locator('body > :not(script)').count()==1
        assert self.p.locator('canvas').count()==1
        assert self.p.evaluate('document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight')
        self.wait('挥拍')
        assert self.p.evaluate('drawing.has("预计挥空")')
        self.snap('open')

    def finish(self):
        assert not self.errors, self.errors
        self.p.close()

    def snap(self,name):
        if self.out:
            self.out.mkdir(exist_ok=True,parents=True)
            self.p.screenshot(path=str(self.out/f'{self.w}-{name}.png'))
        print(self.w, name, self.words(), flush=True)
        assert not self.errors, self.errors
        for label,x,y in self.p.evaluate('drawing.words'):
            assert 0<=x<=self.w and 0<=y<=self.h,(label,x,y)

    def words(self):
        return self.p.evaluate('drawing.words.map(w=>w[0])')

    def wait(self,*choices):
        self.p.wait_for_function('a=>a.some(x=>drawing.has(x))',arg=choices,polling=100,timeout=120000)

    def coords(self,text):
        self.wait(text)
        row = self.p.evaluate('s=>drawing.words.find(w=>w[0]===s)',text)
        assert row, self.words()
        return row[1],row[2]

    def tap(self,x,y):
        old=self.p.evaluate('drawing.id')
        self.p.touchscreen.tap(x,y)
        self.p.wait_for_function('n=>drawing.id>n',arg=old,timeout=30000)
        self.p.wait_for_timeout(100)

    def click(self,text):
        self.tap(*self.coords(text))

    def drag(self, x,y,dx,dy):
        def send(action, pts):
            self.cdp.send('Input.dispatchTouchEvent',dict(type=action,touchPoints=pts))
        send('touchStart',[dict(x=x,y=y)])
        for i in range(1,6):
            send('touchMove',[dict(x=x+dx*i/5,y=y+dy*i/5)])
        old=self.p.evaluate('drawing.id')
        send('touchEnd',[])
        self.p.wait_for_function('n=>drawing.id>n',arg=old,timeout=30000)
        self.p.wait_for_timeout(160)

    def move(self,label,dx,dy):
        self.drag(*self.coords(label),dx,dy)

    def aim(self):
        # Identify the gold target ring (12 design units) and white racket ring.
        circles=self.p.evaluate('drawing.circles')
        target=next(c for c in circles if abs(c[2]/self.u-12)<.02)
        bat=next(c for c in circles if c[2]/self.u>=16.999 and circles.count(c)==2)
        return target[0]-bat[0],target[1]-bat[1]

    def rally(self):
        self.click('起跳')
        self.wait('起跳时机')
        self.tap(self.w-self.pad-205*self.u,self.bottom-55*self.u)
        assert any(w.startswith('-') and w.endswith('ms') for w in self.words())
        self.click('起跳')
        self.click('挥拍')
        self.wait('同球重练')
        self.snap('miss')
        self.click('回放')
        self.wait('0.4×')
        self.click('0.4×')
        self.wait('0.75×')
        self.drag(.38*self.w,self.bottom,.24*self.w,0)
        self.wait('已暂停')
        self.snap('scrub')
        self.click('最近点')
        self.wait('+0.00 s')
        self.snap('impact')
        self.tap(self.w-self.pad-21*self.u,self.bottom)
        self.click('同球重练')
        self.wait('上次对照')
        dx,dy=self.aim()
        self.move('站位',dx,0)
        self.snap('compare')
        assert '预计挥空' not in self.words()
        self.click('上次对照')
        self.click('调节')
        self.wait('挥拍偏角')
        self.click('躯干')
        self.wait('转体幅度')
        self.click('触点')
        self.wait('向前伸拍')
        self.click('调节')
        self.click('挥拍')
        self.wait('重练上一拍','同球重练','下一球')
        self.snap('return')
        assert '重练上一拍' in self.words()

    def serve(self):
        self.click('自由对练')
        self.wait('正手发球')
        self.snap('modes')
        self.click('正手发球')
        self.wait('发球')
        self.snap('high-serve')
        assert '落点在对角发球区内' in self.words()
        self.click('平快球')
        self.snap('flat-serve')
        assert '落点在对角发球区内' in self.words()
        self.click('小球')
        self.snap('short')
        assert '落点在对角发球区内' in self.words()
        old=self.words()
        self.move('引拍',-self.h*.028,self.h*.016)
        assert self.words()!=old
        self.move('放球',0,-self.h*.04)
        self.click('高远球')
        self.click('发球')
        self.wait('发球入区')
        self.snap('service')
        self.click('回放')
        self.click('触球')
        self.wait('+0.00 s')
        self.snap('service-impact')
        self.drag(.72*self.w,self.h*.53,-.36*self.w,0)
        self.snap('service-side')
        self.tap(self.w-self.pad-21*self.u,self.bottom)
        self.click('重练')
        self.wait('上次对照')
        self.click('正手发球')
        self.wait('六球挑战')
        self.click('六球挑战')
        self.wait('挥拍')
        self.snap('challenge')
        assert '本轮隐藏预测，挥拍后查看得分' in self.words()

    def practice(self):
        last='自由对练'
        for i,mode in enumerate(['前场挑球','平快接发','起跳截击']):
            self.click(last)
            self.click(mode)
            self.wait('挥拍')
            if i<2:
                self.move('球拍',0,self.aim()[1])
            self.move('站位',self.aim()[0],0)
            if i==2:
                self.click('起跳')
            self.snap('shot-'+str(i))
            assert '预计挥空' not in self.words(), self.words()
            last=mode
        self.tap(self.w-self.pad-217*self.u,self.bottom-55*self.u)
        self.snap('early')
        assert '预计挥空' in self.words()
        assert any('起跳' in text and len(text)>5 for text in self.words())

    def basic(self):
        self.click('起跳')
        self.wait('起跳时机')
        self.snap('jump')
        self.click('起跳')
        self.click('身体')
        self.wait('转体幅度')
        self.snap('body')
        self.tap(self.w*.03,self.h*.32)
        self.drag(.75*self.w,self.h*.60,-.4*self.w,0)
        self.snap('view')
        self.click('自由对练')
        self.wait('起跳截击')
        self.click('起跳截击')
        self.wait('挥拍')
        self.click('起跳')
        self.snap('air')

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--url',default='http://127.0.0.1:3000/')
    cli.add_argument('--size',default='1194x834')
    cli.add_argument('--scale',type=float,default=1)
    cli.add_argument('--out',type=Path)
    cli.add_argument('--suite',choices=['basic','rally','serve','practice','open','all'],default='all')
    args=cli.parse_args()
    w,h=map(int,args.size.split('x'))
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        ui=Touch(browser,args.url,w,h,args.scale,args.out)
        if args.suite in ('all','rally'):ui.rally()
        if args.suite in ('all','serve'):ui.serve()
        if args.suite=='basic':ui.basic()
        if args.suite=='practice':ui.practice()
        ui.finish()
        browser.close()

if __name__=='__main__':
    main()
