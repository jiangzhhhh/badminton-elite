import { feed } from './feed.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, gesture } from '../src/core/match.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { localPoint } from '../src/core/technique.js'
import { V } from '../src/core/math.js'
import { UPPER, LOWER, SHAFT } from '../src/core/rig.js'
import { ANKLE } from '../src/core/movement.js'

function rally(type, queue = true) {
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  if (type !== 'clear') {
    g.phase = 'live'
    g.beat = g.time = 0
    g.ball.p.y = 2.3
    g.players[0].p.x = -3.6
  }
  const cmd = { type, charge: 0.6, side: 0.85 }
  if (type === 'clear') g.hit(1, cmd)
  else feed(g, cmd)
  const frames = []
  for (let k = 0; k < 400; k++) {
    if (queue && g.swingOpen && !g.buffer) g.input(gesture(0, 45, 0.3))
    // Sample the exact instant of impact, before the follow-through.
    const remaining = g.contactAt - g.time
    const dt = !g.receiver && remaining > 1e-8 ? Math.min(1 / 180, remaining) : 1 / 180
    g.step(dt)
    const { phase, step, age, point } = g.players[0].motion
    frames.push({
      phase,
      step,
      age,
      point,
      dt,
      height: g.players[0].motion.height,
      pose: matchPose(g, 0, false),
    })
    if (g.phase === 'point' || (g.receiver && age > 0.42)) break
  }
  return frames
}

test('overhead sequence turns the hips first, drops the racket, and exchanges feet', () => {
  const frames = rally('clear')
  const stages = [...new Set(frames.map((f) => f.phase))]
  assert.deepEqual(stages, [
    'track',
    'sideOn',
    'racketUp',
    'drive',
    'elbowLead',
    'accelerate',
    'contact',
    'follow',
    'recover',
  ])
  const at = (t) => frames.find((f) => f.age >= t && f.phase !== 'track').pose
  const set = at(-0.38),
    drive = at(-0.177),
    lead = at(-0.1),
    land = at(0.26)
  assert.ok(frames.some((f) => f.step === 'crossover'))
  assert.ok(set.twist < -1 && set.off[2].y > set.neck.y && set.bat.d.y > 0.85)
  assert.ok(drive.pelvisYaw > drive.twist + 0.35)
  assert.ok(lead.arm[1].x > lead.r.x && lead.bat.p.x < lead.arm[1].x)
  assert.ok(set.feet[1].x < set.feet[0].x)
  assert.ok(at(0).air && !land.air && land.feet[1].x > land.feet[0].x)
})
test('front court uses a check step, right leg lunge and compact net stroke', () => {
  const frames = rally('drop')
  const contact = frames.find((f) => f.phase === 'contact')
  assert.ok(frames.some((f) => f.step === 'malay'))
  assert.equal(contact.step, 'lunge')
  assert.ok(contact.pose.feet[1].x - contact.pose.feet[0].x > 0.7)
  assert.ok(!frames.some((f) => f.step === 'scissor'))
})
test('without input only the preparatory split step may leave the ground', () => {
  const frames = rally('clear', false)
  assert.ok(frames.some((f) => f.phase === 'racketUp'))
  assert.ok(frames.some((f) => f.step === 'split' && f.pose.air))
  assert.ok(
    !frames.some((f) => (f.pose.air && f.step !== 'split') || f.phase === 'contact' || f.phase === 'follow')
  )
})
test('the rig respects bone lengths and meets the shuttle on representative strokes', () => {
  for (const type of ['clear', 'drive', 'drop', 'smash']) {
    const frames = rally(type)
    const contact = frames.find((f) => f.phase === 'contact')
    assert.ok(contact.pose.bat.p.distanceTo(contact.point) < 0.001, type)
    for (const { pose } of frames) {
      const [s, e, w] = pose.arm
      assert.ok(Math.abs(s.distanceTo(e) - UPPER) < 1e-6)
      assert.ok(Math.abs(e.distanceTo(w) - LOWER) < 1e-6)
      assert.ok(Math.abs(w.distanceTo(pose.bat.p) - SHAFT) < 1e-6)
      assert.ok(pose.feet.every((f) => f.y >= ANKLE - 1e-6))
    }
  }
})

