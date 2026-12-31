// Seeded arcade benchmark. The near side taps random legal targets as soon
// as a reply is available. The far side uses its normal shot selection.
import { Match } from '../src/core/match.js'
import { placement } from '../src/core/placement.js'
import { V } from '../src/core/math.js'

const stats = [0, 1].map(() => ({ attempts: 0, net: 0, out: 0, missed: 0 }))
let points = 0, shots = 0
for (let j = 0; j < 14; j++) {
  let seed = 783 + 537 * j
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const g = new Match(random)
  for (let frame = 0; frame < 130000 && g.phase !== 'over'; frame++) {
    if (g.phase === 'serve' && !g.server && !g.buffer) {
      g.queueServe(placement(V(5, 0.022, -Math.sign(g.ball.p.z)), 1, true))
    }
    if (g.phase === 'live' && !g.receiver && !g.buffer && g.flight.over) {
      const target = V(0.8 + 5.7 * random(), 0.022, 4.8 * random() - 2.4)
      g.input(placement(target, g.players[0].motion.plan.point.y, false))
    }
    g.step(1 / 120)
    for (const e of g.events) {
      if (e.id === 'hit' || e.id === 'opponent') {
        shots++
        if (e.type !== 'serve') stats[g.last.i].attempts++
      } else if (e.id === 'good' || e.id === 'miss') {
        points++
        // Count terminal faults only. A deep shot can be intercepted before landing.
        const loser = stats[1 - g.server]
        if (g.flight.in) {
          loser.missed++
          loser.attempts++
        } else if (g.flight.net) loser.net++
        else loser.out++
      }
    }
    g.events.length = 0
  }
  if (g.phase !== 'over') throw Error('Unfinished match ' + j)
}
console.log({ points, shots, average: shots / points, stats })
