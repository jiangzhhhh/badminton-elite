import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { V } from '../src/core/math.js'
import { rhythm, setBase, updateRhythm } from '../src/core/rhythm.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { localPoint } from '../src/core/technique.js'

test('the recovery base favors a straight block after a smash and stays deep after a lift', () => {
  const r = rhythm()
  const f = { pts: [{ v: V(31, -3, 0) }] }
  setBase(r, 'smash', f, V(2, 2, 1.8))
  const attack = r.returnDepth
  assert.ok(attack < 3.1 && r.line > 0.4)
  setBase(r, 'smash', f, V(-2, 2, -1.8), 0.5)
  assert.ok(r.returnDepth > attack && r.line < 0)
  setBase(r, 'lift', f, V(5.8, 2, 0))
  assert.ok(r.returnDepth > 3.7 && !r.line)
})

test('movement and time pressure compress preparation independently of court side', () => {
  function rush(i, time, distance) {
    const g = new Match()
    const a = g.players[i]
    g.phase = 'live'
    g.receiver = i
    g.contactAt = time
    g.time = 0
    const p = localPoint(i, a.p)
    a.motion.plan = { goal: p.clone().add(V(distance)), pressure: 0 }
    for (let k = 0; k < 25; k++) updateRhythm(g, i, 1 / 120, p, V(4))
    return a.motion.rhythm.rush
  }
  for (const i of [0, 1]) {
    assert.ok(rush(i, 0.48, 0) > 0.7)
    assert.ok(rush(i, 1.1, 5) > 0.85)
    assert.ok(rush(i, 1.1, 1) < 0.05)
  }
})

test('recovery momentum survives the reaction window without reading the next direction', () => {
  const run = side => {
    const g = new Match()
    g.phase = 'live'
    g.receiver = 0
    g.time = 0.015
    g.goal = V(-3, 0, side * 2)
    g.players[0].vel.set(2, 0, 0.3)
    g.move(0, 1 / 120)
    return g.players[0].vel
  }
  assert.deepEqual(run(1), run(-1))
  assert.ok(run(1).x > 1.8)
})

test('jump smash to net replay keeps the racket on the cork and starts moving during recovery', () => {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.hit(1, { type: 'clear', charge: 0.6, side: 0.85 })
  g.input({ type: 'smash', target: V(3.8, 0.022, 0), charge: 0.48 })
  const a = g.players[0]
  const shots = []
  let moving = false
  for (let k = 0; k < 400 && g.rally < 4; k++) {
    if (!g.receiver && !g.buffer) g.input({ type: 'drop', target: V(1, 0.022, 2), charge: 0.4 })
    const previous = g.rally
    g.step(1 / 120)
    if (g.rally === 2 && a.motion.phase === 'recover' && a.vel.x > 0.65) moving = true
    if (g.rally !== previous && g.receiver === 1) {
      assert.ok(onStrings(matchPose(g, 0, false).bat, g.ball.p))
      shots.push(a.motion.style)
    }
  }
  assert.ok(moving)
  assert.deepEqual(shots, ['overhead', 'net'])
})
