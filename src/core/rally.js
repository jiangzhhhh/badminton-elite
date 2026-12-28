import { Quaternion, Matrix4 } from 'three'
import {
  V,
  clamp,
  lerp,
  smooth,
  offset,
  diff,
  mix,
  sum,
  mirror,
  horizontal,
  randomStream,
  range,
} from './math.js'
import { DT, fly, aim, sample, descend } from './flight.js'
import { servicePlan, service, SERVE_START } from './service.js'
import { grip, rig, readyPose, trunk, limb, SHAFT } from './rig.js'
import { footwork, THIGH, SHIN, LOAD, FLOAT } from './movement.js'
import { incoming, impulse } from './contact.js'

export const START = V(-3.52, 0, 0.12)
export const FAR = V(-3.61, 0, -0.28) // in the opponent's own coordinate system
export const MODES = [
  { id: 'rally', name: '自由对练', description: '双方轮流发球，连续对拉' },
  { id: 'deep', name: '后场高远', description: '后撤到球后方，留出挥拍空间' },
  { id: 'short', name: '前场挑球', description: '上步、降重心，低手向上送球' },
  { id: 'flat', name: '平快接发', description: '缩短引拍，在身前拦截' },
  { id: 'jump', name: '起跳截击', description: '比较蹬地时机与腾空高度' },
  { id: 'serve', name: '正手发球', description: '控制引拍、拍面和放球高度' },
  { id: 'test', name: '六球挑战', description: '六次随机来球，累计有效回球分数' },
]

export function still(p) {
  return readyPose(footwork(p, p, Infinity, 0).frames[0])
}
function orientation(bat) {
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(bat.across, bat.d, bat.n))
}

// Reconstruct all fixed-length segments while transitioning between strokes.
export function blendPose(from, to, t) {
  if (t <= 0) return from
  if (t >= 1) return to
  const lerpV = (a, b) => mix(a, b, t)
  const body = { ...to }
  for (const key of ['pelvis', 'mass', 'neck', 'r', 'l']) body[key] = lerpV(from[key], to[key])
  for (const key of ['lean', 'twist', 'pelvisYaw']) body[key] = lerp(from[key], to[key], t)
  const a = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(from.front, from.spine, from.side))
  a.slerp(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(to.front, to.spine, to.side)), t)
  body.front = V(1).applyQuaternion(a)
  body.spine = V(0, 1).applyQuaternion(a)
  body.side = V(0, 0, 1).applyQuaternion(a)
  function link(p, q, x, y) {
    const root = lerpV(p[0], q[0])
    return limb(root, lerpV(p[2], q[2]), diff(lerpV(p[1], q[1]), root), x, y)
  }
  body.arm = link(from.arm, to.arm)
  body.off = link(from.off, to.off)
  body.legs = to.legs.map((l, i) => link(from.legs[i], l, THIGH, SHIN))
  const rot = orientation(from.bat).slerp(orientation(to.bat), t)
  const d = V(0, 1).applyQuaternion(rot)
  body.bat = {
    d,
    n: V(0, 0, 1).applyQuaternion(rot),
    across: V(1).applyQuaternion(rot),
    p: offset(body.arm[2], d, SHAFT),
  }
  return body
}

function recovery(pose, goal, length) {
  const src = horizontal(pose.pelvis)
  // Reserve room to brake before the next split step.
  const time = Math.max(0, length - 0.035)
  const max = time < (2 * 3.85) / 9.2 ? (9.2 * time * time) / 4 : 3.85 * (time - 3.85 / 9.2)
  const restingPoint = src.clone().add(diff(goal, src).clampLength(0, max))
  const motion = footwork(src, restingPoint, Infinity, length)
  const dest = motion.at(length).p
  const resting = still(dest)
  const at = (t) => {
    if (t <= 0) return pose
    if (t >= length) return resting
    const moving = readyPose(motion.at(t))
    const step = blendPose(pose, moving, smooth(t, 0, Math.min(0.24, length)))
    return blendPose(step, resting, smooth(t, Math.max(0, length - 0.18), length))
  }
  return { dest, at }
}

