import {hints} from './hints.js'
import {ik,pose,decision,netX,dt,contact,frontContact} from './sim.js'
import * as T from 'three'
const V=(...args)=>new T.Vector3(...args)
export function view(el){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-4,4,2,-2,.1,60)
 const renderer=new T.WebGLRenderer({canvas:el,antialias:true})

 // Court coordinates increase toward the player's baseline (screen left).
 scene.scale.x=-1
 scene.background=new T.Color(0x137d86)
 const light=new T.DirectionalLight(0xfff3de,2.25)
 light.position.set(-4,8,4);scene.add(light,new T.HemisphereLight(0xf4fbff,0x96bfde,1.8))
 function mesh(parent,geo,color,x,y,z,flat=false){
   const m=new T.Mesh(geo,new (flat?T.MeshBasicMaterial:T.MeshStandardMaterial)({color}))
   parent.add(m);m.position.set(x,y,z);return m
 }
 const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,24,18),bar=new T.CylinderGeometry(1,1,1,12)
 function box(p,c,x,y,z,w,h,d,f=true){const m=mesh(p,cube,c,x,y,z,f);m.scale.set(w,h,d);return m}
 function ball(p,c,x,y,z,r,h=r,d=r,f=false){const m=mesh(p,sphere,c,x,y,z,f);m.scale.set(r,h,d);return m}
 function rod(p,c,r,f=false){
   const m=mesh(p,bar,c,0,0,0,f)
   return (a,b)=>{m.position.lerpVectors(a,b,.5);m.scale.set(r,a.distanceTo(b),r);m.quaternion.setFromUnitVectors(V(0,1,0),b.clone().sub(a).normalize())}
 }
 const group=p=>{const g=new T.Group();p.add(g);return g}
 const white=0xffffff,navy=0x12213d,lime=0xd3ff43,blue=0x1260fe,skin=0xffac6f
 // Indoor court, net, painted back wall
 box(scene,0x137d86,0,-.06,0,30,.1,16)
 box(scene,0x16aa91,netX,-.05,0,13.4,.1,6.1)
 for(const x of [netX,-.78,3.18,3.94,-4.74])box(scene,0xc1fff0,x,.004,0,.033,.009,6.1)
 for(const z of [-3.05,-2.59,2.59,3.05])box(scene,0xcdfff0,netX,.004,z,13.4,.009,.036)
 box(scene,0xc1fff0,1.58,.004,0,4.72,.009,.034)
 box(scene,0x164877,0,9,-4.12,30,18,.1)
 box(scene,0x113756,0,.13,-4,30,.26,.15)
 box(scene,0x2876a3,0,1.92,-4,30,.075,.08)
 for(let x=-11;x<=11;x+=1.1){
   box(scene,0x1a537f,x,.95,-4,.016,1.82,.04)
   box(scene,0x8dd5e8,x,7.5,-4,1.04,10.79,.04)
   box(scene,0xb9eff5,x,2.24,-3.97,1.04,.24,.04)
 }
 for(let i=0;i<5;i++)box(scene,[0x1d588c,0x206094,0x266da1,0x3480b5,0x56b8cf][i],-5+i*.35,1.07,-3.9,.24,1.56,.05).rotation.z=-.52
 const net=group(scene);net.position.x=netX
 for(let z=-3;z<=3;z+=.09)box(net,0x103353,0,1.16,z,.008,.76,.008)
 for(let y=.78;y<1.54;y+=.085)box(net,0x103353,0,y,0,.008,.007,6.1)
 box(net,white,0,1.55,0,.04,.065,6.12)
 for(const z of [-3.05,3.05]){
   box(net,navy,0,.79,z,.082,1.58,.082,false)
   box(net,blue,0,.12,z,.27,.24,.39,false)
   box(net,lime,0,1.57,z,.09,.06,.09)
 }
 function ring(p,c,r,w){return mesh(p,new T.TorusGeometry(r,w,8,52),c,0,0,0,true)}
 function player(ghost,server=false){
   const g=group(scene),torso=group(g)
   if(server)g.scale.x=-1
   const shadow=ball(g,0x086b6a,0,.02,0,.48,.013,.24,true)
   shadow.material.transparent=true;shadow.material.opacity=.5
   ball(torso,navy,0,0,0,.137,.115,.185)
   mesh(torso,new T.CylinderGeometry(.168,.13,.34,24),server?0xf45036:blue,0,.19,0)
   box(torso,lime,0,.073,0,.257,.034,.27,false)
   ball(torso,skin,-.015,.39,0,.09,.12,.09)
   const head=group(torso);head.position.set(-.053,.542,0);head.rotation.z=-.34
   ball(head,skin,0,0,0,.202,.215,.202)
   ball(head,skin,-.191,-.026,.055,.037)
   ball(head,navy,-.152,.004,.125,.022,.036,.018)
   ball(head,white,-.163,.016,.14,.008)
   ball(head,0xff7760,-.119,-.049,.156,.032,.016,.013)
   ball(head,navy,.054,.081,0,.212,.193,.222)
   for(let i=0;i<5;i++)ball(head,navy,-.145+.073*i,.18+.035*Math.sin(i*2),.065,.096,.106,.116)
   mesh(head,new T.CylinderGeometry(.228,.228,.061,36),lime,.013,.092,0)
   ball(head,skin,.04,-.014,.206,.048,.06,.035)
   for(let i=0;i<2;i++)box(head,lime,.274,.07-i*.036,0,.16,.039,.035,false).rotation.z=-.4*i
   function limb(z,leg){
     const sizes=leg?[.08,.062,.071]:[.052,.042,.052]
     const upper=rod(g,leg?navy:(server?0xf45036:blue),sizes[0]),lower=rod(g,skin,sizes[1]),middle=ball(g,skin,0,0,0,sizes[1]),end=ball(g,leg?white:skin,0,0,0,...(leg?[.123,.065,.085]:[.058]))
     const cap=ball(g,leg?navy:(server?0xf45036:blue),0,0,0,sizes[2])
     const trim=leg?ball(g,blue,0,0,0,.124,.026,.087):null
     return points=>{
       const [a,b,c]=points.map(p=>V(p.x,p.y,z))
       upper(a,b);lower(b,c);middle.position.copy(b);cap.position.copy(a);end.position.copy(c)
       if(leg){end.position.x-=.036;trim.position.copy(end.position);trim.position.y-=.033}
     }
   }
   // Both hold the racket on their anatomical right, opposite depths.
   const side=server?-1:1
   const left=limb(-side*.11,true),right=limb(side*.11,true)
   const arm=limb(side*.2,false),free=limb(-side*.17,false)
   const racket=group(g)
   ring(racket,lime,.133,.013).scale.x=.76
   for(let i=-4;i<=4;i++){
     const h=Math.sqrt(1-(i/5)**2)
     box(racket,white,i*.02,0,0,.003,h*.26,.004)
     box(racket,white,0,i*.026,0,h*.2,.003,.003)
   }
   box(racket,navy,0,-.28,0,.014,.31,.014)
   box(racket,lime,0,-.414,0,.029,.16,.029)
   if(ghost)g.traverse(o=>{if(o.material){o.material.transparent=true;o.material.opacity=.29;o.material.color.set(0x9adfff)}})
   return f=>{
     g.visible=!!f;if(!f)return
     torso.position.set(f.hipX??f.x,f.y,0);torso.rotation.z=f.lean??0;shadow.position.x=f.x
     left(f.legs[0]);right(f.legs[1]);arm(f.arm)
     // The non-racket arm folds down as the right shoulder leads.
     const fold=server?1:Math.min(1,Math.max(0,((f.t??0)-.4)/.28))
     const elbow={x:f.arm[0].x-.24*Math.cos(.38+fold*.72),y:f.arm[0].y-.24*Math.sin(.38+fold*.72)}
     free(f.freeArm??[f.arm[0],elbow,{x:elbow.x-.24*Math.cos(.84-1.39*fold),y:elbow.y+.24*Math.sin(.84-1.39*fold)}])
     racket.position.set(f.bat.x,f.bat.y,side*.2);racket.rotation.z=Math.atan2(-f.bat.dx,f.bat.dy);racket.rotation.y=.54
   }
 }
 const main=player(false),ghost=player(true),server=player(false,true)
 const bird=group(scene)
 mesh(bird,new T.CylinderGeometry(.085,.035,.146,14,1,true),white,0,.09,0,true)
 ball(bird,0xffdd3b,0,0,0,.045,.045,.045,true)
 box(bird,navy,0,.033,0,.083,.022,.075)
 for(let i=-2;i<=2;i++)box(bird,0x9acde3,i*.026,.096,.054,.005,.125,.004).rotation.z=-i*.11
 const halo=ring(bird,0xffed64,.132,.006)
 halo.material.transparent=true;halo.material.opacity=.65
 const com=ball(scene,0xff7838,0,0,0,.04,.04,.04,true),border=ring(scene,white,.044,.007)
 const reach=group(scene)
 for(let i=-10;i<=-2;i++){
   const t=i*.088
   const m=box(reach,0x91f5ed,.91*Math.sin(t),.91*Math.cos(t),0,.043,.009,.01)
   m.rotation.z=-t
 }
 const dots=(n,color,size)=>Array.from({length:n},()=>ball(scene,color,0,0,0,size,size,size,true))
 const path=dots(45,0xffe85a,.022),trail=dots(42,0xff8b46,.016)
 const outgoing=dots(56,0xbaff75,.023)
 const netMark=ring(scene,0xff573c,.115,.022)
 const landing=ring(scene,0xbaff75,.19,.021);landing.rotation.x=Math.PI/2
 const warning=ring(scene,0xff482c,.088,.018)
 const shoulderGuide=dots(10,0xaffff4,.011)
 const gap=rod(scene,0xff7950,.015,true)
 const spot=ring(scene,0xffed54,.088,.015)
 const base=ring(scene,lime,.32,.017);base.rotation.x=Math.PI/2
 const grip=ring(scene,white,.186,.008)
 const support=rod(scene,lime,.017,true)
 let w,h,width,height,cx
 function resize(){
   w=el.clientWidth;h=el.clientHeight
   renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(3200000/(w*h))))
   renderer.setSize(w,h,false)
 }
 function frameCamera(progress,wideShot,top,stance,landingX){
   const k=progress*progress*(3-2*progress)
   const wide=w/h>=1.1
   const full=Math.max(8.65,stance+3.6,w/h*4.24),close=wide?full:Math.max(5.55,w/h*4.55)
   width=full+(close-full)*k;height=width*h/w;cx=wide?2.55-width/2:-1.66+.87*k
   const room=Math.max(0,top-3.16)
   const expanded=Math.max(width,10.6,(4.4+room)*w/h,3.35-landingX)
   width+=(expanded-width)*wideShot
   height=width*h/w
   cx+=(2.55-expanded/2-cx)*wideShot
   Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2})
   const cy=1.33+room*.5
   camera.position.set(-cx,cy+2.7,10);camera.lookAt(-cx,cy,0);camera.updateProjectionMatrix()
 }
 new ResizeObserver(resize).observe(el);resize()
 function project(x,y,z=0){
   const p=V(-x,y,z).project(camera)
   return [(p.x+1)*w/2,(1-p.y)*h/2]
 }
 const hud=hints(renderer,el,project)
 function draw(f,other,frames,i,edit,stop,a,windup,controls){
   const {trial,opponent,reply}=controls
   const setup=controls.mode==='setup'
   const movingAway=i>=trial.near&&trial.hit&&!edit
   const wideShot=trial.service?1:controls.mode==='intro'&&a.feed?.path?1-i/decision:
     stop&&trial.hit?1:movingAway?Math.min(1,(i-trial.near)/55):0
   const end=reply?.at??frames.length-1
   const high=trial.service||stop||movingAway
   const top=high?frames.slice(trial.near,end+1).reduce((y,g)=>Math.max(y,g.b.y),0):
     frames.slice(i,i+contact).reduce((y,g)=>Math.max(y,g.b.y),0)
   frameCamera(Math.min(i/decision,1),wideShot,top,controls.base,frames[end].b.x)
   let red=opponent.start??opponent.move
   if(opponent){
     const {move,mix}=opponent
     if(mix<1){
       const theta=Math.atan2(red.bat.dy,red.bat.dx),dest=Math.atan2(move.bat.dy,move.bat.dx)
       const angle=theta+Math.atan2(Math.sin(dest-theta),Math.cos(dest-theta))*mix
       const dx=Math.cos(angle),dy=Math.sin(angle),p=move.arm[0]
       move.arm=ik(p,{x:p.x+.46*dx,y:p.y+.46*dy},.24,-1)
       move.bat={x:p.x+.89*dx,y:p.y+.89*dy,dx,dy}
     }
     red=move
   }
   server(red)
   const feedback=stop||(!trial.service&&i>=trial.near&&i<trial.near+35&&f.hit)
   halo.visible=feedback
   main(f);ghost(other)
   const bat=edit&&other?other.bat:f.bat
   grip.visible=edit||setup
   grip.position.set(bat.x,bat.y,.25)
   const at=edit&&Number.isFinite(a.jump)?frames[decision+Math.round(a.jump/dt)].b:null
   const timing=at?project(at.x,at.y-.4,.26):null
   const color=(trial.service||frontContact(f))&&trial.cleared?lime:0xff8152
   halo.material.color.set(color);spot.material.color.set(color)
   shoulderGuide.forEach((m,j)=>{
     m.visible=feedback&&!trial.service
     m.position.set(f.arm[0].x,f.arm[0].y+.08+j*.102,.21)
   })
   const b=f.b
   let depth=trial.service ? .2 : -.2+.4*Math.min(1,i/(2*decision))
   if(trial.service&&i<trial.near)depth=-.17+.37*i/trial.near
   if(a.feed?.opening&&windup<0)depth=-.2+.37*Math.min(1,-windup/.24)
   if(reply&&i>=trial.near)depth=.2-.4*(i-trial.near)/(reply.at-trial.near)
   bird.position.set(b.x,b.y,depth);bird.rotation.z=Math.atan2(b.u,-b.v)
   com.position.set(f.massX,f.y,.31);border.position.copy(com.position)
   warning.visible=!!f.risk;warning.position.copy(com.position)
   com.material.color.set(f.risk?0xff3217:0xff7838)
   outgoing.forEach((m,j)=>{
     m.visible=(setup||stop)&&trial.hit
     if(m.visible){
       const pt=frames[trial.near+Math.round((j+1)*(end-trial.near)/outgoing.length)].b
       m.position.set(pt.x,pt.y,.22)
       m.material.color.set(color)
     }
   })
   netMark.visible=trial.netIndex>=0&&(setup||stop||i>=trial.netIndex)
   if(netMark.visible)netMark.position.set(netX,frames[trial.netIndex].b.y,.32)
   landing.visible=(setup||stop)&&trial.hit
   landing.material.color.set(color);landing.position.set(frames[end].b.x,.04,.18)
   const guide=edit&&other?other:f
   reach.visible=(edit||stop&&!trial.service)&&a.feed?.type!=='放网';reach.position.set(guide.arm[0].x,guide.arm[0].y,.2)
   base.visible=edit;base.position.set(a.x,.035,0)
   const [p,q]=f.legs.map(l=>V(l[2].x,.036,.12))
   support(p,f.air?p:q)
   path.forEach((m,j)=>{
     const t=edit?i+7*j:Math.max(0,i-132)+j*4,pt=frames[t]
     m.visible=!setup&&!!pt&&(edit?!pt.hit:t<=i)
     if(m.visible)m.position.set(pt.b.x,pt.b.y,.19)
   })
   trail.forEach((m,j)=>{
     const pt=frames[decision+j*6];m.visible=!!pt&&decision+j*6<i
     if(m.visible)m.position.set(pt.massX,pt.y,.28)
   })
   spot.visible=stop
   spot.position.set(b.x,b.y,.2)
   const v=V(b.x,b.y,.3)
   gap(v,stop&&!trial.service?V(f.c.x,f.c.y,.3):v)
   renderer.render(scene,camera)
   hud.draw({...controls,bat,a,timing,ball:b})
   return bat
 }
 return {draw,pick:hud.pick,project,x:px=>cx-(px/w-.5)*width}
}
