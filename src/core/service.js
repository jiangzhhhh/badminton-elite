import { V, up, right, deg, mix, diff, sum, offset, mirror, smooth } from './math.js'
import { DT, G, fly } from './flight.js'
import { footwork } from './movement.js'
import { trunk, grip, rig } from './rig.js'
import { impulse } from './contact.js'

export const SERVES = [
  { name: '高远球', open: 48, power: 1.06, drop: 1.27 },
  { name: '平快球', open: 27, power: 1.0, drop: 1.24 },
  { name: '小球', open: 32, power: 0.575, drop: 1.23 },
]
export const servicePlan = (key = 0) => ({ ...SERVES[key], key, dir: key === 2 ? -0.261 : -0.16 })
export const SERVE_START = V(-3.5, 0, 0.54)
const base = footwork(SERVE_START, SERVE_START, Infinity, 0.1).frames[0]
base.feet = [V(-3.27, 0.088, 0.395), V(-3.74, 0.088, 0.702)]
const fall = 0.213
export function service(plan, red = false) {
  const tilt = plan.open * deg
  const n = V(Math.cos(tilt) * Math.cos(plan.dir), Math.sin(tilt), Math.cos(tilt) * Math.sin(plan.dir))
  const down = V(Math.sin(tilt) * Math.cos(plan.dir), -Math.cos(tilt), Math.sin(tilt) * Math.sin(plan.dir))
  const side = V(-Math.sin(plan.dir), 0, Math.cos(plan.dir))
  const wanted = down.multiplyScalar(0.72).addScaledVector(side, -0.694)
  const bodyAt = (t) => {
    const phase = Math.tanh(t * 6.5)
    const f = { ...base, p: offset(base.p, V(1), 0.08 * phase) }
    return trunk(f, 0.154 - 0.08 * phase, 0.044 - 0.042 * phase, -0.12 + 0.62 * phase, 0.01, 0.32 * phase)
  }
  const address = bodyAt(0)
  const target = V(SERVE_START.x + 0.554, plan.drop - 0.5 * G * fall ** 2, SERVE_START.z + 0.115)
  const aim = grip(diff(target, address.r), wanted, n)
  const poseAt = (t) => {
    const b = bodyAt(t)
    const arm = Math.tanh(t * 6.9) * 1.26 * plan.power
    const arc = Math.tanh(t * 10.5) * 1.85 * plan.power
    const wrist = aim.wrist.clone().applyAxisAngle(right, arm)
    const shaft = aim.d.clone().applyAxisAngle(right, arc)
    const normal = aim.n.clone().applyAxisAngle(right, arc)
    const left = V(target.x - 0.014, plan.drop + 0.016, target.z - 0.04)
    const free = mix(left, sum(b.l, V(0.12, -0.34, -0.32)), smooth(t, -fall, 0.06))
    return rig(b, sum(b.r, wrist), shaft, normal, free)
  }
  const bat = poseAt(0).bat
  const release = poseAt(-fall)
    .off[2].clone()
    .add(V(0.014, -0.016, 0.04))
  const v = diff(bat.p, release).multiplyScalar(1 / fall)
  v.y -= (G * fall) / 2
  const corkAt = (t) => {
    if (t <= -fall)
      return poseAt(t)
        .off[2].clone()
        .add(V(0.014, -0.016, 0.04))
    return offset(bat.p, v, t).addScaledVector(up, (-G * t * t) / 2)
  }
  const result = impulse(v, bat, poseAt(-DT).bat, { p: bat.p, u: 0, v: 0, r: 0 }, DT)
  const flight = fly(red ? mirror(bat.p) : bat.p, red ? mirror(result.v) : result.v)
  const legal =
    flight.in &&
    Math.abs(flight.land.p.x) >= 1.98 &&
    flight.land.p.z * bat.p.z * (red ? -1 : 1) <= 0 &&
    bat.p.y < 1.15
  // Poses remain in each athlete's local frame. Every shuttle sample,
  // including the hold and free fall before contact, is in court coordinates.
  return {
    poseAt,
    corkAt: red ? (t) => mirror(corkAt(t)) : corkAt,
    flight,
    plan,
    legal,
    red,
    speed: result.v.length(),
    release: red ? mirror(release) : release,
  }
}
