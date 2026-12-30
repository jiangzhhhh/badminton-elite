import { V, clamp, lerp, diff, offset, up, right } from './math.js'
import { DT, sample, G } from './flight.js'
import { trunk, rig, UPPER, LOWER } from './rig.js'
import { playShot } from './contact.js'
import { opening } from './rally.js'

export const START = -1.05,
  END = 0.36
export const tracks = {
  base: '重心',
  hip: '转髋',
  body: '转肩',
  elbow: '顶肘',
  hand: '伸肘',
  roll: '旋前',
  bat: '球拍',
}
// Channel limits, maximum speed, acceleration and parent acceleration coupling.
const spec = {
  base: [
    [-0.2, 0.2, 1.6, 13],
    [0, 0.23, 1.8, 19],
    [-0.36, 0.54, 4, 36],
  ],
  axial: [[-1.32, 1.32, 17, 220]],
  flank: [[-0.43, 0.43, 5, 60]],
  free: [
    [-0.12, 0.62, 3.7, 42],
    [-0.52, 0.59, 4, 50],
    [-0.48, 0.26, 3.4, 46],
  ],
  hip: [[-1, 0.65, 8, 80]],
  body: [[-0.92, 0.82, 9, 120]],
  elbow: [
    [-0.85, 2.65, 16, 235],
    [0.03, 1.24, 12, 145],
  ],
  hand: [[-2.32, -0.16, 23, 420]],
  roll: [[-1.35, 1.25, 28, 610]],
  bat: [
    [-1.66, 1.02, 32, 620],
    [-0.85, 0.85, 12, 150],
  ],
}
export const bounded = (k, v) => v.map((x, i) => clamp(x, ...spec[k][i]))
export function initial() {
  const rows = {
    base: [
      [START, 0, 0.09, 0.1],
      [-0.46, -0.08, 0.16, -0.1],
      [-0.24, -0.07, 0.14, -0.115],
      [0, 0.045, 0.024, 0.08],
      [END, 0.085, 0.09, 0.21],
    ],
    hip: [
      [START, -0.15],
      [-0.54, -0.76],
      [-0.32, -0.74],
      [-0.06, -0.05],
      [0.14, 0.34],
      [END, 0.1],
    ],
    body: [
      [START, -0.1],
      [-0.48, -0.47],
      [-0.22, -0.51],
      [0, 0.035],
      [0.15, 0.43],
      [END, 0.14],
    ],
    elbow: [
      [START, 2.13, 0.34],
      [-0.76, 1.63, 0.92],
      [-0.31, 1.53, 1.08],
      [-0.135, 1.12, 0.58],
      [0, 0.72, 0.24],
      [0.14, 1.46, 0.16],
      [END, 2.04, 0.16],
    ],
    hand: [
      [START, -1.54],
      [-0.76, -1.71],
      [-0.18, -1.91],
      [-0.11, -1.54],
      [0, -0.45],
      [0.075, -0.24],
      [END, -1.18],
    ],
    roll: [
      [START, -0.08],
      [-0.64, -0.65],
      [-0.105, -0.73],
      [0, 0],
      [0.08, 0.84],
      [END, 0.17],
    ],
    bat: [
      [START, 0.09, 0],
      [-0.76, -0.24, 0],
      [-0.18, -0.55, 0],
      [-0.1, -1.12, 0],
      [0, -0.71, -0.19],
      [0.115, 0.57, 0],
      [END, 0.32, 0],
    ],
  }
  for (const k in rows) rows[k] = rows[k].map(([t, ...v]) => ({ t, v, peak: 0.5 }))
  return {
    rows,
    cards: [
      [START, '准备'],
      [-0.76, '架拍'],
      [-0.48, '转身'],
      [-0.32, '蹬转'],
      [-0.135, '顶肘'],
      [0, '击球'],
      [END, '随挥'],
    ].map(([t, label]) => ({ t, label })),
    beat: 0,
    feet: [
      [0.19, -0.19],
      [-0.19, 0.19],
    ],
  }
}
// Monotonic Hermite interpolation preserves velocity at passing keys. Warp
// time inside each interval with unit endpoint slopes to shift peak effort.
export function values(row, t) {
  // A new in-between samples the existing spline until edited. Splitting a
  // Hermite segment immediately would recompute the adjacent tangents.
  if (row.some((f) => f.sampled)) row = row.filter((f) => !f.sampled)
  let i = row.findIndex((a) => a.t >= t)
  if (i < 1) return (i < 0 ? row.at(-1) : row[0]).v.slice()
  let a = row[i - 1],
    b = row[i],
    dt = b.t - a.t,
    s = (t - a.t) / dt
  s += (0.5 - b.peak) * 8 * s * s * (1 - s) * (1 - s)
  return a.v.map((v, j) => {
    function slope(n) {
      if (!n || n === row.length - 1) return 0
      const p = row[n - 1],
        q = row[n],
        r = row[n + 1],
        l = (q.v[j] - p.v[j]) / (q.t - p.t),
        h = (r.v[j] - q.v[j]) / (r.t - q.t)
      return l * h <= 0 ? 0 : (2 * l * h) / (l + h)
    }
    return lerp(v, b.v[j], s * s * (3 - 2 * s)) + dt * s * (1 - s) * ((1 - s) * slope(i - 1) - s * slope(i))
  })
}
export function target(rows, t) {
  return Object.fromEntries(Object.entries(rows).map(([k, row]) => [k, values(row, t)]))
}
export const entry = opening('deep', 17, false, true)
const flight = entry.feed.flight
export const origin = entry.feed.beat - 0.015
export const ballAt = (t) => sample(flight, origin + t)
export const limits = [-0.49, flight.duration - origin - 0.02]
export const home = V(-4.055, 0, 0.062)
// Compact, smooth corrections around a grabbed point on the movement.
// Per-limb phase shifts retime the reference, never the incoming shuttle.
export function motionTarget(plan, t) {
  if (!plan.edits) return target(plan.rows, t)
  const q = {}
  for (const [k, row] of Object.entries(plan.rows)) {
    const shift = plan.timing[k] ?? 0
    q[k] = values(row, t - shift)
  }
  for (const edit of plan.edits) {
    for (const [k, v] of Object.entries(edit.delta)) {
      // A later timing change carries the hand-shaped correction along with the joint.
      const x = (t - edit.t - (plan.timing[k] ?? 0) + (edit.timing?.[k] ?? 0)) / edit.span
      if (Math.abs(x) >= 1) continue
      const weight = (1 - x * x) ** 3
      for (let i = 0; i < v.length; i++) q[k][i] += weight * v[i]
    }
  }
  for (const k in q) q[k] = bounded(k, q[k])
  return q
}
export function skeleton(plan, q, time = 0) {
  const {
    base: [shift, bend, lean],
    hip: [hip],
    body: [chest],
    elbow: [lift, spread],
    hand: [flex],
    roll: [roll],
    bat: [lag, face],
  } = q
  const feet = plan.feet.map(([x, z]) => home.clone().add(V(x, 0.088, z)))
  const p = feet[0]
    .clone()
    .lerp(feet[1], 0.5)
    .add(V(shift, 0, 0))
  const yaw = hip + chest
  let h = 0,
    dip = 0,
    air = false
  if (plan.jump != null) {
    const dt = time - plan.jump,
      speed = 1.82,
      duration = (2 * speed) / G
    air = dt >= 0 && dt < duration
    if (air) {
      h = dt * (speed - (G * dt) / 2)
      for (const foot of feet) foot.y += h
    } else if (dt < 0) dip = 0.087 * Math.sin(Math.PI * clamp(-dt / 0.21)) ** 2
    else dip = 0.085 * Math.sin(Math.PI * clamp((dt - duration) / 0.22)) ** 2
  }
  const b = trunk({ feet, p, h, yaw: 0, dip, air }, lean, bend, yaw, 0.054, hip, q.flank?.[0] ?? 0)
  const axis = (angle, out) =>
    V(Math.sin(angle) * Math.cos(out), Math.cos(angle) * Math.cos(out), Math.sin(out)).applyAxisAngle(up, yaw)
  const arm = axis(lift, spread),
    fore = axis(lift + flex, -0.035)
  const spin = q.axial?.[0] ?? 0
  fore.applyAxisAngle(arm, spin)
  const elbow = offset(b.r, arm, UPPER),
    wrist = offset(elbow, fore, LOWER)
  const d = axis(lift + flex + lag, 0.11),
    n = axis(lift + flex + lag + Math.PI / 2, 0).applyAxisAngle(d, face)
  const free = clamp((lift - 1.1) * 0.8 + spread - 0.5)
  d.applyAxisAngle(arm, spin)
  n.applyAxisAngle(arm, spin)
  const other = q.free ? V(...q.free) : V(0.41, 0.59 * free - 0.31, -0.12)
  const pose = rig(b, wrist, d, n, b.l.clone().add(other), arm, roll)
  pose.mass.addScaledVector(diff(wrist, b.r), 0.05)
  return pose
}
export const intended = (plan, t) => skeleton(plan, motionTarget(plan, t), real(plan, t))

