import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { bodyFlight } from '../src/core/bodyShot.js'
import { bodyShot, onTorso, placement } from '../src/core/placement.js'
import { executeSwing } from '../src/core/ability.js'

test('a torso tap chooses an attack only when contact is high enough', () => {
  assert.ok(onTorso(512, 215, [500, 210], 1.25))
  assert.ok(!onTorso(500, 252, [500, 210], 1.25))
  assert.equal(bodyShot(1), null)
  assert.equal(bodyShot(1.5).type, 'drive')
  assert.equal(bodyShot(2.1).type, 'smash')
})

test('the drive and smash cross the moving receiver’s lane above the floor', () => {
  for (const y of [1.5, 2.45]) for (const side of [-1, 1]) {
    const f = bodyFlight(V(-4, y, 0), V(3.6, 0, 0), V(0, 0, side * 2), bodyShot(y).type)
    assert.ok(f.in && f.cross.clearance >= 0.07)
    const q = f.pts.find(q => q.p.x >= 3.6)
    assert.ok(side * q.p.z > 0.2 && q.p.y > 0.8 && q.p.y < 1.55)
  }
})

function receive() {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.hit(1, { type: 'clear', charge: 0.6, side: 0.4 })
  g.input(bodyShot(g.meet.y))
  assert.ok(g.buffer.body)
  return g
}

test('early body selection updates before contact and the rebound stays ballistic', () => {
  const g = receive()
  for (let k = 0; k < 360 && g.rally === 1; k++) g.step(1 / 120)
  assert.equal(g.rally, 2)
  assert.equal(g.last.type, 'smash')
  const a = g.players[1]
  const pass = g.flight.pts.find(q => q.p.x >= a.p.x)
  assert.ok(Math.abs(pass.p.z - a.p.z) < 0.15 && pass.p.y > 0.7)
  const end = g.flight.land.p.clone()
  a.p.z += 1
  g.step(1 / 120)
  assert.deepEqual(g.flight.land.p, end)
})

test('a subsequent court tap cancels tracking', () => {
  const g = receive()
  const cmd = placement(V(1, 0.022, 2), g.meet.y, false)
  g.input(cmd)
  assert.deepEqual(g.buffer, cmd)
  for (let k = 0; k < 360 && g.rally === 1; k++) g.step(1 / 120)
  assert.equal(g.last.type, 'drop')
})

test('a fast torso return is less stable until the defender creates space', () => {
  const a = new Match().players[0]
  a.motion.load = 1
  const swing = (x, z, speed) => executeSwing({ speed: 13, normal: V(1), incoming: V(-speed) },
    a, V(a.p.x + x, 1.2, a.p.z + z), 1).stability
  const cramped = swing(0.45, 0, 12)
  assert.ok(cramped < swing(0.45, 0.55, 12))
  assert.ok(cramped < swing(0.45, 0, 3))
  assert.ok(cramped < swing(0.95, 0, 12))
})
