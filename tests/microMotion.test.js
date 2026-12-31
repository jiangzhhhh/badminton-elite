import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { matchPose } from '../src/core/matchPose.js'

test('idle athletes breathe independently with planted feet and a steady shuttle', () => {
  const game = new Match()
  const initial = [0, 1].map(i => matchPose(game, i))
  const previous = initial.slice()
  const swing = [0, 0]
  for (let n = 0; n < 360; n++) {
    game.step(1 / 60)
    for (const i of [0, 1]) {
      const pose = matchPose(game, i)
      for (const k of [0, 1]) {
        assert.ok(pose.legs[k][2].distanceTo(initial[i].legs[k][2]) < 1e-6)
      }
      if (!i) assert.ok(pose.off[2].distanceTo(game.ball.p) < 1e-6)
      assert.ok(pose.bat.p.distanceTo(previous[i].bat.p) < 0.02)
      swing[i] = Math.max(swing[i], pose.bat.p.distanceTo(initial[i].bat.p))
      previous[i] = pose
    }
  }
  assert.ok(swing.every(v => v > 0.02 && v < 0.18))
  assert.notEqual(swing[0], swing[1])
})

test('waiting through different breathing cycles cannot redirect a serve', () => {
  function serve(delay) {
    const g = new Match(() => 0.5)
    for (let n = 0; n < delay; n++) g.step(1 / 120)
    g.queueServe({ type: 'clear', charge: 0.65, side: 0 })
    for (let n = 0; n < 24 && !g.flight; n++) g.step(1 / 120)
    return g.flight.pts[0].v
  }
  assert.deepEqual(serve(0), serve(248))
})
