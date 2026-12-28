import { V, clamp, mix, offset, horizontal, diff, smooth, yawR, lerp } from './math.js'
import { DT, G } from './flight.js'

export const THIGH = 0.456,
  SHIN = 0.445,
  ANKLE = 0.088,
  HIP = 0.884,
  HIPS = 0.134
export const LOAD = 0.225,
  AIR_SPEED = 2.36,
  FLOAT = (2 * AIR_SPEED) / G
const strideTime = 0.156

// A plant and push must be possible before takeoff. Integrate the fastest
// admissible run-up, then scale it down if the destination is closer. After
// release no acceleration in the floor plane is available until landing.
function runUp(length, release, accel, maxSpeed) {
  const count = Math.ceil(release / DT)
  const push = Math.min(length * 1.6, 1.18, accel * release)
  const v = []
  let travel = 0
  for (let i = 1; i <= count; i++) {
    const s = Math.min(maxSpeed, i * DT * accel, push + accel * Math.max(0, release - 0.055 - i * DT))
    travel += s * DT
    v.push(s)
  }
  travel += v.at(-1) * FLOAT * 0.5
  const scale = travel > 0 ? Math.min(1, length / travel) : 0
  return v.map((s) => s * scale)
}

function travel(start, goal, takeoff, duration, rate) {
  const p = horizontal(start),
    v = V(),
    frames = []
  const maxSpeed = 3.85 * rate,
    accel = 9.2 * rate
  const release = takeoff + LOAD,
    landing = release + FLOAT
  const direction = horizontal(diff(goal, start))
  const approach = Number.isFinite(release) ? runUp(direction.length(), release, accel, maxSpeed) : null
  direction.normalize()
  for (let i = 0; i <= Math.ceil(duration / DT) + 1; i++) {
    const t = i * DT,
      j = t - takeoff,
      flight = t - release
    const air = flight >= 0 && t < landing
    const h = air ? flight * (AIR_SPEED - G * flight * 0.5) : 0
    const dip =
      j < 0
        ? 0
        : j < 0.125
          ? 0.108 * smooth(j, 0, 0.125)
          : j < LOAD
            ? 0.108 * (1 - ((j - 0.125) / 0.1) ** 2)
            : t >= landing
              ? 0.095 * Math.sin(Math.PI * clamp((t - landing) / 0.235))
              : 0
    frames.push({ t, p: p.clone(), v: v.clone(), air, h, dip, flight })
    if (approach && i < approach.length) v.copy(direction).multiplyScalar(approach[i])
    else if (!air) {
      const toward = horizontal(diff(goal, p))
      const distance = toward.length()
      const speed = Math.min(maxSpeed, Math.sqrt(2 * accel * distance), distance * 18)
      const wanted = toward.normalize().multiplyScalar(speed)
      v.add(wanted.sub(v).clampLength(0, accel * DT))
    }
    p.addScaledVector(v, DT)
  }
  return frames
}

function shoe(root, sign, openness, width = 0.247) {
  return offset(root, yawR(openness), width * sign).setY(ANKLE)
}

