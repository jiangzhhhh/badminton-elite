import { limits, relative } from '../core/joints.js'
import * as T from 'three'
import { V, diff, offset, up, forward, right, yawR, clamp } from '../core/math.js'
import { THIGH, SHIN } from '../core/movement.js'
import { UPPER, LOWER, SHAFT, LONG, WIDE, palmAxis } from '../core/rig.js'
import { Shapes, axis, frame, orient, direction, shaded } from './geometry.js'

const white = 0xf4f5ef,
  ink = 0x101834,
  ice = 0x96bdce,
  lime = 0xdbff37
const roll = (a) => axis(right, a)
const A = {
  cloth: white,
  trim: 0x037e96,
  pop: lime,
  panel: 0x11315d,
  short: 0x172340,
  skin: 0xf3a370,
  dark: 0xbc6747,
  shoe: 0xeff5f3,
}
const B = {
  cloth: 0xfa5032,
  trim: 0xffac46,
  pop: 0xffdb62,
  panel: 0x9d2940,
  short: 0x211e37,
  skin: 0xd98752,
  dark: 0xa95337,
  shoe: white,
}

function jersey(c) {
  const s = new Shapes()
  s.loft(
    c.cloth,
    [
      [-0.041, 0.113, 0.178, -0.008],
      [0.01, 0.123, 0.19, -0.008],
      [0.035, 0.117, 0.182, 0.002],
      [0.085, 0.116, 0.176, -0.012],
      [0.15, 0.106, 0.153, -0.006],
      [0.21, 0.108, 0.157, 0.002],
      [0.28, 0.116, 0.173, 0.006],
      [0.359, 0.131, 0.194, 0.008],
      [0.422, 0.138, 0.213, 0.011],
      [0.469, 0.137, 0.223, 0.012],
      [0.512, 0.119, 0.224],
      [0.551, 0.099, 0.196],
      [0.565, 0.082, 0.142],
      [0.587, 0.072, 0.077],
    ],
    24
  )
  for (const sign of [-1, 1]) {
    s.bar(c.panel, V(-0.007, -0.019, sign * 0.18), V(-0.025, 0.168, sign * 0.148), 0.087, 0.021)
    s.bar(c.panel, V(-0.025, 0.16, sign * 0.148), V(-0.025, 0.45, sign * 0.213), 0.075, 0.019)
    s.bar(c.trim, V(0.037, -0.02, sign * 0.177), V(0.011, 0.161, sign * 0.148), 0.025, 0.017)
    s.bar(c.trim, V(0.011, 0.16, sign * 0.148), V(0.041, 0.392, sign * 0.2), 0.027, 0.017)
    s.bar(c.pop, V(0.02, 0.18, sign * 0.153), V(0.028, 0.269, sign * 0.171), 0.014, 0.018)
    s.bar(c.panel, V(-0.01, 0.577, sign * 0.052), V(-0.025, 0.544, sign * 0.215), 0.022, 0.03)
  }
  s.loft(c.skin, [
    [0.526, 0.075, 0.074],
    [0.61, 0.065, 0.06, 0.015],
    [0.68, 0.066, 0.06, 0.015],
  ])
  s.loft(c.panel, [
    [0.566, 0.086, 0.112],
    [0.584, 0.079, 0.094],
    [0.594, 0.077, 0.081],
  ])
  s.bar(c.panel, V(0.141, 0.425, -0.088), V(0.142, 0.449, -0.073), 0.005, 0.012)
  s.bar(c.trim, V(0.142, 0.425, -0.07), V(0.142, 0.449, -0.055), 0.004, 0.012)
  // Two racing chevrons and a split back number stitched into the jersey.
  const rear = (y, z) => V(-0.132, y, z)
  s.bar(c.panel, rear(0.34, -0.082), rear(0.456, -0.082), 0.012, 0.022)
  s.bar(c.panel, rear(0.34, -0.022), rear(0.456, -0.022), 0.012, 0.022)
  for (const y of [0.346, 0.45]) s.block(c.panel, -0.132, y, -0.052, 0.012, 0.02, 0.058)
  s.bar(c.panel, rear(0.34, 0.023), rear(0.456, 0.075), 0.016, 0.022)
  s.block(c.panel, -0.132, 0.45, 0.043, 0.016, 0.021, 0.075)
  s.block(c.trim, -0.127, 0.491, 0, 0.011, 0.011, 0.176)
  return s
}
function shorts(c) {
  const s = new Shapes()
  s.loft(c.short, [
    [-0.132, 0.115, 0.181, -0.025],
    [-0.064, 0.141, 0.202, -0.017],
    [0.032, 0.128, 0.183, -0.007],
    [0.062, 0.109, 0.175],
  ])
  return s
}
function face(c, rival) {
  const s = new Shapes()
  s.loft(
    c.skin,
    [
      [-0.111, 0.033, 0.039, 0.047],
      [-0.103, 0.057, 0.062, 0.031],
      [-0.074, 0.079, 0.076, 0.019],
      [-0.026, 0.096, 0.088, 0.014],
      [0.017, 0.104, 0.091, 0.009],
      [0.064, 0.105, 0.092, 0.003],
      [0.102, 0.092, 0.081, -0.006],
      [0.123, 0.044, 0.049, -0.016],
    ],
    20
  )
  s.egg(c.skin, 0.107, -0.023, 0, 0.019, 0.022, 0.014, 10, roll(0.18))
  s.egg(c.dark, 0.106, -0.061, 0, 0.006, 0.003, 0.023, 10)
  for (const sign of [-1, 1]) {
    s.egg(c.skin, -0.012, -0.016, 0.089 * sign, 0.018, 0.03, 0.014)
      .egg(c.dark, -0.006, -0.017, 0.101 * sign, 0.011, 0.017, 0.004)
      .egg(ink, 0.101, 0.001, 0.04 * sign, 0.006, 0.008, 0.006)
      .bar(ink, V(0.104, 0.014, 0.022 * sign), V(0.092, 0.023, 0.059 * sign), 0.008, 0.006, up)
      .egg(ink, -0.025, 0.023, 0.085 * sign, 0.025, 0.047, 0.012, 10, roll(-0.26))
  }
  s.egg(0x101427, -0.022, 0.055, 0, 0.123, 0.116, 0.111, 16)
  s.egg(ink, -0.086, 0.015, 0, 0.056, 0.085, 0.085, 12, roll(-0.23))
  for (let i = 0; i < 9; i++) {
    const z = (i - 4) * 0.022
    const y = 0.104 - 0.55 * Math.abs(z)
    s.egg(i % 2 ? ink : 0x1c213a, 0.033, y, z, 0.097, 0.048, 0.022, 9, roll(0.23 + i * 0.03))
    s.tube(
      i % 2 ? ink : 0x1c213a,
      V(0.037, y + 0.009, z),
      V(-0.066 + (i % 3) * 0.031, y + 0.097, z - 0.035),
      0.035,
      0.002,
      6
    )
  }
  if (!rival) {
    s.loft(0xe6ff65, [
      [0.029, 0.128, 0.104, -0.009],
      [0.066, 0.127, 0.108, -0.009],
    ])
    s.bar(lime, V(-0.104, 0.04, -0.023), V(-0.205, 0.014, -0.048), 0.02, 0.014)
    s.bar(lime, V(-0.118, 0.05, -0.016), V(-0.206, 0.064, -0.005), 0.018, 0.012)
  }
  return s
}
function upperLeg(c, side) {
  const s = new Shapes()
  s.loft(c.skin, [
    [0.1, 0.095, 0.086],
    [0.24, 0.092, 0.078],
    [0.31, 0.081, 0.067],
    [0.421, 0.058, 0.056],
    [THIGH, 0.054, 0.05],
  ])
    .egg(c.skin, 0.016, THIGH, 0, 0.054, 0.051, 0.052)
    .loft(c.short, [
      [-0.033, 0.114, 0.081],
      [0.035, 0.139, 0.098],
      [0.109, 0.128, 0.105],
      [0.219, 0.118, 0.098],
      [0.261, 0.118, 0.099],
    ])
    .bar(c.trim, V(0, 0.042, 0.094 * side), V(-0.012, 0.255, 0.098 * side), 0.023, 0.008)
    .bar(c.pop, V(-0.014, 0.175, 0.1 * side), V(-0.013, 0.253, 0.101 * side), 0.008, 0.01)
  return s
}
function lowerLeg(c) {
  const s = new Shapes()
  s.loft(c.skin, [
    [-0.014, 0.045, 0.042],
    [0.036, 0.058, 0.052],
    [0.124, 0.068, 0.059, -0.016],
    [0.171, 0.065, 0.055, -0.017],
    [0.276, 0.047, 0.046, -0.01],
    [0.37, 0.036, 0.036],
    [SHIN, 0.033, 0.032],
  ])
    .loft(white, [
      [0.195, 0.061, 0.056, -0.013],
      [0.232, 0.057, 0.049, -0.01],
      [0.355, 0.045, 0.042],
      [SHIN, 0.041, 0.039],
    ])
    .loft(c.panel, [
      [0.206, 0.061, 0.056, -0.013],
      [0.22, 0.06, 0.054, -0.012],
    ])
    .loft(c.trim, [
      [0.231, 0.057, 0.05, -0.01],
      [0.238, 0.056, 0.05, -0.01],
    ])
  return s
}
function shoe(c) {
  const s = new Shapes()
  s.loft(c.shoe, [
    [-0.061, 0.135, 0.059, 0.041],
    [-0.036, 0.14, 0.057, 0.042],
    [-0.016, 0.126, 0.056, 0.031],
    [0.018, 0.086, 0.054, -0.006],
    [0.049, 0.06, 0.049, -0.015],
  ])
    .loft(c.panel, [
      [-0.086, 0.115, 0.051, 0.037],
      [-0.077, 0.144, 0.057, 0.042],
      [-0.045, 0.147, 0.062, 0.042],
    ])
    .loft(c.shoe, [
      [-0.074, 0.146, 0.059, 0.043],
      [-0.054, 0.149, 0.063, 0.042],
    ])
    .block(c.pop, -0.065, -0.056, 0, 0.073, 0.022, 0.11)
  for (const d of [-1, 1]) {
    s.bar(c.trim, V(0.025, -0.032, 0.057 * d), V(-0.043, 0.016, 0.044 * d), 0.028, 0.009)
    s.bar(c.panel, V(0.052, -0.035, 0.056 * d), V(-0.004, 0.008, 0.048 * d), 0.013, 0.01)
  }
  for (let j = 0; j < 4; j++) s.block(ice, 0.04 + 0.017 * j, 0.013 - 0.007 * j, 0, 0.007, 0.011, 0.067)
  return s
}
function upperArm(c) {
  const s = new Shapes()
  s.loft(c.skin, [
    [0.08, 0.057, 0.058],
    [0.186, 0.061, 0.053],
    [0.262, 0.044, 0.043],
    [UPPER, 0.039, 0.038],
  ])
    .egg(c.panel, 0, 0.02, 0, 0.087, 0.085, 0.086)
    .loft(c.panel, [
      [0.017, 0.088, 0.09],
      [0.091, 0.084, 0.079],
      [0.16, 0.078, 0.073],
    ])
    .loft(c.trim, [
      [0.13, 0.082, 0.076],
      [0.148, 0.081, 0.075],
    ])
    .loft(c.pop, [
      [0.151, 0.08, 0.074],
      [0.161, 0.08, 0.074],
    ])
    .egg(c.skin, 0, UPPER, 0, 0.042, 0.041, 0.041)
  return s
}
function forearm(c, main) {
  const s = new Shapes()
  s.loft(c.skin, [
    [0, 0.037, 0.038],
    [0.069, 0.053, 0.044],
    [0.111, 0.048, 0.045],
    [0.215, 0.032, 0.032],
    [0.26, 0.029, 0.031],
    [main ? LOWER - 0.026 : LOWER, 0.028, 0.027],
  ])
  if (main)
    s.loft(white, [
      [0.185, 0.042, 0.039],
      [0.248, 0.035, 0.036],
    ])
      .egg(c.skin, 0, LOWER - 0.026, 0, 0.028, 0.023, 0.027)
      .tube(c.panel, V(0, 0.193), V(0, 0.206), 0.043)
      .tube(c.pop, V(0, 0.224), V(0, 0.238), 0.038)
  else {
    s.egg(c.skin, 0, 0.315, 0, 0.024, 0.056, 0.041)
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.018
      const y = 0.376 - 0.006 * (3 - i)
      digit(s, c.skin, V(0, 0.343, z), V(0.004, y, z), V(0.015, y + 0.011, z - 0.003), 0.009)
    }
    digit(s, c.skin, V(0.004, 0.304, 0.018), V(0.023, 0.331, 0.043), V(0.031, 0.36, 0.028), 0.013)
  }
  return s
}
function digit(s, color, base, joint, tip, r) {
  s.tube(color, base, joint, r * 1.12, r, 8)
    .egg(color, joint.x, joint.y, joint.z, r, r, r, 8)
    .tube(color, joint, tip, r, r * 0.84, 8)
    .egg(color, tip.x, tip.y, tip.z, r * 0.84, r * 0.84, r * 0.84, 8)
}
function rightHand(c) {
  const s = new Shapes()
  s.egg(c.skin, 0.004, -0.003, -0.018, 0.038, 0.045, 0.021).egg(
    c.skin,
    0.025,
    -0.009,
    -0.004,
    0.028,
    0.038,
    0.028
  )
  for (let i = 0; i < 4; i++) {
    const y = (i - 1.5) * 0.019
    const knuckle = V(-0.023, y, -0.011)
    s.egg(c.skin, knuckle.x, y, knuckle.z, 0.013, 0.011, 0.016, 9)
    digit(
      s,
      c.skin,
      knuckle,
      V(-0.026, y + 0.002, 0.015),
      V(0.003, y + (i === 3 ? 0.009 : 0.004), 0.023),
      0.01
    )
  }
  return s
}
function racketThumb(c) {
  const s = new Shapes()
  digit(s, c.skin, V(), V(0.003, 0.023, 0.021), V(-0.019, 0.018, 0.038), 0.013)
  return s
}
function racket(c, material, parent) {
  // Local Y points up the shaft, local Z is the face normal.
  const s = new Shapes()
  s.tube(ink, V(0, -0.085), V(0, 0.106), 0.017, 0.014)
    .tube(white, V(0, -0.096), V(0, -0.08), 0.021)
    .tube(c.pop, V(0, 0.086), V(0, 0.119), 0.017, 0.008)
  const start = s.xyz.length / 3
  for (let i = 0; i < 8; i++) {
    const y = 0.11 + 0.04 * i
    s.tube(i < 5 ? 0xc9deeb : c.panel, V(0, y), V(0, y + 0.04), 0.0058)
  }
  const end = s.xyz.length / 3
  s
    .ring(ink, V(0, SHAFT), LONG, 0.009, V(WIDE / LONG, 1, 1), null, 48)
    .ring(c.pop, V(0, SHAFT, 0.003), LONG, 0.005, V(WIDE / LONG, 1, 1), null, 48)
    .ring(c.pop, V(0, SHAFT, -0.004), LONG, 0.005, V(WIDE / LONG, 1, 1), null, 48)
  for (let i = -7; i <= 7; i++) {
    const n = i / 8,
      k = Math.sqrt(1 - n * n)
    s.block(white, WIDE * n, SHAFT, 0, 0.0016, LONG * 2 * k, 0.0012)
    s.block(white, 0, SHAFT + LONG * n, 0, WIDE * 2 * k, 0.0016, 0.0012)
  }
  const mesh = s.build(material, parent)
  // Animate only the shaft vertices. Shadows share the bent geometry.
  const positions = mesh.geometry.attributes.position
  const base = positions.array.slice(start * 3, end * 3)
  let previous = 0
  mesh.flex = amount => {
    if (previous === amount) return
    previous = amount
    for (let i = start; i < end; i++) {
      const u = clamp((positions.getY(i) - 0.11) / 0.32)
      positions.setZ(i, base[(i - start) * 3 + 2] + 4 * u * (1 - u) * amount)
    }
    positions.needsUpdate = true
  }
  return mesh
}
function shadow(parent, alpha) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { alpha: { value: alpha } },
    vertexShader:
      'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 v;uniform float alpha;void main(){float f=1.-smoothstep(.0,.50,length(v-.5));gl_FragColor=vec4(.012,.038,.086,f*f*alpha);}',
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), mat)
  mesh.rotation.x = -Math.PI / 2
  parent.add(mesh)
  return mesh
}
function comparisonMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    stencilWrite: true,
    stencilRef: 2,
    stencilFunc: T.NotEqualStencilFunc,
    stencilZPass: T.ReplaceStencilOp,
    vertexShader: `
      varying vec3 pos,n;
      void main(){
        pos=(modelMatrix*vec4(position,1.)).xyz;
        n=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      varying vec3 pos,n;
      void main(){
        float rim=pow(1.-abs(dot(normalize(n),normalize(cameraPosition-pos))),2.);
        gl_FragColor=vec4(mix(vec3(.20,.77,.97),vec3(.78,1.,1.),rim),.27+.55*rim);
      }`,
  })
}

