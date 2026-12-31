import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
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
