import * as T from 'three'
import { V, up, right, diff, mix } from '../core/math.js'

// Bake small details into a single indexed buffer per articulated part. Use
// display-space colours in our own shader for precise control of the palette.
const box = new T.BoxGeometry()
const cache = new Map()
function geometry(key, create) {
  if (!cache.has(key)) cache.set(key, create())
  return cache.get(key)
}
const color = (c) => new T.Color(c).convertLinearToSRGB()
const rot = new T.Quaternion(),
  mat = new T.Matrix4(),
  normal = new T.Matrix3()
const v = V(),
  n = V()
export function frame(axisX, axisY, axisZ) {
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(axisX, axisY, axisZ))
}
export function direction(y, reference = right) {
  const x = V().crossVectors(y, reference)
  if (x.lengthSq() < 0.00001) x.crossVectors(y, up)
  x.normalize()
  return frame(x, y, V().crossVectors(x, y).normalize())
}
export function orient(obj, p, q, ref = right) {
  obj.position.copy(p)
  obj.quaternion.copy(direction(diff(q, p).normalize(), ref))
}
export class Shapes {
  xyz = []
  normals = []
  colors = []
  index = []
  add(g, c, p, scale = V(1, 1, 1), rotation = null) {
    const start = this.xyz.length / 3
    const { position, norm } = { position: g.attributes.position, norm: g.attributes.normal }
    mat.compose(p, rotation ?? rot.identity(), scale)
    normal.getNormalMatrix(mat)
    const col = color(c)
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(mat)
      n.fromBufferAttribute(norm, i).applyNormalMatrix(normal)
      this.xyz.push(v.x, v.y, v.z)
      this.normals.push(n.x, n.y, n.z)
      this.colors.push(col.r, col.g, col.b)
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(g.index.array[i] + start)
    else for (let i = 0; i < position.count; i++) this.index.push(i + start)
    return this
  }
  block(c, x, y, z, w, h, d, q) {
    return this.add(box, c, V(x, y, z), V(w, h, d), q)
  }
  bar(c, a, b, w, d = w, ref = right) {
    return this.add(box, c, mix(a, b, 0.5), V(w, a.distanceTo(b), d), direction(diff(b, a).normalize(), ref))
  }
  egg(c, x, y, z, w, h = w, d = w, steps = 12, q = null) {
    return this.add(
      geometry('s' + steps, () => new T.SphereGeometry(1, steps, Math.ceil(steps * 0.68))),
      c,
      V(x, y, z),
      V(w, h, d),
      q
    )
  }
  tube(c, a, b, r, s = r, steps = 10) {
    const ratio = Math.round((100 * s) / r) / 100
    const g = geometry('c' + steps + '_' + ratio, () => new T.CylinderGeometry(ratio, 1, 1, steps))
    return this.add(
      g,
      c,
      mix(a, b, 0.5),
      V(r, a.distanceTo(b), r),
      rot.setFromUnitVectors(up, diff(b, a).normalize())
    )
  }
  ring(c, p, r, w, scale = V(1, 1, 1), q = null, count = 36) {
    const g = geometry('r' + r + '/' + w + '/' + count, () => new T.TorusGeometry(r, w, 5, count))
    return this.add(g, c, p, scale, q)
  }
  // Loft smoothly between elliptical, optionally offset cross sections.
  // Entries are [y, depth, halfWidth, forwardOffset, sideOffset].
  loft(c, rows, steps = 16) {
    const pos = [],
      ix = []
    for (let j = 0; j < rows.length; j++) {
      const [y, rx, rz = rx, x = 0, z = 0] = rows[j]
      for (let i = 0; i < steps; i++) {
        const a = (i * Math.PI * 2) / steps
        pos.push(x + rx * Math.cos(a), y, z + rz * Math.sin(a))
        if (j) {
          const u = (j - 1) * steps + i,
            v = (j - 1) * steps + ((i + 1) % steps)
          ix.push(u, u + steps, v, v, u + steps, v + steps)
        }
      }
    }
    const end = (rows.length - 1) * steps
    for (let i = 1; i < steps - 1; i++) ix.push(0, i, i + 1, end, end + i + 1, end + i)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(ix)
    g.computeVertexNormals()
    this.add(g, c, V())
    return this
  }
  build(material, parent) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.index)
    const m = new T.Mesh(g, material)
    if (parent) parent.add(m)
    return m
  }
}
export const axis = (v, a) => new T.Quaternion().setFromAxisAngle(v, a)
export function shaded(kind = 'building') {
  const hero = kind === 'player'
  return new T.ShaderMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    vertexShader: `
      varying vec3 wp,wn,tint;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        wp=p.xyz;
        wn=mat3(modelMatrix)*normal;
        tint=color;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 wp,wn,tint;
      void main(){
        vec3 n=normalize(wn);
        vec3 l=normalize(vec3(.875,.36,-.487));
        vec3 v=normalize(cameraPosition-wp);
        float light=dot(n,l);
        float diffuse=smoothstep(-.025,.075,light)*.32+max(0.,light)*.68;
        float edge=1.-abs(dot(n,v));
        float warm=pow(max(.0,dot(n,normalize(l+v))),5.)*edge;
        #ifdef HERO
          vec3 outC=tint*(vec3(.63,.69,.78)+n.y*.131);
          outC+=tint*diffuse*vec3(.62,.42,.22)+vec3(.065,.045,.034)*diffuse;
          outC+=vec3(.052,.068,.087)*(.6-edge*.4);
          outC+=pow(edge,3.)*vec3(.125,.249,.302)*(1.-smoothstep(-.85,-.15,light));
          outC+=vec3(1.,.67,.31)*(.42*pow(edge,3.)*max(0.,light+.28)+.83*warm);
        #else
          vec3 outC=tint*(vec3(.78,.815,.93)+n.y*.14);
          outC+=diffuse*vec3(.15,.092,.055)+warm*vec3(.30,.16,.05);
          outC=mix(outC,vec3(.47,.440,.49),.24*smoothstep(7.,28.,length(wp-cameraPosition)));
        #endif
        gl_FragColor=vec4(outC,1.);
      }`,
    defines: hero ? { HERO: 1 } : {},
  })
}
