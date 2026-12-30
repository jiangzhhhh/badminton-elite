import test from 'node:test'
import assert from 'node:assert/strict'
import {
  initial,
  simulate,
  intended,
  along,
  keyAt,
  real,
  local,
  START,
  END,
  adjust,
  ballAt,
  limits,
  values,
} from '../src/core/studio.js'
import { UPPER, LOWER, SHAFT } from '../src/core/rig.js'
import { lens } from '../src/arena/camera.js'
import { V } from '../src/core/math.js'

test('a projected flight remains selectable between samples and outside its centre line', () => {
  assert.deepEqual(
    along(
      [
        [0, 0, 0],
        [0, 120, 0.24],
      ],
      17,
      60
    ),
    { distance: 17, t: 0.12 }
  )
  const plan = initial()
  for (const beat of [...limits, 0, 0.14]) {
    plan.beat = beat
    assert.ok(Math.abs(real(plan, START) - START) < 1e-10)
    assert.equal(real(plan, 0), beat)
    for (const time of [START, -0.69, -0.12, 0, 0.12, END])
      assert.ok(Math.abs(local(plan, real(plan, time)) - time) < 1e-8)
  }
  assert.ok(ballAt(-0.1).p.y > ballAt(0.1).p.y)
})
test('the example clears deep. Dragging off the contact window produces a miss on the same flight', () => {
  const p = initial(),
    first = simulate(p)
  assert.ok(first.hit.outgoing.in && first.hit.outgoing.land.p.x > 5.4)
  assert.ok(Math.abs(first.contact) < 0.01)
  for (const beat of [0.17, -0.105]) {
    const miss = simulate({ ...p, beat })
    assert.ok(!miss.hit && miss.nearest.c.gap > 0.1)
    assert.equal(first.feed.flight, miss.feed.flight)
  }
  assert.deepEqual(simulate(initial()).hit.outgoing.land, first.hit.outgoing.land)
})
test('late shoulder drive changes contact without changing the target strike pose', () => {
  const p = initial(),
    a = simulate(p),
    aim = intended(p, 0)
  p.rows.body[2].t = -0.035
  const b = simulate(p)
  assert.deepEqual(aim.bat, intended(p, 0).bat)
  assert.ok(a.hit.speed - b.hit.speed > 1)
  assert.ok(a.hit.outgoing.land.p.distanceTo(b.hit.outgoing.land.p) > 2)
})
test('pulses change acceleration and outgoing velocity. Passing keys retain nonzero speed', () => {
  const p = initial(),
    row = p.rows.hand
  const speed = (t) => (values(row, t + 0.00001)[0] - values(row, t)[0]) / 0.00001
  assert.ok(speed(0) > 1)
  assert.ok(Math.abs(speed(-0.00001) - speed(0)) < 0.01)
  row[4].peak = 0.24
  const a = simulate(p)
  row[4].peak = 0.76
  const b = simulate(p)
  assert.ok(Math.abs(a.hit.speed - b.hit.speed) > 2)
})
test('key insertion and projected joint dragging preserve unrelated tracks and bone lengths', () => {
  const p = initial(),
    body = structuredClone(p.rows.body)
  const view = lens()
  view.resize(1194, 834)
  view.set({ eye: V(-4, 1.9, 5.3), yaw: 0, down: 0.1, focus: 1 })
  const at = -0.385,
    row = p.rows.elbow
  const key = keyAt(row, at)
  assert.equal(keyAt(row, at), key)
  const before = view.project(intended(p, at).arm[1])
  adjust(p, at, 'elbow', view.project, 12, -15)
  const after = view.project(intended(p, at).arm[1])
  assert.ok(after[1] < before[1])
  assert.deepEqual(p.rows.body, body)
  const result = simulate(p)
  for (let s = START; s < END; s += 0.007) {
    const b = result.at(s)
    for (const [a, c, l] of [
      [b.r, b.arm[1], UPPER],
      [b.arm[1], b.arm[2], LOWER],
      [b.arm[2], b.bat.p, SHAFT],
    ]) {
      assert.ok(Math.abs(a.distanceTo(c) - l) < 1e-7)
    }
    for (let i = 0; i < 2; i++) assert.ok(b.legs[i][2].distanceTo(b.feet[i]) < 1e-6)
  }
})
