import { V, clamp } from './math.js'
import { aim, fly, COURT, CORK } from './flight.js'

// Work in the hitter's frame. Aim through the receiver, keeping enough
// court behind them for the shuttle to land if they step aside.
export function bodyFlight(p, opponent, velocity, type, margin = 0) {
  const lead = 0.14
  const x = clamp(opponent.x + velocity.x * lead, 0.7, COURT.end - 0.2)
  const z = clamp(opponent.z + velocity.z * lead, -2.4, 2.4)
  const slope = (z - p.z) / (x - p.x)
  const high = type === 'smash'
  const height = high ? 1.04 : 1.22
  let best, cost = Infinity
  // Search actual trajectories, trading off speed and height at the
  // receiver's plane. Close to the tape, clearance takes priority.
  for (const extra of [0.65, 1.45, 2.35, 3.4]) {
    const depth = Math.min(x + extra, COURT.end - 0.26)
    const end = V(depth, CORK, clamp(z + slope * (depth - x), -2.41, 2.41))
    const first = (high ? 0.25 : 0.35) + 0.037 * p.distanceTo(end)
    for (let t = first; t < 1.55; t += 0.07) {
      const f = fly(p, aim(p, end, t))
      if (!f.in || f.cross.clearance < 0.07 + margin || f.pts[0].v.length() > 65) continue
      const q = f.pts.find(s => s.p.x >= x) ?? f.land
      const error = Math.hypot(q.p.y - height, q.p.z - z) + 0.48 * q.t
      if (error < cost) {
        cost = error
        best = f
      }
      if (q.p.y > height || depth <= x || error < 0.19) break
    }
    if (depth >= COURT.end - 0.26 || cost < 0.19) break
  }
  return best
}
