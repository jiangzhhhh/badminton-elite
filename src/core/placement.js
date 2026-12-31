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

export function pickLanding(glass, x, y, area) {
  // Keep the existing safety margins for lines and the net.
  const near = area.near ? area.near + 0.1 : 0.45
  const far = area.far - 0.1
  const left = area.left + 0.1, right = area.right - 0.1
  const point = glass.intersect(x, y, V(), 'y')
  if (point.x >= near && point.x <= far && point.z >= left && point.z <= right) {
    return point.setY(CORK)
  }

  // Perspective makes the sidelines slant. Find the nearest point in
  // screen pixels before mapping it back onto the court.
  const corners = [[near, left], [far, left], [far, right], [near, right]]
    .map(([depth, side]) => glass.project(V(depth, 0, side)))
  let best = Infinity, px, py
  for (let i = 0; i < corners.length; i++) {
    const [ax, ay] = corners[i]
    const [bx, by] = corners[(i + 1) % corners.length]
    const dx = bx - ax, dy = by - ay
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))
    const sx = ax + t * dx, sy = ay + t * dy
    const distance = (x - sx) ** 2 + (y - sy) ** 2
    if (distance < best) {
      best = distance
      px = sx
      py = sy
    }
  }
  return glass.intersect(px, py, V(), 'y').setY(CORK)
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

// The torso is projected from the rendered pose, not the floor underneath it.
export function bodyShot(height) {
  if (height < 1.28 || !Number.isFinite(height)) return null
  const high = height >= 1.95
  return { body: true, type: high ? 'smash' : 'drive', charge: high ? 0.94 : 0.65 }
}

export function onTorso(x, y, chest, scale) {
  const dx = (x - chest[0]) / Math.max(19, 17 * scale)
  const dy = (y - chest[1]) / Math.max(21, 22 * scale)
  return dx * dx + dy * dy <= 1
}

// Keep the tapped lane. The foreshortened depth is only a preference
// within a playable smash band, even if the tap hit the tape or baseline.
export function attackTarget(target) {
  return target.clone().setX(clamp(target.x, 3.35, 4.55))
}

export function attackPlacement(selection, height) {
  if (selection.body) {
    const shot = bodyShot(height)
    return shot?.type === 'smash' ? { ...shot, attack: true } : shot
  }
  if (height < 1.95) return placement(selection.target, height, false)
  return { ...placement(attackTarget(selection.target), height, false), attack: true }
}
