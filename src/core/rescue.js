import { diff, smooth } from './math.js'
import { pursuitSpeed } from './ability.js'

const push = 1.08
const slideStart = 0.21, slideEnd = 0.43

// Decide on the last stride, after braking and fatigue have affected the
// actual approach. Direction is in the athlete's local court frame.
export function startSave(a, p, v, remaining) {
  const m = a.motion
  if (m.save || m.takeoff || remaining > 0.26 || remaining < 0.06) return
  const delta = diff(m.plan.point, p).setY(0)
  const distance = delta.length()
  const dir = delta.normalize()
  const closing = Math.max(0, v.dot(dir))
  const speed = pursuitSpeed(a)
  const reach = distance - remaining * Math.min(speed, closing + a.ability.acceleration * remaining * 0.5)
  // Don't dive backwards, into the tape, or for a ball above shoulder height.
  // Integrate the symmetric braking curve and leave room for the head.
  const slideX = v.x * push * (slideStart + slideEnd) / 2
  const dive = reach > 1.36 && m.plan.point.y < 0.9 && dir.x > -0.32 &&
    p.x + slideX + dir.x * 0.75 < -0.2 && closing > 1.3
  if (!dive && (remaining > 0.16 || reach < 1.2 || m.plan.point.y > 1.05)) return
  const velocity = a.vel.clone()
  if (dive) velocity.multiplyScalar(push)
  m.save = { dive, dir, velocity, age: 0 }
}

// A committed dive carries the launch momentum into a short slide.
// A stumbling player can brake earlier but needs a catch-up step.
export function saveVelocity(a) {
  const { age, dive, velocity } = a.motion.save
  const braking = dive ? smooth(age, slideStart, slideEnd) : smooth(age, 0.015, 0.18)
  a.vel.copy(velocity).multiplyScalar(1 - braking)
}

export function saveWeight(save) {
  if (!save) return 0
  const { age, dive } = save
  return dive ? smooth(age, 0, 0.235) * (1 - smooth(age, 0.46, 0.97))
    : smooth(age, 0, 0.14) * (1 - smooth(age, 0.19, 0.48))
}

export function tickSave(m, dt) {
  const save = m.save
  if (!save) return
  save.age += dt
  if (save.age >= (save.dive ? 0.97 : 0.48)) m.save = null
  else if (!save.dive) m.step = 'stumble'
  else m.step = save.age < 0.29 ? 'dive' : save.age < 0.46 ? 'slide' : 'rise'
}
