import test from 'node:test'
import assert from 'node:assert/strict'
import { impactSample, smashStrength } from '../src/audio/impact.js'
import { Match } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { SHAFT } from '../src/core/rig.js'

function hit(type, depth) {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.hit(1, { type: 'clear', charge: 0.6, side: 0.85 })
  g.input({ type, target: V(depth, 0.022, 1.5), charge: 0.85 })
  for (let k = 0; k < 500 && !g.receiver; k++) g.step(1 / 240)
  const hits = g.events.filter(e => e.id === 'hit')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].exitSpeed, g.flight.pts[0].v.length())
  assert.equal(hits[0].impact, g.players[0].motion.impact)
  return g
}

test('impact starts on the strings and the racket oscillates without changing its length or flight', () => {
  const g = hit('smash', 3.7)
  const motion = g.players[0].motion
  const sample = (age) => {
    const pose = matchPose(g, 0, false, { ...motion, age })
    const base = matchPose(g, 0, false, { ...motion, age, impact: 0 })
    assert.ok(Math.abs(pose.arm[2].distanceTo(pose.bat.p) - SHAFT) < 1e-6)
    return pose.bat.p.clone().sub(base.bat.p).dot(base.bat.n)
  }
  assert.ok(onStrings(matchPose(g, 0, false).bat, g.ball.p))
  assert.equal(sample(0), 0)
  assert.ok(sample(0.018) < -0.02)
  assert.ok(sample(0.058) > 0.006)
  assert.ok(Math.abs(sample(0.096)) < Math.abs(sample(0.018)))
  assert.equal(sample(0.22), 0)
  assert.ok(g.flight.pts[0].p.equals(g.ball.p))
  assert.ok(motion.impact > hit('drop', 1.3).players[0].motion.impact)
})

test('the impact sound decays and stronger shots have more energy at common audio rates', () => {
  const energy = samples => samples.reduce((sum, s) => sum + s * s, 0)
  for (const rate of [44100, 48000]) {
    const hard = impactSample(rate, 1)
    const soft = impactSample(rate, 0.125)
    assert.ok(hard.every(Number.isFinite))
    assert.ok(energy(hard) > 2 * energy(soft))
    assert.ok(energy(hard.slice(-1000)) < energy(hard.slice(0, 1000)) * 0.001)
  }
})

test('smashes add a short explosive body without clipping or losing impact dynamics', () => {
  const energy = s => s.reduce((sum, v) => sum + v * v, 0)
  for (const rate of [44100, 48000]) {
    const normal = impactSample(rate, 1)
    const smash = impactSample(rate, 1, true)
    const body = s => energy(s.slice(rate * 0.01, rate * 0.055))
    assert.ok(smash.every(v => Number.isFinite(v) && Math.abs(v) < 1))
    assert.ok(body(smash) > 3 * body(normal))
    assert.ok(body(smash) > body(impactSample(rate, 0.25, true)))
    assert.ok(energy(smash.slice(rate * 0.2)) < body(smash) * 0.001)
    assert.equal(Math.abs(smash.at(-1)), 0)
  }
})

test('outgoing smash speed controls attack energy and the duration of the boom', () => {
  const energy = samples => samples.reduce((sum, v) => sum + v * v, 0)
  const [soft, medium, hard] = [17, 30, 43].map(speed => impactSample(48000, smashStrength(speed), true))
  assert.ok(energy(soft) < energy(medium) && energy(medium) < energy(hard))
  const tail = s => energy(s.slice(2400)) / energy(s)
  assert.ok(tail(hard) > tail(soft))
  assert.equal(smashStrength(0), 0)
  assert.equal(smashStrength(100), 1)
})