// Integrate finite-bandwidth joint drives at 240 Hz. Coordinates are relative:
// a rotating parent carries its children, whose inertia opposes acceleration.
// Distal extension increases the effective inertia of the proximal drives.
export const real = (plan, t) => (t < START ? t : plan.beat + t * (t < 0 ? 1 - plan.beat / START : 1))
export const local = (plan, t) =>
  t < START ? t : (t - plan.beat) / (t < plan.beat ? 1 - plan.beat / START : 1)
export function simulate(source) {
  const plan = structuredClone(source)
  const start = real(plan, plan.cards[0].t),
    finish = real(plan, plan.cards.at(-1).t)
  const pause = origin + start,
    duration = Math.max(flight.duration - pause, finish - start)
  const q = motionTarget(plan, plan.cards[0].t),
    vel = structuredClone(q)
  for (const k in vel) vel[k].fill(0)
  const frames = [structuredClone(q)],
    speeds = [0]
  let prev = skeleton(plan, q, start).bat.p,
    before = structuredClone(q)
  for (let i = 1; i <= Math.ceil(duration / DT); i++) {
    const t = start + i * DT,
      goal = motionTarget(plan, local(plan, t))
    const acc = {}
    for (const k in plan.rows) {
      const load = k === 'body' || k === 'elbow' ? 1 + 0.22 * Math.cos(q.hand[0]) : 1
      const lag =
        { body: acc.hip * 0.29, elbow: acc.body * 0.11, hand: acc.elbow * 0.33, bat: acc.hand * 0.34 }[k] || 0
      for (let j = 0; j < q[k].length; j++) {
        const [lo, hi, speed, max] = spec[k][j],
          w = vel[k][j],
          x = q[k][j]
        const want = (goal[k][j] - before[k][j]) / DT
        const drive = clamp(1150 * (goal[k][j] - x) + 59 * (want - w), -max, max)
        const a = drive / load - (j ? 0 : lag)
        let v = clamp(w + DT * a, -speed, speed)
        q[k][j] = clamp(x + DT * v, lo, hi)
        if (q[k][j] === lo || q[k][j] === hi) v = 0
        if (!j) acc[k] = (v - w) / DT
        vel[k][j] = v
      }
    }
    frames.push(structuredClone(q))
    before = goal
    const p = skeleton(plan, q, t).bat.p
    speeds.push(p.distanceTo(prev) / DT)
    prev = p
  }
  function poseAt(s) {
    const f = clamp(s / DT, 0, frames.length - 1),
      i = Math.floor(f)
    if (f === i) return skeleton(plan, frames[i], s + start)
    const q = {}
    for (const k in plan.rows) q[k] = frames[i][k].map((x, j) => lerp(x, frames[i + 1][k][j], f - i))
    return skeleton(plan, q, s + start)
  }
  const shot = playShot({ ...entry.feed, pause }, plan, { poseAt, duration })
  const contact = shot.nearest.t + start
  const end = shot.hit ? contact + shot.hit.outgoing.duration : flight.duration - origin
  return { ...shot, contact, start, end: Math.max(finish, end), speeds, at: (t) => poseAt(t - start) }
}