// Generate a reproducible opening. Launch is always produced by a right-handed
// service stroke, including the opponent's opening, without teleporting a cork.
export function opening(mode, seed, mine = false, first = false) {
  if (mine || mode === 'serve')
    return { mine: true, seed, mode, start: SERVE_START, server: servicePlan(0), red: still(FAR) }
  const r = randomStream(seed)
  const preset = { deep: 0, flat: 1, short: 2, jump: 0 }[mode] ?? (first ? 0 : Math.floor(r() * 3))
  const plan = servicePlan(preset)
  plan.power += range(r, -1, 1) * [first ? 0.021 : 0.078, 0.043, 0.023][preset]
  plan.open += range(r, -1, 1) * [1.5, 0.85, 0.75][preset]
  plan.dir += range(r, -0.035, 0.035)
  if (mode === 'jump') plan.power = 1.125 + range(r, -0.046, 0.063)
  let source = service(plan, true)
  if (!source.legal) source = service(servicePlan(preset), true)
  const feed = incoming(source.flight, START, plan.name, mode === 'jump' ? { height: 2.707 } : undefined)
  const ready = still(START)
  const rest = recovery(source.poseAt(0.205), FAR, 0.62)
  const redAt = (t) => (t <= 0.205 ? source.poseAt(t) : rest.at(t - 0.205))
  return { feed, source, mode, seed, mine: false, start: START, windup: 0.84, redAt, leftAt: () => ready }
}

// Pick a reachable contact in the outgoing flight. The opponent has finite
// acceleration, reaction time, reach, and doesn't get a hit merely on clearance.
const styles = [
  // name      preferred height, target x/y, duration, weight
  ['高远球', 2.22, -4.17, 2.425, 1.44, 1.1],
  ['平高球', 2.0, -3.68, 2.32, 1.04, 0.92],
  ['网前球', 1.54, -1.74, 1.16, 0.82, 0.74],
  ['推球', 1.52, -2.85, 1.72, 0.77, 1.02],
  ['被动挑球', 0.87, -3.94, 2.425, 1.54, 0.74],
]
function intercept(flight, home, height) {
  let best,
    score = Infinity
  const reaction = 0.087
  for (let i = 1; i < flight.pts.length; i += 2) {
    const { t, p } = flight.pts[i]
    if (p.x < 0.5 || t < 0.235 || p.y > 2.48 || p.y < 0.59) continue
    const contact = mirror(p)
    const high = smooth(p.y, 1.56, 2.36),
      low = 1 - smooth(p.y, 0.82, 1.38)
    const reach = lerp(0.56 + 0.13 * low, 0.067, high)
    const goal = V(
      clamp(contact.x - reach - 0.092, -6.57, -0.95),
      0,
      clamp(contact.z - 0.7 + 0.28 * high, -2.84, 2.84)
    )
    const seconds = t - reaction
    const reachable = seconds < 0.45 ? 5.4 * seconds ** 2 : 4.47 * (seconds - 0.21)
    if (home.distanceTo(goal) > reachable + 0.21) continue
    const cost = Math.abs(p.y - height) + 0.18 * home.distanceTo(goal) + 0.023 * t
    if (cost < score) {
      score = cost
      best = { t, contact, goal, cost, reaction, high, low }
    }
  }
  return best
}