test('the far player prepares with the same racket arm and settles after the rally', () => {
  const g = new Match(() => 0.5)
  g.input(gesture(0, 0, 0))
  const phases = new Set()
  for (let i = 0; i < 900 && g.phase === 'live'; i++) {
    g.step(1 / 180)
    phases.add(g.players[1].motion.phase)
  }
  assert.ok(phases.has('racketUp') && phases.has('elbowLead') && phases.has('follow'))
  assert.equal(g.phase, 'point')
  for (let i = 0; i < 200; i++) g.step(1 / 180)
  for (const a of g.players) {
    assert.equal(a.motion.step, 'stance')
    assert.equal(a.motion.phase, 'ready')
  }
})

test('a jumping smash accelerates from hips to racket and carries through contact', () => {
  const f = rally('clear')
  const peaks = Array(5).fill(0),
    times = peaks.slice()
  for (let n = 1; n < f.length; n++) {
    const { pose: b, age, dt } = f[n],
      a = f[n - 1].pose
    if (age < -0.295 || age > 0.16) continue
    const motion = [
      Math.abs(b.pelvisYaw - a.pelvisYaw),
      Math.abs(b.twist - a.twist),
      b.arm[1].distanceTo(a.arm[1]),
      b.arm[2].distanceTo(a.arm[2]),
      b.bat.p.distanceTo(a.bat.p),
    ]
    motion.forEach((value, j) => {
      if (value / dt > peaks[j]) {
        peaks[j] = value / dt
        times[j] = age
      }
    })
  }
  for (let k = 1; k < 5; k++) assert.ok(times[k] > times[k - 1], times.join(','))
  assert.ok(Math.abs(times[4]) < 0.024)
  assert.ok(peaks[4] > 2 * peaks[3])
  const first = f.find((s) => s.age >= -0.205),
    last = f.find((s) => s.age >= -0.155)
  assert.ok(last.pose.arm[1].x > first.pose.arm[1].x && last.pose.bat.p.x < first.pose.bat.p.x)
  const air = f.filter((s) => s.step === 'scissor')
  assert.ok(air.length / 180 > 0.4)
  assert.ok(Math.max(...air.map((s) => s.height)) > 0.225)
})
test('planted shoes remain fixed through changes of direction', () => {
  for (const type of ['clear', 'drive', 'drop', 'smash']) {
    const f = rally(type)
    for (let n = 1; n < f.length; n++) {
      for (const k of [0, 1]) {
        const a = f[n - 1].pose.feet[k],
          b = f[n].pose.feet[k]
        if (a.y < ANKLE + 1e-6 && b.y < ANKLE + 1e-6) assert.ok(a.distanceTo(b) < 0.001)
      }
    }
  }
})

test('the back arch precedes the kick and the non-racket foot absorbs the landing first', () => {
  const frames = rally('clear')
  const drive = frames.find((f) => f.age >= -0.15).pose
  const contact = frames.find((f) => f.phase === 'contact').pose
  const land = frames.find((f) => f.step === 'land').pose
  assert.ok(drive.neck.x < drive.pelvis.x - 0.14)
  assert.ok(contact.neck.x > contact.pelvis.x)
  assert.ok(contact.feet.every((foot) => foot.x < contact.pelvis.x && foot.y > ANKLE + 0.36))
  assert.ok(land.feet[0].y === ANKLE && land.feet[1].y > ANKLE + 0.06)
  assert.ok(land.feet[1].x > land.feet[0].x + 0.55)
})

