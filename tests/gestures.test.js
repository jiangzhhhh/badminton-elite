import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/core/session.js'
import { sample } from '../src/core/flight.js'
import { windowOf, separation } from '../src/core/contact.js'
import { deg } from '../src/core/math.js'
import { director, lens } from '../src/arena/camera.js'
import { dragPose } from '../src/ui/gestures.js'
import { align, near, waitFor } from './helpers.js'

function pull(game, id, dx, dy, start = [650, 160], angle = 0) {
  const view = lens()
  view.resize(726, 332)
  view.set(director(game, 726 / 332, angle))
  const b = game.frame().left,
    plane = view.project(b.pelvis)
  const nearPoint = view.project(b.pelvis.clone().setY(b.pelvis.y + 0.1))
  const pixels = Math.max(38, Math.abs(plane[1] - nearPoint[1]) * 10)
  const [x, y] = start
  const d = {
    x,
    y,
    id,
    plan: game.plan,
    zone: { pull: true },
    scale: 0.8,
    pixels,
    anchor: b.bat.p,
    rear: angle === 2,
    reach: game.round.shot?.aim.target,
  }
  return dragPose(d, x + dx, y + dy, view, game.entry.feed)
}

test('the racket follows relative motion from any grip point with no initial teleport', () => {
  const g = new Session({ seed: 123 })
  waitFor(g, 'edit')
  const bat = g.frame().left.bat.p.clone()
  for (const id of ['arm', 'body', 'feet', 'time', 'lane', 'turn', 'face', 'slice', 'power']) {
    const pose = pull(g, id, 0, 0)
    for (const k of Object.keys(pose)) near(g.plan[k], pose[k])
    const a = pull(g, id, -16, 19, [606, 151])
    const b = pull(g, id, -16, 19, [684, 136])
    assert.deepEqual(a, b)
  }
  const change = pull(g, 'arm', 0, 16)
  g.edit(change)
  assert.ok(g.frame().left.bat.p.y < bat.y)
  const second = pull(g, 'arm', 0, 14)
  assert.ok(second.height < change.height)
  assert.equal(g.plan.step, 0)
  const rear = pull(g, 'feet', 18, -40, undefined, 2)
  assert.ok(rear.step > 0 && rear.lane > 0)
})

test('a real opponent lift can pass through the preview area yet miss by 31 cm until the swing is earlier', () => {
  const g = new Session({ seed: 7 })
  waitFor(g, 'edit')
  const v = lens()
  v.resize(726, 332)
  v.set(director(g, 726 / 332, 0))
  // Receive the serve with the same screen-space foot gesture as the player.
  const [gold] = v.project(g.round.shot.expected.p)
  const [white] = v.project(g.frame().left.bat.p)
  g.edit(pull(g, 'feet', gold - white, 0))
  assert.ok(g.report.legal)
  g.begin()
  waitFor(g, 'edit')
  assert.equal(g.entry.feed.type, '被动挑球')
  g.edit({ jump: true })
  for (const [id, dx, dy] of [
    ['body', 0, -14],
    ['arm', -3, -18],
    ['feet', -16, 0],
  ])
    g.edit(pull(g, id, dx, dy))
  const original = g.plan,
    { shot } = g.round
  const { feed } = g.entry
  v.set(director(g, 726 / 332, 0))
  const bat = shot.poseAt(shot.when).bat
  const [x, y] = v.project(bat.p)
  assert.ok(
    feed.flight.pts.some(({ p, t }) => {
      const [sx, sy] = v.project(p)
      return t < shot.beat && t > feed.pause && Math.hypot(sx - x, sy - y) < 6
    })
  )
  assert.equal(g.report.hit, false)
  assert.equal(Math.round(g.report.gap * 100), 31)
  assert.ok(shot.expected.p.y < bat.p.y)
  const change = pull(g, 'time', -28, 0)
  near(change.time, -0.099, 0.001)
  g.edit(change)
  assert.deepEqual(g.plan, { ...original, time: g.plan.time })
  assert.ok(g.report.hit && g.report.legal)
  assert.ok(g.report.quality > 0.9)
  const now = sample(feed.flight, g.round.contact)
  near(separation(now.p, g.round.shot.nearest.bat).gap, 0)
  g.edit({ time: 0 })
  near(g.report.gap, shot.nearest.c.gap)
  assert.equal(g.report.hit, false)
})

test('swing timing is distinct from jump timing and bounded by the playable feed', () => {
  const g = new Session({ seed: 7 })
  g.changeMode('jump')
  waitFor(g, 'edit')
  const f = g.entry.feed
  g.edit({ ...align(f, { jump: true }), jump: true })
  const shot = g.round.shot
  g.edit(pull(g, 'delay', -25, 0))
  near(g.round.shot.beat, shot.beat)
  assert.ok(g.round.shot.takeoff < shot.takeoff)
  near(g.round.shot.expected.p.distanceTo(shot.expected.p), 0)
  const delay = g.plan.delay
  for (const [i, limit] of windowOf(f).entries()) {
    g.edit(pull(g, 'time', i === 0 ? -500 : 500, 0))
    near(g.round.shot.beat, limit)
    near(g.round.shot.expected.p.distanceTo(sample(f.flight, limit).p), 0)
    near(g.plan.delay, delay)
  }
})

test('secondary gestures adjust a single physical input, including independent serve controls', () => {
  const g = new Session({ seed: 97 })
  waitFor(g, 'edit')
  for (const [key, x, y, value] of [
    ['face', 0, -90, 26 * deg],
    ['slice', -90, 0, -62 * deg],
    ['power', 0, 100, 0.12],
    ['turn', -200, 0, 0],
    ['lane', 150, 0, 1.2],
  ])
    assert.deepEqual(pull(g, key, x, y), { [key]: value })
  g.changeMode('serve')
  for (const [id, key, x, y] of [
    ['hold', 'drop', 0, -11],
    ['draw', 'power', 14, -23],
    ['dir', 'dir', -15, 0],
    ['open', 'open', 0, 12],
  ]) {
    const prev = g.plan
    const prevFlight = g.round.outgoing
    g.edit(pull(g, id, x, y))
    assert.notEqual(g.plan[key], prev[key])
    assert.deepEqual(g.plan, { ...prev, [key]: g.plan[key], key: -1 })
    assert.ok(g.round.outgoing.land.p.distanceTo(prevFlight.land.p) > 0.001)
  }
})
