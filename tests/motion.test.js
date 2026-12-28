import test from 'node:test'
import assert from 'node:assert/strict'
import { V, randomStream, range, horizontal } from '../src/core/math.js'
import { DT, G } from '../src/core/flight.js'
import { ANKLE, THIGH, SHIN, LOAD, FLOAT, AIR_SPEED, footwork } from '../src/core/movement.js'
import { UPPER, LOWER, SHAFT, limb } from '../src/core/rig.js'
import { moving, shotPlan, playShot } from '../src/core/contact.js'
import { opening, START } from '../src/core/rally.js'
import { align, near } from './helpers.js'

function segment([root, joint, hand], a, b) {
  near(joint.distanceTo(root), a)
  near(hand.distanceTo(joint), b)
}

test('the IK solver clamps zero, collinear and unreachable targets', () => {
  for (const target of [V(), V(0.15), V(0, 1), V(75), V(-5, 0.4, 0)]) {
    const chain = limb(V(), target, V(1))
    segment(chain, UPPER, LOWER)
    assert.ok(chain[2].length() < UPPER + LOWER)
  }
})

test('approach has a speed and acceleration limit and a planted foot', () => {
  for (const step of [-2.4, -0.82, 0.1, 2.3]) {
    const goal = START.clone().add(V(step, 0, 0.7))
    const { frames } = footwork(START, goal, Infinity, 1.5)
    let f0 = frames[0]
    near(f0.p.distanceTo(START), 0)
    for (const f of frames) {
      assert.ok(f.v.length() <= 3.85001)
      assert.ok(f.v.distanceTo(f0.v) <= 9.201 * DT)
      assert.ok(f.p.distanceTo(f0.p) <= 3.851 * DT)
      assert.ok(f.feet.some((a) => Math.abs(a.y - ANKLE) < 1e-5))
      f0 = f
    }
    assert.ok(f0.p.distanceTo(goal) < 0.002)
  }
})

test('a jump conserves horizontal velocity and ballistic mass even as the arms move', () => {
  const { feed } = opening('jump', 117)
  const q = moving(feed, shotPlan(feed, { jump: true, step: -1.8, turn: 0.98 }))
  const air = q.path.frames.filter((f) => f.air)
  const release = q.takeoff + LOAD
  assert.ok(air[0].t >= release && air.at(-1).t < release + FLOAT)
  assert.ok(air[0].v.x < -0.7)
  const first = q.poseAt(air[0].t)
  for (const f of air) {
    near(f.v.distanceTo(air[0].v), 0)
    const elapsed = f.t - release
    near(f.h, AIR_SPEED * elapsed - (G * elapsed ** 2) / 2)
    const pose = q.poseAt(f.t)
    near(pose.mass.y - first.mass.y, f.h - air[0].h)
    const expected = horizontal(first.mass).addScaledVector(air[0].v, f.t - air[0].t)
    near(horizontal(pose.mass).distanceTo(expected), 0)
  }
  assert.ok(q.path.at(release + FLOAT + 0.03).dip > 0)
})

test('a retreat and a jump can coexist. Leaving early changes the same shot', () => {
  const { feed } = opening('jump', 734619)
  const planned = align(feed, { jump: true })
  assert.ok(planned.step < -0.55)
  const onTime = playShot(feed, planned)
  const early = playShot(feed, { ...planned, delay: -0.232 })
  const still = playShot(feed, { ...planned, step: 0 })
  assert.ok(onTime.hit?.outgoing.in && onTime.analysis.air)
  assert.equal(early.hit, null)
  assert.equal(still.hit, null)
  assert.ok(early.path.at(early.takeoff + LOAD).p.x > onTime.path.at(onTime.takeoff + LOAD).p.x)
  assert.ok(early.nearest.c.gap > 0.03)
})

test('random extreme poses retain lengths, connected feet and continuous racket frames', () => {
  const rand = randomStream(13319)
  for (let i = 0; i < 48; i++) {
    const { feed } = opening(['deep', 'jump', 'flat', 'short'][i % 4], i * 8432981)
    const p = shotPlan(feed, {
      step: range(rand, -2.4, 2.4),
      lane: range(rand, -1.2, 1.2),
      jump: rand() > 0.5,
      height: range(rand, -0.92, 1.145),
      reach: range(rand, -0.29, 1.16),
      lean: range(rand, -0.2, 0.59),
      bend: range(rand, 0, 0.264),
      turn: rand(),
      time: range(rand, -0.24, 0.36),
      delay: range(rand, -0.23, 0.21),
      face: range(rand, -0.45, 0.45),
      power: range(rand, 0.12, 1),
      slice: range(rand, -1.08, 1.08),
    })
    const m = moving(feed, p)
    let last
    for (const f of m.path.frames) {
      const a = m.poseAt(f.t)
      for (const arm of [a.arm, a.off]) segment(arm, UPPER, LOWER)
      for (let k = 0; k < 2; k++) {
        segment(a.legs[k], THIGH, SHIN)
        near(a.legs[k][2].distanceTo(f.feet[k]), 0, 0.002)
      }
      near(a.bat.p.distanceTo(a.arm[2]), SHAFT)
      near(a.bat.n.dot(a.bat.d), 0)
      near(a.bat.n.length(), 1)
      assert.ok(a.bat.p.y > 0.125)
      if (last) {
        assert.ok(last.bat.n.angleTo(a.bat.n) < DT * 39, 'racket face discontinuity')
        assert.ok(last.bat.p.distanceTo(a.bat.p) < DT * 36, 'racket teleport')
        assert.ok(Math.abs(last.pelvis.y - a.pelvis.y) < DT * 4, 'hip discontinuity')
      }
      last = a
    }
  }
})

test('front/back contact changes flight, and balance depends on support geometry', () => {
  const { feed } = opening('deep', 1827358)
  const shoot = (changes) => playShot(feed, align(feed, changes))
  const back = shoot({ reach: -0.18 }),
    front = shoot({ reach: 0.28 }),
    far = shoot({ reach: 0.51 })
  assert.ok(back.analysis.lead < 0 && front.analysis.lead > 0.12)
  assert.ok(back.hit.outgoing.apex.p.y > front.hit.outgoing.apex.p.y + 1)
  assert.ok(back.hit.outgoing.land.p.x < front.hit.outgoing.land.p.x)
  assert.ok(front.hit.outgoing.in && far.hit.outgoing.net)
  assert.ok(!front.analysis.risky)
  const leaning = shoot({ reach: 0.55, lean: 0.59 })
  assert.ok(leaning.analysis.risky && leaning.analysis.margin < 0)
})

test('turn, pitch, slice and power operate on velocities instead of success flags', () => {
  const { feed } = opening('deep', 1827358)
  const launch = (changes) => playShot(feed, align(feed, changes)).hit
  const normal = launch({}),
    slice = launch({ slice: 1.03 })
  assert.ok(slice.cut > normal.cut + 0.45)
  assert.ok(slice.v.length() < normal.v.length() - 3)
  assert.ok(launch({ turn: 1 }).speed > launch({ turn: 0 }).speed + 2)
  assert.ok(launch({ power: 0.94 }).speed > launch({ power: 0.26 }).speed + 3)
  assert.ok(launch({ face: -0.41 }).outgoing.net)
  assert.ok(launch({ face: 0 }).outgoing.in)
})
