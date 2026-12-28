import {dt,contact,fly,netX,netHeight,ik,pose,clamp} from './sim.js'

// Type, preferred interception height, target x/y and flight time to the player's swing.
export const replies=[
 ['放网',1.42,-1.52,1.24,.91],
 ['高远',1.78,.31,1.92,1.40],
 ['平高',1.66,-.08,1.88,1.05],
 ['被动挑球',.72,.17,1.94,1.53],
 ['推球',1.32,-.69,1.58,.80]
]
const smooth=k=>{k=clamp(k,0,1);return k*k*(3-2*k)}
// Shoot through a target using the same drag integrator as the rest of the rally.
function aim(start,x,y,duration){
 const ticks=Math.round(duration/dt)
 const shot={...start,u:(x-start.x)/duration,v:(y-start.y)/duration+4.905*duration}
 for(let i=0;i<16;i++){
   const end={...shot}
   for(let j=0;j<ticks;j++)fly(end,dt)
   if(Math.hypot(x-end.x,y-end.y)<.008)break
   shot.u+=1.35*(x-end.x)/duration
   shot.v+=1.35*(y-end.y)/duration
 }
 if(Math.hypot(shot.u,shot.v)>24)return null
 const b={...shot},path=[{...b}]
 let cross
 for(let j=1;j<=ticks;j++){
   const prev={...b}
   fly(b,dt);path.push({...b})
   if(prev.x<netX&&b.x>=netX){
     if(Math.min(prev.y,b.y)<netHeight+.04)return null
     cross=j
   }
 }
 if(!cross||Math.hypot(x-b.x,y-b.y)>.025)return null
 const pause=Math.max(cross+1,ticks-contact)
 if(ticks-pause<102)return null
 return {path:path.slice(0,pause+1),low:clamp((1.88-y)/.62,0,1),beat:ticks-pause,elapsed:pause*dt}
}
export function serverStart(b){
 return -b.x+Math.sqrt(.89**2-(b.y-.99)**2)+.04
}
export function planReply(trial,base,random=Math.random){
 if(!trial.cleared)return null
 const options=[]
 for(const [type,height,x,y,time] of replies){
   let best=null
   for(let i=trial.near+1;i<trial.frames.length;i++){
     const b=trial.frames[i].b,seconds=(i-trial.near)*dt
     if(b.x>netX-.28||b.y<.34||b.y>1.86||b.x<netX-6.7)continue
     const stance=serverStart(b)
     const travel=Math.abs(stance-base)
     if(travel>2.45*(seconds-.10))continue
     const cost=Math.abs(b.y-height)+.15*travel
     if(!best||cost<best.cost)best={i,b,stance,cost}
   }
   if(!best)continue
   const jitter=()=>random()-.5
   const incoming=aim(best.b,x+.22*jitter(),y+.08*jitter(),time+.10*jitter())
   if(!incoming)continue
   const weight=1/(.25+best.cost)
   options.push({...incoming,type,stance:best.stance,at:best.i,weight})
 }
 let draw=random()*options.reduce((sum,r)=>sum+r.weight,0)
 return options.find(r=>(draw-=r.weight)<0)??null
}
// The opponent moves in a mirrored local frame. At contact hand + shaft
// measure 0.89 m and meet the actual cork position.
export function opponentPose(base,target,progress,phase){
 const k=smooth(progress)
 const x=base+(target.stance-base)*k
 const stride=Math.sin(4*Math.PI*k)*Math.min(.17,Math.abs(target.stance-base)*.25)
 const s={x,y:.65,feet:[x-.15+stride,x+.15-stride],lift:[Math.max(0,stride*.45),Math.max(0,-stride*.45)]}
 const ready=pose(s,0,{high:1}),p=ready.arm[0]
 const b=target.path[0]
 const strike=Math.atan2(b.y-.99,-b.x-target.stance+.04)
 const swing=Math.sin(clamp(phase/.19,-1,1)*Math.PI/2)
 const angle=strike+(b.y>1.1?1:-1)*swing*.76
 const u=Math.cos(angle),v=Math.sin(angle)
 ready.arm=ik(p,{x:p.x+.46*u,y:p.y+.46*v},.24,-1)
 const hand=ready.arm[2]
 return {...s,...ready,bat:{x:hand.x+.43*u,y:hand.y+.43*v,dx:u,dy:v}}
}
