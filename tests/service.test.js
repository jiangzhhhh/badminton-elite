import test from 'node:test'
import assert from 'node:assert/strict'
import { V, deg, diff, mirror } from '../src/core/math.js'
import { DT } from '../src/core/flight.js'
import { UPPER, LOWER, SHAFT, palmAxis } from '../src/core/rig.js'
import { service, servicePlan, SERVES } from '../src/core/service.js'
import { shotPlan } from '../src/core/contact.js'
import { opening } from '../src/core/rally.js'
import { solve, frameAt } from '../src/core/session.js'
import { near } from './helpers.js'

function elbowBend([shoulder, elbow, hand]) {
  return diff(elbow, shoulder).angleTo(diff(hand, elbow))
}

test('the three serves swing underarm from the right hip and cross over only after contact', () => {
  for (const key of SERVES.keys()) {
    const plan = servicePlan(key)
    const player = service(plan)
    const opponent = service(plan, true)
    // Both athletes use a local +X towards the net and +Z to their right.
    const draw = player.poseAt(-player.fall)
    const strike = player.poseAt(0)
    const finish = player.poseAt(0.2)
    const [shoulder, elbow, hand] = strike.arm
    assert.ok(draw.feet[0].x > draw.feet[1].x)
    assert.ok(draw.bat.p.x < draw.arm[2].x && draw.arm[2].x < draw.r.x)
    assert.ok(draw.arm[1].y < draw.r.y - 0.1)
    assert.ok(elbow.y < shoulder.y - 0.14 && hand.y < elbow.y)
    assert.ok(elbowBend(strike.arm) - elbowBend(draw.arm) > 10 * deg)
    assert.ok(strike.bat.p.x > hand.x && strike.bat.p.y < hand.y)
    assert.ok(strike.bat.p.z > hand.z && hand.z > shoulder.z)
    near(Math.asin(strike.bat.n.y), plan.open * deg)
    near(Math.atan2(strike.bat.n.z, strike.bat.n.x), plan.dir)
    const velocity = diff(strike.bat.p, player.poseAt(-DT).bat.p).divideScalar(DT)
    assert.ok(velocity.x > 0 && velocity.y > 0 && velocity.dot(strike.bat.n) > 0)
    assert.ok(finish.arm[2].y > hand.y && finish.arm[2].z < hand.z)
    for (const t of [-0.62, -player.fall, -0.08, 0, 0.2]) {
      const a = player.poseAt(t),
        b = opponent.poseAt(t)
      near(a.arm[1].distanceTo(b.arm[1]), 0)
      near(a.arm[2].distanceTo(b.arm[2]), 0)
      near(a.bat.p.distanceTo(b.bat.p), 0)
      if (t <= 0) near(player.corkAt(t).distanceTo(mirror(opponent.corkAt(t))), 0)
    }
  }
})

function* controlLimits() {
  for (const open of [21, 41, 61])
    for (const power of [0.39, 1.25])
      for (const dir of [-0.37, 0.02]) for (const drop of [1.13, 1.36]) yield { open, power, dir, drop }
}

test('service remains reachable and the forearm cannot roll to the backhand side at slider limits', () => {
  for (const plan of controlLimits()) {
    const s = service(plan)
    near(s.release.y, plan.drop)
    const contact = s.poseAt(0).bat.p
    near(contact.distanceTo(s.corkAt(0)), 0)
    near(s.release.x, contact.x)
    near(s.release.z, contact.z)
    let last
    for (let i = -150; i <= 60; i++) {
      const pose = s.poseAt(i * DT)
      const { arm, off, bat } = pose
      for (const [root, elbow, hand] of [arm, off]) {
        near(root.distanceTo(elbow), UPPER)
        near(elbow.distanceTo(hand), LOWER)
      }
      const forearm = diff(arm[2], arm[1]).normalize()
      const palm = palmAxis(pose)
      const angle = forearm.angleTo(bat.d)
      assert.ok(angle > 35 * deg && angle < 106 * deg)
      // This signed test detects an inverted grip even with perfect bone lengths.
      assert.ok(V().crossVectors(bat.d, forearm).dot(bat.n) > 0.45)
      near(palm.dot(bat.d), 0)
      assert.ok(palm.dot(bat.n) > 0.5)
      near(diff(bat.p, arm[2]).distanceTo(bat.d.clone().multiplyScalar(SHAFT)), 0)
      if (i <= 0) assert.ok(bat.p.z > arm[2].z && arm[2].z > pose.pelvis.z)
      if (last) {
        assert.ok(arm[1].distanceTo(last.arm[1]) < 7 * DT)
        assert.ok(off[1].distanceTo(last.off[1]) < 7 * DT)
        assert.ok(arm[2].distanceTo(last.arm[2]) < 10 * DT)
        assert.ok(bat.p.distanceTo(last.bat.p) < 18 * DT)
        assert.ok(palm.angleTo(last.palm) < 25 * DT)
      }
      last = { arm, off, bat, palm }
    }
  }
})

test('the grip stays oriented when a straight reach aligns forearm and shaft', () => {
  const bat = { d: V(0, 1), n: V(1) }
  const palm = (z) => palmAxis({ arm: [V(), V(), V(0, 1, z)], bat })
  near(palm(0).distanceTo(bat.n), 0)
  assert.ok(palm(-0.001).angleTo(palm(0.001)) < 0.01)
})

test('the cork still points down at service contact while the outgoing velocity is already applied', () => {
  for (const mode of ['serve', 'deep', 'short', 'flat']) {
    const entry = opening(mode, 142)
    const round = solve(entry, entry.server ?? shotPlan(entry.feed))
    const launch = frameAt(round, 0)
    const down = V(0, -1)
    near(launch.corkDirection.distanceTo(down), 0)
    assert.ok(launch.ball.v.y > 0)
    let prev = down
    for (let i = 1; i <= 16; i++) {
      const { corkDirection, ball } = frameAt(round, i * DT)
      assert.ok(prev.angleTo(corkDirection) < 0.32)
      if (i === 16) near(corkDirection.angleTo(ball.v), 0)
      prev = corkDirection
    }
  }
})
