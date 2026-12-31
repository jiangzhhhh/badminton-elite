import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, gesture } from '../src/core/match.js'
import { matchPose } from '../src/arena/matchPose.js'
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
  g.hit(1, { type, charge: 0.6, side: 0.85 })
  const frames = []
  for (let k = 0; k < 400; k++) {
    if (queue && g.swingOpen && !g.buffer) g.input(gesture(0, 45, 0.3))
    g.step(1 / 180)
    const { phase, step, age, point } = g.players[0].motion
    frames.push({ phase, step, age, point, pose: matchPose(g, 0, false) })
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
    land = at(0.17)
  assert.ok(frames.some((f) => f.step === 'crossover'))
  assert.ok(set.twist < -1 && set.off[2].y > set.neck.y && set.bat.d.y > 0.85)
  assert.ok(drive.pelvisYaw > drive.twist + 0.35)
  assert.ok(lead.arm[1].x > lead.r.x && lead.bat.p.x < lead.arm[1].x)
  assert.ok(set.feet[1].x < set.feet[0].x)
  assert.ok(at(0).air && land.feet[1].x > land.feet[0].x)
})
test('front court uses a check step, right leg lunge and compact net stroke', () => {
  const frames = rally('drop')
  const contact = frames.find((f) => f.phase === 'contact')
  assert.ok(frames.some((f) => f.step === 'malay'))
  assert.equal(contact.step, 'lunge')
  assert.ok(contact.pose.feet[1].x - contact.pose.feet[0].x > 0.7)
  assert.ok(!frames.some((f) => f.step === 'scissor'))
})
test('waiting without a shot retains the preparation but does not trigger a jump or swing', () => {
  const frames = rally('clear', false)
  assert.ok(frames.some((f) => f.phase === 'racketUp'))
  assert.ok(!frames.some((f) => f.pose.air || f.phase === 'contact' || f.phase === 'follow'))
})
test('the rig respects bone lengths and meets the shuttle on representative strokes', () => {
  for (const type of ['clear', 'drive', 'drop', 'smash']) {
    const frames = rally(type)
    const contact = frames.find((f) => f.phase === 'contact')
    assert.ok(contact.pose.bat.p.distanceTo(contact.point) < 0.08, type)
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
