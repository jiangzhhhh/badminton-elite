import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, simulate, intended, real, local, keyAt } from '../src/core/studio.js'
import { insertPose, movePose, removePose } from '../src/core/poses.js'

test('every gap including both ends takes an editable snapshot without changing the clear', () => {
  const baseline = simulate(initial())
  for (let index = 0; index <= 7; index++) {
    const p = initial()
    const t = insertPose(p, index)
    assert.equal(p.cards.length, 8)
    assert.equal(p.cards[index].t, t)
    assert.deepEqual(intended(p, t).bat, intended(initial(), t).bat)
    const s = simulate(p)
    assert.ok(s.hit.outgoing.land.p.distanceTo(baseline.hit.outgoing.land.p) < 1e-8)
    const before = intended(p, t).r
    keyAt(p.rows.body, t).v[0] += 0.1
    assert.ok(intended(p, t).r.distanceTo(before) > 0.01)
    removePose(p, index)
    assert.deepEqual(p, initial())
  }
})

test('prepended and appended snapshots extend actual playback, including a missed feed', () => {
  const p = initial()
  p.beat = 0.18
  const old = simulate(p)
  const start = insertPose(p, 0)
  const end = insertPose(p, p.cards.length)
  assert.equal(start, -1.25)
  assert.equal(end, 0.56)
  keyAt(p.rows.body, start).v[0] = 0.47
  keyAt(p.rows.elbow, end).v[0] = 1.3
  const s = simulate(p)
  assert.ok(s.start < old.start)
  assert.equal(s.end, real(p, end))
  assert.deepEqual(s.at(s.start).r, intended(p, start).r)
  assert.ok(s.at(s.end).arm[1].distanceTo(old.at(old.end).arm[1]) > 0.07)
  for (const card of p.cards) assert.ok(Math.abs(local(p, real(p, card.t)) - card.t) < 1e-9)
})

test('retiming a pose respects adjacent poses and the fixed strike time', () => {
  const p = initial()
  insertPose(p, 5)
  const at = movePose(p, 5, 2)
  assert.ok(at < 0)
  assert.equal(movePose(p, 6, -0.5), 0)
  for (const row of Object.values(p.rows)) {
    assert.ok(row.some((key) => key.t === at))
    assert.ok(row.every((key, i) => !i || key.t > row[i - 1].t))
  }
  assert.equal(insertPose(p, 6), null)
  assert.ok(Number.isFinite(simulate(p).nearest.c.gap))
})

test('multiple new poses keep separate identities through retiming and removal', () => {
  const p = initial()
  insertPose(p, 0)
  insertPose(p, 0)
  insertPose(p, 3)
  insertPose(p, p.cards.length)
  insertPose(p, p.cards.length)
  movePose(p, 3, -0.01)
  removePose(p, 1)
  removePose(p, p.cards.length - 2)
  assert.equal(p.cards.length, 10)
  assert.equal(p.cards.filter((c) => c.inserted).length, 3)
  for (const row of Object.values(p.rows)) {
    assert.equal(row.filter((f) => f.inserted).length, 3)
    assert.equal(row[0].t, p.cards[0].t)
    assert.equal(row.at(-1).t, p.cards.at(-1).t)
  }
})