// Alternate support feet. Each step aims for the centre of its next support
// interval, not the current hip position. A faster approach narrows the stance.
// Both feet stay in contact through the final push and the landing.
export function footwork(start, goal, takeoff, duration, rate = 1) {
  const frames = travel(start, goal, takeoff, duration, rate)
  const dx = goal.x - start.x,
    dz = goal.z - start.z
  const path = Math.hypot(dx, dz)
  const stance = clamp(0.15 + dx * 1.05, -1.07, 1.22)
  const feet = [shoe(start, -1, 0.15), shoe(start, 1, 0.15)]
  const first = Math.abs(dx) > 0.1 || dz > 0 ? 1 : 0
  const steps = []
  const plant = takeoff + LOAD - 0.045
  const stride = Math.round(strideTime / (rate * DT))
  const count = Number.isFinite(plant) ? Math.max(2, Math.round(plant / (stride * DT))) : 0
  let swing = null,
    airborne = null,
    landingAt = -1,
    next = 0
  const at = (t) => frames[clamp(Math.round(t / DT), 0, frames.length - 1)]
  for (let j = 0; j < frames.length; j++) {
    const f = frames[j]
    const { t, p, air, dip, h } = f
    if (air) {
      if (!airborne) {
        airborne = { p: p.clone(), feet: feet.map((v) => v.clone()) }
        swing = null
      }
      const progress = clamp(f.flight / FLOAT)
      for (let i = 0; i < 2; i++) {
        const sign = i * 2 - 1
        const from = airborne.feet[i].clone().add(diff(p, airborne.p))
        const turn = lerp(Math.min(-0.6, stance), 0.76, smooth(progress, 0.21, 0.87))
        feet[i].copy(mix(from, shoe(p, sign, turn), smooth(progress, 0, 0.38)))
        feet[i].y = ANKLE + h + (0.075 - 0.046 * sign) * Math.sin(Math.PI * progress)
      }
    } else {
      if (airborne) {
        airborne = null
        landingAt = t
        next = j + 8
        for (let i = 0; i < 2; i++) feet[i].copy(shoe(p, 2 * i - 1, 0.76))
      }
      if (!swing && path > 0.015 && j >= next && (t < plant - DT || landingAt >= 0)) {
        const k = steps.length
        const i = (first + k) % 2
        const before = count && landingAt < 0
        const lastPair = before && k >= count - 2
        next = before ? Math.round(((k + 1) * plant) / count / DT) : j + stride
        const d = Math.max(DT, (next - j) * DT)
        const ref = at(lastPair ? takeoff + LOAD - 0.02 : t + d * 1.5)
        const active = smooth(ref.v.length(), 0.58, 3)
        const width = lerp(lastPair ? 0.225 : 0.247 + 0.115 * smooth(dx, 0.67, 1.75), 0.165, active)
        const turn = lerp(stance, 0.05, active)
        const dest = shoe(ref.p, 2 * i - 1, turn, width)
        if (before || feet[i].distanceTo(dest) > 0.018 || p.distanceTo(goal) > 0.05) {
          swing = { i, from: feet[i].clone(), dest, t, duration: d }
          steps.push(swing)
        } else if (feet[1 - i].distanceTo(shoe(ref.p, 1 - 2 * i, turn, width)) > 0.018) {
          steps.push({ i, from: feet[i].clone(), dest: feet[i].clone(), t, duration: d })
          next = j + 1
        }
      }
      if (swing) {
        const { i, from, dest, t: begin, duration: d } = swing
        const u = clamp((t - begin) / d)
        feet[i].copy(mix(from, dest, smooth(u)))
        feet[i].y = ANKLE + Math.min(0.107, 0.24 * from.distanceTo(dest)) * Math.sin(Math.PI * u)
        if (j >= next - 1) {
          feet[i].copy(dest)
          swing = null
        }
      }
    }
    f.feet = feet.map((a) => a.clone())
    f.yaw = 0.15 + (stance - 0.15) * smooth(t, 0, 0.34)
    f.ground = !air && !dip
    // Pre-plan vertical clearance, so a nearly straight leg does not jerk
    // the hips down on a fast plant. Allow for pelvic rotation during a swing.
    f.ceiling = HIP + h
    if (!air)
      for (let i = 0; i < 2; i++) {
        const hip = offset(p, yawR(f.yaw * 0.36), HIPS * (2 * i - 1))
        const stretch = Math.hypot(hip.x - feet[i].x, hip.z - feet[i].z) + 0.043
        const height = feet[i].y + Math.sqrt(Math.max(0, (THIGH + SHIN - 0.005) ** 2 - stretch ** 2))
        f.ceiling = Math.min(f.ceiling, height)
      }
  }
  for (let i = frames.length - 2; i >= 0; i--)
    if (!frames[i].air) frames[i].ceiling = Math.min(frames[i].ceiling, frames[i + 1].ceiling + DT * 1.6)
  for (let i = 1; i < frames.length; i++)
    if (!frames[i].air) frames[i].ceiling = Math.min(frames[i].ceiling, frames[i - 1].ceiling + DT * 1.6)
  return { frames, steps, at }
}
