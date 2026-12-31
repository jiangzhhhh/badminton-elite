import { V, diff, mix, clamp, lerp } from './math.js'

// SI units. The aerodynamic state is at the centre of the cork.
export const DT = 1 / 240
export const G = 9.81
export const COURT = { end: 6.7, side: 2.59, post: 3.05, short: 1.98, line: 0.04 }
export const CORK = 0.022
export const netHeight = (z) => 1.524 + 0.026 * (z / COURT.post) ** 2
export function inside(p) {
  return Math.abs(p.x) <= COURT.end + 0.02 && Math.abs(p.z) <= COURT.side + 0.02
}
const drag = (speed) => 0.193 - 0.024 * clamp((speed - 7) / 45)

// Midpoint integration is stable even for the steep initial deceleration of a smash.
export function advance(p, v, h = DT, extra = 0) {
  const speed = v.length()
  const k = 1 - h * 0.5 * speed * (drag(speed) + extra)
  const x = v.x * k,
    y = v.y * k - G * h * 0.5,
    z = v.z * k
  const mid = Math.hypot(x, y, z),
    loss = h * (drag(mid) + extra) * mid
  p.x += h * x
  p.y += h * y
  p.z += h * z
  v.x -= loss * x
  v.y -= loss * y + h * G
  v.z -= loss * z
}

// Shoot from a real point on the strings to a given point at a given time.
// Used only for building a feed, never to correct the player's shot.
export function aim(p, target, time) {
  const distance = diff(target, p).length()
  const k = 0.178
  const v = diff(target, p).multiplyScalar(Math.expm1(distance * k) / (k * Math.max(0.001, distance) * time))
  v.y += G * time * 0.68
  const steps = Math.ceil(time / DT)
  const q = V(),
    r = V()
  for (let i = 0; i < 18; i++) {
    q.copy(p)
    r.copy(v)
    for (let j = 0; j < steps; j++) advance(q, r, time / steps)
    if (q.distanceToSquared(target) < 0.000004) break
    v.addScaledVector(q.sub(target), -Math.min(3.2, 1.12 + k * distance) / time)
    v.clampLength(0, 88)
  }
  return v
}

// Gameplay approximation of skirt braking after a glancing strike.
// No knowledge of the net or intended landing point during flight.
const sliceDrag = (strength, step) => strength * Math.min(1, ((step - 0.5) * DT / 0.42) ** 2)

// Shoot in the vertical plane through the target. Tune the cut for range
// and correct elevation from the measured tape error on each trial.
export function sliceAim(origin, end) {
  const axis = diff(end, origin).setY(0)
  const range = axis.length()
  const net = range * origin.x / (origin.x - end.x)
  const height = netHeight(origin.z + axis.z * net / range) + CORK + 0.2
  const pace = clamp(23 + 3 * (net - 5) + 4 * Math.max(0, range - net - 2), 18, 38)
  let rise = (height - origin.y + 0.55) * pace / net
  let lo = 0, hi = 4.2, slice
  const p = V(), v = V()
  for (let trial = 0; trial < 30; trial++) {
    slice = (lo + hi) / 2
    p.set(0, origin.y, 0)
    v.set(pace, rise, 0)
    let crossing
    for (let i = 1; i <= 600; i++) {
      const x = p.x, y = p.y
      advance(p, v, DT, sliceDrag(slice, i))
      if (x < net && p.x >= net) crossing = lerp(y, p.y, (net - x) / (p.x - x))
      if (p.y <= CORK) {
        p.x = lerp(x, p.x, (y - CORK) / (y - p.y))
        break
      }
    }
    if (crossing !== undefined && Math.abs(height - crossing) > 0.001) {
      rise += (height - crossing) * pace / net
      continue
    }
    if (Math.abs(p.x - range) < 0.001) break
    if (p.x > range) lo = slice
    else hi = slice
  }
  return { velocity: axis.multiplyScalar(pace / range).setY(rise), slice }
}

// Flight owns every observed bounce or net strike, including faulty serves.
export function fly(origin, velocity, slice = 0) {
  const p = origin.clone(),
    v = velocity.clone()
  const pts = [{ p: p.clone(), v: v.clone(), t: 0 }]
  let cross = null,
    net = null,
    apex = pts[0],
    land = null
  for (let i = 1; i <= 1200; i++) {
    const prev = pts[i - 1].p
    advance(p, v, DT, sliceDrag(slice, i))
    if (!cross && prev.x * p.x <= 0 && Math.abs(p.x - prev.x) > 1e-9) {
      const f = prev.x / (prev.x - p.x)
      const q = mix(prev, p, f)
      cross = { p: q, t: (i - 1 + f) * DT, clearance: q.y - netHeight(q.z) - CORK }
      if (Math.abs(q.z) <= COURT.post && cross.clearance < 0) {
        net = cross
        p.set(Math.sign(prev.x) * CORK, q.y, q.z)
        v.set(-v.x * 0.042, Math.min(0.18, v.y * 0.13), v.z * 0.15)
      }
    }
    let t = i * DT
    if (p.y <= CORK && v.y < 0) {
      const f = clamp((prev.y - CORK) / (prev.y - p.y))
      p.lerp(prev, 1 - f)
      p.y = CORK
      t = (i - 1 + f) * DT
      land = { p: p.clone(), t }
    }
    const pt = { p: p.clone(), v: v.clone(), t }
    pts.push(pt)
    if (p.y > apex.p.y) apex = pt
    if (land) break
  }
  const last = pts[pts.length - 1]
  const over = !!cross && !net && Math.abs(cross.p.z) <= COURT.post
  return { pts, cross, net, land: land ?? last, apex, duration: last.t, over, in: over && inside(last.p) }
}

export function sample(flight, time) {
  const { pts, duration } = flight
  if (time <= 0) return pts[0]
  if (time >= duration) return pts.at(-1)
  const i = Math.min(pts.length - 2, Math.floor(time / DT))
  const a = pts[i],
    b = pts[i + 1],
    t = clamp((time - a.t) / (b.t - a.t))
  return { p: mix(a.p, b.p, t), v: mix(a.v, b.v, t), t: time }
}
export function descend(flight, height) {
  if (height >= flight.apex.p.y) return flight.apex
  const i = flight.pts.findIndex((s) => s.t >= flight.apex.t && s.p.y <= height)
  if (i <= 0) return flight.apex
  const a = flight.pts[i - 1],
    b = flight.pts[i]
  return sample(flight, lerp(a.t, b.t, (height - a.p.y) / (b.p.y - a.p.y)))
}
