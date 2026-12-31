import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { fly } from '../src/core/flight.js'
import { V } from '../src/core/math.js'
import { localPoint, readyMotion } from '../src/core/technique.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { chooseStroke } from '../src/core/shotChoice.js'

test('technique picks the side of the body before planning the feet', () => {
  for (const [depth, height, style] of [[1, 1.4, 'net'], [3, 0.9, 'low'], [3, 1.6, 'flat']]) {
    const left = chooseStroke(depth, height, -1.2, -0.9, 0.25)
    const right = chooseStroke(depth, height, 1.2, 0.9, 0.25)
    assert.equal(left.style, style)
    assert.ok(left.backhand && left.across < 0)
    assert.ok(!right.backhand && right.across > 0)
  }
  assert.equal(chooseStroke(5, 2.2, -2, -2, 0.65).style, 'overhead')
  assert.equal(chooseStroke(5, 2.2, -2, -2, 0.18).style, 'backhandOverhead')
})

// Recorded crosscourt drop from the slow-motion review. Mirror the entire
// feed so both right-handed athletes receive it in their left forecourt.
for (const i of [0, 1]) test(`player ${i} keeps the backhand from approach through follow-through`, () => {
  const g = new Match(() => 0.5)
  const a = g.players[i]
  a.p.copy(localPoint(i, V(-3.67389945, 0, 0.30094237)))
  a.vel.copy(localPoint(i, V(0.61158, 0, -0.02842)))
  a.momentum.copy(localPoint(i, V(1.48225, 0, -0.06887)))
  a.fatigue = 0.0392
  a.motion = readyMotion(i, a, false)
  g.ball.p = localPoint(i, V(0.38014616, 1.32593202, 1.85942928))
  const incoming = localPoint(i, V(-2.57768272, 3.28579124, -6.43700423))
  g.startFlight(1-i, 'drop', 0.77, fly(g.ball.p, incoming))
  const m = a.motion
  assert.ok(m.plan.backhand && m.plan.goal.z > m.plan.point.z)
  const cmd = { type: 'lift', target: V(5.7, 0.022, -2), charge: 0.65 }
  if (!i) g.input(cmd)
  else {
    m.plan.command = cmd
    g.prepare(i, cmd)
  }
  let contact = false, follow = false
  let previousElbow, plant, stopped = false
  for (let k = 0; k < 88; k++) {
    if (!i && k === 48) g.input({ ...cmd, target: V(5.75, 0.022, -2) })
    g.step(1 / 120)
    assert.ok(m.backhand && m.strike.backhand)
    if (m.phase === 'follow') follow = true
    const pose = matchPose(g, i, false)
    if (plant && !stopped) {
      assert.ok(pose.feet[1].clone().sub(plant).setY(0).length() < 0.005)
      if (localPoint(i, a.vel).x < -0.1) {
        const [hip, knee, ankle] = pose.legs[1]
        assert.ok(knee.clone().sub(hip).angleTo(ankle.clone().sub(knee)) > Math.PI / 4)
        stopped = true
      }
    }
    const [shoulder, elbow, hand] = pose.off
    const upper = elbow.clone().sub(shoulder)
    if (previousElbow) assert.ok(upper.angleTo(previousElbow) < 0.25, 'left elbow flipped')
    previousElbow = upper
    if (m.load > 0.6) {
      assert.ok(hand.clone().sub(elbow).dot(pose.front) > 0, 'forearm bent behind torso')
      assert.ok(upper.dot(pose.side) < 0, 'elbow folded into chest')
    }
    if (m.phase !== 'contact' || contact) continue
    contact = true
    plant = pose.feet[1].clone()
    assert.ok(pose.r.x > pose.l.x && pose.feet[1].x > pose.feet[0].x)
    assert.ok(pose.feet[1].z < pose.feet[0].z && pose.bat.d.z < -0.5)
    assert.ok(pose.thumb > 0.9 && onStrings(pose.bat, localPoint(i, g.ball.p)))
    assert.ok(g.flight.in)
  }
  assert.ok(contact && follow && stopped)
  for (let k = 0; k < 24; k++) g.step(1 / 120)
  assert.ok(m.feet[1].x < plant.x - 0.5)
})
