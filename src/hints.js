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
 else if(kind==='arrow')line('M56 29L37 47L56 65',navy,10)
 else if(kind==='switch')line('M24 37H69L57 25 M72 57H27L39 69',navy,7)
 else{
   // Tap hand, with the selected takeoff option below it.
   line('M38 58L26 43Q25 36 32 38L40 44V23Q45 15 50 23V36Q67 35 68 43L64 59 M31 24L27 20M59 24L63 20',navy,5)
   for(let i=0;i<3;i++)circle(34+i*14,70,i===Number(kind)?5:3,i===Number(kind)?navy:'#88ac3d')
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
 function draw({mode,paused,a,bat,pulse,jumpIndex,opponent}){
   const w=canvas.clientWidth,h=canvas.clientHeight
   camera.right=w;camera.top=h;camera.updateProjectionMatrix()
   used=0;zones.length=0
   const scale=Math.max(.68,Math.min(1,Math.min(w,h)/740))
   const playSize=96*scale,edge=playSize*.5+Math.max(18,28*scale)
   const active=paused||mode==='edit'||mode==='result'
   add(mode==='result'?'retry':active?'play':'pause','control',w-edge,h-edge,playSize*(active?1+.08*pulse:.82))
   if(mode==='edit'){
     const [fx,fy]=project(a.x,0)
     const [rx,ry]=project(bat.x,bat.y,.22)
     const [px,py]=project(0,.77)
     const [ox,oy]=project(opponent,1.83)
     const unit=project(1,0)[0]-project(0,0)[0]
     const size=44*scale
     for(const d of [-1,1]){
       const span=Math.max(.34*unit+size*.55,43*scale)+pulse*6
       add('arrow',d===1?'right':'left',fx+d*span,fy,size,d===1?Math.PI:0)
       const dy=Math.max(.19*unit+size*.55,42*scale)+pulse*6
       add('arrow',d===1?'down':'up',Math.min(w-size*.55,rx),ry+d*dy,size,d===1?Math.PI/2:-Math.PI/2)
     }
     add(String(jumpIndex),'jump',px-Math.max(58*scale,.57*unit),py,60*scale)
     if(ox>26)add('switch','opponent',ox,oy,52*scale)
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