test('the overhead follow-through crosses the body without folding the racket back', () => {
  const frames = rally('clear').filter((f) => f.age >= 0 && f.age <= 0.21)
  for (const { pose } of frames) {
    const forearm = pose.arm[2].clone().sub(pose.arm[1])
    assert.ok(forearm.angleTo(pose.bat.d) < Math.PI / 2)
  }
  const finish = frames.at(-1).pose
  assert.ok(finish.arm[2].z < finish.pelvis.z && finish.bat.p.y < finish.neck.y)
})

test('net lunge rolls onto the leading shoe and pushes away before the next feed', () => {
  const frames = rally('drop')
  const at = (age) => frames.find((f) => f.age >= age).pose
  assert.ok(at(-0.045).footPitch[1] > 0.15)
  assert.ok(at(0.06).feet[1].y <= ANKLE + 0.001)
  assert.ok(at(0.26).pelvis.x < at(0.06).pelvis.x - 0.12)
  assert.ok(at(0.26).feet[1].x < at(0.06).feet[1].x - 0.24)
})

test('a planted back foot increases drive and a split hop preserves momentum', () => {
  const drive = (lift, hop) => {
    const g = new Match(() => 0.5)
    g.phase = 'live'
    g.time = 1
    g.receiver = 0
    const a = g.players[0]
    g.goal = a.p.clone()
    g.goal.x += 1
    const [front, back] = a.motion.feet
    front.x = a.p.x + 0.25
    back.x = a.p.x - 0.35
    back.y += lift
    a.motion.hop = hop
    a.vel.x = 0.3
    g.move(0, 1 / 120)
    return a.vel.x
  }
  assert.ok(drive(0, 0) > drive(0.1, 0))
  assert.equal(drive(0.1, 0.5), 0.3)
})

test('both players present a real string contact before advancing the outgoing flight', () => {
  for (const hz of [30, 60, 90, 120, 144]) {
    const g = new Match(() => 0.37)
    g.queueServe(gesture(0, 0, 0))
    g.step(0.01)
    assert.equal(g.phase, 'serve')
    assert.ok(g.players[0].motion.age < 0)
    let count = 0
    for (let frame = 0; frame < hz * 10 && count < 4; frame++) {
      if (g.swingOpen && !g.buffer) g.input(gesture(0, -50, 0.2))
      for (let dt = 1 / hz; dt > 0 && !g.events.length; dt -= 1 / 120)
        g.step(Math.min(dt, 1 / 120) * g.pace)
      for (const event of g.events.splice(0)) {
        assert.ok(event.id === 'hit' || event.id === 'opponent')
        const i = g.last.i
        const body = matchPose(g, i, false)
        const cork = localPoint(i, g.ball.p)
        assert.ok(onStrings(body.bat, cork), hz + ' Hz, shot ' + count)
        assert.equal(g.players[i].motion.age, 0)
        assert.equal(g.time, 0)
        assert.ok(g.flight.pts[0].p.equals(g.ball.p))
        body.legs.forEach((leg, k) => assert.ok(leg[2].distanceTo(body.feet[k]) < 1e-6))
        count++
      }
    }
    assert.equal(count, 4)
  }
})

test('a cork past the frame or off the strings cannot trigger an unreachable return', () => {
  const bat = { p: V(), d: V(0, 1), across: V(0, 0, 1), n: V(1) }
  assert.ok(onStrings(bat, V(0, 0.08, 0.02)))
  assert.ok(!onStrings(bat, V(0, 0.11, 0.08)))
  assert.ok(!onStrings(bat, V(0.03)))
  const g = new Match(() => 0.5)
  g.server = 1
  g.reset()
  g.hit(1, gesture(0, 0, 0))
  const flight = g.flight
  g.ball = { p: g.players[0].p.clone().add(V(1.48, 2.66, -0.4)), v: V() }
  assert.ok(g.canHit())
  g.hit(0, gesture(0, -45, 0.2))
  assert.equal(g.flight, flight)
  assert.equal(g.rally, 1)
})
