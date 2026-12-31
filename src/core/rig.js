import { elbowGuide, limitGrip } from './joints.js'
import { Quaternion, Matrix4 } from 'three'
import {
  V,
  up,
  forward,
  right,
  mix,
  offset,
  diff,
  sum,
  scaled,
  yawF,
  yawR,
  smooth,
  lerp,
  clamp,
} from './math.js'
import { HIP, HIPS, THIGH, SHIN } from './movement.js'
export const UPPER = 0.324,
  LOWER = 0.322,
  SHAFT = 0.546,
  LONG = 0.125,
  WIDE = 0.093,
  SHOULDER = 0.208

// Closed-form two bone IK. Project the pole onto the plane of the joint and
// clamp the target to the annulus *before* solving to avoid stretching bones.
export function limb(root, target, pole, a = UPPER, b = LOWER, minimum = 0.135) {
  const dir = diff(target, root)
  const d = clamp(dir.length(), minimum, a + b - 0.002)
  if (dir.lengthSq() < 1e-12) dir.copy(up)
  dir.normalize()
  const bias = offset(pole, dir, -pole.dot(dir))
  if (bias.lengthSq() < 1e-8) bias.crossVectors(dir, Math.abs(dir.z) < 0.9 ? right : up)
  const x = (d * d + a * a - b * b) / (2 * d)
  const y = Math.sqrt(Math.max(0, a * a - x * x))
  const joint = offset(offset(root, dir, x), bias.normalize(), y)
  return [root, joint, offset(root, dir, d)]
}

export function trunk(f, lean = 0, bend = 0, twist = 0, raise = 0, pelvisTurn = 0, sideBend = 0) {
  const pelvisYaw = f.yaw * 0.36 + pelvisTurn
  const pelvisR = yawR(pelvisYaw)
  const hips = [-1, 1].map((sign) => offset(f.p, pelvisR, HIPS * sign))
  // Lower the pelvis into long steps. Prevent the planted foot from sliding
  // when the target cannot be reached with a straight leg.
  let height = Math.min(HIP + f.h - f.dip - bend, f.ceiling ?? Infinity)
  for (let i = 0; i < 2; i++) {
    const foot = f.feet[i]
    const rr = (THIGH + SHIN - 0.005) ** 2 - (foot.x - hips[i].x) ** 2 - (foot.z - hips[i].z) ** 2
    height = Math.min(height, foot.y + Math.sqrt(Math.max(0.34 ** 2, rr)))
  }
  const pelvis = f.p.clone().setY(height)
  const legs = hips.map((p, i) => {
    const pole = yawF(pelvisYaw + (i ? -0.33 : 0.33))
    if (f.prone) pole.lerp(pelvisR.clone().multiplyScalar(i ? 1 : -1), f.prone)
    return limb(p.setY(height), f.feet[i], pole, THIGH, SHIN, 0.32)
  })
  const spine = V(Math.sin(lean), Math.cos(lean))
  const side = yawR(twist).applyAxisAngle(right, -lean)
  if (sideBend) {
    spine.applyAxisAngle(forward, sideBend)
    side.applyAxisAngle(forward, sideBend)
  }
  // Pitch the chest around its own shoulder line on a lateral dive.
  if (f.pitch) spine.applyAxisAngle(side, -f.pitch)
  const forwardAxis = newCross(spine, side)
  const neck = offset(pelvis, spine, 0.545)
  const l = offset(neck, side, -SHOULDER).addScaledVector(up, -raise * 0.46)
  const r = offset(neck, side, SHOULDER).addScaledVector(up, raise)
  const mass = offset(pelvis, spine, 0.284)
  mass.y -= 0.231
  return {
    pelvis,
    legs,
    hips,
    spine,
    side,
    front: forwardAxis,
    neck,
    l,
    r,
    mass,
    twist,
    pelvisYaw,
    pitch: f.pitch ?? 0,
    lean,
    air: f.air,
    feet: f.feet,
  }
}
function newCross(a, b) {
  return V().crossVectors(a, b).normalize()
}

export function loadout() {
  return {
    step: 0,
    lane: 0,
    lean: 0.075,
    bend: 0.035,
    turn: 0.74,
    reach: 0.28,
    height: 0.942,
    face: 0,
    power: 0.56,
    jump: false,
    delay: 0,
    time: 0,
    slice: 0,
  }
}

