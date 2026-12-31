import test from 'node:test'
import assert from 'node:assert/strict'
import { V, diff, yawF, deg } from '../src/core/math.js'
import { Match, gesture } from '../src/core/match.js'
import { matchPose } from '../src/core/matchPose.js'
import { palmAxis, UPPER, LOWER } from '../src/core/rig.js'
import { THIGH, SHIN } from '../src/core/movement.js'
import { limits } from '../src/core/joints.js'
import { feed } from './feed.js'

function checkChain([root, hinge, end], a, b) {
  assert.ok(Math.abs(root.distanceTo(hinge) - a) < 1e-6)
  assert.ok(Math.abs(hinge.distanceTo(end) - b) < 1e-6)
  const bend = diff(hinge, root).angleTo(diff(end, hinge))
  assert.ok(bend > 0 && bend < 157 * deg)
}

function checkPose(body) {
  assert.ok(Math.abs(body.twist - body.pelvisYaw) <= limits.trunk + 1e-6)
  for (const arm of [body.arm, body.off]) checkChain(arm, UPPER, LOWER)
  const fore = diff(body.arm[2], body.arm[1])
  const grip = fore.angleTo(body.bat.d)
  assert.ok(grip >= limits.gripMin - 1e-6 && grip <= limits.gripMax + 1e-6)
  assert.ok(palmAxis(body).dot(body.bat.d.clone().cross(fore).normalize()) > 0.999)
  body.legs.forEach((leg, k) => {
    checkChain(leg, THIGH, SHIN)
    const [hip, knee, ankle] = leg
    const yaw = body.pelvisYaw + (k ? -0.33 : 0.33)
    const line = diff(ankle, hip).normalize()
    const thigh = diff(knee, hip)
    assert.ok(thigh.addScaledVector(line, -thigh.dot(line)).dot(yawF(yaw)) > 0)
    assert.ok(Math.abs(body.footYaw[k] - yaw) <= limits.toe + 1e-6)
    const shin = diff(knee, ankle)
    const flex = Math.atan2(shin.dot(yawF(body.footYaw[k])), shin.y) + body.footPitch[k]
    assert.ok(flex >= -1.051 && flex <= 0.851)
  })
}

test('joint envelopes hold throughout strokes and recovery on both halves', () => {
  for (const type of ['drop', 'drive', 'clear', 'smash']) {
    const g = new Match(() => 0.5)
    if (type === 'clear') g.input(gesture(0, -45, 0.3))
    else {
      g.server = 1
      g.reset()
      g.phase = 'live'
      g.ball.p.y = 2.3
      feed(g, { type, charge: 0.6, side: 0.75 })
    }
    for (let k = 0; k < 480; k++) {
      if (g.swingOpen && !g.buffer) g.input(gesture(0, 45, 0.3))
      g.step(1 / 120)
      for (const i of [0, 1]) checkPose(matchPose(g, i, false))
    }
  }
})

test('rear backhand keeps the racket elbow outside the shoulder through acceleration', () => {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.phase = 'live'
  feed(g, { type: 'clear', charge: 0.6, target: V(6.3, 0.022, -2.25) })
  let previous, contact = false
  for (let k = 0; k < 600; k++) {
    if (g.swingOpen && !g.buffer) g.input(gesture(0, -45, 0.3))
    g.step(1 / 240)
    const m = g.players[0].motion
    if (m.style !== 'backhandOverhead' || m.age < -0.45) continue
    if (m.age > 0.41) break
    const body = matchPose(g, 0, false)
    checkPose(body)
    const [shoulder, elbow, wrist] = body.arm
    if (previous) assert.ok(previous.distanceTo(elbow) < 0.06, 'elbow snap at ' + m.age)
    previous = elbow
    if (m.age >= -0.1 && m.age <= 0.12) {
      assert.ok(diff(elbow, shoulder).dot(body.side) > 0)
      assert.ok(diff(wrist, elbow).angleTo(body.bat.d) < 90 * deg)
    }
    if (m.age === 0) contact = true
  }
  assert.ok(contact)
})
