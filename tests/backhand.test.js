import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, gesture } from '../src/core/match.js'
import { executeSwing } from '../src/core/ability.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { V } from '../src/core/math.js'
import { ANKLE } from '../src/core/movement.js'
import { feed } from './feed.js'

function corner(z) {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.phase = 'live'
  if (z !== undefined) g.players[0].p.z = z
  feed(g, { type: 'clear', charge: 0.6, target: V(6.3, 0.022, -2.25) })
  return g
}

test('the same deep corner permits a forehand when already covering the sideline', () => {
  assert.equal(corner().players[0].motion.plan.style, 'backhandOverhead')
  assert.equal(corner(-1.5).players[0].motion.plan.style, 'overhead')
})

test('backhand clear loads the racket foot and transfers speed from pelvis to racket', () => {
  const g = corner()
  const m = g.players[0].motion
  let previous, plant
  const peaks = Array.from({ length: 5 }, () => ({ speed: 0 }))
  for (let k = 0; k < 600; k++) {
    if (g.swingOpen && !g.buffer) g.input(gesture(0, -45, 0.3))
    g.step(1 / 240)
    if (m.style !== 'backhandOverhead' || m.age < -0.29) continue
    const b = matchPose(g, 0, false)
    const points = [b.pelvisYaw, b.twist, b.arm[1], b.arm[2], b.bat.p]
    if (previous && m.age > previous.age && m.age <= 0) {
      points.forEach((p, j) => {
        const last = previous.points[j]
        const distance = j < 2 ? Math.abs(p - last) : p.distanceTo(last)
        const speed = distance / (m.age - previous.age)
        if (speed > peaks[j].speed) peaks[j] = { speed, age: m.age }
      })
    }
    previous = { age: m.age, points }
    if (m.age >= -0.11 && m.age <= 0.06) {
      plant ??= m.feet[1].clone()
      assert.equal(plant.y, ANKLE)
      assert.ok(m.feet[1].distanceTo(plant) < 0.01)
    }
    if (m.age === 0) {
      assert.ok(m.strike.backhand && g.flight.in)
      assert.ok(onStrings(b.bat, m.point))
      assert.ok(b.r.distanceTo(b.arm[2]) > 0.55)
    }
    if (m.age > 0.06) break
  }
  assert.equal(g.last.type, 'clear')
  assert.equal(g.last.i, 0)
  for (let i = 1; i < peaks.length; i++) assert.ok(peaks[i - 1].age < peaks[i].age)
  assert.ok(peaks[4].age > -0.025 && peaks[4].speed > peaks[3].speed)
})

test('incomplete trunk rotation limits a powerful backhand but leaves a block alone', () => {
  const a = corner().players[0]
  const speed = (speed, torsion) => {
    Object.assign(a.motion, { style: 'backhandOverhead', torsion, load: 1 })
    return executeSwing({ speed, normal: V(1) }, a, a.motion.plan.point, 1).speed
  }
  assert.ok(speed(20, 1) > speed(20, 0))
  assert.equal(speed(3, 1), speed(3, 0))
})

test('the balance forearm bends forward relative to the turning chest through recovery', () => {
  const g = corner()
  const m = g.players[0].motion
  const phases = new Set()
  for (let k = 0; k < 600; k++) {
    if (g.swingOpen && !g.buffer) g.input(gesture(0, -45, 0.3))
    g.step(1 / 240)
    if (m.style !== 'backhandOverhead' || m.age < -0.45) continue
    if (m.age > 0.35) break
    const { off: [shoulder, elbow, wrist], front, side } = matchPose(g, 0, false)
    assert.ok(wrist.clone().sub(elbow).dot(front) > 0.1, 'reversed forearm at ' + m.age)
    assert.ok(elbow.clone().sub(shoulder).dot(side) < 0, 'elbow crossed torso at ' + m.age)
    phases.add(Math.sign(m.age))
  }
  assert.equal(phases.size, 3)
})
