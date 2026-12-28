import { V, clamp, mix, offset, diff, lerp, smooth } from './math.js'
import { DT, CORK, fly, sample, G, descend } from './flight.js'
import { footwork, LOAD, FLOAT } from './movement.js'
import { LONG, WIDE, stroke, swingPose, loadout } from './rig.js'

// Distance from a cork to an oriented elliptical string bed including the rim.
// The two in-plane coordinates also determine the velocity at the hit location.
export function separation(b, bat) {
  const q = diff(b, bat.p)
  let u = q.dot(bat.d),
    v = q.dot(bat.across)
  const r = Math.hypot(u / LONG, v / WIDE)
  if (r > 1) {
    // Closest point, solved by Newton iteration in the quadrant of the cork.
    const U = Math.abs(u),
      W = Math.abs(v)
    let a = Math.atan2(W * LONG, U * WIDE)
    for (let j = 0; j < 4; j++) {
      const c = Math.cos(a),
        s = Math.sin(a),
        k = WIDE * WIDE - LONG * LONG
      const f = k * s * c + U * LONG * s - W * WIDE * c
      const slope = k * (c * c - s * s) + U * LONG * c + W * WIDE * s
      a = clamp(a - f / Math.max(1e-8, slope), 0, Math.PI / 2)
    }
    u = Math.sign(u) * LONG * Math.cos(a)
    v = Math.sign(v) * WIDE * Math.sin(a)
  }
  const p = offset(offset(bat.p, bat.d, u), bat.across, v)
  return { p, u, v, r, gap: Math.max(0, p.distanceTo(b) - CORK), signed: q.dot(bat.n) }
}

export function impulse(before, bat, prev, c, h, normal = bat.n) {
  const old = offset(offset(prev.p, prev.d, c.u), prev.across, c.v)
  const point = offset(offset(bat.p, bat.d, c.u), bat.across, c.v)
  const at = diff(point, old).multiplyScalar(1 / h)
  const n = normal
  const relative = diff(before, at)
  const vn = relative.dot(n)
  const quality = 1 - smooth(c.r, 0.21, 1.21)
  const tap = clamp(1.74 - 0.44 * (1 - quality), 1.22, 1.74)
  const tangent = offset(relative, n, -vn)
  const velocity = offset(before, n, -tap * vn).addScaledVector(tangent, -0.037)
  return {
    v: velocity,
    speed: at.length(),
    quality,
    cut: tangent.length() / Math.max(0.1, relative.length()),
  }
}

// Choose only the *beat* of the feeding drill. The controller never positions
// the hips, hand or racket from a predicted hit result.
export function incoming(flight, start, type, options = {}) {
  const drive = type === '推球' || type === '平快球'
  const low = type === '网前球' || type === '小球'
  const h = options.height ?? (low ? 1.08 : drive ? 1.74 : 2.425)
  const beat = options.beat ?? descend(flight, h).t
  const startPause = low ? 0.085 : 0.17
  const pause = clamp(
    beat - (options.window ?? (low ? 0.74 : drive ? 0.54 : 0.87)),
    startPause,
    Math.max(startPause, beat - 0.35)
  )
  return { flight, start, type, beat, pause, low, drive }
}

export function windowOf(feed) {
  const start = Math.max(feed.pause + 0.28, feed.beat - 0.235)
  const end = Math.min(feed.flight.duration - 0.03, feed.beat + 0.36)
  return [Math.min(start, end), end]
}
export function shotPlan(feed, overrides = {}) {
  const plan = { ...loadout(), ...overrides }
  const [a, b] = windowOf(feed)
  plan.time = clamp(feed.beat + plan.time, a, b) - feed.beat
  return plan
}
export function moving(feed, plan) {
  const aim = stroke(plan)
  const beat = feed.beat + plan.time
  const when = beat - feed.pause
  const expected = sample(feed.flight, beat)
  const duration = Math.max(when + 0.75, feed.flight.duration - feed.pause + 0.1)
  const goal = V(
    clamp(feed.start.x + plan.step, -6.48, -0.48),
    0,
    clamp(expected.p.z - 0.205 - aim.target.z + plan.lane, -2.65, 2.65)
  )
  const takeoff = plan.jump
    ? clamp(when - LOAD - FLOAT * 0.5 + plan.delay, 0, Math.max(0, when - 0.14))
    : Infinity
  const path = footwork(feed.start, goal, takeoff, duration)
  const release = takeoff + LOAD
  const launch = plan.jump ? path.at(release) : null
  const relative = plan.jump ? diff(swingPose(launch, plan, when, aim).mass, launch.p) : null
  if (relative) relative.y -= launch.h
  const poseAt = (t) => {
    const f = path.at(t)
    const pose = swingPose(f, plan, when, aim)
    // Limb motion changes reach but cannot move the centre of mass in flight.
    if (relative && t >= release) {
      const inertial = f.p.clone().add(relative)
      inertial.y += f.h - f.dip
      pose.mass.lerp(inertial, 1 - smooth(t, release + FLOAT, release + FLOAT + 0.19))
    }
    return pose
  }
  return { aim, when, beat, expected, goal, takeoff, path, poseAt, duration }
}

