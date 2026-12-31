import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { corkDirection, netSwing, rebound } from '../src/core/netStrike.js'

test('an open face and a faster push change the rebound, and a separating shuttle cannot hit twice', () => {
  const incoming = V(-2.5, -3.8, 2)
  const desired = V(3.5, -1.6, 0.55)
  const { normal, speed } = netSwing(incoming, desired)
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
  g.hit(1, { type: 'drop', charge: 0.6, side: 0.85 })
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
