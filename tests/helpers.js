import assert from 'node:assert/strict'
import { moving, shotPlan } from '../src/core/contact.js'
import { forehandArc } from '../src/core/rig.js'

export function near(a, b, epsilon = 1e-6) {
  assert.ok(Math.abs(a - b) < epsilon, `${a} expected near ${b}`)
}
export function waitFor(game, phase) {
  for (let i = 0; i < 1200 && game.phase !== phase; i++) game.step(1 / 50)
  assert.equal(game.phase, phase)
}
// A test player. Read the projected meeting point, choose a forehand height,
// then take a single step. This helper is never included in the game.
export function align(feed, params = {}) {
  const h = feed.low ? (feed.type === '小球' ? -0.34 : -0.25) : feed.drive ? 0.33 : 0.942
  const plan = shotPlan(feed, { height: h, reach: feed.low || feed.drive ? forehandArc(h) : 0.28, ...params })
  const probe = moving(feed, { ...plan, step: 0 })
  const step = probe.expected.p.x - probe.poseAt(probe.when).bat.p.x
  return { ...plan, step }
}
