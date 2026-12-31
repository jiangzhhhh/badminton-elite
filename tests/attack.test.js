import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { attackPlacement, placement } from '../src/core/placement.js'

function receive() {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  return g
}
const high = { type: 'clear', charge: 0.6, side: 0.85 }

test('preselected attack covers near and far taps and jumps into a high ball', () => {
  for (const depth of [0.45, 6.6]) for (const lane of [-2, 0, 2]) {
    const g = receive()
    g.input({ target: V(depth, 0.022, lane), attack: true })
    g.hit(1, high)
    assert.equal(g.nextAttack, false)
    assert.equal(g.buffer.attack, true)
    const target = g.buffer.target
    assert.equal(target.z, lane)
    assert.equal(target.x, depth)
    for (let n = 0; n < 300 && !g.receiver; n++) g.step(1 / 120)
    assert.equal(g.rally, 2)
    assert.equal(g.last.type, 'smash')
    assert.ok(g.players[0].motion.height > 0.15)
    assert.ok(g.flight.in && g.flight.cross.clearance > 0.15)
    assert.equal(target.x, depth)
    assert.ok(Math.abs(g.flight.land.p.z - lane) < 0.06)
    if (depth < 1) {
      assert.ok(g.flight.land.p.x > depth && g.flight.land.p.x < 5)
      assert.ok(g.flight.pts[0].v.y < 0)
    } else assert.ok(g.flight.land.p.distanceTo(target) < 0.12)
    assert.equal(g.buffer, null)
  }
})

test('a double tap upgrades a drop immediately and a later single tap can replace it', () => {
  const g = receive()
  g.hit(1, high)
  const target = V(0.6, 0.022, 1)
  const single = placement(target, g.meet.y, false)
  g.input(single)
  assert.equal(g.buffer.type, 'drop')
  g.input(attackPlacement(single, g.players[0].motion.plan.point.y))
  assert.equal(g.buffer.type, 'smash')
  assert.equal(target.x, 0.6)
  g.input(single)
  assert.deepEqual(g.buffer, single)
  const early = receive()
  early.input({ target, attack: true })
  early.input({ target })
  early.hit(1, high)
  assert.equal(early.buffer.type, 'drop')
})

test('low balls keep the original tap and high body attacks stay on the torso', () => {
  const target = V(6, 0.022, -1)
  for (const height of [1, 1.65]) {
    assert.deepEqual(attackPlacement({ target }, height), placement(target, height, false))
  }
  const body = attackPlacement({ body: true }, 2.2)
  assert.ok(body.body && body.attack && body.type === 'smash')
})

test('a weakened smash clears the tape without moving the tapped marker', () => {
  const g = receive()
  g.players[0].ability.forehandPower = 0.68
  g.hit(1, high)
  const target = V(0.45, 0.022, 0)
  g.input(attackPlacement({ target }, g.meet.y))
  const marker = g.buffer.target
  for (let n = 0; n < 300 && !g.receiver; n++) g.step(1 / 120)
  assert.equal(g.last.type, 'smash')
  assert.deepEqual(marker, target)
  assert.ok(g.flight.in && g.flight.cross.clearance > 0.05)
  assert.ok(g.flight.pts[0].v.y < 0 && g.flight.land.p.x > 2)
})
