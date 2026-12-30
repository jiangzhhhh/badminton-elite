import { V, clamp } from './math.js'
import { initial, START, END, bounded, motionTarget, skeleton, real, anchor } from './studio.js'

function curve(samples) {
  return samples.map(([t, ...v]) => ({ t, v, peak: 0.5 }))
}
export function reference() {
  const p = initial()
  p.edits = []
  p.timing = {}
  // Let the off hand lead, then fold it in as the racket comes through.
  p.rows.free = curve([
    [START, 0.39, -0.19, -0.13],
    [-0.73, 0.42, 0.34, -0.18],
    [-0.39, 0.39, 0.46, -0.12],
    [-0.19, 0.46, 0.22, -0.19],
    [-0.08, 0.36, -0.09, -0.16],
    [0, 0.21, -0.24, 0.06],
    [0.18, 0.26, -0.27, 0.11],
    [END, 0.38, -0.22, -0.09],
  ])
  p.rows.axial = curve([
    [START, 0],
    [-0.7, 0.23],
    [-0.32, 0.6],
    [-0.22, 0.72],
    [-0.112, 0],
    [0, 0],
    [0.12, -0.36],
    [END, 0],
  ])
  p.rows.flank = curve([
    [START, 0],
    [-0.6, 0.08],
    [-0.28, 0.1],
    [-0.122, 0],
    [0, 0],
    [0.17, -0.2],
    [END, 0],
  ])
  return p
}
export const parts = {
  elbow: '手肘',
  bat: '拍头',
  hand: '手腕',
  body: '转肩',
  hip: '转髋',
  base: '重心',
  free: '左手',
  flank: '侧倾',
  roll: '旋前',
  feet: '站位',
  face: '拍面',
  jump: '起跳',
}
export function point(pose, id) {
  if (id === 'feet' || id === 'jump') return pose.feet[0].clone().lerp(pose.feet[1], 0.5)
  return anchor(pose, id)
}
export const examples = [
  { label: '提前伸肘', part: 'hand', t: -0.11, apply: (p) => (p.timing.hand = -0.066) },
  {
    label: '减少转体',
    part: 'body',
    t: -0.25,
    apply: (p) => {
      for (const k of ['hip', 'body']) for (const f of p.rows[k]) f.v[0] *= 0.18
    },
  },
  {
    label: '少倒拍',
    part: 'bat',
    t: -0.105,
    apply: (p) => p.edits.push({ t: -0.105, span: 0.185, delta: { bat: [0.42, 0] } }),
  },
  { label: '提早起跳', part: 'jump', t: -0.21, apply: (p) => (p.jump = -0.31) },
]
export function experiment(index) {
  const plan = reference()
  examples[index].apply(plan)
  return plan
}
// Solve the selected projected point with a weighted damped inverse.
// A distal handle can recruit upstream joints. Proximal edits let the
// distal links travel freely with their parent, keeping their own timing.
const chains = {
  elbow: [
    ['elbow', 0, 1],
    ['elbow', 1, 1],
    ['body', 0, 0.15],
    ['flank', 0, 0.06],
  ],
  hand: [
    ['hand', 0, 1],
    ['axial', 0, 0.6],
    ['elbow', 0, 0.4],
    ['elbow', 1, 0.45],
    ['body', 0, 0.08],
  ],
  bat: [
    ['bat', 0, 1],
    ['roll', 0, 0.35],
    ['axial', 0, 0.35],
    ['hand', 0, 0.35],
    ['elbow', 0, 0.21],
    ['elbow', 1, 0.22],
    ['body', 0, 0.05],
  ],
  free: [
    ['free', 0, 1],
    ['free', 1, 1],
    ['free', 2, 0.38],
  ],
  base: [
    ['base', 0, 1],
    ['base', 1, 1],
  ],
  flank: [
    ['flank', 0, 1],
    ['base', 2, 0.35],
  ],
}
const rotations = { hip: ['hip', 0], body: ['body', 0], roll: ['roll', 0], face: ['bat', 1] }
export const clocks = {
  bat: 'bat',
  hand: 'hand',
  elbow: 'elbow',
  body: 'body',
  hip: 'hip',
  free: 'free',
  roll: 'roll',
  base: 'base',
  flank: 'flank',
  face: 'bat',
}
export function shift(plan, id, seconds) {
  if (id === 'jump') plan.jump = clamp((plan.jump ?? -0.19) + seconds, -0.59, -0.025)
  else {
    const k = clocks[id]
    if (k) plan.timing[k] = clamp((plan.timing[k] ?? 0) + seconds, -0.145, 0.145)
  }
}
export function pull(plan, t, id, project, dx, dy, u = 1) {
  if (id === 'jump') {
    shift(plan, id, (dx * 0.0014) / u)
    return
  }
  if (id === 'feet') {
    const c = point(skeleton(plan, motionTarget(plan, t), real(plan, t)), id)
    const [x, y] = project(c),
      a = project(c.clone().add(V(0.1))),
      b = project(c.clone().add(V(0, 0, 0.1)))
    const ax = a[0] - x,
      ay = a[1] - y,
      bx = b[0] - x,
      by = b[1] - y,
      D = ax * by - bx * ay
    if (Math.abs(D) < 0.01) return
    const mx = clamp(plan.feet[0][0] - 0.19 + (0.1 * (dx * by - dy * bx)) / D, -0.89, 0.89)
    const mz = clamp(plan.feet[0][1] + 0.19 + (0.1 * (dy * ax - dx * ay)) / D, -0.65, 0.65)
    plan.feet = [
      [mx + 0.19, mz - 0.19],
      [mx - 0.19, mz + 0.19],
    ]
    return
  }
  const start = motionTarget(plan, t),
    q = structuredClone(start)
  if (rotations[id]) {
    const [k, j] = rotations[id]
    q[k][j] += ((dx - (id === 'face' || id === 'roll' ? dy : 0)) * 0.011) / u
    q[k] = bounded(k, q[k])
  } else {
    const axes = chains[id]
    const read = () => project(point(skeleton(plan, q, real(plan, t)), id))
    const [sx, sy] = read()
    for (let n = 0; n < 12; n++) {
      const [x, y] = read(),
        rx = sx + dx - x,
        ry = sy + dy - y
      if (Math.hypot(rx, ry) < 0.5) break
      let xx = 200 * u * u,
        yy = xx,
        xy = 0
      const columns = axes.map(([k, j]) => {
        q[k][j] += 0.002
        const [a, b] = read()
        q[k][j] -= 0.002
        return [(a - x) * 500, (b - y) * 500]
      })
      axes.forEach(([, , w], i) => {
        const [a, b] = columns[i]
        xx += w * a * a
        xy += w * a * b
        yy += w * b * b
      })
      const det = xx * yy - xy * xy,
        X = (yy * rx - xy * ry) / det,
        Y = (xx * ry - xy * rx) / det
      axes.forEach(([k, j, w], i) => {
        const [a, b] = columns[i]
        q[k][j] += clamp(w * (a * X + b * Y), -0.14, 0.14)
        q[k] = bounded(k, q[k])
      })
    }
  }
  const delta = {}
  for (const k in q) {
    const v = q[k].map((x, i) => x - start[k][i])
    if (v.some((x) => Math.abs(x) > 0.00001)) delta[k] = v
  }
  if (Object.keys(delta).length)
    plan.edits.push({ t, span: clamp(0.2 - t * 0.23, 0.16, 0.36), timing: { ...plan.timing }, delta })
}
export function outcome(sim) {
  const f = sim.hit?.outgoing
  if (!f) return ['挥空', (sim.nearest.c.gap * 100).toFixed(1) + ' cm']
  return [
    f.net ? '下网' : !f.in ? '界外' : f.land.p.x > 5.4 ? '后场' : '界内',
    sim.hit.speed.toFixed(1) + ' m/s',
  ]
}
