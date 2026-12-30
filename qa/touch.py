"""Black-box touch tests against the built single-canvas page, using Playwright.

The app exposes no test API. Intercept visible text and circle drawing commands
to locate controls and aim at the same marks a user sees. Input is sent through
Chromium's touch stack. No simulation state or game functions are changed.
"""
import argparse
import math
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

DRAWING = """
(() => {
  Date.now = () => SEED;
  const ctx = CanvasRenderingContext2D.prototype;
  const watch = window.drawing = {id:0, words:[], circles:[], rings:[]};
  for(const key of ['drawImage', 'fillText', 'arc', 'beginPath', 'stroke']){
    const old=ctx[key];
    ctx[key]=function(...a){
      if(this.canvas.isConnected){
        if(key==='drawImage'){watch.words=[];watch.circles=[];watch.rings=[];watch.id++}
        if(key==='fillText')watch.words.push([String(a[0]),a[1],a[2]])
        if(key==='beginPath')watch.arc=null;
        if(key==='arc'){watch.arc=a.slice(0,3);watch.circles.push(watch.arc)}
        if(key==='stroke' && watch.arc)watch.rings.push([...watch.arc,this.strokeStyle])
      }
      return old.apply(this,a);
    };
  }
  watch.has = text => watch.words.some(w=>w[0]===text);
})();
"""

