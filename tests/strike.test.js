import { feed } from './feed.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { localPoint } from '../src/core/technique.js'
import { placement } from '../src/core/placement.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { corkDirection, planSwing, rebound } from '../src/core/strike.js'

test('an open face and a faster push change the rebound, and a separating shuttle cannot hit twice', () => {
  const incoming = V(-2.5, -3.8, 2)
  const desired = V(3.5, -1.6, 0.55)
  const { normal, speed } = planSwing(incoming, desired)
  const push = normal.clone().multiplyScalar(speed)
  const out = rebound(incoming, normal, push)
  assert.ok(out.distanceTo(desired) < 1e-6)
  assert.ok(rebound(incoming, normal, push.clone().multiplyScalar(1.4)).x > out.x)
  assert.ok(rebound(incoming, V(1, 0.5, 0).normalize(), push).y > out.y)
  assert.equal(rebound(out, normal, push), null)
  assert.ok(corkDirection(incoming, out, 0.008).dot(incoming) > 0)
  assert.equal(corkDirection(incoming, out, 0.12), out)
})

test('the filmed net return drives through contact and the shuttle clears the strings on the outgoing side', () => {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.phase = 'live'
  g.beat = g.time = 0
  g.ball.p.y = 2.3
  g.players[0].p.x = -3.6
  feed(g, { type: 'drop', charge: 0.6, side: 0.85 })
  const target = V(1.3, 0.022, 1.5)
  g.input({ type: 'drop', target, charge: 0.85 })
  const dt = 1 / 240
  let approach
  for (let k = 0; k < 500 && !g.receiver; k++) {
    if (g.contactAt - g.time > 0.025) approach = matchPose(g, 0, false).bat.p
    g.step(dt)
  }
  const { bat } = matchPose(g, 0, false)
  assert.equal(g.rally, 2)
  assert.ok(onStrings(bat, g.ball.p))
  assert.ok(bat.p.clone().sub(approach).dot(bat.n) > 0.025)
  assert.ok(g.flight.pts[0].v.y < 0)
  assert.ok(g.flight.over && g.flight.land.p.distanceTo(target) < 0.05)
  for (let i = 1; i <= 24; i++) {
    g.step(dt)
    const { bat: current } = matchPose(g, 0, false)
    const separation = g.ball.p.clone().sub(current.p).dot(current.n)
    assert.ok(separation > 0, 'shuttle crossed the face at ' + i * dt)
  }
})

test('every stroke launches from the moving strings for both athletes', () => {
  let seed = 2
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const seen = new Set()
  const players = new Set()
  const g = new Match(random)
  for (let frame = 0; frame < 30000 && g.phase !== 'over'; frame++) {
    if (g.phase === 'serve' && !g.server && !g.buffer) {
      g.queueServe(placement(V(5, 0.022, -Math.sign(g.ball.p.z)), 1, true))
    }
    if (g.phase === 'live' && !g.receiver && !g.buffer && g.flight.over) {
      const target = V(0.8 + 5.7 * random(), 0.022, 4.8 * random() - 2.4)
      g.input(placement(target, g.players[0].motion.plan.point.y, false))
    }
    const count = g.rally
    g.step(1 / 120)
    if (g.phase !== 'live') continue
    const { i, type, incoming } = g.last
    const m = g.players[i].motion
    if (count === g.rally) {
      if (g.time < 0.1) {
        const { bat } = matchPose(g, i, false)
        const gap = localPoint(i, g.ball.p).sub(bat.p)
        if (gap.length() < 0.14) assert.ok(gap.dot(bat.n) > 0, type)
      }
      continue
    }
    const { bat } = matchPose(g, i, false)
    const { p, v } = g.flight.pts[0]
    assert.ok(onStrings(bat, localPoint(i, p)), type)
    // Measure over an independent interval to check the rendered swing.
    const dt = 0.00002
    const before = matchPose(g, i, false, { ...m, age: -dt }).bat.p
    const speed = bat.p.clone().sub(before).multiplyScalar(1 / dt)
    const expected = rebound(localPoint(i, incoming), bat.n, speed)
    assert.ok(expected && expected.distanceTo(localPoint(i, v)) < 0.05, type)
    seen.add(type)
    players.add(i)
  }
  assert.deepEqual([...seen].sort(), ['clear', 'drive', 'drop', 'lift', 'serve', 'smash'])
  assert.equal(players.size, 2)
})
