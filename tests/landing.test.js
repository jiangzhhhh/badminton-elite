import test from 'node:test'
import assert from 'node:assert/strict'
import { lens, matchCamera, followMatch } from '../src/arena/camera.js'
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
      const target = pickLanding(glass, px, py, targetArea(false))
      assert.ok(target.distanceTo(V(x, 0.022, z)) < 1e-6)
    }
    const [x, y] = glass.project(V(-4, 0, 0))
    assert.ok(pickLanding(glass, x, y, targetArea(false)).distanceTo(V(0.45, 0.022, 0)) < 1e-6)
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
      return pickLanding(glass, x, y, area)
    }
    const centerLine = -Math.sign(g.ball.p.z) * 0.1
    const snapped = pick(g.ball.p.z)
    assert.ok(Math.abs(snapped.z - centerLine) < 1e-6)
    assert.ok(snapped.x > area.near && snapped.x < area.far)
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

test('baseline dolly reacts to both players and anticipates the arc without changing the court aim', () => {
  const g = new Match()
  g.phase = 'live'
  g.receiver = 1
  g.time = 0
  g.players[0].p.set(-1.3, 0, 0)
  g.players[1].p.set(1.6, 0, 0)
  g.flight = delivery(V(-1, 2.1, 0), V(1.2, 0.022, 0), 'drop', 0.6)
  g.ball = g.flight.pts[0]
  const glass = view(1194, 834)
  const camera = matchCamera(1194 / 834)
  const advance = frames => {
    for (let n = 0; n < frames; n++) {
      const before = camera.eye.clone()
      followMatch(camera, g, 1 / 60)
      assert.ok(camera.eye.distanceTo(before) < 0.12)
      assert.equal(camera.eye.z, 0)
      assert.equal(camera.yaw, Math.PI / 2)
      glass.set(camera)
      for (const v of [V(0.5, 0, 2.4), V(6.5, 0, -2.4)]) {
        const [x, y] = glass.project(v)
        const aim = pickLanding(glass, x, y, targetArea(false))
        assert.ok(aim.distanceTo(v.setY(0.022)) < 1e-6)
      }
    }
    return camera.eye.length()
  }
  const wide = camera.eye.length()
  const net = advance(80)
  assert.ok(wide - net > 1.5)
  g.players[1].p.x = 6.4
  assert.ok(advance(50) > net + 0.35)
  g.players[0].p.x = -6.5
  assert.ok(advance(60) > wide - 0.02)
  g.players[0].p.x = -1.3
  g.players[1].p.x = 1.6
  advance(80)
  g.flight = delivery(g.ball.p, V(6.55, 0.022, -2), 'clear', 1)
  assert.ok(advance(30) > net + 0.7)
  g.phase = 'point'
  assert.ok(advance(90) > wide - 0.01)
})

test('service opens close on landscape displays, below the scoreboard and inside both baselines', () => {
  for (const [w, h] of [[2048, 915], [1366, 1024], [1194, 834], [844, 390]]) {
    const g = new Match()
    const glass = view(w, h)
    const camera = matchCamera(w / h, g)
    glass.set(camera)
    const [nearX, nearY] = glass.project(V(-6.7, 0, -3.05))
    const [, farY] = glass.project(V(6.7, 0, 0))
    const [, head] = glass.project(g.players[1].p.clone().setY(2))
    assert.ok(nearX > 0 && nearY < h && nearY - farY > h * 0.65)
    assert.ok(head > h * 0.12)
    const p = V(5.4, 0, -1.8)
    const [x, y] = glass.project(p)
    followMatch(camera, g, 0.1)
    glass.set(camera)
    assert.ok(pickLanding(glass, x, y, targetArea(true, g.ball.p.z)).distanceTo(p.setY(0.022)) < 1e-6)
  }
})

test('a lift out of a tight net exchange stays visible throughout the pullback', () => {
  const g = new Match()
  const camera = matchCamera(4 / 3, g)
  const glass = view(1366, 1024)
  g.phase = 'live'
  g.receiver = 1
  g.players[0].p.x = -1.2
  g.players[1].p.x = 1.3
  g.flight = delivery(V(-1, 1.9), V(1, 0.022), 'drop', 0.6)
  g.ball = g.flight.pts[0]
  g.time = 0
  for (let i = 0; i < 90; i++) followMatch(camera, g, 1 / 60)
  const close = camera.focus
  g.flight = delivery(V(-1, 1.2, -2), V(6.5, 0.022, 2), 'lift', 1)
  g.goal = V(6, 0, 2)
  for (const q of g.flight.pts) {
    g.ball = q
    const dt = q.t - g.time
    g.time = q.t
    followMatch(camera, g, dt)
    glass.set(camera)
    const [x, y] = glass.project(q.p)
    assert.ok(x > 0 && x < 1366 && y > 0 && y < 1024)
    if (q === g.flight.apex) assert.ok(camera.focus < close * 0.85)
  }
})

test('outside taps snap perpendicularly to projected sidelines and stop at corners', () => {
  for (const [w, h] of [[1194, 834], [2048, 915], [390, 844]]) {
    const glass = view(w, h)
    for (const cam of [matchCamera(w / h), matchCamera(w / h, new Match())]) {
      glass.set(cam)
      for (const side of [-1, 1]) {
        const area = targetArea(false)
        const z = side * (area.right - 0.1)
        const [ax, ay] = glass.project(V(0.45, 0, z))
        const [bx, by] = glass.project(V(6.6, 0, z))
        const [x, y] = glass.project(V(3, 0, z))
        const edge = pickLanding(glass, x + side * (ay - by), y + side * (bx - ax), area)
        assert.ok(edge.distanceTo(V(3, 0.022, z)) < 1e-6)
        const corner = pickLanding(glass, side < 0 ? -50 : w + 50, h + 50, area)
        assert.ok(corner.distanceTo(V(0.45, 0.022, z)) < 1e-6)
        const deep = pickLanding(glass, w / 2, -h, area)
        assert.ok(deep.distanceTo(V(6.6, 0.022, 0)) < 1e-6)
      }
    }
  }
})
