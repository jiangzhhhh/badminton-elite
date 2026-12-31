import test from 'node:test'
import assert from 'node:assert/strict'
import { lens, matchCamera } from '../src/arena/camera.js'
import { V } from '../src/core/math.js'
import { Match, delivery } from '../src/core/match.js'
import { pickLanding, placement, targetArea } from '../src/core/placement.js'

function view(w, h) {
  const glass = lens()
  glass.resize(w, h)
  glass.set(matchCamera(w / h))
  return glass
}

test('taps project to the same metres at both ends of the far court across viewports', () => {
  for (const [w, h] of [[1194, 834], [1366, 1024], [844, 390], [390, 844]]) {
    const glass = view(w, h)
    for (const x of [0.5, 1.95, 3.5, 6.55]) for (const z of [-2.4, 0, 2.4]) {
      const [px, py] = glass.project(V(x, 0, z))
      assert.ok(px > 0 && px < w && py > 0 && py < h)
      const target = pickLanding(glass, px, py, targetArea(false), 12)
      assert.ok(target.distanceTo(V(x, 0.022, z)) < 1e-6)
    }
    const [x, y] = glass.project(V(-4, 0, 0))
    assert.equal(pickLanding(glass, x, y, targetArea(false), 12), null)
  }
})

test('only the diagonal service box is active and both short and long serves hit the tap', () => {
  const glass = view(1194, 834)
  for (const score of [0, 1]) for (const depth of [2.2, 5.9]) {
    const g = new Match(() => 0.5)
    g.score[0] = score
    g.reset()
    const area = targetArea(true, g.ball.p.z)
    const pick = (z) => {
      const [x,y] = glass.project(V(depth, 0, z))
      return pickLanding(glass, x, y, area, 10)
    }
    assert.equal(pick(g.ball.p.z), null)
    const goal = pick(-g.ball.p.z)
    g.input(placement(goal, 0, true))
    assert.ok(g.flight.in && g.flight.land.p.distanceTo(goal) < 0.02)
  }
})

test('a return can be selected early and retargeted until impact without carrying over', () => {
  for (const [x, z, shot] of [[0.5, 2.4, 'drop'], [3.7, -1, 'smash'], [6.55, -2.4, 'clear']]) {
    const g = new Match(() => 0.5)
    g.server = 1
    g.reset()
    g.hit(1, {type: 'clear', charge: 0.6, side: 0.85})
    assert.equal(g.swingOpen, false)
    g.input(placement(V(3.4, 0.022, 0), 2.1, false))
    assert.equal(g.buffer.type, 'smash')
    for (let k = 0; k < 80; k++) g.step(1 / 120)
    const goal = V(x, 0.022, z)
    g.input(placement(goal, g.players[0].motion.plan.point.y, false))
    for (let k = 0; k < 240 && !g.receiver; k++) g.step(1 / 120)
    assert.equal(g.last.type, shot)
    assert.ok(g.flight.in && g.flight.land.p.distanceTo(goal) < 0.02)
    assert.equal(g.buffer, null)
    g.input(placement(goal, 2, false))
    assert.equal(g.buffer, null)
  }
})

test('the baseline lens keeps both back lines, high clears and stretched players in frame', () => {
  const arcs = []
  for (const side of [-1, 1]) {
    for (const depth of [1, 3.5, 6.4]) {
      arcs.push(delivery(V(side * depth, 2.6, -2.5), V(-side * 6.6, 0.022, 2.5), 'clear', 1))
    }
  }
  for (const [w, h] of [[1194, 834], [1366, 1024], [844, 390], [390, 844]]) {
    const glass = view(w, h)
    const visible = point => {
      const [x, y, z] = glass.project(point)
      assert.ok(x > 0 && x < w && y > 0 && y < h && Math.abs(z) < 1, point.toArray().join(','))
    }
    for (const x of [-6.7, 6.7]) for (const z of [-2.94, 2.94]) {
      visible(V(x, 0, z))
      visible(V(x, 2.8, z))
    }
    for (const arc of arcs) for (const q of arc.pts) visible(q.p)
  }
})
