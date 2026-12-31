import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, delivery } from '../src/core/match.js'
import { localPoint, readyMotion } from '../src/core/technique.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { placement } from '../src/core/placement.js'
import { V } from '../src/core/math.js'

function drop(i, depth, target = 0.8, play = true, origin = 1.3) {
  const g = new Match(() => 0.5)
  g.server = 1 - i
  g.reset()
  const a = g.players[i]
  a.p.copy(localPoint(i, V(-depth, 0, 1.6)))
  a.motion = readyMotion(i, a, false)
  g.ball.p = localPoint(i, V(origin, 2.3, -1.7))
  const flight = delivery(g.ball.p, localPoint(i, V(-target, 0.022, -2.35)), 'drop', 0.6)
  assert.ok(flight.in)
  g.startFlight(1 - i, 'drop', 0, flight)
  if (!i && play) g.input(placement(V(5, 0.022, 0), g.meet.y, false))
  return g
}

function chase(g) {
  const a = g.players[g.receiver], steps = new Set()
  for (let k = 0; k < 360 && g.phase === 'live' && g.rally === 1; k++) {
    g.step(1 / 120)
    steps.add(a.motion.step)
  }
  return steps
}

for (const i of [0, 1]) {
  test(`receiver ${i} pursues even a drop too tight for any interception`, () => {
    const g = drop(i, 5, 0.06, true, 0.04)
    const a = g.players[i], start = a.p.clone()
    assert.equal(g.beat, g.flight.duration)
    chase(g)
    assert.ok(a.p.distanceTo(g.goal) < start.distanceTo(g.goal) - 1)
    assert.equal(g.score[1 - i], 1)
  })

  test(`receiver ${i} dives, slides after losing the point and gets up`, () => {
    const g = drop(i, 4.5)
    const a = g.players[i]
    const steps = chase(g)
    assert.ok(steps.has('dive') && steps.has('slide'))
    assert.equal(g.score[1 - i], 1)
    const landed = a.p.clone()
    assert.ok(matchPose(g, i, false).neck.y < 0.4)
    for (let k = 0; k < 36; k++) g.step(1 / 120)
    assert.equal(a.motion.step, 'rise')
    assert.ok(a.p.distanceTo(landed) > 0.01)
    for (let k = 0; k < 55; k++) g.step(1 / 120)
    assert.ok(!a.motion.save && matchPose(g, i, false).neck.y > 1)
    assert.equal(g.score[1 - i], 1)
  })
}

test('same drop allows a normal step, a stumble or a diving save with real string contact', () => {
  for (const [depth, expected] of [[1, null], [1.75, 'stumble'], [2.75, 'dive']]) {
    const g = drop(0, depth)
    const steps = chase(g)
    if (expected) assert.ok(steps.has(expected))
    else assert.ok(!steps.has('dive') && !steps.has('stumble'))
    assert.equal(g.rally, 2)
    assert.ok(onStrings(matchPose(g, 0, false).bat, g.ball.p))
  }
})

test('the player still chases and dives without choosing a return', () => {
  const g = drop(0, 2.75, 0.8, false)
  assert.ok(chase(g).has('dive'))
  assert.equal(g.rally, 1)
  assert.deepEqual(g.score, [0, 1])
})
