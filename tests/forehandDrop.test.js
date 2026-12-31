import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, delivery } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { localPoint, readyMotion } from '../src/core/technique.js'
import { placement } from '../src/core/placement.js'

function feed(i, type, depth, lane, target) {
  const g = new Match(() => 0.5)
  g.server = 1 - i
  g.reset()
  const a = g.players[i]
  a.p = localPoint(i, V(-3.6))
  a.motion = readyMotion(i, a, false)
  g.ball.p = localPoint(i, V(4, 2.3))
  const end = localPoint(i, V(-depth, 0.022, lane))
  g.startFlight(1 - i, type, 0, delivery(g.ball.p, end, type, 0.7))
  const cmd = placement(V(1, 0.022, i ? -target : target), g.meet.y, false)
  if (!i) g.input(cmd)
  else {
    a.motion.plan.command = cmd
    g.prepare(i, cmd)
  }
  return g
}

// Before the fix the first drive bounced off a second, much lower swing
// after the cork had already fallen 50 cm. Check the original contact,
// not just whether this athlete eventually made some return.
for (const i of [0, 1]) test(`player ${i} takes the short forehand on the first swing`, () => {
  for (const args of [['drive', 4, 0.6, 0], ['drop', 1, 2.4, 0], ['drive', 4, 2.4, 2], ['clear', 6.1, 1.5, 0]]) {
    const g = feed(i, ...args)
    const m = g.players[i].motion
    const point = m.plan.point.clone()
    assert.equal(m.plan.backhand, false)
    let previous
    for (let n = 0; n < 300 && g.rally === 1; n++) {
      const left = g.contactAt - g.time
      if (left <= 0) break
      if (left < 0.04) {
        const gap = matchPose(g, i, false).bat.p.distanceTo(localPoint(i, g.ball.p))
        if (previous && args[0] !== 'clear') assert.ok(gap < previous, args.join())
        previous = gap
      }
      g.step(Math.min(1 / 120, left))
    }
    assert.equal(g.rally, 2, args.join())
    assert.ok(g.flight.in, args.join())
    assert.ok(point.distanceTo(localPoint(i, g.ball.p)) < 1e-6)
    assert.ok(onStrings(matchPose(g, i, false).bat, point))
  }
})

test('an unreachable forehand drop cannot be retried on the same falling shuttle', () => {
  const g = feed(0, 'drive', 4, 0.6, 0)
  const m = g.players[0].motion
  const incoming = g.flight
  while (g.contactAt - g.time > 1 / 120) g.step(1 / 120)
  // Force an unreachable contact, then restore an otherwise playable cork.
  const ball = g.ball
  g.ball = { p: g.players[0].p.clone().add(V(1.48, 2.66, -0.4)), v: ball.v }
  assert.ok(g.canHit())
  g.hit(0, g.buffer)
  g.ball = ball
  for (let k = 0; k < 24; k++) g.step(1 / 120)
  assert.equal(g.flight, incoming)
  assert.equal(m.phase, 'miss')
  assert.ok(m.age > 0.15)
  assert.ok(!g.events.some(e => e.id === 'hit'))
})

for (const i of [0, 1]) test(`player ${i} cuts across a high contact for a fast, low rear drop`, () => {
  for (const lane of [-2, 0, 2]) {
    const g = feed(i, 'clear', 6.1, 1.5, lane)
    const m = g.players[i].motion
    assert.ok(m.strike.slice > 0)
    for (let n = 0; n < 300 && g.rally === 1; n++) g.step(1 / 120)
    assert.equal(g.rally, 2)
    const { bat } = matchPose(g, i, false)
    const prior = matchPose(g, i, false, { ...m, age: -0.00001 }).bat
    const angle = bat.p.clone().sub(prior.p).angleTo(bat.n)
    assert.ok(angle > 0.45 && angle < 0.85)
    const f = g.flight, launch = f.pts[0]
    assert.ok(launch.p.y > 2.4 && f.apex.p.y - launch.p.y < 0.08)
    assert.ok(f.over && f.cross.clearance < 0.32)
    const crossing = f.pts.find(pt => pt.t >= f.cross.t)
    assert.ok(launch.v.length() > 18 && crossing.v.length() < launch.v.length() * 0.4)
    assert.ok(crossing.v.y < 0)
    assert.ok(localPoint(i, f.land.p).distanceTo(V(1, 0.022, lane)) < 0.05)
  }
})

test('a tired athlete takes some cut off a slower rear drop', () => {
  const g = feed(0, 'clear', 6.1, 1.5, 0)
  const a = g.players[0]
  for (let n = 0; n < 300 && g.rally === 1; n++) {
    a.fatigue = 0.8
    g.step(1 / 120)
  }
  assert.equal(g.rally, 2)
  assert.ok(g.flight.in && g.flight.land.p.x < 2.35)
})