// Use a swept interval rather than a single-frame overlap, even at 240 Hz.
// Motion of a point in the string plane includes rotation around the grip.
function between(a, b, k) {
  return {
    p: mix(a.p, b.p, k),
    n: mix(a.n, b.n, k).normalize(),
    d: mix(a.d, b.d, k).normalize(),
    across: mix(a.across, b.across, k).normalize(),
  }
}
function closest(a, b, prev, next) {
  const v0 = diff(a.p, prev.p),
    v1 = diff(b.p, next.p),
    d = diff(v1, v0)
  if (v0.lengthSq() > 0.36 ** 2 && v1.lengthSq() > 0.36 ** 2) return null
  const s0 = v0.dot(prev.n),
    s1 = v1.dot(next.n)
  const k = s0 * s1 < 0 ? s0 / (s0 - s1) : clamp(-d.dot(v0) / Math.max(1e-9, d.lengthSq()))
  let best
  // Add mid-interval samples to catch a fast grazing hit on the near rim.
  for (const u of [0, k, 0.5, 1]) {
    const bat = between(prev, next, u),
      p = mix(a.p, b.p, u)
    const c = separation(p, bat)
    if (!best || c.gap < best.c.gap || (c.gap === best.c.gap && Math.abs(c.signed) < Math.abs(best.c.signed)))
      best = { c, u, bat, p }
  }
  return best
}
export function playShot(feed, plan) {
  const motion = moving(feed, plan)
  const { poseAt } = motion
  const end = feed.flight.duration - feed.pause
  let prev = poseAt(0).bat,
    a = sample(feed.flight, feed.pause)
  let nearest = null,
    hit = null
  for (let i = 1; i <= Math.ceil(end / DT); i++) {
    const t = Math.min(i * DT, end),
      b = sample(feed.flight, feed.pause + t)
    const bat = poseAt(t).bat
    const near = closest(a, b, prev, bat)
    const c = near?.c ?? separation(b.p, bat)
    if (!nearest || c.gap < nearest.c.gap) {
      const k = near?.u ?? 1
      const pt = {
        c,
        t: lerp((i - 1) * DT, t, k),
        p: near?.p ?? b.p,
        v: mix(a.v, b.v, k),
        bat: near?.bat ?? bat,
      }
      nearest = pt
      if (c.gap === 0) {
        const impulseInfo = impulse(pt.v, bat, prev, c, DT, pt.bat.n)
        const outgoing = fly(pt.p, impulseInfo.v)
        hit = { ...impulseInfo, outgoing }
        break
      }
    }
    prev = bat
    a = b
  }
  const body = poseAt(nearest.t)
  const lead = nearest.p.x - body.r.x
  const support = body.legs.map((l) => l[2]).filter((x) => x.y < 0.1)
  // Project estimated centre of mass and its velocity onto a support capsule
  // expanded by the shoe width and length. A lunge can need a recovery step
  // even if the racket made clean contact.
  const dt = 8 * DT
  const velocity = diff(poseAt(nearest.t + dt).mass, poseAt(nearest.t - dt).mass).multiplyScalar(0.5 / dt)
  const projected = offset(body.mass, velocity, 0.7 * Math.sqrt(body.mass.y / G))
  let margin = Infinity
  if (!body.air && support.length) {
    const local = (p) => V((p.x + 0.036 - projected.x) / 0.14, 0, (p.z - projected.z) / 0.073)
    const a = local(support[0]),
      b = local(support.at(-1)),
      ab = diff(b, a)
    const k = clamp(-a.dot(ab) / Math.max(1e-7, ab.lengthSq()))
    margin = 1 - offset(a, ab, k).length()
  }
  const risky = margin < 0 && body.lean > 0.18 && projected.x > body.pelvis.x + 0.08
  const analysis = { lead, risky, shoulder: body.r, air: body.air, projected, support, margin }
  return { ...motion, plan, feed, nearest, hit, analysis }
}
