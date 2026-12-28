// Metres, seconds. A sagittal slice of the court, positive x towards the back.
export const netX=-2.76,netHeight=1.55
export const dt=1/240, decision=84, contact=168
export const feeds=[['后场高球',.34,1.94,3.4],['头顶高球',-.18,2.16,3],['身前来球',-.32,2.08,2.8]]
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
// Choose a different incoming ball on each new serve. Replays bypass this.
export function nextFeed(last,random=Math.random){
 const choices=feeds.map((_,i)=>i).filter(i=>i!==last)
 return choices[Math.floor(random()*choices.length)]??0
}
export const lastJumpTick=Math.round(.48/dt)
// Plan only from the selected stance. Never look at the shuttle or contact result.
export function stepThenJump(x){
 if(!x)return 0
 // Find the earliest preparation that leaves at most 8 cm of travel at takeoff.
 let lo=0,hi=lastJumpTick
 while(lo<hi){
   const tick=Math.floor((lo+hi)/2)
   const s=body(),plan={x,jump:tick*dt}
   for(let i=1;i<=tick+48;i++)advance(s,plan,i*dt)
   if(Math.abs(x-s.x)<=Math.min(.08,Math.abs(x)*.25))hi=tick
   else lo=tick+1
 }
 return lo*dt
}
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
export function fly(b,h){
 const d=.125*Math.hypot(b.u,b.v)
 b.u-=h*d*b.u;b.v-=h*(9.81+d*b.v)
 b.x+=h*b.u;b.y+=h*b.v
}
// Construct feeds by approximately integrating backwards to launch.
function launch(i){
 if(i?.path)return {...i.path[0]}
 const [,x,y,u]=feeds[i], b={x,y,u,v:-3.65}
 for(let j=0;j<decision+contact;j++)fly(b,-dt)
 return b
}
function body(){
 return {x:0,y:.65,u:0,v:0,air:false,feet:[-.15,.15],step:null,next:1,land:-1}
}
function advance(s,a,t){
 const j=t-a.jump
 if(s.air){
   s.v-=9.81*dt;s.y+=s.v*dt
   if(s.y<=.65){s.air=false;s.land=t;s.y=.65;s.v=0}
 }else{
   const error=a.x-s.x
   const accel=clamp((j>=0&&s.land<0?clamp(32*error,-3.2,3.2):64*error)-14*s.u,-7,7)
   s.u=clamp(s.u+accel*dt,-2.7,2.7)
   if(s.land>=0)s.y=.65-.075*Math.sin(Math.PI*clamp((t-s.land)/.19,0,1))
   else if(j>=0 && j<.1)s.y=.65-.11*smooth(j/.1)
   else if(j>=.1){
     // 0.1 s push from crouch, yielding 2.2 m/s at release
     const k=Math.min(.1,j-.1)
     s.y=.54+11*k*k
     if(j>=.2-1e-8){s.air=true;s.v=2.2;s.step=null;s.release=s.feet.slice()}
   }
 }
 s.x+=s.u*dt
 if(s.air){
   const blend=smooth((j-.2)/.18)
   s.feet=s.release.map((x,i)=>x+(s.x+(i?.15:-.15)-x)*blend)
   s.lift=[0,0];return
 }
 s.lift=[0,0]
 if(!s.step && !(j>=0 && s.land<0)){
   const i=s.next, off=i?.15:-.15
   if(Math.abs(a.x+off-s.feet[i])>.025 || Math.abs(s.x+off-s.feet[i])>.1){
     s.step={i,start:t,from:s.feet[i],to:off+s.x+clamp(a.x-s.x,-.34,.34)}
   }
 }
 if(s.step){
   const {i,from,to,start}=s.step,k=clamp((t-start)/.14,0,1)
   s.feet[i]=from+(to-from)*smooth(k)
   s.lift[i]=.09*Math.sin(Math.PI*k)
   if(k>=1){s.next=1-i;s.step=null}
 }
}
// Two equal links, pole selects bend direction. Clamp before solving.
export function ik(p,q,len,pole){
 const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy)||1
 const r=clamp(d,.075,2*len-.002),h=pole*Math.sqrt(len*len-r*r/4)
 return [p,{x:p.x+(dx*r/2-dy*h)/d,y:p.y+(dy*r/2+dx*h)/d},{x:p.x+dx*r/d,y:p.y+dy*r/d}]
}
// Anticipate the horizontal reach demand at the swing beat with free flight
// and the same footwork planner. Never use the eventual outcome.
function forwardDemand(a){
 const forecast=a.feed?.path?{...a.feed.path.at(-1)}:launch(a.feed),stance=body()
 for(let i=a.feed?.path?decision+1:1;i<=decision+(a.feed?.beat??contact);i++){
   fly(forecast,dt)
   if(i>decision)advance(stance,a,(i-decision)*dt)
 }
 return .68*smooth((stance.x-.04-forecast.x-.30)/.38)
}
export function pose(s,t,a,demand=0){
 const beat=a.feed?.beat??contact
 const swingTime=t*contact/beat
 const lean=demand*smooth((swingTime-.42)/.31)*(1-smooth((t-.80)/.42))
 // In flight hip counter-movement keeps the mass centre on its ballistic path.
 const shift=.30*Math.sin(lean)
 const balance=!Number.isFinite(a.jump)?0:smooth((t-a.jump-.10)/.10)*(1-smooth((t-a.jump-.64)/.14))
 const hipX=s.x+balance*shift

 // Lead with the upper limb, then release the racket through the hitting zone.
 const low=a.feed?.low??0
 const wind=(a.tilt??0)*smooth(t/.3)
 const lead=smooth((swingTime-.39)/.37),release=smooth((swingTime-.594)/.31)
 const armAngle=(-.94+wind)*(1-lead)+(1.02+1.08*low)*lead
 const angle=(-.94+wind)*(1-release)+(1.08-.56*low)*release+.10*lean
 const dx=-Math.sin(angle),dy=Math.cos(angle)
 const shoulder={x:hipX-.04*Math.cos(lean)-.34*Math.sin(lean),y:s.y+.34*Math.cos(lean)-.04*Math.sin(lean)}
 const reach=.47-.15*(1-a.high)*smooth(t/.24)
 const arm=ik(shoulder,{x:shoulder.x-Math.sin(armAngle)*reach,y:shoulder.y+Math.cos(armAngle)*reach},.24,-1)
 const hand=arm[2]
 const bat={x:hand.x+.43*dx,y:hand.y+.43*dy,dx,dy}
 const legs=s.feet.map((x,i)=>ik({x:hipX,y:s.y-.035},{x:x+hipX-s.x,y:.065+(s.lift?.[i]||0)+(s.air?s.y-.65:0)},.344,-1))
 // Extrapolated COM estimates whether a recovery step will be needed.
 const massX=hipX-shift
 const active=legs.filter((_,i)=>!s.lift?.[i]||s.lift[i]<.005)
 const supportEdge=Math.min(...active.map(l=>l[2].x))-.085
 const k=clamp((swingTime-.42)/.31,0,1)
 const reachSpeed=.30*Math.cos(lean)*demand*6*k*(1-k)/.31*contact/beat
 const projected=massX+(s.u-reachSpeed)*Math.sqrt(s.y/9.81)
 // While airborne this is a landing warning, never a ground force.
 const risk=lean>.04 && projected<supportEdge
 return {arm,bat,legs,lean,hipX,massX,risk}
}
function distance(b,r){
 const l=clamp((b.x-r.x)*r.dx+(b.y-r.y)*r.dy,-.137,.137)
 const x=r.x+l*r.dx,y=r.y+l*r.dy
 return {x,y,l,gap:Math.max(0,Math.hypot(x-b.x,y-b.y)-.026)}
}
// Coaching feedback only. Late contacts still deflect the shuttle.
export function frontContact(f){
 const shoulder=f.arm[0]
 return f.hit && !f.risk && f.b.x<shoulder.x && f.b.y>shoulder.y
}
export function simulate(a,preview=false){
 const s=body(),b=launch(a.feed),frames=[]
 s.next=a.x<0?0:1
 const demand=forwardDemand(a)
 let best=Infinity,near,hit=false,prev,netIndex=-1
 for(let i=-decision;i<=850;i++){
   const t=i*dt
   const lastX=b.x,lastY=b.y
   if(i<=0&&a.feed?.path){
     const path=a.feed.path
     Object.assign(b,path[Math.round((i+decision)*(path.length-1)/decision)])
   }else if(i>-decision)fly(b,dt)
   if(hit && lastX>netX && b.x<=netX){
     const height=lastY+(b.y-lastY)*(lastX-netX)/(lastX-b.x)
     if(height<=netHeight+.026){
       netIndex=frames.length
       b.x=netX+.026;b.u*=-.055;b.v*=.17
     }
   }
   if(i>0)advance(s,a,t)
   const p=pose(s,t,a,demand),r=p.bat,c=distance(b,r)
   // A recovery warning persists through the reach until the trunk straightens.
   if(p.lean>.04 && frames.at(-1)?.risk)p.risk=true
   if(!hit && c.gap<best){best=c.gap;near=frames.length}
   if(i>0 && !preview && !hit && prev && c.gap<=0){
     const ux=(c.x-prev.x-c.l*prev.dx)/dt,uy=(c.y-prev.y-c.l*prev.dy)/dt
     // With the cork behind the shoulder the arm has limited forward
     // leverage. The more open string bed redirects the impulse upward.
     const behind=smooth((.16-(p.arm[0].x-b.x))/.28)
     const scoop=smooth((p.arm[0].y+.38-b.y)/.33)
     const normal=Math.atan2(-r.dx,r.dy)-.40*behind-.94*scoop
     const vn=(b.u-ux)*Math.cos(normal)+(b.v-uy)*Math.sin(normal)
     const impulse=vn*(1.72-.32*behind)
     b.u-=impulse*Math.cos(normal);b.v-=impulse*Math.sin(normal)
     hit=true;near=frames.length
   }
   frames.push({t,x:s.x,y:s.y,air:s.air,b:{...b},...p,c,hit})
   prev=r
   if(b.y<=.026)break
 }
 const cleared=hit && netIndex<0 && b.x<netX
 return {frames,near,hit,best,netIndex,cleared}
}

