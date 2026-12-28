import * as T from 'three'

// Screen-space sprites share the WebGL canvas. Use the same anchors for hit testing.
const navy='#102d49', lime='#d6ff4d'
function icon(kind){
 const image=document.createElement('canvas')
 image.width=image.height=192
 const c=image.getContext('2d')
 c.scale(2,2)
 c.lineCap=c.lineJoin='round'
 function circle(x,y,r,color){
   c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
 }
 function line(path,color=navy,width=6){
   c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path))
 }
 if(kind.startsWith('arc')){
   const k=Number(kind[3]),active=kind.endsWith('+')
   circle(48,48,45,navy)
   circle(48,48,41,active?lime:'white')
   line('M18 65 H78 M48 65 V48',navy,3)
   line(['M18 55 Q46 -8 78 49','M18 52 Q46 29 78 39','M18 52 Q45 16 59 60'][k],navy,4)
   circle([78,78,59][k],[49,39,60][k],5,navy)
 }else if(kind==='prints'){
   for(const d of [-1,1]){
     c.save()
     c.translate(48+17*d,48+6*d);c.rotate(d*.2)
     c.fillStyle=lime;c.strokeStyle=navy;c.lineWidth=3
     for(const [y,r] of [[-10,17],[14,8]]){
       c.beginPath();c.ellipse(0,y,10,r,0,0,Math.PI*2);c.fill();c.stroke()
     }
     c.restore()
   }
 }else if(kind==='guide'){
   const path='M49 21L21 48L49 75M24 48H78'
   line(path,navy,15);line(path,lime,8)
 }else if(kind==='timing'){
   line('M30 27L10 48L30 69 M66 27L86 48L66 69',navy,14)
   line('M30 27L10 48L30 69 M66 27L86 48L66 69',lime,7)
   circle(48,48,15,navy);circle(48,48,10,lime)
 }else{
 const main=['play','pause','retry'].includes(kind)
 const bg=kind==='pause'?navy:lime
 circle(48,51,43,'#09294488')
 circle(48,47,43,main?'white':navy)
 circle(48,47,main?40:38,bg)
 if(kind==='play'){
   const triangle='M38 29 L66 47 L38 65 Z'
   line(triangle);c.fillStyle=navy;c.fill(new Path2D(triangle))
 }else if(kind==='pause')line('M39 31V63 M57 31V63','white',10)
 else if(kind==='retry')line('M26 43 A22 22 0 1 1 30 60 M24 26L25 45L43 40',navy,7)
 }
 const map=new T.CanvasTexture(image)
 map.colorSpace=T.SRGBColorSpace
 return map
}

export function hints(renderer,canvas,project){
 const layer=new T.Scene(),camera=new T.OrthographicCamera(0,1,1,0,0,10)
 camera.position.z=1
 const maps=new Map(),sprites=[],zones=[]
 let used
 function add(kind,key,x,y,size,angle=0){
   if(!maps.has(kind))maps.set(kind,icon(kind))
   if(!sprites[used]){
     const s=new T.Sprite(new T.SpriteMaterial({depthTest:false,depthWrite:false}))
     sprites.push(s);layer.add(s)
   }
   const s=sprites[used++]
   s.visible=true;s.material.map=maps.get(kind);s.material.rotation=angle
   s.position.set(x,canvas.clientHeight-y,0);s.scale.set(size,size,1)
   zones.push({key,x,y,r:Math.max(24,size*.51)})
 }
 function draw({mode,paused,a,bat,pulse,timing,preset,ball}){
   const w=canvas.clientWidth,h=canvas.clientHeight
   camera.right=w;camera.top=h;camera.updateProjectionMatrix()
   used=0;zones.length=0
   const scale=Math.max(.68,Math.min(1,Math.min(w,h)/740))
   const playSize=96*scale,edge=playSize*.5+Math.max(18,28*scale)
   const active=paused||mode==='setup'||mode==='edit'||mode==='result'
   add(mode==='result'?'retry':active?'play':'pause','control',w-edge,h-edge,playSize*(active?1+.08*pulse:.82))
   if(mode==='setup'){
     const gap=76*scale
     for(let i=0;i<3;i++)add('arc'+i+(preset===i?'+':''),'serve'+i,w/2+(i-1)*gap,25+34*scale,66*scale)
     for(const [p,key,z] of [[ball,'hold',-.17],[bat,'draw',.2]]){
       const [x,y]=project(p.x,p.y,z)
       for(const d of [-1,1]){
         const span=(45+pulse*7)*scale
         add('guide',key,x,y+d*span,34*scale,d===1?Math.PI/2:-Math.PI/2)
         if(key==='draw')add('guide',key,x+d*span,y,34*scale,d===1?Math.PI:0)
       }
     }
   }
   if(mode==='edit'){
     const [fx,fy]=project(a.x,0)
     const [rx,ry]=project(bat.x,bat.y,.22)
     const [px,py]=project(0,.93)
     const unit=Math.abs(project(1,0)[0]-project(0,0)[0])
     const size=36*scale
     add('prints','feet',fx,fy+36*scale,62*scale)
     for(const d of [-1,1]){
       add('guide','feet',fx+d*(36+pulse*9)*scale,fy+36*scale,size,d===1?Math.PI:0)
       const dy=Math.max(.19*unit+size*.52,40*scale)+pulse*6
       add('guide','arm',rx,ry+d*dy,size,d===1?Math.PI/2:-Math.PI/2)
     }
     const up=!Number.isFinite(a.jump)
     add('guide','jump',px+Math.max(.54*unit,44*scale),py+(up?-1:1)*pulse*12,48*scale,up?-Math.PI/2:Math.PI/2)
     if(timing)add('timing','timing',...timing,58*scale)
   }
   for(let i=used;i<sprites.length;i++)sprites[i].visible=false
   renderer.autoClear=false
   renderer.render(layer,camera)
   renderer.autoClear=true
 }
 function pick(x,y){
   return zones.find(z=>Math.hypot(x-z.x,y-z.y)<=z.r)?.key
 }
 return {draw,pick}
}
