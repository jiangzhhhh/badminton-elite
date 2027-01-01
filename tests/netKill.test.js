import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, delivery } from '../src/core/match.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { readyMotion, localPoint } from '../src/core/technique.js'
import { V } from '../src/core/math.js'
import { placement } from '../src/core/placement.js'
import { feed } from './feed.js'

function netFeed(i, depth, lane) {
  const g = new Match(() => 0.5)
  g.server = 1 - i
  g.reset()
  const a = g.players[i]
  a.p.copy(localPoint(i, V(-1.35)))
  a.motion = readyMotion(i, a, false)
  g.ball.p = localPoint(i, V(4, 2.3))
  g.startFlight(1 - i, 'drop', 1, delivery(g.ball.p, localPoint(i, V(-depth, 0.022, lane)), 'drop', 0.95))
  return g
}

function play(g, i) {
  const point = g.players[i].motion.plan.point.clone()
  for (let n = 0; n < 250 && g.rally === 1; n++) g.step(1 / 120)
  assert.equal(g.rally, 2)
  assert.ok(onStrings(matchPose(g, i, false).bat, point))
  assert.ok(g.flight.in)
}

for (const i of [0, 1]) test(`player ${i} kills loose replies on both sides with a short downward stroke`, () => {
  for (const lane of [-1.45, 0.6]) {
    const g = netFeed(i, 1.6, lane)
    if (!i) g.input(placement(V(1, 0.022, 0), g.meet.y, false))
    play(g, i)
    assert.ok(g.last.netKill)
    assert.ok(g.players[i].motion.form.kill > 0.8)
    assert.ok(g.flight.pts[0].v.y < -6)
    assert.ok(g.flight.duration < 0.4)
  }
})

test('a low net tap stays soft, and changing to a deep target cancels a kill', () => {
  const low = netFeed(0, 1, 0.6)
  low.input(placement(V(1, 0.022, 0), low.meet.y, false))
  play(low, 0)
  assert.equal(low.last.type, 'drop')
  assert.ok(!low.last.netKill && low.flight.pts[0].v.y > 0)
  const g = netFeed(0, 1.6, 0.6)
  g.input(placement(V(1, 0.022, 0), g.meet.y, false))
  assert.ok(g.players[0].motion.plan.kill)
  g.input(placement(V(6, 0.022, 0), g.meet.y, false))
  play(g, 0)
  assert.equal(g.last.type, 'clear')
  assert.equal(g.last.netKill, false)
})

test('same high left corner allows a lateral bend before resorting to backhand', () => {
  for (const z of [0.45, 0.96]) {
    const g = new Match(() => 0.5)
    g.server = 1
    g.reset()
    g.phase = 'live'
    const a = g.players[0]
    a.p.z = z
    a.motion = readyMotion(0, a, false)
    feed(g, { type: 'clear', charge: 0.6, target: V(6.3, 0.022, -2.25) })
    g.input(placement(V(5.7, 0.022, 1.2), g.meet.y, false))
    assert.equal(a.motion.plan.style, z === 0.45 ? 'overhead' : 'backhandOverhead')
    while (g.contactAt - g.time > 0.2) g.step(1 / 120)
    if (z === 0.45) assert.ok(matchPose(g, 0, false).spine.z < -0.22)
    play(g, 0)
    assert.equal(a.motion.backhand, z === 0.96)
  }
})

test('net kills lead with the grip, snap at contact and recover smoothly through scoring', () => {
  const dt = 1 / 240
  for (const lane of [-1.45, 0.6]) {
    const g = netFeed(0, 1.6, lane)
    g.input({ type: 'drop', target: V(1, 0.022, 0), charge: 0.68 })
    let before, peakGrip = 0
    while (g.rally === 1 && g.phase === 'live') {
      const left = g.contactAt - g.time
      before = matchPose(g, 0, false)
      g.step(left > 0 ? Math.min(dt, left) : dt)
      if (left < 0.13 && left > 0.03) {
        peakGrip = Math.max(peakGrip, before.arm[2].distanceTo(matchPose(g, 0, false).arm[2]) / dt)
      }
    }
    assert.ok(g.last.netKill)
    let pose = matchPose(g, 0, false)
    const speed = pose.bat.p.distanceTo(before.bat.p) / dt
    const grip = pose.arm[2].distanceTo(before.arm[2]) / dt
    assert.ok(peakGrip > grip && speed > peakGrip * 2)
    assert.ok(pose.bat.d.angleTo(before.bat.d) > 0.06)
    for (let frame = 1; frame <= 60; frame++) {
      g.step(dt)
      const next = matchPose(g, 0, false)
      assert.ok(next.pelvis.distanceTo(pose.pelvis) < 0.025, 'pelvis jump at ' + frame)
      if (frame >= 6) assert.ok(next.bat.p.distanceTo(pose.bat.p) / dt < speed * 0.75, 'second swing at ' + frame)
      pose = next
    }
    assert.equal(g.phase, 'point')
  }
})

test('forehand and backhand kills draw the forearm and racket back relative to the elbow', () => {
  for (const lane of [-1.45, 0.6]) {
    const g = netFeed(0, 1.6, lane)
    g.input({ type: 'drop', target: V(1, 0.022, 0), charge: 0.68 })
    const normal = g.players[0].motion.strike.normal
    function sample(left) {
      while (g.contactAt - g.time > left + 1e-8) {
        g.step(Math.min(1 / 240, g.contactAt - g.time - left))
      }
      const { arm: [, elbow, wrist], bat, roll } = matchPose(g, 0, false)
      return {
        grip: wrist.clone().sub(elbow).dot(normal),
        head: bat.p.clone().sub(wrist).dot(normal),
        roll,
      }
    }
    const guard = sample(0.16)
    const drawn = sample(0.083)
    const release = sample(0.017)
    assert.ok(drawn.grip < guard.grip - 0.05)
    assert.ok(drawn.head < guard.head - 0.12)
    assert.ok(drawn.roll * Math.sign(lane) < -0.2)
    assert.ok(release.grip > drawn.grip + 0.03)
    assert.ok(release.head > drawn.head + 0.12)
    assert.ok(Math.abs(release.roll) < 0.01)
  }
})
