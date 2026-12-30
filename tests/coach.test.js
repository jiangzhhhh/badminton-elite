import test from 'node:test'
import assert from 'node:assert/strict'
import { reference, experiment, examples, point, pull, shift, outcome } from '../src/core/coach.js'
import { simulate, motionTarget, intended, home } from '../src/core/studio.js'
import { UPPER, LOWER } from '../src/core/rig.js'
import { lens } from '../src/arena/camera.js'
import { V } from '../src/core/math.js'

test('the demonstration clears to the back court and every experiment changes contact on the same feed', () => {
  const base = reference(),
    demo = simulate(base)
  assert.equal(outcome(demo)[0], '后场')
  assert.ok(demo.hit.outgoing.in)
  for (const i of examples.keys()) {
    const plan = experiment(i)
    assert.equal(plan.beat, base.beat)
    const result = simulate(plan)
    assert.ok(!result.hit || Math.abs(result.hit.speed - demo.hit.speed) > 0.1)
  }
  assert.deepEqual(base, reference())
})

test('a local screen pull moves the intended handle without stretching or rewriting preparation', () => {
  const camera = lens()
  camera.resize(1194, 834)
  camera.set({ eye: home.clone().add(V(-2.47, 1.9, 4.75)), focus: 1.22, yaw: 0.64, down: 0.11 })
  for (const id of ['bat', 'hand', 'elbow', 'free']) {
    const plan = reference(),
      t = -0.135
    const pos = () => camera.project(point(intended(plan, t), id))
    const [x, y] = pos()
    pull(plan, t, id, camera.project, 18, -9)
    const [a, b] = pos()
    assert.ok(Math.hypot(x + 18 - a, y - 9 - b) < Math.hypot(18, 9), id)
    assert.deepEqual(motionTarget(plan, -0.76), motionTarget(reference(), -0.76))
    if (id === 'free') assert.deepEqual(intended(plan, t).arm, intended(reference(), t).arm)
    const run = simulate(plan)
    for (let s = -0.6; s < 0.3; s += 0.01) {
      const [r, e, w] = run.at(s).arm
      assert.ok(Math.abs(r.distanceTo(e) - UPPER) < 1e-6)
      assert.ok(Math.abs(e.distanceTo(w) - LOWER) < 1e-6)
    }
  }
})

test('shifting extension changes only the requested joint timing, with a reversible outcome', () => {
  const p = reference(),
    t = -0.08,
    ref = motionTarget(p, t)
  shift(p, 'hand', -0.066)
  const q = motionTarget(p, t)
  assert.deepEqual(q.hand, motionTarget(reference(), t + 0.066).hand)
  assert.deepEqual({ ...q, hand: ref.hand }, ref)
  assert.equal(outcome(simulate(p))[0], '下网')
  shift(p, 'hand', 0.066)
  assert.equal(outcome(simulate(p))[0], '后场')
})

test('the jump has finite flight time and both feet return to the court', () => {
  const p = experiment(3)
  const run = simulate(p)
  for (const i of [0, 1]) {
    const ground = run.at(-0.7).feet[i].y
    assert.ok(run.at(p.jump + 0.18).feet[i].y > ground + 0.15)
    assert.equal(run.at(0.2).feet[i].y, ground)
  }
})

test('timing changes carry local edits with the selected limb', () => {
  const plan = experiment(2)
  const pose = motionTarget(plan, -0.105)
  shift(plan, 'bat', 0.045)
  const later = motionTarget(plan, -0.06)
  assert.ok(Math.abs(pose.bat[0] - later.bat[0]) < 1e-8)
})
