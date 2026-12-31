import test from 'node:test'
import assert from 'node:assert/strict'
import { shoeSample, shoeSounds } from '../src/audio/shoes.js'
import { Match, gesture } from '../src/core/match.js'
import { ANKLE } from '../src/core/movement.js'

test('steady running, footfalls, slow turns and gradual braking are silent', () => {
  const game = new Match()
  game.phase = 'live'
  const { vel, motion } = game.players[0]
  const update = shoeSounds(() => assert.fail('unexpected squeak'))
  for (let j = 0; j < 240; j++) {
    motion.feet[0].y = ANKLE + (j % 18 < 9 ? 0.08 : 0)
    vel.x = j < 120 ? 4.6 : Math.max(0, 4.6 - (j - 120) * 0.05)
    update(game, 1 / 120)
  }
  for (const speed of [2.9, -2.9, 0]) {
    vel.x = speed
    update(game, 1 / 120)
  }
})

test('a fast stop or cut needs a loaded foot and triggers just once per maneuver', () => {
  const game = new Match()
  game.phase = 'live'
  const { vel, motion } = game.players[0]
  const steps = []
  const update = shoeSounds((id, data) => steps.push({ id, ...data }))
  function run(x, z, frames = 1) {
    vel.set(x, 0, z)
    for (let j = 0; j < frames; j++) update(game, 1 / 120)
  }
  run(4, 0, 30)
  motion.takeoff = {}
  run(0, 0)
  motion.takeoff = null
  run(0, 0, 30)
  run(4, 0, 30)
  for (const foot of motion.feet) foot.y += 0.08
  run(0, 4)
  motion.feet[1].y = ANKLE
  run(0, 4, 30)
  assert.equal(steps.length, 0)
  run(0, 0)
  assert.equal(steps.length, 1)
  assert.equal(steps[0].id, 'shoe')
  run(4, 0, 5)
  run(0, 4, 5)
  assert.equal(steps.length, 1)
  run(4, 0, 60)
  run(0, 4)
  assert.equal(steps.length, 2)
})

test('both runners squeak on hard stops without adding gameplay events', () => {
  const game = new Match(() => 0.37)
  const heard = new Set()
  const update = shoeSounds((id, data) => {
    const m = game.players[Number(data.opponent)].motion
    assert.ok(!m.takeoff && !m.hop)
    assert.ok(m.feet.some(foot => foot.y < ANKLE + 0.004))
    heard.add(data.opponent)
  })
  game.input(gesture(0, 0, 0.2))
  for (let i = 0; i < 480; i++) {
    if (game.swingOpen && !game.buffer) game.input(gesture(0, 45, 0.3))
    game.step(1 / 120)
    game.events.length = 0
    update(game, 1 / 120)
    assert.equal(game.events.length, 0)
  }
  assert.equal(heard.size, 2)
})

test('shoe samples have a short attack, a silent tail and more energy under load', () => {
  const energy = samples => samples.reduce((sum, s) => sum + s * s, 0)
  for (const rate of [44100, 48000]) {
    const soft = shoeSample(rate, 0.25)
    const hard = shoeSample(rate, 1)
    assert.ok(hard.every(v => Number.isFinite(v) && Math.abs(v) <= 1))
    assert.equal(Math.abs(hard[0]), 0)
    assert.equal(energy(hard.slice(-500)), 0)
    assert.ok(energy(soft) > 0 && energy(hard) > energy(soft) * 2)
    assert.equal(energy(soft.slice(Math.ceil(rate * 0.09))), 0)
  }
})

test('skids vary in texture without using match randomness', () => {
  const step = variant => shoeSample(48000, 0.5, variant)
  assert.deepEqual(step(0), step(0))
  assert.notDeepEqual(step(0), step(1))
  for (let variant = 0; variant < 4; variant++) {
    assert.ok(shoeSample(44100, 1, variant).every(v => Math.abs(v) < 1))
  }
})