// Ease the player back to ready position as the opponent's return travels.
export function recoverPose(from,progress){
 const k=smooth(progress),left=1-k
 const x=from.x*left,y=.65+(from.y-.65)*left
 const stride=Math.min(.14,Math.abs(from.x)*.25)*Math.sin(4*Math.PI*k)
 const feet=from.legs.map((leg,i)=>leg[2].x*left+(i?.15:-.15)*k+(i?stride:-stride))
 const lift=from.legs.map((leg,i)=>(leg[2].y-.065)*left+Math.max(0,(i?1:-1)*stride*.4))
 const s={x,y,feet,lift,u:0}
 const ready=pose(s,0,{high:1})
 const shoulder={x:x+(from.arm[0].x-from.x)*left-.04*k,y:y+(from.arm[0].y-from.y)*left+.34*k}
 const start=from.arm[2],end=ready.arm[2]
 const arm=ik(shoulder,{x:start.x*left+end.x*k,y:start.y*left+end.y*k},.24,-1)
 const angle=Math.atan2(from.bat.dx,from.bat.dy)*left+.94*k
 const dx=Math.sin(angle),dy=Math.cos(angle)
 const bat={x:arm[2].x+.43*dx,y:arm[2].y+.43*dy,dx,dy}
 return {...s,...ready,t:from.t*left,hipX:from.hipX*left,lean:from.lean*left,massX:from.massX*left,arm,bat}
}
