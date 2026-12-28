// Metres, seconds. A sagittal slice of the court, positive x towards the back.
export const netX=-2.76
export const dt=1/240, decision=84, contact=168
export const feeds=[['后场高球',.90,1.82,3.4],['头顶高球',0,2.16,3],['身前来球',-.52,1.89,2.65]]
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
function fly(b,h){
 const d=.125*Math.hypot(b.u,b.v)
 b.u-=h*d*b.u;b.v-=h*(9.81+d*b.v)
 b.x+=h*b.u;b.y+=h*b.v
}
// Construct feeds by approximately integrating backwards to launch.
function launch(i){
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
export function pose(s,t,a){
 const k=smooth((t-.54)/.32), angle=-.94+1.88*k+(a.tilt??0)*smooth(t/.3)*(1-k)
 const dx=-Math.sin(angle),dy=Math.cos(angle)
 const shoulder={x:s.x-.04,y:s.y+.34}
 const reach=.47-.15*(1-a.high)*smooth(t/.24)
 const arm=ik(shoulder,{x:shoulder.x+dx*reach,y:shoulder.y+dy*reach},.24,-1)
 const hand=arm[2]
 const bat={x:hand.x+.43*dx,y:hand.y+.43*dy,dx,dy}
 const legs=s.feet.map((x,i)=>ik({x:s.x,y:s.y-.035},{x,y:.065+(s.lift?.[i]||0)+(s.air?s.y-.65:0)},.344,-1))
 return {arm,bat,legs}
}
function distance(b,r){
 const l=clamp((b.x-r.x)*r.dx+(b.y-r.y)*r.dy,-.137,.137)
 const x=r.x+l*r.dx,y=r.y+l*r.dy
 return {x,y,l,gap:Math.max(0,Math.hypot(x-b.x,y-b.y)-.026)}
}
export function simulate(a,preview=false){
 const s=body(),b=launch(a.feed),frames=[]
 s.next=a.x<0?0:1
 let best=Infinity,near,hit=false,prev
 for(let i=-decision;i<=420;i++){
   const t=i*dt
   if(i>-decision)fly(b,dt)
   if(i>0)advance(s,a,t)
   const p=pose(s,t,a),r=p.bat,c=distance(b,r)
   if(!hit && c.gap<best){best=c.gap;near=frames.length}
   if(!preview && !hit && prev && c.gap<=0){
     const ux=(c.x-prev.x-c.l*prev.dx)/dt,uy=(c.y-prev.y-c.l*prev.dy)/dt
     const vn=(b.u-ux)*r.dy-(b.v-uy)*r.dx
     b.u-=1.72*vn*r.dy;b.v+=1.72*vn*r.dx
     hit=true;near=frames.length
   }
   frames.push({t,x:s.x,y:s.y,air:s.air,b:{...b},...p,c,hit})
   prev=r
   if(b.y<=.026)break
 }
 return {frames,near,hit,best}
}