class Touch:
    def __init__(self, browser, url, w, h, scale, out, seed=123):
        self.w, self.h, self.out = w, h, out
        self.u = min(1.55, max(.80, min(w/1110, h/796)))
        short = h<540 and w>h
        self.pad = (22 if short else 21 if w<630 else 32)*self.u
        self.bottom = h-self.pad-(18 if short else 29)*self.u
        self.errors = []
        self.p = browser.new_page(viewport={'width':w, 'height':h},
                 has_touch=True, is_mobile=True, device_scale_factor=scale,
                 reduced_motion='reduce')
        self.p.add_init_script(DRAWING.replace('SEED', str(seed)))
        self.p.on('pageerror',lambda e:self.errors.append(str(e)))
        self.p.on('console',lambda m:self.errors.append(m.text[:500]) if m.type=='error' else None)
        self.cdp = self.p.context.new_cdp_session(self.p)
        self.p.goto(url,timeout=90000)
        assert self.p.locator('body > :not(script)').count()==1
        assert self.p.locator('canvas').count()==1
        assert self.p.evaluate('document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight')
        self.wait('挥拍')
        assert not self.can_hit()
        self.check_racket_handle()
        assert {'出手','球拍','身体','站位'}.issubset(self.words())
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
        assert not {'调节','动作调节','起跳时机','预计挥空'}.intersection(self.words())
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
        assert 0<=x+dx<=self.w and 0<=y+dy<=self.h,(x,y,dx,dy)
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

    def markers(self):
        # Identify the gold target ring (12 design units) and white racket ring.
        circles=self.p.evaluate('drawing.circles')
        target=next(c for c in circles if abs(c[2]/self.u-12)<.02)
        bat=next(c for c in circles if c[2]/self.u>=16.999 and circles.count(c)==2)
        return target, bat

    def check_racket_handle(self):
        _,(x,y,r)=self.markers()
        grip=self.coords('球拍')
        assert grip[0]>x, (grip,x,y)
        assert r+32 < math.dist(grip,(x,y)) < 205*self.u, (grip,x,y)

    def aim(self):
        target,bat=self.markers()
        return target[0]-bat[0],target[1]-bat[1]

    def hold(self, label, dx, dy, name, expect=None, cancel=False):
        x,y = label if isinstance(label,tuple) else self.coords(label)
        assert 0<=x+dx<=self.w and 0<=y+dy<=self.h,(x,y,dx,dy)
        def send(kind,pts):
            old = self.p.evaluate('drawing.id')
            self.cdp.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=pts))
            self.p.wait_for_function('n=>drawing.id>n',arg=old,timeout=20000)
        send('Start',[dict(x=x,y=y)])
        send('Move',[dict(x=x+dx,y=y+dy)])
        self.snap(name)
        if expect:
            readout = [s for s in self.words() if s not in ('早','晚')]
            assert len(readout)==1 and expect in readout[0],self.words()
        else:
            assert not self.words(),self.words()
        send('Cancel' if cancel else 'End',[])

    def can_hit(self):
        return any(abs(r/self.u-12)<.02 and color=='#d5ff4a'
                   for _,_,r,color in self.p.evaluate('drawing.rings'))

    def rally(self):
        self.click('起跳')
        self.wait('蹬地')
        self.hold('蹬地',-.04*self.w,0,'jump-time','蹬地  -')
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
        assert self.can_hit()
        self.check_racket_handle()
        self.click('上次对照')
        self.click('球拍')
        self.wait('拍面')
        assert {'挥向','力度'}.issubset(self.words())
        self.click('身体')
        self.wait('转体')
        self.click('站位')
        self.wait('横移')
        self.click('站位')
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
        assert {'方向','拍面','引拍','放球'}.issubset(self.words())
        self.click('平快球')
        self.snap('flat-serve')
        assert {'方向','拍面','引拍','放球'}.issubset(self.words())
        self.click('小球')
        self.snap('short')
        assert {'方向','拍面','引拍','放球'}.issubset(self.words())
        self.hold('引拍',-self.h*.028,0,'draw')
        self.hold('放球',0,-self.h*.04,'drop')
        self.hold('拍面',0,-12,'face')
        self.hold('方向',-16,0,'direction')
        self.click('高远球')
        self.click('发球')
        self.wait('发球入区')
        self.snap('service')
        self.click('回放')
        self.click('触球')
        self.wait('+0.00 s')
        self.snap('service-impact')
        self.hold((.72*self.w,self.h*.53),-.36*self.w,0,'film-orbit')
        self.wait('已暂停')
        self.snap('service-side')
        self.tap(self.w-self.pad-21*self.u,self.bottom)
        self.click('重练')
        self.wait('上次对照')
        self.click('正手发球')
        self.wait('六球挑战')
        self.click('六球挑战')
        self.wait('挥拍')
        self.snap('challenge')
        assert '六球挑战' in self.words() and not self.can_hit()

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
            assert self.can_hit(), self.words()
            last=mode
        self.move('蹬地',-91*self.u,0)
        self.snap('early')
        assert not self.can_hit()

    def timing(self):
        # Reproduce a lift on a compact landscape phone. The racket initially
        # covers an earlier part of the incoming arc. Keep jump and pose fixed.
        self.move('站位',self.aim()[0],0)
        self.click('挥拍')
        self.wait('重练上一拍')
        assert '被动挑球' in self.words()
        self.click('起跳')
        self.move('身体',0,-14)
        self.move('球拍',-3,-18)
        self.move('站位',-16,0)
        self.snap('late')
        assert not self.can_hit()
        self.click('挥拍')
        self.wait('同球重练')
        assert '挥空' in self.words()
        self.click('同球重练')
        self.wait('上次对照')
        self.hold('出手',-28,0,'earlier','-99 ms')
        self.wait('挥拍')
        assert self.can_hit()
        self.click('挥拍')
        self.wait('下一球','重练上一拍','同球重练')
        self.snap('hit')
        assert '甜区命中' in self.words()

    def basic(self):
        self.click('起跳')
        self.wait('蹬地')
        self.snap('jump')
        self.hold('出手',-20,0,'timing','出手  -')
        self.hold('蹬地',15,0,'takeoff','蹬地  +')
        self.click('起跳')
        grip = self.coords('球拍')
        before=self.aim()
        self.hold('球拍',0,22,'pull')
        assert self.aim()!=before
        self.check_racket_handle()
        after=self.coords('球拍')
        assert after!=grip
        self.click('球拍')
        self.wait('拍面')
        assert self.coords('球拍')==after
        self.snap('stroke')
        self.hold('拍面',0,-20,'angle')
        self.hold('挥向',-27,0,'cut')
        self.hold('力度',0,-25,'force')
        self.click('身体')
        self.wait('转体')
        self.hold('转体',18,0,'twist')
        self.hold('身体',8,16,'lean')
        self.click('站位')
        self.hold('横移',-12,0,'lateral')
        self.hold((.54*self.w,self.h*.6),-.27*self.w,0,'orbit')
        self.wait('挥拍')
        self.snap('view')
        self.hold('球拍',0,-16,'cancel',cancel=True)
        self.wait('挥拍')
        self.click('自由对练')
        self.wait('起跳截击')
        self.click('起跳截击')
        self.wait('挥拍')
        self.click('起跳')
        self.snap('air')

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--url',default='http://127.0.0.1:3000/?mode=rally')
    cli.add_argument('--size',default='1194x834')
    cli.add_argument('--scale',type=float,default=1)
    cli.add_argument('--out',type=Path)
    cli.add_argument('--suite',choices=['basic','rally','serve','practice','timing','open','all'],default='all')
    args=cli.parse_args()
    w,h=map(int,args.size.split('x'))
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                args=['--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
        if args.suite=='timing':
            # This regression uses a recorded sequence of CSS pixel offsets.
            ui=Touch(browser,args.url,726,332,args.scale,args.out,seed=7)
        else:
            ui=Touch(browser,args.url,w,h,args.scale,args.out)
        if args.suite in ('all','rally'):ui.rally()
        if args.suite in ('all','serve'):ui.serve()
        if args.suite=='basic':ui.basic()
        if args.suite=='practice':ui.practice()
        if args.suite=='timing':ui.timing()
        ui.finish()
        browser.close()

if __name__=='__main__':
    main()