// Clamp to an anatomically plausible forehand sector. A lower shot works
// outside the torso and opens up naturally for an underarm stroke.
// A relaxed forehand naturally projects farther in front of the body as the
// arm drops. This is a gesture preference, independent of the incoming shuttle.
export function forehandArc(y) {
  return 0.28 + 0.33 * (1 - smooth(y, 0.22, 0.99)) + 0.26 * (1 - smooth(y, -0.35, 0.22))
}
export function reachVector(plan) {
  const y = clamp(plan.height, -0.92, 1.145)
  const middle = 1 - smooth(Math.abs(y), 0.03, 0.74)
  const z = 0.15 + 0.36 * middle + 0.064 * smooth(-y, 0.12, 0.54)
  const maxX = Math.sqrt(Math.max(0.0001, 1.181 ** 2 - y * y - z * z))
  const minX = lerp(-0.29, 0.56, 1 - smooth(Math.abs(y), 0.42, 1.07))
  return V(clamp(plan.reach, Math.min(maxX, minX), maxX), y, z)
}
export function plane(shaft, normal) {
  const across = newCross(shaft, normal)
  if (across.lengthSq() < 0.5) across.crossVectors(shaft, Math.abs(shaft.z) < 0.8 ? right : up).normalize()
  return { d: shaft, n: newCross(across, shaft), across }
}

// Limit the shaft to the cone allowed by arm length. When asking for more
// reach, the wrist has less freedom to open the string face.
export function grip(target, wanted, normal) {
  const r = target.length()
  const radial = scaled(target, 1 / r)
  const cos = clamp((r * r + SHAFT ** 2 - (UPPER + LOWER - 0.004) ** 2) / (2 * r * SHAFT), -1, 1)
  const d = wanted.clone().normalize()
  if (d.dot(radial) < cos) {
    d.addScaledVector(radial, -d.dot(radial))
    if (d.lengthSq() < 1e-9) d.crossVectors(radial, forward)
    d.normalize()
      .multiplyScalar(Math.sqrt(1 - cos * cos))
      .addScaledVector(radial, cos)
  }
  const wrist = offset(target, d, -SHAFT)
  return { ...plane(d, normal), wrist }
}
function rotation(bat) {
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(bat.across, bat.d, bat.n))
}
const startRacket = rotation(plane(V(0.62, 0.76, 0.19).normalize(), V(0.78, -0.56, 0.11).normalize()))
export function stroke(plan) {
  const target = reachVector(plan)
  const high = smooth(target.y, 0.22, 0.82)
  const low = 1 - smooth(target.y, -0.4, 0.22)
  const pitch =
    lerp(0.33, 0.83, low) + high * (0.07 - (target.x - 0.28) * 0.9) + plan.face - 0.25 * (plan.lean - 0.075)
  const n = V(Math.cos(pitch), Math.sin(pitch), -0.025).normalize()
  const desired = offset(target, n, -n.dot(target)).normalize()
  const aim = grip(target, desired, n)
  const spin = V(0, target.z, -target.y).normalize()
  // Rotate the velocity arc about the radius of the swing while leaving the
  // contact position and string normal alone. This permits a genuine slice.
  spin.applyAxisAngle(target.clone().normalize(), plan.slice ?? 0)
  const lever = 1 - 0.64 * high * (1 - Math.cos(Math.atan2(target.x, Math.max(0.01, target.y)) - 0.31))
  const frames = [-1, 1].map((sign) => {
    const arc = sign * (1.54 - 0.3 * low) * 0.95
    const rot = rotation(aim).premultiply(new Quaternion().setFromAxisAngle(spin, arc))
    return { arc, rot }
  })
  return { ...aim, target, spin, high, low, frames, lever }
}

function elbow(origin, wrist, axis = 1) {
  const v = diff(wrist, origin).normalize()
  // Keep the elbow below the wrist in front of the body and out to the side
  // on the backswing. The perpendicular term remains continuous overhead.
  const pole = V(-0.38 - 0.36 * Math.max(0, v.y), -0.54 + 0.22 * v.x, 1.12 * axis)
  return limb(origin, wrist, pole)
}

// The thumb follows the shaft. Keep the palm on the forehand bevel even
// when the forearm lines up with the shaft and the cross product vanishes.
export function palmAxis({ arm, bat, gripAxis }) {
  if (gripAxis) return gripAxis
  const forearm = diff(arm[2], arm[1]).normalize()
  const palm = V().crossVectors(bat.d, forearm)
  return palm.addScaledVector(bat.n, Math.max(0, 0.38 - palm.dot(bat.n))).normalize()
}

