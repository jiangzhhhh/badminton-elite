import test from 'node:test'
import assert from 'node:assert/strict'
import { mirror } from '../src/core/math.js'
import { opening, replyTo, still, FAR } from '../src/core/rally.js'
import { impulse, playShot } from '../src/core/contact.js'
import { DT, sample } from '../src/core/flight.js'
import { service, servicePlan } from '../src/core/service.js'
import { Session, frameAt } from '../src/core/session.js'
import { near, waitFor, align } from './helpers.js'

test('each feed actually starts with the server and freezes at an editable cue', () => {
  const g = new Session({ seed: 3442 })
  assert.equal(g.phase, 'feed')
  assert.ok(g.time < 0)
  const first = g.frame()
  assert.ok(first.ball.p.distanceTo(mirror(first.red.off[2])) < 0.08)
  const launch = frameAt(g.round, 0)
  near(launch.ball.p.distanceTo(mirror(launch.red.bat.p)), 0)
  assert.ok(launch.ball.p.distanceTo(frameAt(g.round, -DT).ball.p) < 0.012)
  g.toggle()
  const before = g.time
  g.step(0.75)
  assert.equal(g.time, before)
  g.toggle()
  waitFor(g, 'setup')
  const cork = g.frame().ball.p.clone()
  waitFor(g, 'edit')
  g.step(500)
  near(g.frame().ball.p.distanceTo(cork), 0)
  assert.ok(g.round.cue > 0 && g.round.cue < g.round.contact)
  assert.ok(!g.report.hit)
  g.edit(align(g.entry.feed))
  assert.ok(g.report.hit)
  near(g.frame().ball.p.distanceTo(cork), 0)
  g.reset()
  assert.ok(!g.report.hit)
})

test('retry preserves the identical feed, allows a changed outcome and syncs the ghost', () => {
  const g = new Session({ seed: 73417 })
  g.changeMode('deep')
  waitFor(g, 'edit')
  const first = g.round
  g.toggle()
  assert.equal(g.phase, 'rewind')
  waitFor(g, 'result')
  assert.ok(!g.report.hit)
  g.again()
  assert.ok(g.compare && g.overlay)
  assert.equal(first.entry.feed, g.entry.feed)
  near(first.contact, g.round.contact)
  g.edit(align(g.entry.feed))
  assert.ok(g.frame().ghost.bat.p.distanceTo(g.frame().left.bat.p) > 0.25)
  assert.equal(g.compare.report.hit, false)
  g.begin()
  waitFor(g, 'result')
  assert.ok(g.report.legal)
  assert.ok(g.frame().ghost)
  const outgoing = g.round.outgoing
  g.replay()
  g.scrub(0.5)
  assert.ok(g.paused)
  const t = g.time
  g.step(2)
  assert.equal(g.time, t)
  g.scrub((g.round.contact - g.round.start) / (g.round.end - g.round.start))
  near(g.frame().ball.p.distanceTo(outgoing.pts[0].p), 0, 0.001)
  g.speed = 1
  g.toggle()
  waitFor(g, 'result')
  assert.equal(g.round.outgoing, outgoing)
  assert.equal(g.attempt, 1)
})

test('a deterministic spread of deep, short, flat and jump feeds is playable', () => {
  for (const mode of ['deep', 'short', 'flat', 'jump']) {
    const landings = new Set()
    for (let i = 1; i <= 16; i++) {
      const { feed } = opening(mode, (i * 79892345) >>> 0)
      const p = align(feed, { jump: mode === 'jump' })
      assert.ok(Math.abs(p.step) < 2.4)
      const x = playShot(feed, p)
      assert.ok(x.hit?.outgoing.in, `${mode} sample ${i} should be playable`)
      landings.add(feed.flight.land.p.x.toFixed(2))
    }
    assert.ok(landings.size >= 9, 'feeds must vary')
  }
})

