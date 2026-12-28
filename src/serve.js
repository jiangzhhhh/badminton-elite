import {dt,ik,pose,clamp,fly,netX,netHeight,contact} from './sim.js'
const strikeTick=58,swing=strikeTick*dt
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
// Forehand only: backswing arc, wrist opening and release height.
export const serves=[
 ['高远',2.13,1.11,1.04],
 ['平快',2.45,.68,1.04],
 ['小球',1.36,.94,1.04]
]
export function setup(index=0,randomness=0){
 const [name,draw,open,hand]=serves[index]
 const vary=()=>randomness*(Math.random()-.5)
 return {name,draw:draw+.1*vary(),open:open+.035*vary(),hand:hand+.024*vary()}
}
export function stance(x){
 const s={x,y:.65,feet:[x-.15,x+.15],u:0}
 return {...s,t:0,...pose(s,0,{high:1})}
}
function forehand(params,t,red){
 const x=red?-2*netX:0,s=stance(x),p=s.arm[0]
 const {draw,hand,open}=params
 const fall=4.905*(strikeTick*dt)**2
 const drop=p.y-hand+fall,span=.415,r=Math.hypot(drop,span)
 const angle=Math.atan2(span,drop)-draw*(1-(t/swing)**1.35)
 const rotation=t<strikeTick*dt?angle:Math.atan2(span,drop)+.98*Math.sin(Math.min(Math.PI/2,(t-strikeTick*dt)*draw*1.35/swing))
 const dx=-Math.sin(rotation),dy=-Math.cos(rotation)
 const shaft=rotation-(1.51-open)*.72
 const u=-Math.sin(shaft),v=-Math.cos(shaft)
 const arm=ik(p,{x:p.x+r*dx-.43*u,y:p.y+r*dy-.43*v},.24,-1)
 const bat={x:arm[2].x+.43*u,y:arm[2].y+.43*v,dx:u,dy:v}
 const release=smooth(t/.25)
 const freeArm=ik(p,{x:p.x-span+.16*release,y:hand-.33*release},.24,1)
 return {...s,arm,bat,freeArm,t}
}
export function service(params,red=false){
 const frames=[]
 let b,netIndex=-1,cross=-1
 const sign=red?-1:1
 for(let i=0;i<620;i++){
   const t=i*dt,f=forehand(params,t,red)
   if(i<=strikeTick){
     b={x:sign*(f.arm[0].x-.415),y:params.hand-4.905*t*t,u:0,v:-9.81*t}
     if(i===strikeTick){
       const prev=frames.at(-1).bat
       const nx=-Math.cos(params.open),ny=Math.sin(params.open)
       const vn=(f.bat.x-prev.x)/dt*nx+((f.bat.y-prev.y)/dt-b.v)*ny
       b.u=sign*nx*1.72*vn;b.v+=ny*1.72*vn
     }
   }else{
     const prev={...b}
     fly(b,dt)
     if(cross<0&&sign*(b.x-netX)<=0){
       cross=i
       if(Math.min(prev.y,b.y)<netHeight+.026){
         netIndex=i;b.x=netX+sign*.026;b.u*=-.05;b.v*=.17
       }
     }
   }
   frames.push({...f,b:{...b},hit:i>=strikeTick,c:{x:sign*f.bat.x,y:f.bat.y}})
   if(b.y<.026)break
 }
 return {frames,near:strikeTick,hit:true,cleared:cross>=0&&netIndex<0,cross,netIndex,service:true,red,params}
}

// Stop just beyond the net. Reuse the physical service path for the receiver.
export function receiveService(trial){
 if(!trial.cleared)return null
 const {frames,near,cross}=trial
 const short=frames.at(-1).b.x<-.3
 const fast=frames[near].b.u>8
 const target=short?-1.46:fast?-.4:-.16
 const arrival=frames.findIndex((f,i)=>i>cross&&f.b.x>=target)
 const tick=arrival<0?frames.length-50:arrival
 const pause=Math.max(cross+2,tick-contact)
 return {path:frames.slice(near,pause+1).map(f=>f.b),elapsed:(pause-near)*dt,
   low:clamp((1.84-frames[tick].b.y)/.59,0,1),beat:clamp(tick-pause,78,contact),stance:-2*netX,opening:trial,
   type:short?'放网':fast?'平快':'高远'}
}
