// Fixed inputs for rendering either revision and verifying the exact hit.
import { Match, delivery } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { readyMotion } from '../src/core/technique.js'

export const feeds = [
  ['drop', 4, 2.3, 1, 1.5, 3.6, 'drop'],
  ['drop', 4, 2.3, 1, 1.5, 6.1, 'lift'],
  ['smash', 4, 2.7, 4, -0.5, 3.8, 'drop'],
  ['clear', 4, 2.4, 6, -1.7, 3.9, 'smash'],
]

export function setup([type, x, y, depth, lane, base, shot]) {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  const a = g.players[0]
  a.p.set(-base, 0, 0)
  a.motion = readyMotion(0, a, false)
  g.ball.p = V(x, y, 0)
  g.startFlight(1, type, 1, delivery(g.ball.p, V(-depth, 0.022, lane), type, 0.95))
  g.input({ type: shot, target: V(shot === 'drop' ? 1 : shot === 'smash' ? 3.8 : 6, 0.022, 0), charge: 0.68 })
  return g
}