test('five replies are possible, and every return comes off the opponent strings', () => {
  const seen = new Set()
  const from = still(FAR)
  for (let i = 0; i < 48; i++) {
    const flight = service(servicePlan(i % 3)).flight
    const q = replyTo(flight, from, ((i + 1) * 79892345) >>> 0)
    if (!q) continue
    seen.add(q.type)
    const hit = sample(flight, q.contact)
    const bat = q.at(q.contact).bat,
      prev = q.at(q.contact - DT).bat
    near(bat.p.distanceTo(mirror(hit.p)), 0, 0.003)
    near(q.flight.pts[0].p.distanceTo(hit.p), 0)
    const actual = impulse(mirror(hit.v), bat, prev, { u: 0, v: 0, r: 0 }, DT)
    near(actual.v.distanceTo(mirror(q.flight.pts[0].v)), 0, 0.0001)
    assert.ok(q.flight.in)
    const pose = q.at(q.contact)
    assert.ok(pose.arm[0].distanceTo(pose.r) < 1e-6)
  }
  assert.deepEqual(seen, new Set(['高远球', '平高球', '推球', '网前球', '被动挑球']))
  assert.equal(replyTo({ in: false }, from, 87), null)
})

test('a rally crosses the return without jumps, and retry does not multiply the streak', () => {
  const g = new Session({ seed: 382 })
  for (let i = 0; i < 5; i++) {
    waitFor(g, 'edit')
    g.edit(align(g.entry.feed))
    assert.ok(g.report.legal)
    g.begin()
    const r = g.round
    assert.ok(r.reply)
    const previous = frameAt(r, r.end)
    waitFor(g, 'feed')
    const next = g.frame()
    for (const k of ['left', 'red']) {
      near(next[k].pelvis.distanceTo(previous[k].pelvis), 0, 0.003)
      near(next[k].bat.p.distanceTo(previous[k].bat.p), 0, 0.003)
    }
    near(next.ball.p.distanceTo(previous.ball.p), 0, 0.003)
    assert.equal(g.streak, i + 1)
  }
  waitFor(g, 'edit')
  const original = g.previous.entry
  g.again(true)
  assert.equal(g.entry, original)
  assert.equal(g.streak, 4)
  g.begin()
  waitFor(g, 'feed')
  assert.equal(g.best, 5)
  assert.equal(g.streak, 5)
})

test('service alternates per rally regardless of who last touched the shuttle', () => {
  const g = new Session({ seed: 44302 })
  g.next()
  assert.ok(g.entry.mine)
  assert.equal(g.phase, 'edit')
  g.begin()
  waitFor(g, 'feed')
  assert.ok(!g.entry.mine)
  waitFor(g, 'edit')
  g.edit({ step: 2.4, lane: 1.2, height: -0.84 })
  g.begin()
  waitFor(g, 'result')
  g.next()
  assert.ok(!g.entry.mine)
  assert.equal(g.streak, 0)
})

test('six-shot challenge samples every feed twice, replay cannot double score', () => {
  const scores = []
  const g = new Session({
    seed: 53,
    event: (event, data) => {
      if (event === 'score') scores.push([...data])
    },
  })
  g.changeMode('test')
  const count = {}
  for (let i = 0; i < 6; i++) {
    waitFor(g, 'edit')
    const type = g.entry.feed.type
    count[type] = (count[type] ?? 0) + 1
    g.edit(align(g.entry.feed))
    g.begin()
    waitFor(g, 'result')
    g.again()
    assert.equal(g.phase, 'result')
    g.replay()
    g.scrub(0.94)
    g.toggle()
    waitFor(g, 'result')
    assert.equal(g.test.length, i + 1)
    if (i !== 5) g.next()
  }
  assert.deepEqual(count, { 高远球: 2, 平快球: 2, 小球: 2 })
  assert.equal(scores.length, 6)
  assert.ok(scores.at(-1).every((a) => a >= 55 && a <= 100))
  g.next()
  assert.equal(g.test.length, 0)
})
