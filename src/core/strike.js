import { clamp, smooth, V } from './math.js'

// Resolve the impact in the moving string bed frame. Tangential velocity
// partly survives a glancing blow, while the normal component rebounds.
const RESTITUTION = 0.36
const TANGENTIAL = 0.65

export function rebound(incoming, normal, velocity) {
  const approach = velocity.dot(normal) - incoming.dot(normal)
  if (approach <= 0) return null
  const speed = velocity.dot(normal) + RESTITUTION * approach
  return incoming.clone().multiplyScalar(TANGENTIAL)
    .addScaledVector(normal, speed - TANGENTIAL * incoming.dot(normal))
}

// Invert the same collision to plan a stroke toward the tapped target.
// Arm reach can limit the achieved face angle and therefore the actual shot.
export function planSwing(incoming, desired) {
  const normal = desired.clone().addScaledVector(incoming, -TANGENTIAL).normalize()
  const speed = (desired.dot(normal) + RESTITUTION * incoming.dot(normal)) / (1 + RESTITUTION)
  return { normal, speed: clamp(speed, 0.45, 48) }
}

export function netHead(stroke, target, age) {
  const { normal, speed } = stroke
  // Check the net stroke after impact so the grip cannot chase the outgoing cork.
  const travel = age < 0 ? 0.19 : 0.028
  return target.clone().addScaledVector(normal, travel * Math.tanh(speed * age / travel))
}

export function contactShaft(stroke, axis, tangent, minCos, maxCos) {
  const n = stroke.normal
  const along = n.dot(axis)
  const side = axis.clone().multiplyScalar(along).sub(n)
  if (side.lengthSq() < 1e-6) side.copy(tangent)
  side.normalize()
  const cos = clamp(Math.sqrt(Math.max(0, 1 - along * along)), Math.min(1, minCos), Math.min(1, maxCos))
  return axis.clone().multiplyScalar(cos)
    .addScaledVector(side, Math.sign(along) * Math.sqrt(1 - cos * cos)).normalize()
}

// The light skirt trails the cork while the shuttle turns over. Keep the
// simulated velocity unchanged and rotate only the visible shuttle axis.
export function corkDirection(incoming, velocity, age) {
  if (!incoming || age >= 0.1) return velocity
  const from = incoming.clone().normalize()
  const axis = V().crossVectors(from, velocity)
  if (axis.lengthSq() < 1e-8) {
    axis.crossVectors(from, Math.abs(from.z) < 0.9 ? V(0, 0, 1) : V(0, 1, 0))
  }
  return from.applyAxisAngle(axis.normalize(), from.angleTo(velocity) * smooth(age, 0.012, 0.1))
}
