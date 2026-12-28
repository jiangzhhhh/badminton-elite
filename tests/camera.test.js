import assert from 'node:assert/strict'
import test from 'node:test'
import { V, mirror } from '../src/core/math.js'
import { shotPlan } from '../src/core/contact.js'
import { opening } from '../src/core/rally.js'
import { solve, frameAt } from '../src/core/session.js'
import { lens, director, orbitView } from '../src/arena/camera.js'
import { align, near } from './helpers.js'

const screens = [
  [1194, 834],
  [1366, 1024],
  [1024, 768],
  [1920, 1080],
  [844, 390],
  [390, 844],
]
function checkScreen(lens, point, width, height, label) {
  const [x, y, z] = lens.project(point)
  assert.ok(
    x >= 0 && y >= 0 && x <= width && y <= height && z < 1,
    `${label} cropped at ${width}×${height} (${x},${y})`
  )
}

test('the held view is stable when a pose changes, and a side view has a level court', () => {
  const entry = opening('deep', 983241)
  const g = { phase: 'edit', round: solve(entry, shotPlan(entry.feed)) }
  const h = { ...g, round: solve(entry, align(entry.feed, { bend: 0.22, jump: true })) }
  const glass = lens()
  for (const [w, height] of screens) {
    glass.resize(w, height)
    const aspect = w / height
    assert.deepEqual(director(g, aspect, 0), director(h, aspect, 0))
    glass.set(director(g, aspect, 1))
    const p = glass.project(V(-4.5, 0, 0.43)),
      q = glass.project(V(4.5, 0, 0.43))
    near(p[1], q[1])
    near(glass.project(V(0, 1.55, -3.05))[0], glass.project(V(0, 1.55, 3.05))[0])
  }
})

test('the cork, target, player and racket fit during normal rallies and at the editable cue', () => {
  for (const mode of ['deep', 'jump', 'flat', 'short', 'serve']) {
    const entry = opening(mode, 76398111)
    const plan = entry.mine ? entry.server : align(entry.feed, { jump: mode === 'jump' })
    const r = solve(entry, plan)
    const game = { phase: 'edit', time: r.cue, round: r }
    const edit = frameAt(r, r.cue, true)
    for (const [w, h] of screens) {
      const glass = lens()
      const aspect = w / h
      glass.resize(w, h)
      for (let view = 0; view < 3; view++) {
        glass.set(director(game, aspect, view))
        for (const pos of [edit.left.bat.p, edit.ball.p, edit.left.pelvis, mirror(edit.red.pelvis)]) {
          checkScreen(glass, pos, w, h, mode + ' edit ' + view)
        }
        if (r.shot) checkScreen(glass, r.shot.expected.p, w, h, mode + ' target ' + view)
        for (let i = 0; i <= 28; i++) {
          const time = r.start + ((r.end - r.start) * i) / 28
          glass.set(director({ phase: 'play', time, round: r }, aspect, view))
          checkScreen(glass, frameAt(r, time).ball.p, w, h, mode + ' live ' + view + ' ' + i)
        }
        if (r.outgoing) {
          glass.set(director({ phase: 'result', time: r.contact, round: r }, aspect, view))
          checkScreen(glass, r.outgoing.land.p, w, h, mode + ' landing ' + view)
        }
      }
    }
  }
})

test('a screen projection round-trips into the same wrist interaction plane while orbiting', () => {
  const entry = opening('deep', 123)
  const game = { phase: 'edit', round: solve(entry, align(entry.feed)) }
  const lens3d = lens()
  lens3d.resize(1366, 1024)
  for (const orbit of [0, 0.2, 0.5, 0.89, 1, 1.4, 1.8, 2]) {
    lens3d.set(orbitView(game, 1366 / 1024, { orbit }))
    const a = V(-3.19, 2.17, -0.02)
    const [x, y] = lens3d.project(a)
    near(lens3d.intersect(x, y, a).distanceTo(a), 0)
  }
})