// The opponent chooses a target, then fits a racket orientation and a swing
// speed. Only a feasible IK pose in contact can produce a return. The outgoing
// shuttle uses the same string impulse as the player's, including residual error.
function opponentSwing(option, home, shorter = 0) {
  const { t, contact, goal, high, low, reaction, velocity, incoming } = option
  const length = t - reaction
  const stance = offset(goal, V(1), shorter)
  const path = footwork(home, stance, Infinity, length + 0.26, 1.16)
  const b = trunk(path.at(length), 0.119, 0.038 + 0.135 * low, 0.12, 0.056 * high)
  const target = diff(contact, b.r)
  if (target.length() > 1.18 || target.length() < 0.35) return
  const before = mirror(incoming),
    desired = mirror(velocity)
  let direction = diff(desired, before).normalize()
  let rate = clamp(velocity.length() / 30, 0.21, 1.14)
  let aim, axis, out
  const at = (time) => {
    const f = path.at(Math.max(0, time - reaction))
    const d = time - t
    const prep = smooth(d, -Math.min(0.35, t), -0.07)
    const twist = (0.12 + 0.58 * Math.tanh(d * 8 * rate)) * prep
    const trunkNow = trunk(f, 0.119, 0.038 + 0.135 * low, twist, 0.056 * high)
    const arm = aim.wrist.clone().applyAxisAngle(axis, 0.95 * Math.tanh(d * 9.8 * rate))
    const rot = 1.55 * Math.tanh(d * 13.4 * rate)
    const shaft = aim.d.clone().applyAxisAngle(axis, rot)
    const normal = aim.n.clone().applyAxisAngle(axis, rot)
    const move = rig(trunkNow, sum(trunkNow.r, arm), shaft, normal, sum(trunkNow.l, V(0.21, -0.26, -0.34)))
    return blendPose(readyPose(f), move, prep)
  }
  const basis = diff(desired, before)
  for (let i = 0; i < 6; i++) {
    const shaft = offset(target, direction, -target.dot(direction)).normalize()
    aim = grip(target, shaft, direction)
    const joint = aim.wrist.length()
    if (joint < 0.136 || joint > 0.644) return
    axis = V().crossVectors(target, aim.n).normalize()
    const bat = at(t).bat
    if (bat.p.distanceTo(contact) > 0.003) return
    const hit = impulse(before, bat, at(t - DT).bat, { u: 0, v: 0, r: 0 }, DT)
    out = hit.v
    const error = diff(desired, out)
    if (error.length() < 0.018 || i === 5) break
    const normalError = error.dot(aim.n)
    const tangent = offset(error, aim.n, -normalError)
    direction.addScaledVector(tangent, 1 / basis.length()).normalize()
    rate = clamp(rate + normalError / 28, 0.045, 1.4)
  }
  if (out.distanceTo(desired) > 1.46) return
  return { at, velocity: mirror(out) }
}
export function replyTo(flight, from, seed) {
  if (!flight.in) return null
  const random = randomStream(seed ^ 0x43c57f)
  const home = horizontal(from.pelvis)
  const choices = []
  for (const [name, height, tx, ty, dur, weight] of styles) {
    const best = intercept(flight, home, height)
    if (!best) continue
    const { p, v } = sample(flight, best.t)
    const target = V(
      tx + range(random, -0.26, 0.26),
      ty + range(random, -0.028, 0.028),
      range(random, -0.27, 0.97)
    )
    const time = dur + range(random, -0.065, 0.054)
    const velocity = aim(p, target, time)
    const quality = weight / (0.25 + best.cost)
    choices.push({
      ...best,
      p,
      incoming: v,
      name,
      velocity,
      time,
      target,
      rank: -Math.log(Math.max(0.00001, random())) / quality,
    })
  }
  for (const option of choices.sort((a, b) => a.rank - b.rank)) {
    for (const adjust of [0, 0.22, -0.16]) {
      const strike = opponentSwing(option, home, adjust)
      if (!strike) continue
      const next = fly(option.p, strike.velocity)
      if (!next.in || next.cross.clearance < 0.06) continue
      const beat = descend(next, option.target.y)
      if (beat.p.distanceTo(option.target) > 0.46 || beat.t < 0.5) continue
      const at = (t) => blendPose(from, strike.at(t), smooth(t, 0, 0.18))
      return { at, contact: option.t, flight: next, type: option.name, beat: beat.t }
    }
  }
  return null
}

// Recovery begins during the outgoing flight. It continues seamlessly
// through the opponent's contact until the next decision. Do not reference
// preceding rounds in the closures, so long rallies use bounded memory.
export function recoveryRun(reply, shot, serve) {
  const { flight, type, contact, beat } = reply
  const feed = incoming(flight, START, type, { beat })
  const end = contact + feed.pause
  const landed = shot?.plan.jump ? shot.takeoff + LOAD + FLOAT - shot.nearest.t + 0.06 : 0
  const settle = Math.min(end - 0.135, Math.max(0.207, landed))
  const follow = (t) => (serve ? serve.poseAt(t) : shot.poseAt(shot.nearest.t + t))
  const run = recovery(follow(settle), START, end - settle)
  feed.start = run.dest
  return { feed, at: (t) => (t < settle ? follow(t) : run.at(t - settle)) }
}

export function continuation(reply, run, seed) {
  const { contact, at } = reply
  const { feed } = run
  const opponent = recovery(at(contact + 0.203), FAR, 0.77)
  const redAt = (t) => (t < 0.203 ? at(contact + t) : opponent.at(t - 0.203))
  return {
    feed,
    source: null,
    mode: 'rally',
    seed,
    mine: false,
    start: feed.start,
    windup: 0,
    redAt,
    leftAt: (t) => run.at(contact + t),
  }
}
