import test from 'node:test'
import assert from 'node:assert/strict'
import { shoeSample, shoeSounds } from '../src/audio/shoes.js'
import { Match, gesture } from '../src/core/match.js'
import { ANKLE } from '../src/core/movement.js'

test('shoes scuff once on a running contact and brake louder than a steady step', () => {
  const game = new Match()
  const runner = game.players[0]
  const m = runner.motion
  const steps = []
  const update = shoeSounds((id, data) => steps.push({ id, ...data }))
  const tick = (n) => {
    for (let i = 0; i < n; i++) update(game, 1 / 120)
  }
  game.phase = 'live'
  const foot = m.feet[0]
  foot.y += 0.08
  tick(15)
  foot.y = ANKLE
  tick(25)
  runner.vel.x = 3
  m.takeoff = {}
  foot.y += 0.08
  tick(60)
  assert.equal(steps.length, 0)
  m.takeoff = null
  foot.y = ANKLE
  tick(30)
  assert.equal(steps.length, 1)
  assert.equal(steps[0].id, 'shoe')
  foot.y += 0.08
  tick(10)
  runner.vel.x = 0
  foot.y = ANKLE
  tick(30)
  assert.equal(steps.length, 2)
  assert.ok(steps[1].pressure > steps[0].pressure)
})

test('both runners sound on landing without adding gameplay events', () => {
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

test('ordinary running steps vary in texture without using match randomness', () => {
  const step = variant => shoeSample(48000, 0.5, variant)
  assert.deepEqual(step(0), step(0))
  assert.notDeepEqual(step(0), step(1))
  for (let variant = 0; variant < 4; variant++) {
    assert.ok(shoeSample(44100, 1, variant).every(v => Math.abs(v) < 1))
  }
})