export function athlete(scene, rival = false, ghost = false) {
  const group = new T.Group()
  if (rival) group.rotation.y = Math.PI
  scene.add(group)
  const c = rival ? B : A,
    mat = ghost ? comparisonMaterial() : shaded('player')
  const torso = jersey(c).build(mat, group),
    short = shorts(c).build(mat, group)
  const head = face(c, rival).build(mat, group),
    bat = racket(c, mat, group),
    hand = rightHand(c).build(mat, group)
  const thumb = racketThumb(c).build(mat, hand)
  thumb.position.set(0.029, -0.006, -0.009)
  const legs = [-1, 1].map((i) => [upperLeg(c, i), lowerLeg(c), shoe(c)].map((s) => s.build(mat, group)))
  const arms = [true, false].map((main) => [upperArm(c), forearm(c, main)].map((s) => s.build(mat, group)))
  const baseShadow = shadow(group, 0.55)
  const feetShadows = [shadow(group, 0.88), shadow(group, 0.88)]
  if (ghost) baseShadow.visible = feetShadows[0].visible = feetShadows[1].visible = false
  // Project the moving silhouette onto the floor. Stencil rejects overlap
  // between adjoining limbs and keeps its opacity uniform.
  const flatMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    stencilWrite: true,
    stencilFunc: T.NotEqualStencilFunc,
    stencilRef: 1,
    stencilZPass: T.ReplaceStencilOp,
    vertexShader: `
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        p.xz-=p.y*vec2(1.65,-.78);
        p.y=.003;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: 'void main(){gl_FragColor=vec4(.017,.046,.111,.32);}',
  })
  if (!ghost)
    for (const m of [torso, short, head, bat, hand, thumb, ...legs.flat(), ...arms.flat()]) {
      const flat = new T.Mesh(m.geometry, flatMat)
      flat.frustumCulled = false
      flat.renderOrder = -1
      m.add(flat)
    }
  return function update(body, shuttle) {
    group.visible = !!body
    if (!body) return
    torso.position.copy(body.pelvis)
    torso.quaternion.copy(frame(body.front, body.spine, body.side))
    short.position.copy(body.pelvis)
    short.rotation.set(0, body.pelvisYaw, -0.8 * (body.pitch ?? 0), 'YXZ')
    head.position.copy(offset(body.neck, body.spine, 0.173)).add(V(0.051, 0, 0))
    const to = diff(body.gaze ?? shuttle, head.position)
    head.rotation.order = 'YXZ'
    const gaze = clamp(Math.atan2(-to.z, to.x), -1.37, 1.37)
    head.rotation.y = relative(gaze * 0.78 + 0.22 * body.twist, body.twist, limits.neck)
    head.rotation.z = clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.63, 0.84) * 0.84
    for (let i = 0; i < 2; i++) {
      const [hip, knee, ankle] = body.legs[i]
      const [thigh, calf, foot] = legs[i]
      const ref = yawR(body.pelvisYaw + (i ? -0.34 : 0.34))
      orient(thigh, hip, knee, ref)
      orient(calf, knee, ankle, ref)
      foot.position.copy(ankle)
      foot.rotation.order = 'YXZ'
      foot.rotation.y = body.footYaw?.[i] ?? (body.pelvisYaw * 0.66 + (i ? -0.32 : 0.33))
      foot.rotation.z = body.footPitch?.[i] ?? -clamp(ankle.y - 0.088, 0, 0.32) * 0.75
      const [shoulder, elbow, wrist] = i === 0 ? body.arm : body.off
      const [upper, lower] = arms[i]
      orient(upper, shoulder, elbow, body.side)
      // The open hand is part of the left forearm mesh. Its thumb turns
      // with the elbow plane, even when the wrist points along the shoulders.
      const hinge = i ? diff(elbow, shoulder).cross(diff(wrist, elbow)).normalize() : body.side
      orient(lower, elbow, wrist, hinge)
      if (!i && body.roll) lower.rotateY(body.roll)
      const shade = feetShadows[i]
      shade.position.set(ankle.x + 0.04, 0.007, ankle.z)
      shade.scale.set(0.63, 0.39, 1)
      shade.material.uniforms.alpha.value = 0.81 * clamp(1 - (ankle.y - 0.088) * 4.15)
    }
    bat.flex(body.flex ?? 0)
    bat.position.copy(body.arm[2])
    bat.quaternion.copy(frame(body.bat.across, body.bat.d, body.bat.n))
    // Grip centre is the end of the IK chain. The thumb runs towards
    // the head and the fingers curl from the far side of the handle.
    thumb.rotation.x = -0.86 * (body.thumb ?? 0)
    hand.position.copy(bat.position)
    hand.quaternion.copy(direction(body.bat.d, palmAxis(body)))
    baseShadow.position.set(body.pelvis.x, 0.005, body.pelvis.z)
    baseShadow.scale.set(2.03, 1.07, 1)
    baseShadow.material.uniforms.alpha.value = body.air ? 0.23 : 0.55
  }
}

export function bird(scene) {
  const s = new Shapes()
  s.egg(0xfff0c4, 0, 0, 0, 0.015, 0.016, 0.015)
    .tube(0x182434, V(0, 0.006), V(0, 0.016), 0.016)
    .tube(0xf6ffab, V(0, 0.016), V(0, 0.022), 0.016)
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8
    const u = V(Math.cos(a), 0, Math.sin(a))
    s.tube(white, offset(V(0, 0.016), u, 0.012), offset(V(0, 0.066), u, 0.031), 0.0018, 0.0012, 5)
    const p = offset(V(0, 0.064), u, 0.0275)
    s.egg(
      i % 2 ? white : 0xecf4ff,
      p.x,
      p.y,
      p.z,
      0.0068,
      0.024,
      0.004,
      7,
      axis(up, -a).multiply(roll(-0.35))
    )
  }
  for (const [y, r] of [
    [0.029, 0.018],
    [0.038, 0.021],
  ])
    s.ring(white, V(0, y), r, 0.001, V(1, 1, 1), axis(forward, Math.PI / 2), 18)
  const m = s.build(new T.MeshBasicMaterial({ vertexColors: true }), scene)
  const foot = shadow(scene, 0.4)
  return (p, v, size = 1) => {
    foot.position.set(p.x, 0.012, p.z)
    foot.scale.set(0.22 + p.y * 0.064, 0.15 + p.y * 0.046, 1)
    foot.material.uniforms.alpha.value = 0.8 / (1 + p.y * 1.44)
    m.position.copy(p)
    m.quaternion.setFromUnitVectors(up, v.clone().normalize().negate())
    m.scale.setScalar(size)
  }
}
