import {simulate,decision,dt,feeds,clamp,pose} from './sim.js'
import {view} from './view.js'

const canvas=document.querySelector('canvas'),scene=view(canvas)
const a={x:0,jump:Infinity,high:1,feed:0}
const jumps=[Infinity,0,.28]
let trial,previous,mode,index,windup,drag,bat
let dirty=true,paused=false,ctx
function tone(freq){
 if(!ctx)return
 const o=ctx.createOscillator(),g=ctx.createGain()
 o.frequency.value=freq;g.gain.value=.07
 g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.26)
 o.connect(g).connect(ctx.destination);o.start();o.stop(ctx.currentTime+.27)
}
function serve(change=0){
 if(change){
   Object.assign(a,{x:0,high:1,jump:Infinity,feed:(a.feed+change+feeds.length)%feeds.length})
   previous=null
 }else if(mode==='result')previous=trial
 drag=null;mode='intro';paused=false;index=0;windup=-.46
 trial=simulate(a,true);dirty=true
}
function play(){
 trial=simulate(a);mode='play';index=decision;dirty=true;tone(500)
}
function render(pulse){
 const i=Math.floor(index),f=trial.frames[i]
 let ghost=mode!=='intro'&&previous?.frames[i]
 if(mode==='edit'){
   const target={...f,x:a.x,feet:[a.x-.15,a.x+.15]}
   ghost=a.x||a.high!==1?{...target,...pose(target,.25,a)}:null
 }
 bat=scene.draw(f,ghost,trial.frames,i,mode==='edit',mode==='result',a,windup,{mode,paused,pulse,jumpIndex:jumps.indexOf(a.jump)})
}
function pick(x,y){
 const key=scene.pick(x,y)
 if(key==='up'||key==='down')return 'arm'
 if(key==='left'||key==='right')return 'feet'
 if(key)return key
 if(mode!=='edit')return mode
 const dist=([u,v])=>Math.hypot(u-x,v-y)
 const {b,bat:original}=trial.frames[decision]
 const near=(p,r)=>dist(scene.project(p.x,p.y,.23))<Math.max(38,r)
 const unit=scene.project(1,0)[0]-scene.project(0,0)[0]
 if(near(b,.32*unit))return 'ball'
 if(near(bat,.28*unit)||near(original,.24*unit))return 'arm'
 if(y>=scene.project(0,.33)[1])return 'feet'
 if(Math.abs(scene.x(x))<Math.max(38/unit,.4)&&y>scene.project(0,1.55)[1])return 'jump'
 if(scene.x(x)<-3.7)return 'opponent'
 return 'court'
}
canvas.onpointerdown=e=>{
 if(drag||e.button!==0)return
 if(window.AudioContext){ctx??=new AudioContext();if(ctx.state==='suspended')ctx.resume()}
 const x=e.clientX,y=e.clientY
 canvas.setPointerCapture(e.pointerId)
 const off=a.x-scene.x(x),arrow=scene.pick(x,y)
 drag={id:e.pointerId,x,y,kind:pick(x,y),mode,high:a.high,arrow,off:arrow||Math.abs(off)<.28?off:0}
}
canvas.onpointermove=e=>{
 if(e.pointerType==='mouse'&&!drag){
   const key=pick(e.clientX,e.clientY)
   canvas.style.cursor=key==='court'||key==='intro'?'default':['feet','arm'].includes(key)?'grab':'pointer'
 }
 if(!drag||drag.id!==e.pointerId||drag.mode!==mode)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(Math.hypot(dx,dy)<5)return
 drag.moved=true
 if(drag.kind==='feet')a.x=clamp(Math.round((scene.x(e.clientX)+drag.off)*20)/20,-1,1)
 if(drag.kind==='arm')a.high=clamp(drag.high-dy/Math.max(65,canvas.clientHeight*.12),0,1)
 dirty=true
}
canvas.onpointerup=e=>{
 if(!drag||drag.id!==e.pointerId)return
 const d=drag;drag=null
 if(mode!==d.mode)return
 const dx=e.clientX-d.x,dy=e.clientY-d.y
 if(d.moved){
   if(['court','result','opponent'].includes(d.kind)&&Math.abs(dx)>Math.max(65,canvas.clientWidth*.12)&&Math.abs(dx)>Math.abs(dy))serve(dx<0?1:-1)
   return
 }
 if(d.kind==='control'&&mode==='edit')play()
 else if(d.kind==='control'&&mode==='intro')paused=!paused
 else if(mode==='result')serve()
 else if(mode==='play'||mode==='replay')paused=!paused
 else if(d.kind==='ball')play()
 else if(d.kind==='opponent')serve(1)
 else if(d.arrow==='left'||d.arrow==='right')a.x=clamp(Math.round(a.x*20+(d.arrow==='left'?-6:6))/20,-1,1)
 else if(d.arrow==='up'||d.arrow==='down')a.high=d.arrow==='up'?1:0
 else if(d.kind==='feet')a.x=clamp(Math.round(scene.x(d.x)*20)/20,-1,1)
 else if(d.kind==='arm')a.high=a.high>.5?0:1
 else if(d.kind==='jump'){
   a.jump=jumps[(jumps.indexOf(a.jump)+1)%3]
   tone(360+150*jumps.indexOf(a.jump))
 }
 dirty=true
}
canvas.onlostpointercapture=e=>{if(e.pointerId===drag?.id)drag=null}
canvas.oncontextmenu=e=>e.preventDefault()
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let last=0,lastHint=0,hintStart=0,hintState
function loop(now){
 const elapsed=Math.min(.08,(now-last)/1000);last=now
 if(!paused&&mode!=='edit'&&mode!=='result'){
   const before=index
   if(windup<0){
     windup=Math.min(0,windup+elapsed)
     if(!windup)tone(720)
   }else index+=elapsed/dt*(mode==='intro'?.28:mode==='replay'?.25:.62)
   if(mode==='intro'&&index>=decision){index=decision;mode='edit'}
   else if(mode==='play'){
     if(before<trial.near&&index>=trial.near)tone(trial.hit?980:240)
     if(index>=Math.min(trial.frames.length-1,trial.near+95)){mode='replay';index=Math.max(decision,trial.near-48)}
   }else if(mode==='replay'&&index>=trial.near){mode='result';index=trial.near}
   dirty=true
 }
 const state=paused?'paused':mode
 if(state!==hintState){hintStart=now;hintState=state}
 const age=now-hintStart
 const animate=!reduced.matches&&['edit','paused','result'].includes(state)&&age<2700
 if(dirty||animate&&now-lastHint>=50||lastHint<hintStart+2700&&age>=2700){
   render(animate?Math.sin(age*Math.PI/900)**2:0)
   lastHint=now;dirty=false
 }
 requestAnimationFrame(loop)
}
new ResizeObserver(()=>{dirty=true;drag=null}).observe(canvas)
serve();requestAnimationFrame(loop)
