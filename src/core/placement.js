import { V, clamp } from './math.js'
import { COURT, CORK } from './flight.js'

// Bounds are in the same court coordinates as the lines and flight solver.
export function targetArea(service, serverZ) {
  const { end, short, side } = COURT
  if (!service) return { near: 0, far: end, left: -side, right: side }
  return {
    near: short,
    far: end,
    left: serverZ > 0 ? -side : 0,
    right: serverZ > 0 ? 0 : side,
  }
}

export function pickLanding(glass, x, y, area, tolerance) {
  const point = glass.intersect(x, y, V(), 'y')
  if (!Number.isFinite(point.x + point.z)) return null
  const edge = V(clamp(point.x, area.near, area.far), 0, clamp(point.z, area.left, area.right))
  const [px, py] = glass.project(edge)
  if (Math.hypot(x - px, y - py) > tolerance) return null
  // Keep line taps just inside; a late reach can still send the shot out.
  edge.x = clamp(edge.x, area.near ? area.near + 0.1 : 0.45, area.far - 0.1)
  edge.z = clamp(edge.z, area.left + 0.1, area.right - 0.1)
  edge.y = CORK
  return edge
}

export function placement(target, contactHeight, service) {
  let type
  if (service) type = target.x < 3.6 ? 'drop' : 'clear'
  else if (target.x < 2.35) type = 'drop'
  else if (contactHeight < 1.28) type = 'lift'
  else if (target.x >= 5.05) type = 'clear'
  else type = contactHeight >= 1.95 ? 'smash' : 'drive'
  return { type, target, charge: type === 'smash' ? 0.94 : 0.65 }
}
