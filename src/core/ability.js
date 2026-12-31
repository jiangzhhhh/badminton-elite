import { clamp, smooth, up } from './math.js'

// Per-athlete tuning, separate from transient rally state. Speeds are m/s,
// acceleration is m/s². Other attributes are multipliers around 1.
export function abilities(overrides = {}) {
  const profile = {
    runSpeed: 4.62,
    acceleration: 23,
    forehandPower: 1,
    backhandPower: 0.86,
    balance: 1.35,
    control: 1.36,
    endurance: 1,
    recovery: 1.12,
    // Style multipliers tune movement without changing the court target.
    followIn: 1,
    compactness: 1,
    cadence: 1,
  }
  for (const key of Object.keys(profile)) {
    const value = overrides[key]
    if (Number.isFinite(value) && value > 0) profile[key] = value
  }
  return profile
}

export const wear = athlete => smooth(athlete.fatigue, 0.16, 0.95)
export const pursuitSpeed = athlete => athlete.ability.runSpeed * (1 - 0.17 * wear(athlete))

// Sprinting, cutting across the court and jumping all draw on reserve.
// Slower recovery steps cost less and a settled stance restores reserve.
export function exertion(athlete, dt) {
  const { ability, vel, motion } = athlete
  // A sudden stop does not instantly restore balance. Retain the last
  // fraction of a step, including direction changes, across interceptions.
  athlete.momentum.lerp(vel, 1 - Math.exp(-dt / 0.11))
  const run = motion.takeoff ? 1 : clamp(vel.length() / ability.runSpeed)
  // Acceleration in the same direction is cheaper than braking or reversing.
  const turn = Math.max(0, athlete.momentum.distanceTo(vel) - Math.max(0, vel.length() - athlete.momentum.length()))
  const braking = motion.takeoff ? 0 : smooth(turn, 0.6, 3)
  const cost = (0.09 * run ** 2 + 0.105 * braking + 0.04 * motion.reach * run) / ability.endurance
  const rest = 0.055 * (1 - run) ** 2 * ability.recovery
  athlete.fatigue = clamp(athlete.fatigue + dt * (cost - rest))
}

export function backhand(style, lateral) {
  // A round-the-head overhead still uses the forehand grip.
  return style === 'backhandOverhead' || (style !== 'serve' && style !== 'overhead' && lateral <= -0.14)
}

// Recompute from the original request, never a previously weakened swing.
// Work in the athlete's frame so the two right-handed players mirror correctly.
export function executeSwing(request, athlete, point, sign) {
  const { ability, motion, p, vel } = athlete
  const dx = point.x - sign * p.x, dz = point.z - sign * p.z
  const back = motion.plan?.backhand ?? motion.backhand ?? backhand(motion.style, dz)
  const power = back ? ability.backhandPower : ability.forehandPower
  const rush = smooth(vel.length(), 1.5, 4.8)
  const braking = smooth(athlete.momentum.distanceTo(vel), 1, 3.5)
  const stretch = smooth(Math.hypot(dx, dz), 0.84, 1.45)
  const late = 1 - smooth(motion.load, 0.35, 0.98)
  const tired = wear(athlete)
  // A fast ball along the torso leaves less space to swing. Stepping
  // sideways or intercepting farther out restores that space on either side.
  const incoming = request.incoming
  const closing = incoming ? -incoming.x : 0
  const offset = closing > 0 ? dz + incoming.z * Math.max(0, dx) / closing : dz
  const jam = smooth(closing, 5, 11) * (1 - smooth(Math.abs(offset), 0.12, 0.46)) *
    (1 - smooth(dx, 0.45, 1.1)) * (1 - smooth(Math.abs(point.y - 1.16), 0.32, 0.65))
  const strain = (0.32 * rush + 0.39 * stretch + 0.17 * braking + 0.32 * jam) / ability.balance + 0.28 * late + 0.3 * tired
  const instability = clamp(strain / ability.control)
  // Soft blocks need little power. Larger swings demand a stable base
  // and become progressively more limited by the weaker side.
  const effort = smooth(request.speed, 4, 15)
  const transfer = motion.style === 'backhandOverhead' ? 0.75 + 0.25 * smooth(motion.torsion, 0.15, 0.94) : 1
  const capacity = power * transfer * (1 - 0.18 * tired) * (1 - 0.18 * instability)
  const speed = Math.min(request.speed * (1 - effort * Math.max(0, 1 - capacity)), 34 * capacity)
  // Momentum carries the racket face sideways and a late grip opens it.
  const drift = clamp((sign * athlete.momentum.z + dz) / 3, -1, 1)
  const normal = request.normal.clone().applyAxisAngle(up, -0.066 * drift * instability)
  normal.y += instability * (0.038 * late + 0.023 * stretch - 0.018 * sign * athlete.momentum.x / ability.runSpeed)
  // A slower swing imparts less spin. Open the face slightly when
  // fatigued, before contact, without steering the outgoing shuttle.
  const transferRatio = request.slice ? speed / request.speed : 1
  const slice = request.slice && request.slice * transferRatio ** 3
  normal.y += 0.28 * (1 - transferRatio)
  return { normal: normal.normalize(), slice, speed, backhand: back, stability: 1 - instability }
}
