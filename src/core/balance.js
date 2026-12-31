import { V, smooth, clamp } from './math.js'
import { HIP, ANKLE } from './movement.js'
import { G } from './flight.js'

// Critically damped response with continuous velocity across changes of
// target. Closed form for a constant target over the simulation step.
export function settle(state, target, rate, dt) {
  const error = state.value - target
  const c = state.velocity + rate * error
  const decay = Math.exp(-rate * dt)
  state.value = target + (error + c * dt) * decay
  state.velocity = (state.velocity - rate * c * dt) * decay
}

export function balanceState() {
  const spring = () => ({ value: 0, velocity: 0 })
  return { x: spring(), z: spring(), knee: spring(), yaw: spring(), guard: spring(), catch: V() }
}

// Estimate where a braking runner would have to plant to arrest momentum.
// Only use grounded shoes, never pull the planted shoe to the estimate.
export function supportError(feet, p, v, height) {
  const support = feet.filter(foot => foot.y <= ANKLE + 0.002)
  if (!support.length) return V()
  const capture = p.clone().addScaledVector(v, Math.sqrt(height / G)).setY(0)
  const span = support.at(-1).clone().sub(support[0]).setY(0)
  const delta = capture.sub(support[0]).setY(0)
  delta.addScaledVector(span, -clamp(delta.dot(span) / Math.max(1e-6, span.lengthSq())))
  return delta.setLength(clamp(delta.length() - 0.105, 0, 0.46))
}

export function balanceStep(m, p, v, dt) {
  const b = m.balance
  const ground = !m.takeoff && !m.hop && !m.save
  const free = ground && !m.plant && m.step !== 'lunge'
  const stop = Math.max(m.brake, 1 - smooth(m.landing, 0.04, 0.18))
  const error = free ? supportError(m.feet, p, v, Math.max(0.45, HIP - m.dip)) : V()
  b.catch.copy(error).multiplyScalar(stop * smooth(v.length(), 0.25, 1.25))
  const bias = error.multiplyScalar(-0.21 * stop)
  settle(b.x, bias.x, 27, dt)
  settle(b.z, bias.z, 27, dt)
  // Impact speed scales with flight duration. Compress first, then
  // unwind under damping, even if the next ball is already on its way.
  const impact = (m.touchdown ?? 0) * (1 - smooth(m.landing, 0.042, 0.149))
  settle(b.knee, ground ? 0.19 * impact + 0.065 * m.brake : 0, 39, dt)
}
