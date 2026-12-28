import {hints} from './hints.js'
import {ik,pose,decision,netX,dt,contact} from './sim.js'
import * as T from 'three'
const V=(...args)=>new T.Vector3(...args)
export function view(el){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-4,4,2,-2,.1,60)
 const renderer=new T.WebGLRenderer({canvas:el,antialias:true})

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
     const upper=rod(g,leg?navy:blue,sizes[0]),lower=rod(g,skin,sizes[1]),middle=ball(g,skin,0,0,0,sizes[1]),end=ball(g,leg?white:skin,0,0,0,...(leg?[.123,.065,.085]:[.058]))
     const cap=ball(g,leg?navy:blue,0,0,0,sizes[2])
     const trim=leg?ball(g,blue,0,0,0,.124,.026,.087):null
     return points=>{
       const [a,b,c]=points.map(p=>V(p.x,p.y,z))
       upper(a,b);lower(b,c);middle.position.copy(b);cap.position.copy(a);end.position.copy(c)
       if(leg){end.position.x-=.036;trim.position.copy(end.position);trim.position.y-=.033}
     }
   }
   const left=limb(-.11,true),right=limb(.11,true),arm=limb(.2,false),free=limb(-.17,false)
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
     torso.position.set(f.x,f.y,0);shadow.position.x=f.x
     left(f.legs[0]);right(f.legs[1]);arm(f.arm)
     free([f.arm[0],{x:f.x-.26,y:f.y+.25},{x:f.x-.41,y:f.y+.42}])
     racket.position.set(f.bat.x,f.bat.y,.205);racket.rotation.z=Math.atan2(-f.bat.dx,f.bat.dy);racket.rotation.y=.54
   }
 }
 const main=player(false),ghost=player(true),server=player(false,true)
 function serve(b,time){
   // Mirrored local frame. Rotate the racket through the launch point.
   const dy=b.y-.99,dx=-Math.sqrt(.89**2-dy**2)
   const x=-b.x-dx+.04
   const actor={x,y:.65,feet:[x-.15,x+.15]}
   const ready=pose(actor,0,{high:1})
   const phase=Math.max(-1,Math.min(1,time/.38))
   const theta=Math.atan2(dy,dx)-Math.sin(phase*Math.PI/2)*.74
   const u=Math.cos(theta),v=Math.sin(theta),p=ready.arm[0]
   ready.arm=ik(p,{x:p.x+.46*u,y:p.y+.46*v},.24,-1)
   const hand=ready.arm[2]
   server({...actor,...ready,bat:{x:hand.x+.43*u,y:hand.y+.43*v,dx:u,dy:v}})
   return -x
 }
 const bird=group(scene)
 mesh(bird,new T.CylinderGeometry(.085,.035,.146,14,1,true),white,0,.09,0,true)
 ball(bird,0xffdd3b,0,0,0,.045,.045,.045,true)
 box(bird,navy,0,.033,0,.083,.022,.075)
 for(let i=-2;i<=2;i++)box(bird,0x9acde3,i*.026,.096,.054,.005,.125,.004).rotation.z=-i*.11
 const halo=ring(bird,0xffed64,.132,.006)
 halo.material.transparent=true;halo.material.opacity=.65
 const com=ball(scene,0xff7838,0,0,0,.04,.04,.04,true),border=ring(scene,white,.044,.007)
 const reach=group(scene)
 for(let i=-12;i<12;i++){
   const t=i*.088
   const m=box(reach,0x91f5ed,.91*Math.sin(t),.91*Math.cos(t),0,.043,.009,.01)
   m.rotation.z=-t
 }
 const dots=(n,color,size)=>Array.from({length:n},()=>ball(scene,color,0,0,0,size,size,size,true))
 const path=dots(45,0xffe85a,.022),trail=dots(42,0xff8b46,.016)
 const gap=rod(scene,0xff7950,.015,true)
 const spot=ring(scene,0xffed54,.088,.015)
 const base=ring(scene,lime,.32,.017);base.rotation.x=Math.PI/2
 const cue=group(scene)
 for(const side of [-1,1]){
   const stroke=box(cue,lime,.061*side,0,0,.16,.038,.022)
   stroke.rotation.z=-side*.62
 }
 const grip=ring(scene,white,.186,.008)
 const support=rod(scene,lime,.017,true)
 let w,h,width,height,cx
 function resize(){
   w=el.clientWidth;h=el.clientHeight
   renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(3200000/(w*h))))
   renderer.setSize(w,h,false)
 }
 function frameCamera(progress){
   const k=progress*progress*(3-2*progress)
   const wide=w/h>=1.1
   const full=Math.max(8.65,w/h*4.24),close=wide?full:Math.max(5.55,w/h*4.55)
   width=full+(close-full)*k;height=width*h/w;cx=-1.66+(wide?0:.87*k)
   Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2})
   camera.position.set(cx,4.03,10);camera.lookAt(cx,1.33,0);camera.updateProjectionMatrix()
 }
 new ResizeObserver(resize).observe(el);resize()
 function project(x,y,z=0){
   const p=V(x,y,z).project(camera)
   return [(p.x+1)*w/2,(1-p.y)*h/2]
 }
 const hud=hints(renderer,el,project)
 function draw(f,other,frames,i,edit,stop,a,windup,controls){
   frameCamera(Math.min(i/decision,1))
   const opponent=serve(frames[0].b,windup<0?windup:i/120)
   halo.visible=windup>=0
   main(f);ghost(other)
   const bat=edit&&other?other.bat:f.bat
   grip.visible=edit
   grip.position.set(bat.x,bat.y,.25)
   cue.visible=edit&&isFinite(a.jump)
   if(cue.visible){
     const at=frames[decision+Math.round(a.jump/dt)].b
     cue.position.set(at.x,at.y-.25,.31)
   }
   halo.material.color.set(stop?(f.hit?lime:0xff8152):0xffed64)
   halo.scale.setScalar(edit?1.45:1)
   const b=f.b
   bird.position.set(b.x,b.y,.26);bird.rotation.z=Math.atan2(b.u,-b.v)
   com.position.set(f.x,f.y,.31);border.position.copy(com.position)
   reach.visible=edit||stop;reach.position.set(f.x-.04,f.y+.34,-.24)
   base.visible=edit;base.position.set(a.x,.035,0)
   const [p,q]=f.legs.map(l=>V(l[2].x,.036,.12))
   support(p,f.air?p:q)
   path.forEach((m,j)=>{
     const t=edit?i+7*j:Math.max(0,i-132)+j*4,pt=frames[t]
     m.visible=!!pt&&(edit?!pt.hit:t<=i)
     if(m.visible)m.position.set(pt.b.x,pt.b.y,.19)
   })
   trail.forEach((m,j)=>{
     const pt=frames[decision+j*6];m.visible=!!pt&&decision+j*6<i
     if(m.visible)m.position.set(pt.x,pt.y,.28)
   })
   spot.visible=stop||edit
   const target=edit?frames[decision+contact].b:b
   spot.position.set(target.x,target.y,.29)
   const v=V(b.x,b.y,.3)
   gap(v,stop?V(f.c.x,f.c.y,.3):v)
   renderer.render(scene,camera)
   hud.draw({...controls,bat,a,opponent})
   return bat
 }
 return {draw,pick:hud.pick,project,x:px=>cx+(px/w-.5)*width}
}