// Closest point on the projected flight, including between sample points.
// Once captured, keep the grab offset even if a finger leaves the curve.
export function along(path, x, y) {
  let best = { distance: Infinity }
  for (let i = 1; i < path.length; i++) {
    const [a, b, t] = path[i - 1],
      [c, d, u] = path[i],
      dx = c - a,
      dy = d - b
    const k = clamp(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1))
    const distance = Math.hypot(x - a - k * dx, y - b - k * dy)
    if (distance < best.distance) best = { distance, t: lerp(t, u, k) }
  }
  return best
}
export function keyAt(row, t) {
  const existing = row.find((f) => Math.abs(f.t - t) < 1e-8) ?? row.find((f) => Math.abs(f.t - t) < 0.012)
  if (existing) {
    if (existing.sampled) {
      existing.v = values(row, existing.t)
      delete existing.sampled
    }
    return existing
  }
  const key = { t, v: values(row, t), peak: 0.5 }
  row.push(key)
  row.sort((a, b) => a.t - b.t)
  return key
}
export function anchor(b, id) {
  return {
    free: b.off[2],
    flank: b.neck,
    base: b.pelvis,
    body: b.r,
    hip: b.hips[1],
    elbow: b.arm[1],
    hand: b.arm[2],
    roll: b.arm[1].clone().lerp(b.arm[2], 0.53),
    bat: b.bat.p,
    face: offset(b.bat.p, b.bat.across, 0.093),
    left: b.feet[0],
    right: b.feet[1],
    lean: b.neck,
  }[id]
}
// Damped screen-space IK. Use the actual camera Jacobian so orbit and
// perspective change the mapping without changing the stored pose.
export function adjust(plan, t, id, project, dx, dy) {
  const k = id === 'face' ? 'bat' : id === 'lean' ? 'base' : id
  const q = target(plan.rows, t),
    start = project(anchor(skeleton(plan, q), id))
  const foot = ['left', 'right'].indexOf(id)
  if (foot >= 0) {
    const a = plan.feet[foot],
      p = anchor(skeleton(plan, q), id)
    const m = project(offset(p, V(1), 0.1)),
      n = project(offset(p, right, 0.1))
    const ax = m[0] - start[0],
      ay = m[1] - start[1],
      bx = n[0] - start[0],
      by = n[1] - start[1],
      det = ax * by - ay * bx
    if (Math.abs(det) > 1) {
      a[0] = clamp(a[0] + (0.1 * (dx * by - dy * bx)) / det, -0.34, 0.34)
      a[1] = clamp(a[1] + (0.1 * (dy * ax - dx * ay)) / det, foot ? 0.09 : -0.3, foot ? 0.3 : -0.09)
    }
    return
  }
  const key = keyAt(plan.rows[k], t)
  if (['roll', 'body', 'hip', 'face'].includes(id)) {
    const j = id === 'face' ? 1 : 0
    q[k][j] += (dx - (id === 'roll' || id === 'face' ? dy : 0)) * 0.012
  } else {
    const axes = { lean: [2], base: [0, 1], bat: [0], hand: [0], elbow: [0, 1] }[id].map((j) => [k, j])
    // Wrist and racket drags can recruit the upper arm when the requested
    // point lies off the single-joint arc. Preserve all other time tracks.
    if (k === 'bat') axes.push(['hand', 0])
    if (k === 'hand' || k === 'bat') axes.push(['elbow', 0], ['elbow', 1])
    const used = new Set()
    const point = () => project(anchor(skeleton(plan, q), id))
    for (let step = 0; step < 10; step++) {
      const [a, b] = point(),
        rx = start[0] + dx - a,
        ry = start[1] + dy - b
      if (Math.hypot(rx, ry) < 0.4) break
      for (const [part, j] of axes) {
        const p = point()
        q[part][j] += 0.005
        const r = point()
        q[part][j] -= 0.005
        const x = (r[0] - p[0]) * 200,
          y = (r[1] - p[1]) * 200
        const change = (x * (start[0] + dx - p[0]) + y * (start[1] + dy - p[1])) / (x * x + y * y + 140)
        if (Math.abs(change) > 0.002) {
          q[part][j] += clamp(change, -0.19, 0.19)
          q[part] = bounded(part, q[part])
          used.add(part)
        }
      }
    }
    for (const part of used) keyAt(plan.rows[part], t).v = q[part]
  }
  key.v = bounded(k, q[k])
}