export function rig(body, hand, d, n, other, pole, roll = 0, constraints) {
  if (constraints) pole = elbowGuide(body, hand, 1, pole)
  const arm = pole ? limb(body.r, hand, pole) : elbow(body.r, hand)
  if (constraints) limitGrip(arm, d, n)
  // Pronation turns the entire racket about the solved forearm axis.
  if (roll) {
    const forearm = diff(arm[2], arm[1]).normalize()
    d = d.clone().applyAxisAngle(forearm, roll)
    n = n.clone().applyAxisAngle(forearm, roll)
  }
  const offPole = constraints && elbowGuide(body, other, -1, constraints.offPole)
  const off = offPole ? limb(body.l, other, offPole) : elbow(body.l, other, -1)
  const bat = { ...plane(d, n), p: offset(arm[2], d, SHAFT) }
  // A match grip has a minimum angle, so its palm can follow the forearm
  // even when the racket turns to strike on the other face.
  const gripAxis = constraints && newCross(d, diff(arm[2], arm[1]))
  return { ...body, arm, off, bat, gripAxis }
}

export function readyPose(f) {
  const b = trunk(f, 0.17, 0.065, -0.25)
  return rig(
    b,
    sum(b.r, V(0.418, -0.163, 0.146)),
    V(0.62, 0.76, 0.19).normalize(),
    V(0.78, -0.56, 0.11).normalize(),
    sum(b.l, V(0.395, -0.21, -0.12))
  )
}

// The same time-parameterised stroke powers prediction, contact and rendering.
// Shoulder leads the elbow, the wrist accelerates last and follows through.
export function swingPose(f, plan, impact, aim = stroke(plan)) {
  const t = f.t - impact
  const prep = smooth(f.t, 0, Math.max(0.115, impact - 0.1))
  const release = 1 - smooth(t, 0.115, 0.57)
  const k = prep * release
  const { target, high, low, spin } = aim
  const speed = aim.lever * (0.505 + 0.62 * plan.power) * (0.84 + 0.21 * plan.turn)
  const rotate = Math.tanh(t * 8.5 * speed)
  const twist = lerp(-0.25, (0.105 + rotate * 0.875) * plan.turn, k)
  const lean = lerp(
    0.17,
    Math.min(0.67, plan.lean + high * 0.34 * smooth(target.x, 0.34, 0.79)) + 0.058 * rotate,
    k
  )
  const b = trunk(f, lean, lerp(0.065, plan.bend, k), twist, 0.066 * high * k, 0.32 * twist * k)
  const armArc = Math.tanh(t * 8.6 * speed) * (0.99 - 0.26 * low)
  const wristArc = Math.tanh(t * 12.8 * speed) * (1.54 - 0.3 * low)
  const swingWrist = aim.wrist.clone().applyAxisAngle(spin, armArc)
  swingWrist.multiplyScalar(1 - 0.205 * rotate * rotate)
  const local = mix(V(0.418, -0.163, 0.146), swingWrist, k)
  // Interpolate orthonormal frames, never independent shaft/normal vectors.
  // Each half of the swing uses a fixed orientation reference to prevent a
  // shortest-arc change of sign when a stroke passes through 180 degrees.
  const ref = aim.frames[t < 0 ? 0 : 1]
  const orientation = startRacket
    .clone()
    .slerp(ref.rot, k)
    .premultiply(new Quaternion().setFromAxisAngle(spin, (wristArc - ref.arc) * k))
  const d = up.clone().applyQuaternion(orientation)
  const n = right.clone().applyQuaternion(orientation)
  // Soft floor constraint for a crouch combined with a low forehand.
  const room = b.r.y + local.y + SHAFT * d.y - 0.154
  if (room < 0.04) local.y += room < -0.04 ? -room : (0.04 - room) ** 2 / 0.16
  const lift = 1 - smooth(t, -0.23, 0.04)
  const free = mix(
    V(0.395, -0.21, -0.12),
    V(0.25 + 0.18 * lift, -0.34 + lift * (0.39 + 0.34 * high), -0.18 - 0.08 * lift),
    k
  )
  const pose = rig(b, sum(b.r, local), d, n, sum(b.l, free))
  pose.mass.addScaledVector(diff(pose.arm[2], pose.r), 0.045).addScaledVector(diff(pose.off[2], pose.l), 0.04)
  return pose
}
