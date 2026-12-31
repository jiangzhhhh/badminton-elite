import test from 'node:test'
import assert from 'node:assert/strict'
import { feeds, setup } from '../qa/strokeFeeds.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { chooseStroke } from '../src/core/shotChoice.js'
import { corkDirection } from '../src/core/strike.js'
import { ANKLE } from '../src/core/movement.js'

function replay(feed) {
  const g = setup(feed)
  const m = g.players[0].motion
  const contact = m.plan.point.clone()
  let windup
  for (let frame = 0; frame < 250 && g.rally === 1; frame++) {
    if (g.contactAt - g.time >= 0.19) windup = matchPose(g, 0, false)
    g.step(Math.min(1 / 120, g.contactAt - g.time))
  }
  const pose = matchPose(g, 0, false)
  assert.equal(g.rally, 2)
  assert.ok(contact.distanceTo(g.ball.p) < 1e-6)
  assert.ok(onStrings(pose.bat, contact))
  assert.ok(g.flight.in)
  return { g, m, pose, windup }
}

test('a brush keeps the shaft level and the visible tumble settles', () => {
  const { g, m, pose } = replay(feeds[0])
  assert.ok(m.plant && m.form.brush > 0.5)
  assert.ok(Math.abs(pose.bat.d.y) < 0.15)
  const v = g.flight.pts[0].v
  const axis = t => corkDirection(g.last.incoming, v, t, g.last.tumble)
  assert.ok(axis(0.12).angleTo(v) > 0.3)
  assert.ok(axis(0.4).distanceTo(v) < 1e-6)
})

test('a late lift plants the right foot, drops the hips and carries through recovery', () => {
  const { g, m, pose, windup } = replay(feeds[1])
  assert.ok(m.form.scoop > 0.8 && m.form.late > 0.8)
  assert.ok(pose.feet[1].x > pose.feet[0].x + 0.78)
  assert.ok(pose.feet[1].y < ANKLE + 0.025)
  assert.ok(pose.pelvis.y < windup.pelvis.y - 0.09)
  assert.ok(pose.bat.p.y < pose.arm[2].y)
  for (let j = 0; j < 16; j++) g.step(1 / 120)
  assert.ok(m.form.scoop > 0.75)
})

test('a quick body shot gets thumb-side defence and a short block', () => {
  assert.ok(chooseStroke(3, 1.15, 0.1, 0.1, 0.21, 10).backhand)
  assert.ok(!chooseStroke(3, 1.15, 0.1, 0.1, 0.21, 4).backhand)
  const { m, pose } = replay(feeds[2])
  assert.ok(m.form.block > 0.85 && pose.thumb > 0.8)
  assert.ok(pose.arm[2].y < pose.neck.y + 0.1)
})

test('round-the-head preparation and lateral interception use different jumps', () => {
  const rear = replay(feeds[3])
  assert.equal(rear.m.step, 'scissor')
  assert.ok(rear.windup.spine.z < -0.2)
  const side = replay(['clear', 4, 2.4, 4.9, 2, 3.9, 'smash'])
  assert.equal(side.m.step, 'sideJump')
  assert.ok(side.pose.feet[1].z - side.pose.feet[0].z > 0.5)
})
