import * as T from 'three'
import { V } from '../core/math.js'
import { Shapes, shaded } from './geometry.js'
import skyURL from '../../assets/bay.webp'

const sampleSky = `
  uniform sampler2D panorama;
  vec3 sky(vec3 d){
    float yaw=atan(d.x,-d.z);
    float h=asin(clamp(d.y,-.999,.999));
    float u=.694+(yaw-1.053)*.424;
    float v=.391+(h-.071)*1.105;
    u=1.-abs(mod(u,2.)-1.);
    vec3 ink=texture2D(panorama,vec2(u,clamp(v,.001,.999))).rgb;
    return mix(ink,vec3(.078,.172,.305),smoothstep(.92,1.26,v));
  }
`
function court(scene, panorama) {
  const floor = new T.Mesh(
    new T.PlaneGeometry(25.38, 19.43),
    new T.ShaderMaterial({
      uniforms: { panorama: { value: panorama } },
      vertexShader: `
      varying vec3 wp;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        wp=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
      fragmentShader:
        sampleSky +
        `
      varying vec3 wp;
      float line(float s,float width){
        float blur=max(.001,fwidth(s)*.64);
        return 1.-smoothstep(width-blur,width+blur,abs(s));
      }
      float hash(vec2 a){
        vec3 p=fract(vec3(a.xyx)*vec3(.1031,.103,.0973));
        p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
      }
      float band(float x,float w,float t){
        return 1.-smoothstep(w,w+t,abs(fract(x)-.5));
      }
      void main(){
        vec2 xz=wp.xz;
        vec2 a=abs(xz);
        vec3 dir=normalize(wp-cameraPosition);
        float mat=step(a.x,7.92)*step(a.y,4.13);
        float field=step(a.x,6.7)*step(a.y,3.05);
        float horizontal=max(line(a.y-3.03,.021),line(a.y-2.57,.021));
        float vertical=max(max(line(a.x-1.998,.021),line(a.x-5.92,.021)),line(a.x-6.68,.021));
        float lines=field*max(max(horizontal,vertical),line(a.y,.02)*step(1.98,a.x));
        float shine=hash(floor(xz*300.));
        float grain=hash(floor(vec2(xz.x*.81,xz.y*62.)));
        float seam=band(xz.y/.162,.009,.018);
        vec3 wood=mix(vec3(.23,.155,.18),vec3(.35,.262,.235),grain*.17+.5-.15*seam);
        vec3 green=mix(vec3(.043,.248,.278),vec3(.044,.434,.421),field);
        green+=.012*sin(xz.y*26.)*.26;
        vec3 base=mix(wood,green,mat);
        base=mix(base,vec3(.84,.937,.86),lines*.91);
        // Soft diagonal pools cast by the real window bays and roof beams.
        float rail=xz.y+.478*xz.x;
        float pane=band((rail+.3)/3.75,.39,.046);
        float shafts=band((rail-.02)/1.875,.442,.045);
        float zone=smoothstep(-1.4,2.,xz.x-.55*xz.y+4.3);
        float daylight=zone*(.22+.78*pane)*(.19+.81*shafts);
        daylight*=1.-.25*smoothstep(2.4,5.,a.y);
        vec3 c=base*(vec3(.56,.715,.838)+.26*daylight)+vec3(.012,.029,.065);
        c+=daylight*vec3(.29,.142,.046)*(.79+.036*shine+.088*grain);
        vec3 r=dir*vec3(1.,-1.,1.);
        float gate=max(0.,1.-abs(atan(r.x,-r.z)-1.053));
        float glow=pow(gate,13.);
        float horizon=smoothstep(0.,.48,1.-r.y);
        float spec=pow(1.-abs(r.y),3.);
        float ripples=(.65+.055*shine+.08*grain);
        vec3 refl=sky(normalize(r+vec3((shine-.5)*.046,(grain-.5)*.065,0.)));
        c+=spec*refl*(.18+.31*glow)*ripples;
        c+=glow*vec3(.63,.33,.132)*(.25+.47*daylight)*ripples*smoothstep(-.1,.94,1.-r.y);
        c+=.012*(shine-.5);
        c*=1.-.52*smoothstep(3.3,7.,a.y)-.36*smoothstep(7.2,10.6,a.x);
        // The net and its two weighted bases share the athletes' shadow angle.
        vec2 feet=vec2(a.x,a.y-3.05);
        float baseShade=1.-smoothstep(.015,.28,length(max(abs(feet)-vec2(.13,.18),0.)));
        float stem=0.;
        for(int i=0;i<2;i++){
          float endZ=float(i)*6.1-3.05;
          vec2 aPost=xz-vec2(0.,endZ);
          vec2 axis=vec2(-1.65,.78);
          float height=clamp(dot(aPost,axis)/dot(axis,axis),0.,1.55);
          float width=.022+.032*height;
          stem+=1.-smoothstep(max(.0,.043-width),.043+width,length(aPost-height*axis));
        }
        float insidePost=1.-smoothstep(2.97,3.14,abs(xz.y+xz.x*.4727));
        float netShade=(line(xz.x+2.53,.045)*.23+line(xz.x+1.28,.032)*.09
          +.12*smoothstep(1.24,1.33,-xz.x)*(1.-smoothstep(2.45,2.56,-xz.x)))*insidePost;
        float seats=(1.-smoothstep(.07,.47,abs(xz.y+4.8)))*step(.17,fract((xz.x+2.95)/5.9))*step(fract((xz.x+2.95)/5.9),.83);
        c=mix(c,vec3(.009,.039,.085),clamp(baseShade*.76+stem*.33+netShade+seats*.48,0.,.83));
        gl_FragColor=vec4(c,1.);
      }`,
    })
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.z = 1.94
  scene.add(floor)
}

function net(scene) {
  const s = new Shapes()
  for (const z of [-3.05, 3.05]) {
    s.block(0x102239, 0, 0.074, z, 0.29, 0.148, 0.42)
      .block(0x325789, 0, 0.105, z, 0.228, 0.14, 0.335)
      .block(0x0d1f31, 0, 0.76, z, 0.049, 1.52, 0.056)
      .block(0x19869c, 0, 0.752, z, 0.068, 1.12, 0.073)
      .block(0xfaffed, 0, 1.555, z, 0.07, 0.038, 0.076)
      .block(0xb0ed3a, 0, 1.297, z, 0.074, 0.025, 0.079)
    for (const i of [-1, 1])
      s.tube(0x0b171f, V(-0.098, 0.04, z + i * 0.205), V(-0.098, 0.04, z + i * 0.18), 0.04)
  }
  s.build(shaded(), scene)
  // One sagging strip with an anti-aliased woven grid, not thousands of lines.
  const g = new T.PlaneGeometry(6.1, 0.76, 56, 1)
  const a = g.attributes.position
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i)
    a.setY(i, a.getY(i) + 1.524 - 0.38 + 0.026 * (x / 3.05) ** 2)
  }
  const surface = new T.Mesh(
    g,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 mat;
      void main(){mat=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
      varying vec2 mat;
      void main(){
        vec2 p=mat*vec2(174.,22.);
        vec2 fw=fwidth(p);
        vec2 lines=vec2(1.)-smoothstep(vec2(.022),vec2(.024)+fw*.62,abs(fract(p)-.5));
        float w=max(lines.x,lines.y);
        float top=smoothstep(.948,.956,mat.y);
        float bottom=1.-smoothstep(.008,.017,mat.y);
        vec3 c=mix(vec3(.018,.069,.13),vec3(.968,.94,.82),top+.55*bottom);
        float opacity=.048+.24*w+.48*bottom+.9*top;
        gl_FragColor=vec4(c,opacity);
      }`,
    })
  )
  surface.rotation.y = Math.PI / 2
  surface.renderOrder = 4
  scene.add(surface)
}

