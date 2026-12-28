import {simulate,decision,dt,feeds,clamp,pose} from './sim.js'
import {view} from './view.js'
const $=id=>document.getElementById(id)
const scene=view($('canvas'))
const a={x:0,jump:Infinity,high:1,feed:0}
let trial,previous,mode='intro',index=0,paused=false,rate=1,overlay=true,muted=false,ctx,dirty=true
const edit=()=>mode==='edit',done=()=>mode==='result'
function tone(freq){
 if(muted||!ctx)return
 const o=ctx.createOscillator(),g=ctx.createGain()
 o.frequency.value=freq;g.gain.value=.09
 g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.26)
 o.connect(g).connect(ctx.destination);o.start();o.stop(ctx.currentTime+.27)
}
document.addEventListener('pointerdown',()=>{if(!muted && window.AudioContext)ctx??=new AudioContext()})
function sound(){
 $('sound').innerHTML='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-5v16l-5-5H3Z"/><path d="'+(muted?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8m3-11q7 7 0 14')+'"/></svg>'
}
$('sound').onclick=()=>{muted=!muted;sound();tone(650)}
sound()
$('help').onclick=()=>{if(!edit()&&!done()){paused=true;ui()}document.querySelector('dialog').showModal()}
$('close').onclick=()=>document.querySelector('dialog').close()
const jumps=[Infinity,0,.28]
function ui(){
 dirty=true
 const ready=edit()||done(),f=trial.frames[trial.near]
 $('phase').textContent=paused?'Ⅱ　已暂停':({intro:'观察来球',edit:'Ⅱ　时间暂停',play:'动作推演',result:'最近一刻',replay:'慢镜回放'})[mode]
 $('pause').disabled=ready;$('pause').textContent=paused?'▶':'Ⅱ'
 $('handle').hidden=!edit()
 $('slow').textContent=rate+'×'
 $('compare').hidden=!previous;$('compare').classList.toggle('on',overlay)
 $('feed').textContent='0'+(a.feed+1)+'　'+feeds[a.feed][0]+'　›'
 $('go').textContent=done()?'↶　再试一次':edit()?'▶　试试看':paused?'▶　继续':'Ⅱ　暂停'
 $('instruction').textContent=done()?(trial.hit?'打到啦！':'还差 '+Math.max(1,Math.round(100*trial.best))+' 厘米'):edit()?'你想怎么接球？':'看球和脚的位置'
 $('msg').textContent=done()?(trial.hit?'打中啦！看看球飞向哪里':(f.b.x>f.c.x?'球在拍子后面':'球在拍子前面')+' · '+(f.air?'这时脚已离地':'这时脚还在地上')):edit()?'拖脚印选站位 · 拖拍头调高度':mode==='intro'?'看，球来了！':mode==='replay'?'慢动作 · 看看最近的一刻':overlay&&previous?'浅蓝色是上一次的你':'注意脚离地的时刻'
 for(const [id,k] of [['move',[-.6,0,.6].indexOf(a.x)],['jump',jumps.indexOf(a.jump)],['arm',a.high===1?1:a.high===0?0:-1]]){
   Array.from($(id).children).forEach((btn,i)=>{btn.disabled=!ready;btn.classList.toggle('on',i===k);btn.setAttribute('aria-pressed',i===k)})
 }
}
function reset(intro=false){
 if(done())previous=trial
 mode=intro?'intro':'edit';paused=false;index=intro?0:decision
 trial=simulate(a,true);ui()
}
function choose(key,value){
 if(done())reset()
 if(!edit())return
 a[key]=value;ui()
}
for(const [id,key,values] of [['move','x',[-.6,0,.6]],['jump','jump',jumps],['arm','high',[0,1]]]){
 Array.from($(id).children).forEach((btn,i)=>btn.onclick=()=>{choose(key,values[i]);tone(420+100*i)})
}
$('feed').onclick=()=>{Object.assign(a,{x:0,high:1,jump:Infinity,feed:(a.feed+1)%feeds.length});previous=null;reset(true)}
$('reset').onclick=()=>reset()
$('compare').onclick=()=>{overlay=!overlay;ui()}
$('slow').onclick=()=>{rate=rate===1?.5:rate===.5?.25:1;ui()}
$('pause').onclick=()=>{paused=!paused;ui()}
$('go').onclick=()=>{
 if(done())reset()
 else if(edit()){trial=simulate(a);mode='play';index=decision;ui();tone(500)}
 else $('pause').click()
}
let drag=null
function dragStart(e){
 if(!edit())return
 const rect=$('court').getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top
 const r=trial.frames[decision].bat,[u,v]=scene.project(r.x,r.y,.2)
 if(e.target===$('handle')||y>scene.project(0,.36)[1])drag='x'
 else if(Math.hypot(x-u,y-v)<75)drag='high'
 if(drag){e.target.setPointerCapture(e.pointerId);drag={key:drag,y,high:a.high};dragMove(e)}
}
function dragMove(e){
 if(!drag)return
 if(drag.key==='x')choose('x',clamp(Math.round(scene.x(e.clientX-$('court').getBoundingClientRect().left)*20)/20,-1,1))
 else choose('high',clamp(drag.high+(drag.y-e.clientY)/65,0,1))
}
for(const el of [$('handle'),$('canvas')]){el.onpointerdown=dragStart;el.onpointermove=dragMove;el.onlostpointercapture=()=>drag=null}
function render(){
 const i=Math.floor(index),f=trial.frames[i]
 const other=overlay&&previous&&previous.frames[i]
 let ghost=other
 if(edit()){
   const target={...f,x:a.x,feet:[a.x-.15,a.x+.15]}
   ghost=a.x||a.high!==1?{...target,...pose(target,.25,a)}:null
 }
 const [x,y]=scene.draw(f,ghost,trial.frames,i,edit(),done(),a)
 $('handle').style.left=x+'px';$('handle').style.top=(innerWidth>=760?y:Math.min(y,$('court').clientHeight-88))+'px'
}
let last=0
function loop(now){
 const elapsed=Math.min(.055,(now-last)/1000);last=now
 if(!paused&&!edit()&&!done()){
   const before=index
   index+=elapsed*rate/dt*(mode==='intro'?.28:mode==='replay'?.25:.62)
   if(mode==='intro'&&index>=decision)reset()
   else if(mode==='play'){
     if(before<trial.near&&index>=trial.near)tone(trial.hit?980:240)
     if(index>=Math.min(trial.frames.length-1,trial.near+95)){mode='replay';index=Math.max(decision,trial.near-48);ui()}
   }else if(mode==='replay'&&index>=trial.near){mode='result';index=trial.near;ui()}
   dirty=true
 }
 if(dirty){render();dirty=false}
 requestAnimationFrame(loop)
}
new ResizeObserver(()=>dirty=true).observe($('canvas'))
reset(true);requestAnimationFrame(loop)
