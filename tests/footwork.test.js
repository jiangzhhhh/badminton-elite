import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, delivery } from '../src/core/match.js'
import { readyMotion, localPoint } from '../src/core/technique.js'
import { placement } from '../src/core/placement.js'
import { ANKLE } from '../src/core/movement.js'
import { matchPose } from '../src/core/matchPose.js'
import { V } from '../src/core/math.js'

function drill(i, start, side) {
  const g = new Match(() => 0.5)
  g.server = 1 - i
  g.reset()
  const a = g.players[i]
  a.p.copy(localPoint(i, start))
  a.motion = readyMotion(i, a, false)
  g.ball.p = localPoint(i, V(3, 2.4, 0))
  const f = delivery(g.ball.p, localPoint(i, V(-1, 0.022, side * 1.6)), 'drop', 0.6)
  g.startFlight(1 - i, 'drop', 0, f)
  if (!i) g.input(placement(V(6, 0.022, 0), g.meet.y, false))
  const frames = []
  for (let n = 0; n < 250 && g.rally <= 2 && g.phase === 'live'; n++) {
    g.step(1 / 120)
    const { step, phase } = a.motion
    frames.push({ step, phase, pose: matchPose(g, i, false), p: localPoint(i, a.p) })
  }
  return frames
}

test('split landing loads the legs, net approach leads into a right-foot push and recovery', () => {
  const frames = drill(0, V(-3.6), -1)
  const phases = frames.map(f => f.step)
  let index = -1
  for (const step of ['split', 'launch', 'approach', 'malay', 'lunge', 'pushBack', 'recover']) {
    index = phases.indexOf(step, index + 1)
    assert.ok(index !== -1, step)
  }
  const air = frames.find(f => f.step === 'split' && f.pose.air)
  const launch = frames.find(f => f.step === 'launch')
  assert.ok(air.pose.pelvis.y - launch.pose.pelvis.y > 0.06)
  const contact = frames.find(f => f.phase === 'contact')
  const push = frames.find(f => f.step === 'pushBack')
  assert.ok(contact.pose.feet[1].x > contact.pose.feet[0].x + 0.7)
  assert.ok(push.pose.feet[1].distanceTo(contact.pose.feet[1]) < 0.005)
  assert.ok(frames.at(-1).p.distanceTo(V(-3.6)) < 0.5)
})

for (const i of [0, 1]) for (const side of [-1, 1]) {
  test(`player ${i} crosses toward side ${side}, with a clear passing lane and a planted support`, () => {
    const frames = drill(i, V(-1.75, 0, -side * 1.6), side)
    const steps = frames.filter(f => f.step === 'crossover')
    assert.ok(steps.some(({ pose: { feet: [l, r] } }) => r.z < l.z))
    for (const { pose } of steps) {
      assert.ok(pose.feet[0].distanceTo(pose.feet[1]) > 0.15)
      assert.ok(pose.feet.some(foot => foot.y <= ANKLE + 1e-6))
      pose.legs.forEach((leg, k) => assert.ok(leg[2].distanceTo(pose.feet[k]) < 1e-5))
    }
  })
}

test('a player without a supporting shoe coasts even if the next target changes', () => {
  const g = new Match(() => 0.5)
  g.phase = 'live'
  g.receiver = 0
  g.time = 0.4
  const a = g.players[0]
  a.vel.set(1, 0, 0)
  g.goal = a.p.clone().add(V(0, 0, 2))
  for (const foot of a.motion.feet) foot.y += 0.07
  g.move(0, 1 / 120)
  assert.deepEqual(a.vel, V(1, 0, 0))
  a.motion.feet[0].y = ANKLE
  g.move(0, 1 / 120)
  assert.ok(a.vel.z > 0)
})

test('net return brakes short of the shuttle, rebounds and settles before the next shot', () => {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  const a = g.players[0]
  a.p.set(-3.6, 0, 0)
  a.motion = readyMotion(0, a, false)
  g.ball.p = V(3, 2.4, 0)
  g.startFlight(1, 'drop', 0, delivery(g.ball.p, V(-1, 0.022, -1.6), 'drop', 0.6))
  g.input(placement(V(6, 0.022, 0), g.meet.y, false))
  const meet = g.meet.clone()
  let braking = 0, rebound = 0, preload = 0
  for (let k = 0; k < 300 && g.rally <= 2; k++) {
    g.step(1 / 120)
    if (g.rally === 1) braking = Math.max(braking, a.motion.brake)
    if (g.rally !== 2) continue
    if (g.time === 0) assert.ok(meet.x - a.p.x > 0.8)
    if (g.time < 0.42) rebound = Math.max(rebound, -a.vel.x)
    if (g.contactAt - g.time < 0.12) preload = Math.max(preload, a.motion.prepareSplit)
  }
  assert.ok(braking > 0.25 && rebound > 2.85 && preload > 0.6)
})

test('recovery shades the straight reply equally on either side of the court', () => {
  for (const side of [-1, 1]) {
    const g = new Match(() => 0.5)
    g.phase = 'live'
    g.receiver = 1
    g.time = 0.55
    g.meet = V(5, 2, side * 2)
    const a = g.players[0]
    a.p.set(-3.6, 0, 0)
    a.motion = readyMotion(0, a, false)
    for (let k = 0; k < 90; k++) g.move(0, 1 / 120)
    assert.ok(side * a.p.z > 0.2 && Math.abs(a.p.z) < 0.36)
  }
})