function word(scene, text, p, wide, tall, angle = 0, tint = '#b1d2d9', bold = 800) {
  const image = document.createElement('canvas')
  image.width = 1024
  image.height = 160
  const c = image.getContext('2d')
  c.font = 'italic ' + bold + ' 132px Arial, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = tint
  c.fillText(text, 512, 88, 1010)
  const tx = new T.CanvasTexture(image)
  tx.colorSpace = T.SRGBColorSpace
  const mesh = new T.Mesh(
    new T.PlaneGeometry(wide, tall),
    new T.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })
  )
  mesh.position.copy(p)
  mesh.rotation.y = angle
  scene.add(mesh)
}
function architecture(scene, roof) {
  const trusses = new Shapes(), lamps = new Shapes()
  const frame = new Shapes(),
    lit = new Shapes()
  const steel = 0x28425b,
    deep = 0x142538,
    edge = 0x607180,
    foam = 0x17374e
  const columns = [-11.9, -7.7, -3.5, 0.7, 4.9, 9.1, 12.6]
  for (const z of [-7.7]) {
    const side = Math.sign(z)
    frame
      .block(foam, 0, 0.54, z, 26, 1.08, 0.26)
      .block(deep, 0, 0.105, z - side * 0.135, 26, 0.139, 0.026)
      .block(steel, 0, 1.1, z, 26, 0.12, 0.37)
      .block(steel, 0, 7.82, z, 26, 0.58, 0.38)
    lit.block(0xffda99, 0, 1.083, z - side * 0.21, 26, 0.016, 0.015)
    for (let j = 0; j < columns.length; j++) {
      const x = columns[j]
      frame
        .block(deep, x, 4.55, z, 0.105, 9.1, 0.204)
        .block(0x455467, x - 0.07, 4.76, z - side * 0.202, 0.021, 8.8, 0.031)
        .block(edge, x, 1.2, z, 0.24, 0.24, 0.49)
        .block(steel, x, 6.91, z, 0.252, 0.22, 0.49)
      trusses.bar(steel, V(x, 5.92, z), V(x, 8.98, z - side * 3.5), 0.168, 0.18)
      if (j === columns.length - 1) continue
      for (let i = 1; i <= 2; i++) {
        const line = x + ((columns[j + 1] - x) * i) / 3
        frame.block(steel, line, 4.23, z, 0.029, 6.57, 0.05)
      }
    }
    for (const y of [1.48, 5.63, 7.28]) frame.block(steel, 0, y, z, 26, 0.045, 0.064)
    for (let j = 0; j < 20; j++)
      frame.block(j % 2 ? 0x1f3c55 : 0x203f59, j * 1.32 - 12, 0.535, z - side * 0.154, 1.305, 0.88, 0.04)
  }
  // Extend the return wall past the back-court camera frustum.
  frame
    .block(deep, 12.6, 0.68, 10, 0.34, 1.36, 4.61)
    .block(steel, 12.6, 1.34, 10, 0.54, 0.142, 4.61)
    .block(steel, 12.6, 5, 9.6, 0.11, 8, 0.08)
    .block(deep, 12.6, 5, 11.56, 0.21, 8, 0.12)
  for (const x of [12.6]) {
    const side = Math.sign(x)
    frame.block(deep, x, 0.68, 0, 0.34, 1.36, 15.4)
    frame.block(steel, x, 1.34, 0, 0.54, 0.142, 15.4)
    for (let j = 0; j <= 4; j++) {
      const z = -7.7 + j * 3.85
      frame.block(deep, x, 4.8, z, 0.19, 9.6, 0.112).block(steel, x - side * 0.146, 4.7, z, 0.12, 9.4, 0.077)
      if (j < 4)
        for (let i = 1; i < 3; i++) frame.block(steel, x, 4.9, z + (3.85 * i) / 3, 0.046, 7.35, 0.033)
    }
    for (const y of [1.65, 5.63, 7.28, 9.6]) frame.block(steel, x, y, 0, 0.07, 0.048, 15.4)
    trusses.block(steel, x, 8.78, 0, 0.42, 2.55, 15.4)
    lit.block(0xffdc99, x - side * 0.29, 1.33, 0, 0.02, 0.02, 15.4)
    for (let j = 0; j < 14; j++)
      frame.block(j % 2 ? 0x10334a : 0x183a52, x - side * 0.19, 0.7, j * 1.1 - 7.15, 0.115, 1.18, 1.08)
  }
  trusses.block(deep, 0, 10, 0, 26, 0.26, 16)
  for (const x of columns) {
    trusses.block(steel, x, 8.98, 0, 0.22, 0.24, 15.6)
    trusses.block(deep, x, 7.55, 0, 0.148, 0.133, 15.4)
    for (let j = 0; j < 12; j++) {
      const y = j % 2 ? 7.55 : 8.98
      trusses.bar(steel, V(x, y, -7.7 + j * 1.28), V(x, 16.53 - y, -7.7 + (j + 1) * 1.28), 0.082)
    }
    for (let j = 0; j < 3; j++) {
      const z = -4.8 + j * 4.8
      trusses.block(deep, x, 7.35, z, 0.45, 0.145, 2.22)
      lamps.block(0xfff4cc, x, 7.264, z, 0.38, 0.044, 2.07)
    }
  }
  for (const z of [-5.3, -2.6, 0, 2.6, 5.3]) trusses.block(steel, 0, 9.43, z, 25, 0.21, 0.152)
  // Sideline seating, wooden slats, training totes and bottles.
  for (const x of [-8, -3.65, 3.46, 8.1]) {
    const z = -5.96
    for (const sign of [-1, 1]) {
      frame
        .block(steel, x + sign * 1.35, 0.21, z, 0.06, 0.42, 0.39)
        .block(deep, x + sign * 1.35, 0.039, z, 0.087, 0.055, 0.65)
    }
    for (let i = 0; i < 4; i++) frame.block(0xb77446, x, 0.44, z + 0.145 - i * 0.1, 3.35, 0.05, 0.09)
    frame
      .block(0x112735, x + 0.49, 0.565, z, 0.56, 0.232, 0.34)
      .block(0x546c79, x + 0.48, 0.636, z + 0.175, 0.51, 0.018, 0.015)
      .bar(deep, V(x + 0.35, 0.65, z), V(x + 0.46, 0.76, z), 0.024)
      .bar(deep, V(x + 0.46, 0.76, z), V(x + 0.62, 0.65, z), 0.024)
    for (const [n, col] of [
      [0, 0xcb6640],
      [0.13, 0xc4d0d3],
    ]) {
      frame
        .tube(col, V(x - 0.68 + n, 0.46, z), V(x - 0.68 + n, 0.677, z), 0.044)
        .tube(deep, V(x - 0.68 + n, 0.677, z), V(x - 0.68 + n, 0.715, z), 0.035)
    }
  }
  for (const x of [9]) {
    frame.block(deep, x, 0.49, -3.4, 0.43, 0.98, 0.33).block(0x1a3441, x, 0.49, -3.13, 0.485, 0.8, 0.41)
  }
  // Custom graphic on the floor advertising boards.
  for (const x of [-5.9, 0, 5.9]) {
    frame.block(deep, x, 0.36, -4.78, 3.82, 0.72, 0.127)
    lit.block(0x499a95, x, 0.686, -4.705, 3.78, 0.021, 0.02)
    if (x === 0) word(scene, 'A E R I S', V(x, 0.39, -4.69), 2.78, 0.34, 0, '#7eb3bf')
    else
      for (let i = -5; i <= 5; i++) {
        const t = 0.14 - 0.017 * Math.abs(i)
        const p = x + i * 0.29
        frame.bar(
          i === 0 ? 0xa0c052 : 0x22656f,
          V(p - 0.1, 0.355 - t, -4.702),
          V(p + 0.1, 0.355 + t, -4.702),
          0.064,
          0.009
        )
      }
  }
  word(scene, 'A E R I S    /    0 1', V(12.235, 0.78, 0), 5.4, 0.62, -Math.PI / 2, '#89babe')
  // A single-sided glass return just outside the sideline lens.
  frame.block(steel, 0, 0.65, 11.65, 25, 1.3, 0.22)
  for (const x of columns) frame.block(deep, x, 4.2, 11.65, 0.15, 8.4, 0.22)
  for (const y of [1.27, 5.14, 7.93]) frame.block(steel, 0, y, 11.65, 25, 0.073, 0.22)
  const structure = shaded()
  const lights = new T.MeshBasicMaterial({ vertexColors: true })
  frame.build(structure, scene)
  lit.build(lights, scene)
  trusses.build(structure, roof)
  lamps.build(lights, roof)
}
export function hall(scene) {
  const panorama = new T.TextureLoader().load(skyURL)
  panorama.minFilter = T.LinearMipmapLinearFilter
  const sky = new T.Mesh(
    new T.SphereGeometry(72, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { panorama: { value: panorama } },
      vertexShader: `
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      }`,
      fragmentShader:
        sampleSky +
        `
      varying vec3 dir;
      void main(){
        vec3 d=normalize(dir);
        vec3 c=sky(d);
        gl_FragColor=vec4(c,1.);
      }`,
    })
  )
  sky.frustumCulled = false
  sky.renderOrder = -2
  scene.add(sky)
  court(scene, panorama)
  const roof = new T.Group()
  scene.add(roof)
  architecture(scene, roof)
  net(scene)
  return { panorama, roof }
}
