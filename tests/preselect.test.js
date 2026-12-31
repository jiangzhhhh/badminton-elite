import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, delivery } from '../src/core/match.js'
import { fly } from '../src/core/flight.js'
import { V } from '../src/core/math.js'
import { placement } from '../src/core/placement.js'

function until(g, done) {
  for (let i = 0; i < 480 && !done(); i++) g.step(1 / 120)
  assert.ok(done())
}

test('latest early tap gets one return, based on the eventual incoming shot', () => {
  const g = new Match(() => 0.37)
  g.input(placement(V(6, 0.022, -1), 1, true))
  assert.ok(g.canPreselect)
  g.input({ target: V(1, 0.022, 1) })
  const target = V(5.7, 0.022, -1)
  g.input({ target })
  assert.equal(g.buffer, null)
  until(g, () => g.rally === 2)
  assert.deepEqual(g.buffer, placement(target, g.players[0].motion.plan.point.y, false))
  assert.equal(g.nextTarget, null)
  until(g, () => g.rally === 3)
  assert.equal(g.buffer, null)
  assert.equal(g.nextTarget, null)
})

test('preselecting during opponent service preserves their serve and permits late changes', () => {
  const g = new Match(() => 0.37)
  g.server = 1
  g.reset()
  until(g, () => g.buffer)
  const serve = g.buffer
  g.input({ target: V(1, 0.022, 1) })
  assert.equal(g.buffer, serve)
  until(g, () => g.rally === 1)
  assert.equal(g.buffer.type, 'drop')
  const revised = placement(V(6, 0.022, -2), g.players[0].motion.plan.point.y, false)
  g.input(revised)
  assert.deepEqual(g.buffer, revised)
})

test('unanswered shot discards a pending target at the end of the point', () => {
  const g = new Match(() => 0.37)
  g.input(placement(V(6, 0.022, -1), 1, true))
  g.input({ target: V(2, 0.022, 1) })
  g.flight.in = false
  until(g, () => g.phase === 'point')
  assert.equal(g.nextTarget, null)
  assert.ok(!g.canPreselect)
})

for (const [fault, velocity] of [
  ['net', V(-9, 0, 0)],
  ['short', V(-1, 0, 0)],
  ['wide', V(-10, 4, 12)],
]) test('floor target stays editable until scoring on an opponent fault: ' + fault, () => {
  const g = new Match(() => 0.37)
  g.server = 1
  g.reset()
  const early = V(5, 0.022, -1)
  g.input({ target: early })
  g.ball.p = V(3, 1.7, 0)
  const flight = fly(g.ball.p, velocity)
  assert.equal(flight.over, false)
  if (fault === 'net') assert.ok(flight.net)
  if (fault === 'short') assert.equal(flight.cross, null)
  if (fault === 'wide') assert.ok(flight.cross && !flight.net)
  g.startFlight(1, 'drive', 1, flight)
  assert.deepEqual(g.nextTarget, early)
  const revised = V(2.5, 0.022, 1.5)
  g.input({ target: revised })
  while (g.phase === 'live') {
    assert.deepEqual(g.nextTarget, revised)
    assert.equal(g.buffer, null)
    assert.equal(g.rally, 1)
    g.step(1 / 120)
  }
  assert.deepEqual(g.score, [1, 0])
  assert.equal(g.nextTarget, null)
})

test('a late tap still marks the floor while the opponent misses a legal drop', () => {
  const g = new Match(() => 0.37)
  g.ball.p = V(-1.3, 2.3, 1.7)
  const flight = delivery(g.ball.p, V(0.45, 0.022, 2.35), 'drop', 0.6)
  assert.ok(flight.in)
  g.startFlight(0, 'drop', 1, flight)
  until(g, () => g.time >= flight.duration - 0.05)
  const target = V(4, 0.022, 1)
  g.input({ target })
  assert.deepEqual(g.nextTarget, target)
  until(g, () => g.phase === 'point')
  assert.deepEqual(g.score, [1, 0])
  assert.equal(g.nextTarget, null)
})
