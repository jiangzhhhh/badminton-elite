import test from 'node:test'
import assert from 'node:assert/strict'
import { settle, supportError } from '../src/core/balance.js'
import { Match } from '../src/core/match.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { chooseStroke } from '../src/core/shotChoice.js'
import { ANKLE } from '../src/core/movement.js'
import { V } from '../src/core/math.js'

test('capture estimate ignores the unplanted foot and leaves the shoes fixed', () => {
  const feet = [V(0, ANKLE, -0.3), V(0, ANKLE, 0.3)]
  assert.equal(supportError(feet, V(), V(), 0.8).length(), 0)
  assert.ok(supportError(feet, V(), V(2), 0.8).x > 0.3)
  feet[1].y += 0.2
  assert.ok(supportError(feet, V(), V(), 0.8).z > 0.15)
  assert.deepEqual(feet[0], V(0, ANKLE, -0.3))
  feet[0].y += 0.2
  assert.equal(supportError(feet, V(), V(4), 0.8).length(), 0)
})

test('pelvis spring retains velocity on reversal and converges across frame rates', () => {
  const result = hz => {
    const s = { value: 0, velocity: 2 }
    settle(s, -1, 25, 0.001)
    assert.ok(s.value > 0 && s.velocity > 0)
    for (let i = 0; i < hz / 2; i++) settle(s, -1, 25, 1 / hz)
    return s.value
  }
  assert.ok(Math.abs(result(60) - result(120)) < 1e-10)
  assert.ok(Math.abs(result(60) + 1) < 0.001)
})

test('less time to get behind a forehand shortens its preparation', () => {
  const high = spare => chooseStroke(5, 2.3, 1, 1, spare)
  assert.equal(high(0.1).style, 'overhead')
  assert.ok(high(0.1).pressure > high(0.5).pressure)
})

test('high serve replay bends the shaft, contacts on strings and cushions the landing before recovery', () => {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.hit(1, { type: 'clear', charge: 0.6, side: 0.85 })
  g.input({ type: 'smash', target: V(3.8, 0.022, 0), charge: 0.48 })
  let flex = 0, knee = 0, contact = false, exit = false, guard = 0
  const m = g.players[0].motion
  for (let n = 0; n < 280; n++) {
    g.step(1 / 120)
    const pose = matchPose(g, 0, false)
    if (g.rally === 1) flex = Math.max(flex, pose.flex)
    if (g.rally === 2 && g.time === 0) {
      assert.ok(onStrings(pose.bat, g.ball.p))
      assert.equal(Math.abs(pose.flex), 0)
      contact = true
    }
    if (contact) {
      knee = Math.max(knee, m.balance.knee.value)
      guard = Math.max(guard, m.balance.guard.value)
      if (m.exit) exit = true
    }
  }
  assert.ok(contact && flex > 0.005)
  assert.ok(knee > 0.09 && guard > 0.25)
  assert.ok(exit && !m.exit)
})
