import { matchPose } from '../src/core/matchPose.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/core/match.js'
import { executeSwing, exertion } from '../src/core/ability.js'
import { V } from '../src/core/math.js'
import { feed } from './feed.js'

const request = { normal: V(1, 0.25, 0).normalize(), speed: 22 }

function ready(profile) {
  const a = new Match(() => 0.5, [profile]).players[0]
  a.motion.style = 'flat'
  a.motion.load = 1
  a.p.set(0, 0, 0)
  return a
}

test('the contact side limits power, not soft blocks or round-the-head forehands', () => {
  const a = ready()
  const left = V(0.52, 1.6, -0.35)
  const right = V(0.52, 1.6, 0.35)
  const fore = executeSwing(request, a, right, 1)
  const back = executeSwing(request, a, left, 1)
  assert.ok(back.backhand && !fore.backhand && back.speed < fore.speed)
  assert.equal(executeSwing({ ...request, speed: 3 }, a, left, 1).speed, 3)
  a.motion.style = 'overhead'
  assert.equal(executeSwing(request, a, left, 1).speed, fore.speed)
})

test('only changing backhand strength changes the outgoing speed and depth on the same real feed', () => {
  const drive = (profile) => {
    const game = new Match(() => 0.5, [profile])
    game.phase = 'live'
    game.time = 0
    game.players[0].p.set(-3.6, 0, 0)
    game.ball.p = V(3.5, 2.2, 0)
    feed(game, { type: 'drive', side: -1, charge: 0.65 })
    game.input({ type: 'clear', charge: 0.65, target: V(6.4, 0.022, 1) })
    for (let k = 0; k < 300 && !game.receiver; k++) game.step(1 / 120)
    assert.equal(game.rally, 2)
    assert.ok(game.players[0].motion.strike.backhand && game.flight.in)
    return game.flight
  }
  const normal = drive()
  const trained = drive({ backhandPower: 1 })
  assert.deepEqual(normal.pts[0].p, trained.pts[0].p)
  assert.ok(trained.pts[0].v.length() > normal.pts[0].v.length())
  assert.ok(trained.land.p.x > normal.land.p.x + 0.5)
  assert.deepEqual(normal.land.p, drive({ forehandPower: 1.25 }).land.p)
})

test('braking carries the face sideways until balanced, with consistent local coordinates on both ends', () => {
  const point = V(0.5, 1.5, 0.3)
  const a = ready()
  a.momentum.z = 3.5
  const rushed = executeSwing(request, a, point, 1)
  a.momentum.z *= -1
  assert.deepEqual(executeSwing(request, a, point, -1), rushed)
  a.ability.control = 1.4
  assert.ok(executeSwing(request, a, point, -1).stability > rushed.stability)
  exertion(a, 0.4)
  const settled = executeSwing(request, a, point, -1)
  assert.ok(settled.speed > rushed.speed)
  assert.ok(rushed.normal.z > 0 && settled.normal.z === 0)
  a.motion.load = 0.4
  assert.ok(executeSwing(request, a, point, -1).stability < settled.stability)
})

test('fatigue responds to endurance, resting and point resets, while profiles persist', () => {
  const g = new Match(() => 0.5, [{ endurance: 1.5, runSpeed: 5 }])
  const [a, b] = g.players
  for (const player of g.players) {
    player.vel.x = player.ability.runSpeed
    exertion(player, 6)
    player.vel.x = 0
  }
  assert.ok(a.fatigue < b.fatigue)
  const tired = a.fatigue
  exertion(a, 1)
  assert.ok(a.fatigue < tired)
  g.reset()
  assert.equal(a.fatigue, 0)
  assert.equal(a.ability.runSpeed, 5)
  assert.equal(b.ability.endurance, 1)
})

test('per-player acceleration and sprint speed affect actual pursuit', () => {
  function chase(profile) {
    const g = new Match(() => 0.5, [profile])
    g.phase = 'live'
    g.time = 0.5
    g.receiver = 0
    g.goal = V(-6.5, 0, -2.5)
    const a = g.players[0]
    const start = a.p.clone()
    for (let n = 0; n < 60; n++) g.move(0, 1 / 120)
    return start.distanceTo(a.p)
  }
  assert.ok(chase({ acceleration: 12 }) < chase({ acceleration: 25 }))
  assert.ok(chase({ runSpeed: 3 }) < chase({ runSpeed: 5 }))
})

test('repeated reversals cost more than steady travel and the break only partially restores reserve', () => {
  const g = new Match()
  const [runner, steady] = g.players
  for (let k = 0; k < 600; k++) {
    runner.vel.z = runner.ability.runSpeed * (k % 120 < 60 ? 1 : -1)
    steady.vel.z = steady.ability.runSpeed
    for (const player of g.players) exertion(player, 1 / 120)
  }
  assert.ok(runner.fatigue > steady.fatigue)
  const before = runner.fatigue
  g.phase = 'point'
  for (let k = 0; k < 240; k++) g.step(1 / 120)
  assert.equal(g.phase, 'serve')
  assert.ok(runner.fatigue < before && runner.fatigue > 0)
  const after = runner.fatigue
  g.step(5)
  assert.equal(runner.fatigue, after)
})

test('a tired receiver lowers the racket, jumps less and still contacts the shuttle on a reachable smash', () => {
  function smash(fatigue) {
    const g = new Match(() => 0.5)
    g.server = 1
    g.reset()
    g.players[0].fatigue = fatigue
    const grip = matchPose(g, 0).arm[2].y
    g.hit(1, { type: 'clear', charge: 0.6, side: 0.85 })
    g.input({ type: 'smash', target: V(3.7, 0.022, -1), charge: 0.9 })
    let jump = 0
    for (let k = 0; !g.receiver && k < 300; k++) {
      g.step(1 / 120)
      jump = Math.max(jump, g.players[0].motion.height)
    }
    assert.equal(g.last.type, 'smash')
    return { grip, jump, speed: g.flight.pts[0].v.length() }
  }
  const fresh = smash(0), tired = smash(0.8)
  assert.ok(tired.grip < fresh.grip && tired.jump < fresh.jump && tired.speed < fresh.speed)
})

test('both sides start with equal but independent attributes', () => {
  const [near, far] = new Match().players
  assert.deepEqual(near.ability, far.ability)
  assert.notEqual(near.ability, far.ability)
})

test('mirrored serves and identical return decisions give the same movement and outgoing flight', () => {
  function play(i, type, depth) {
    const g = new Match(() => 0.5)
    const side = i ? -1 : 1
    g.server = 1 - i
    g.reset()
    g.hit(g.server, { type: 'clear', charge: 0.6, target: V(6.2, 0.022, side * 1.8) })
    const cmd = { type, target: V(depth, 0.022, side * 1.3), charge: type === 'smash' ? 0.94 : 0.65 }
    g.aiCommand = () => cmd
    const a = g.players[i]
    const path = []
    for (let k = 0; k < 300 && g.rally === 1; k++) {
      if (!i && !g.buffer && g.contactAt - g.time < 0.42) g.input(cmd)
      g.step(1 / 120)
      path.push([side * a.p.x, side * a.p.z, a.motion.height, a.fatigue])
    }
    assert.equal(g.rally, 2)
    const v = g.flight.pts[0].v
    return { path, velocity: [side * v.x, v.y, side * v.z] }
  }
  for (const [type, depth] of [['clear', 6], ['smash', 3.8], ['drop', 1.2]]) {
    assert.deepEqual(play(0, type, depth), play(1, type, depth))
  }
})
