import { V, up, right, deg, mix, diff, sum, offset, mirror, smooth } from './math.js'
import { DT, G, fly } from './flight.js'
import { footwork } from './movement.js'
import { trunk, rig, SHAFT } from './rig.js'
import { impulse, separation } from './contact.js'

export const SERVES = [
  { name: '高远球', open: 50, power: 1.055, drop: 1.27 },
  { name: '平快球', open: 31, power: 0.965, drop: 1.24 },
  { name: '小球', open: 37, power: 0.545, drop: 1.23 },
]
export const servicePlan = (key = 0) => ({ ...SERVES[key], key, dir: key === 2 ? -0.33 : -0.212 })
export const SERVE_START = V(-3.5, 0, 0.34)
const base = footwork(SERVE_START, SERVE_START, Infinity, 0.1).frames[0]
base.feet = [sum(SERVE_START, V(0.23, 0.088, -0.145)), sum(SERVE_START, V(-0.24, 0.088, 0.162))]
const fingers = V(0.034, -0.05, 0.051)

// Render the cork leading the skirt through the turn after impact. This
// short rotation is visual only: collision and drag use the full launch speed.
export function serveDirection(velocity, time) {
  if (time >= 0.055) return velocity
  const horizontal = V(velocity.x, 0, velocity.z)
  const angle = Math.atan2(horizontal.length(), -velocity.y) * smooth(time, 0, 0.055)
  return horizontal.setLength(Math.sin(angle)).setY(-Math.cos(angle))
}

// One local right-handed stance for both courts. Transfer weight from the
// rear foot to the lead foot. A slight side lean lets the free hand reach
// across the body to the same vertical line as the strike.
function stance(t, turn) {
  const phase = Math.tanh(t * 6.5)
  const f = { ...base, p: sum(base.p, V(0.076 * phase, 0, -0.095 * phase)) }
  const twist = -0.64 + 0.725 * phase + 0.24 * turn
  const sideBend = 0.05 + 0.24 * Math.min(0, phase) ** 2
  return trunk(f, 0.142 - 0.06 * phase, 0.028 - 0.025 * phase, twist, 0.008, -0.28 + 0.34 * phase, sideBend)
}

export function service(plan, red = false) {
  const tilt = plan.open * deg
  const n = V(Math.cos(tilt) * Math.cos(plan.dir), Math.sin(tilt), Math.cos(tilt) * Math.sin(plan.dir))
  const down = V(Math.sin(tilt) * Math.cos(plan.dir), -Math.cos(tilt), Math.sin(tilt) * Math.sin(plan.dir))
  const side = V(-Math.sin(plan.dir), 0, Math.cos(plan.dir))
  // Point the shaft down and OUT along the string plane. The azimuth
  // correction leaves room for the elbow when serving diagonally.
  const inclination = 57 * deg - plan.dir * 0.5
  const d = down.multiplyScalar(Math.cos(inclination)).addScaledVector(side, Math.sin(inclination))
  const across = V().crossVectors(d, n)

  // Let the left hand set the drop height. A higher release gives both a
  // higher contact and a longer fall. The cork never gets a horizontal push.
  const height = 0.845 + 0.55 * (plan.drop - 1.27)
  const target = sum(SERVE_START, V(0.57, height, 0.73))
  const fall = Math.sqrt((2 * (plan.drop - height)) / G)
  const grip = diff(target, stance(0, 0).r).addScaledVector(d, -SHAFT)
  const hold = diff(target.clone().setY(plan.drop), fingers)
  const tuck = tilt - 0.27
  const elbowPole = V(-tuck, -0.67 * tuck, 1)

  const poseAt = (t) => {
    const turn = smooth(t, 0, 0.23) * plan.power
    const b = stance(t, turn)
    const load = 1 - smooth(t, -fall, -0.022)
    const draw = 0.18 * (1 - smooth(t, -0.62, -fall))

    // Use a common arc for the hand, elbow pole and string frame. The
    // shorter follow-through has the same angular velocity at contact.
    const sweep = t < 0 ? 1.22 : 1.05
    const angle =
      sweep * plan.power * Math.tanh((t * (1.22 * 6.3)) / sweep) - (0.56 - 0.34 * plan.power) * load + draw
    const arc = (v) =>
      v
        .clone()
        .applyAxisAngle(right, angle)
        .applyAxisAngle(up, 0.78 * turn)
    const wrist = arc(grip)
    const pole = arc(elbowPole)
    if (load > 0) {
      const ready = V(-0.32, -0.45, 0.245).applyAxisAngle(right, (1 - plan.power) * 0.77 + draw)
      wrist.lerp(ready, load)
      pole.lerp(V(-0.52, -0.24, 0.93), load)
    }
    // Flex while drawing the elbow through, extend for the strike and fold
    // across the chest. The small wrist hinge turns both racket axes together.
    wrist.multiplyScalar(1 - 0.21 * load * (1 - load) - 0.078 * turn)
    const snap = Math.tanh(t * 16) * 0.32 * plan.power
    const hingeAxis = arc(across)
    const hinge = (v) => arc(v).applyAxisAngle(hingeAxis, snap)
    // Sweep the free hand clear on a shallow arc to avoid folding it
    // against the chest or covering the grip in the side view.
    const withdraw = smooth(t, -fall, 0.084)
    const free = mix(hold, sum(b.l, V(0.12, -0.28, -0.396)), withdraw)
    free.x += 0.47 * withdraw * (1 - withdraw)
    return rig(b, sum(b.r, wrist), hinge(d), hinge(n), free, pole, -0.98 * turn)
  }

  const held = (t) => sum(poseAt(t).off[2], fingers)
  const release = held(-fall)
  const corkAt = (t) => (t <= -fall ? held(t) : offset(release, up, -0.5 * G * (t + fall) ** 2))
  const bat = poseAt(0).bat
  const impact = corkAt(0)
  const v = V(0, -G * fall)
  const contact = separation(impact, bat)
  const launch = contact.gap === 0 ? impulse(v, bat, poseAt(-DT).bat, contact, DT).v : v
  const flight = fly(red ? mirror(impact) : impact, red ? mirror(launch) : launch)
  const legal =
    flight.in &&
    Math.abs(flight.land.p.x) >= 1.98 &&
    flight.land.p.z * impact.z * (red ? -1 : 1) <= 0 &&
    impact.y < 1.15
  // Poses remain in each athlete's local frame. Every shuttle sample,
  // including the hold and free fall before contact, is in court coordinates.
  return {
    poseAt,
    fall,
    corkAt: red ? (t) => mirror(corkAt(t)) : corkAt,
    flight,
    plan,
    legal,
    red,
    speed: launch.length(),
    release: red ? mirror(release) : release,
  }
}
