import { feed } from './feed.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, gesture, delivery } from '../src/core/match.js'
import { matchPose } from '../src/arena/matchPose.js'
import { V } from '../src/core/math.js'

test('serve diagonal changes with score and side, long and short serves clear net', () => {
  for (const i of [0, 1])
    for (const score of [0, 1])
      for (const hold of [0, 0.65]) {
        const g = new Match(() => 0.5)
        g.server = i
        g.score[i] = score
        g.reset()
        const z = g.ball.p.z
        g.hit(i, gesture(0, 0, hold))
        assert.ok(g.flight.in)
        assert.ok(z * g.flight.land.p.z < 0)
        const depth = Math.abs(g.flight.land.p.x)
        assert.ok(hold ? depth > 1.98 && depth < 3 : depth > 5)
      }
})
test('direction, hold time, and charging affect placement and speed', () => {
  assert.equal(gesture(-90, -50, 0).side, -1)
  assert.equal(gesture(0, -50, 0).type, 'clear')
  assert.equal(gesture(80, 50, 0.7).type, 'smash')
  assert.equal(gesture(0, 0, 0.6).type, 'drop')
  assert.equal(gesture(0, 0, 0.1).type, 'drive')
  const shot = (q) => delivery(V(-2.6, 2.52, 0), V(4, 0.022, 1), 'smash', q)
  assert.ok(shot(1).duration < shot(0).duration)
})
test('manual movement overrides recovery, and no input eventually loses exactly eleven rallies', () => {
  const g = new Match(() => 0.5)
  g.input(gesture(0, 0, 0))
  for (let j = 0; j < 40; j++) g.step(1 / 120, V(0, 0, -1))
  assert.ok(g.players[0].p.z < 0)
  for (let j = 0; j < 11000; j++) g.step(1 / 120)
  assert.deepEqual(g.score, [0, 11])
  assert.equal(g.phase, 'over')
})
test('continuous play can go both ways, a winner serves, and all poses remain finite', () => {
  let seed = 30
  const g = new Match(() => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
  let longest = 0,
    points = 0
  for (let j = 0; j < 60000 && g.phase !== 'over'; j++) {
    if (g.phase === 'serve' || (!g.receiver && !g.buffer && g.time > g.beat - 0.3))
      g.input(gesture(g.players[1].p.z > 0 ? -80 : 80, 55, 0.4))
    const prev = g.phase
    g.step(1 / 90)
    if (prev === 'live' && g.phase !== 'live') {
      points++
      assert.equal(g.server, g.flight.in ? 1 - g.receiver : g.receiver)
    }
    longest = Math.max(longest, g.rally)
    if (j % 7 === 0) for (const i of [0, 1]) assert.ok(Number.isFinite(matchPose(g, i, false).bat.p.length()))
  }
  assert.equal(g.phase, 'over')
  assert.equal(Math.max(...g.score), 11)
  assert.equal(g.score[0] + g.score[1], points)
  assert.ok(longest >= 3 && g.score[0] > 0)
})

function receive(type, x, z, side) {
  const game = new Match(() => 0.5)
  game.phase = 'live'
  game.time = game.beat = 0
  game.players[0].p.set(-3.6, 0, 0)
  game.ball.p = V(x, 2.2, z)
  feed(game, { type, side, charge: 0.65 })
  return game
}

test('the first lit frame accepts a swing through contact even with a held or reversed stick', () => {
  for (const type of ['clear', 'drive', 'smash', 'drop'])
    for (const x of [1.7, 3.5, 5.5])
      for (const z of [-2, 0, 2])
        for (const side of [-1, 1])
          for (const mode of ['neutral', 'lateral', 'reverse']) {
            const g = receive(type, x, z, side)
            assert.ok(g.flight.in)
            let queued = false
            for (let frame = 0; frame < 600 && g.phase === 'live' && !g.receiver; frame++) {
              if (!queued && g.swingOpen) {
                g.input(gesture(0, -45, 0))
                queued = true
              }
              const stick =
                mode === 'neutral' ? null : V(0, 0, mode === 'reverse' && frame < 34 ? -side : side)
              g.step(g.pace / 120, stick)
            }
            assert.equal(g.rally, 2, [type, x, z, side, mode].join(' '))
            assert.equal(g.buffer, null)
          }
})

test('aligned input accelerates the run and the player brakes before running through the contact', () => {
  const auto = receive('clear', 3.5, 0, 1)
  const boosted = receive('clear', 3.5, 0, 1)
  const dir = boosted.goal.clone().sub(boosted.players[0].p).normalize()
  const gap = (g) => g.goal.distanceTo(g.players[0].p)
  for (let i = 0; i < 30; i++) {
    auto.step(1 / 120)
    boosted.step(1 / 120, dir)
  }
  assert.ok(gap(boosted) < gap(auto))
  while (boosted.time < boosted.beat) boosted.step(1 / 120, dir)
  assert.ok(gap(boosted) < 0.12)
})

test('incoming clear gives a full second to swing and a premature input does not carry over', () => {
  const g = receive('clear', 3.5, 0, 1)
  assert.equal(g.swingOpen, false)
  g.input(gesture(0, 0, 0))
  assert.equal(g.buffer, null)
  while (!g.swingOpen && g.phase === 'live') g.step(g.pace / 120)
  assert.ok((g.beat - g.time) / g.pace >= 1)
})

test('both server and receiver can move before service, staying in the correct box', () => {
  for (const server of [0, 1]) for (const score of [0, 1]) {
    const g = new Match(() => 0.5)
    g.server = server
    g.score[server] = score
    g.reset()
    const a = g.players[0]
    const start = a.p.clone()
    const shuttle = g.ball.p.clone()
    const side = score ? -1 : 1
    for (let k = 0; k < 120; k++) g.step(1 / 120, V(-1, 0, -side).normalize())
    assert.ok(a.p.x < start.x - 1)
    assert.ok(a.p.z * side > 0 && a.p.z * side < 0.5)
    if (server) assert.ok(shuttle.equals(g.ball.p))
    else {
      assert.ok(g.ball.p.clone().sub(a.p).distanceTo(shuttle.sub(start)) < 1e-8)
      assert.equal(a.motion.phase, 'serve')
    }
  }
})

test('steering changes the approach but gives the final step back to the intercept', () => {
  const run = (side) => {
    const g = new Match(() => 0.5)
    g.server = 1
    g.reset()
    g.hit(1, { type: 'clear', charge: 0.6, side: 0.85 })
    const step = () => g.step(1 / 120, V(0, 0, side))
    for (let k = 0; k < 64; k++) step()
    const z = g.players[0].p.z
    while (g.time < g.beat && g.phase === 'live') step()
    assert.ok(g.goal.distanceTo(g.players[0].p) < 0.12)
    return z
  }
  assert.ok(run(1) - run(-1) > 0.8)
})

test('holding right after a shot runs beyond the old recovery target and reverses', () => {
  const g = new Match(() => 0.5)
  g.input(gesture(0, 0, 0))
  for (let k = 0; k < 60; k++) g.step(1 / 120, V(0, 0, 1))
  assert.ok(g.players[0].p.z > 2.3)
  for (let k = 0; k < 60; k++) g.step(1 / 120, V(0, 0, -1))
  assert.ok(g.players[0].p.z < 1.5)
})

test('serve direction changes placement without crossing out of the diagonal box', () => {
  for (const score of [0, 1]) {
    const serve = (side) => {
      const g = new Match(() => 0.5)
      g.score[0] = score
      g.reset()
      const from = g.ball.p.z
      g.input(gesture(side * 85, 0, 0))
      assert.ok(g.flight.in && g.flight.land.p.z * from < 0)
      return g.flight.land.p.z
    }
    assert.ok(serve(1) - serve(-1) > 1.5)
  }
})
