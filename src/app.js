import {recoverPose,simulate,decision,dt,nextFeed,stepThenJump,lastJumpTick,clamp,pose} from './sim.js'
import {planReply,opponentPose} from './rally.js'
import {service,setup,receiveService,stance} from './serve.js'
import {view} from './view.js'

const canvas=document.querySelector('canvas'),scene=view(canvas)
const a={x:0,jump:Infinity,high:1,tilt:0,feed:null,manual:false}
let preview,previewKey,playerServes=false,params=setup(),preset=0,lastServe=null
let reply,recovery,base,trial,previous,mode,index,windup,drag,bat
let dirty=true,paused=false,ctx
function tone(freq){
 if(!ctx)return
 const o=ctx.createOscillator(),g=ctx.createGain()
 o.frequency.value=freq;g.gain.value=.07
 g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.26)
 o.connect(g).connect(ctx.destination);o.start();o.stop(ctx.currentTime+.27)
}
function serve(repeat=false){
 reply=recovery=drag=null
 index=0;windup=0;paused=false;dirty=true
 if(!repeat){
   playerServes=!playerServes
   Object.assign(a,{x:0,high:1,jump:Infinity,tilt:0,manual:false,feed:null})
   previous=null
 }else previous=trial
 if(repeat?trial.service:playerServes){
   previous=null;mode='setup';base=5.15
   trial=service(params)
   return
 }
 if(!repeat){
   lastServe=nextFeed(lastServe)
   const incoming=service(setup(lastServe,1),true)
   a.feed=receiveService(incoming)??receiveService(service(setup(lastServe),true))
 }
 mode='intro'
 windup=a.feed.opening?-.45:-.18
 trial=simulate(a,true);base=a.feed.stance
}
function playService(){
 mode='play';reply=planReply(trial,base);index=0;dirty=true;tone(450)
}
function play(){
 trial=simulate(a)
 reply=planReply(trial,base)
 mode='play';index=decision;dirty=true;tone(500)
}
function returnShot(){
 const next=reply
 recovery=trial.frames[next.at]
 Object.assign(a,{feed:next,x:0,high:1,tilt:0,jump:Infinity,manual:false})
 previous=reply=drag=null
 index=0;mode='intro';windup=0;base=next.stance
 trial=simulate(a,true)
 tone(760)
}
function opponent(i){
 const opening=a.feed?.opening
 const neutral=trial.service?stance(base):opening?.frames[Math.min(opening.frames.length-1,
   Math.max(0,Math.round(opening.near+(windup<0?windup:a.feed.elapsed*i/decision)/dt)))]
 if(reply&&i>=trial.near){
   const phase=(i-reply.at)*dt
   const progress=(i-trial.near)/(reply.at-trial.near)
   const move=opponentPose(base,reply,progress,phase)
   const start=neutral??opponentPose(base,a.feed,1,1)
   return {move,start,mix:clamp(progress*2,0,1)}
 }
 if(neutral)return {move:neutral,mix:1}
 if(a.feed?.path)return {move:opponentPose(base,a.feed,1,windup<0?windup:a.feed.elapsed*i/decision),mix:1}
}
function render(pulse){
 const i=Math.floor(index)
 let f=trial.frames[i]
 if(mode==='intro'&&windup<0&&a.feed.opening)f={...f,b:opponent(i).move.b}
 if(mode==='intro'&&recovery)f={...recoverPose(recovery,i/decision),b:f.b}

 let ghost=mode!=='intro'&&previous?.frames[i]
 if(mode==='edit'){
   const key=[a.x,a.jump,a.high,a.tilt,a.feed?.beat,a.feed?.low].join()
   if(key!==previewKey){
     previewKey=key
     // Preview the actual apex position, but keep the arm in preparation.
     const air=Number.isFinite(a.jump)
     const previewFrames=air?simulate(a,true).frames:null
     const peak=air?previewFrames[Math.min(previewFrames.length-1,decision+Math.round((a.jump+.42)/dt))]:null
     const x=peak?.x??a.x
     const target={x,y:peak?.y??f.y,air,feet:[x-.15,x+.15]}
     preview=air||a.x||a.high!==1||a.tilt?{...target,...pose(target,.31,{...a,feed:null})}:null
   }
   ghost=preview
 }
 bat=scene.draw(f,ghost,trial.frames,i,mode==='edit',mode==='result',a,windup,{mode,paused,pulse,opponent:opponent(i),reply,trial,preset,base})
}
function pick(x,y){
 const key=scene.pick(x,y)
 if(key)return key
 if(mode==='setup'){
   const f=trial.frames[0]
   const distance=(p,z)=>{
     const [u,v]=scene.project(p.x,p.y,z)
     return Math.hypot(x-u,y-v)
   }
   const hand=distance(f.b,-.17),head=distance(f.bat,.2)
   if(Math.min(hand,head)<48)return hand<head?'hold':'draw'
 }
 if(mode!=='edit')return 'court'
 const unit=Math.abs(scene.project(1,0)[0]-scene.project(0,0)[0])
 const near=(p,r)=>Math.hypot(x-p[0],y-p[1])<Math.max(30,r*unit)
 if(near(scene.project(bat.x,bat.y,.23),.235))return 'arm'
 for(const body of [preview,trial.frames[decision]]){
   if(!body)continue
   if(near(scene.project(body.x,body.y+.2),.39))return 'jump'
   if(near(scene.project(body.bat.x,body.bat.y,.23),.215))return 'arm'
   if(near(scene.project(body.x,body.y-.55),.34))return 'feet'
 }
 return 'court'
}
canvas.onpointerdown=e=>{
 if(drag||e.button!==0)return
 const x=e.clientX,y=e.clientY,kind=pick(x,y)
 if(kind==='court')return
 if(window.AudioContext){ctx??=new AudioContext();if(ctx.state==='suspended')ctx.resume()}
 canvas.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,x,y,kind,mode,time:e.timeStamp,params:{...params},start:{...a}}
}
canvas.onpointermove=e=>{
 if(e.pointerType==='mouse'&&!drag){
   const key=pick(e.clientX,e.clientY)
   canvas.style.cursor=key==='court'?'default':key==='control'||key.startsWith('serve')?'pointer':'grab'
 }
 if(!drag||drag.id!==e.pointerId||drag.mode!==mode)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(!drag.moved&&Math.hypot(dx,dy)<6)return
 drag.moved=true
 const start=drag.start,delta=scene.x(e.clientX)-scene.x(drag.x)
 if(mode==='setup'&&['draw','hold'].includes(drag.kind)){
   const unit=Math.abs(scene.project(1,0)[0]-scene.project(0,0)[0])
   if(drag.kind==='hold')params.hand=clamp(drag.params.hand-dy/unit*.38,.91,1.15)
   else{
     params.draw=clamp(drag.params.draw+delta*1.35,1.05,2.94)
     params.open=clamp(drag.params.open-dy/unit*.65,.52,1.2)
   }
   preset=-1;trial=service(params)
 }
 if(drag.kind==='feet'){
   a.x=clamp(Math.round((start.x+delta)*20)/20,-1,1)
   // A child can slide the shoes sideways and pull up in one gesture.
   if(dy<-38)drag.lift=true
   else if(dy>-10)drag.lift=false
   if(!a.manual)a.jump=drag.lift||Number.isFinite(start.jump)?stepThenJump(a.x):Infinity
 }
 if(drag.kind==='arm'){
   const unit=Math.abs(scene.project(1,0)[0]-scene.project(0,0)[0])
   a.high=clamp(start.high-dy/Math.max(52,unit*.42),0,1)
   a.tilt=clamp(start.tilt-delta*.48-dy/(unit*1.3),-.43,.66)
 }
 if(drag.kind==='jump'){
   const next=dy<-20?(Number.isFinite(start.jump)?start.jump:stepThenJump(a.x)):dy>20?Infinity:start.jump
   if(a.jump!==next)tone(Number.isFinite(next)?680:320)
   a.jump=next
   a.manual=Number.isFinite(next)&&start.manual
 }
 if(drag.kind==='timing'){
   const frames=trial.frames,at=t=>frames[decision+Math.round(t/dt)].b.x
   const x=at(start.jump)+delta
   let tick=0
   while(tick<lastJumpTick&&at(tick*dt)<x)tick++
   a.jump=tick*dt
   a.manual=true
 }
 dirty=true
}
canvas.onpointerup=e=>{
 if(!drag||drag.id!==e.pointerId)return
 const d=drag;drag=null
 if(mode!==d.mode||d.moved)return
 if(mode==='setup'&&d.kind.startsWith('serve')){
   preset=Number(d.kind.at(-1));params=setup(preset)
   trial=service(params);tone(450+preset*100)
 }
 if(d.kind==='control'){
   if(mode==='setup')playService()
   else if(mode==='edit')play()
   else if(mode==='result')serve(e.timeStamp-d.time>=550)
   else paused=!paused
 }
 dirty=true
}
canvas.onlostpointercapture=e=>{if(e.pointerId===drag?.id)drag=null}
canvas.oncontextmenu=e=>e.preventDefault()
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let last=0,lastHint=0,hintStart=0,hintState
function loop(now){
 const elapsed=Math.min(.08,(now-last)/1000);last=now
 if(!paused&&mode!=='setup'&&mode!=='edit'&&mode!=='result'){
   const before=index
   if(windup<0){
     windup=Math.min(0,windup+elapsed*.48)
     if(!windup)tone(720)
   }else{
     const speed=mode==='intro' ? .32*decision*dt/a.feed.elapsed
       : mode==='replay' ? .25 : index>trial.near+45 ? .86 : .62
     index+=elapsed*speed/dt
   }
   if(mode==='intro'&&index>=decision){index=decision;mode='edit'}
   else if(mode==='play'){
     if(before<trial.near&&index>=trial.near)tone(trial.cleared?980:240)
     if(trial.netIndex>before&&trial.netIndex<=index)tone(130)
     if(reply&&index>=reply.at)returnShot()
     else if(!reply&&index>=trial.frames.length-1){mode='replay';index=Math.max(0,trial.near-48)}
   }else if(mode==='replay'&&index>=trial.near){mode='result';index=trial.near}
   dirty=true
 }
 const state=paused?'paused':mode
 if(state!==hintState){hintStart=now;hintState=state}
 const age=now-hintStart
 const animate=!reduced.matches&&['setup','edit','paused','result'].includes(state)&&age<2700
 if(dirty||animate&&now-lastHint>=50||lastHint<hintStart+2700&&age>=2700){
   render(animate?Math.sin(age*Math.PI/900)**2:0)
   lastHint=now;dirty=false
 }
 requestAnimationFrame(loop)
}
new ResizeObserver(()=>{dirty=true;drag=null}).observe(canvas)
serve();requestAnimationFrame(loop)
