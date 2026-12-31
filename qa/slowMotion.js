// Bundle from either revision with esbuild. Render the same seeded high serve
// at 120 Hz, splitting the last simulation step at exact string contact.
import { Match } from '../src/core/match.js'
import { matchPose } from '../src/core/matchPose.js'
import { V } from '../src/core/math.js'
import { world } from '../src/arena/world.js'

const g = new Match(() => 0.5)
g.server = 1
g.reset()
g.hit(1, { type: 'clear', charge: 0.6, side: 0.85 })
g.input({type: 'smash', target: V(3.8, 0.022, 0), charge: 0.48})
const e = world()
e.resize(720, 720, 1)
const center = g.goal.clone()
const yaw = 0.42
const camera = { eye: V(center.x + 0.24 - 5 * Math.sin(yaw), 1.78, center.z + 5 * Math.cos(yaw)),
  yaw, down: 0.058, focus: 1.44, hideRoof: true }
let time = -g.contactAt
window.renderFrame = frame => {
  const end = frame / 120
  while (time < end - 1e-9) {
    const dt = Math.min(1/120, end - time)
    g.step(dt)
    time += dt
  }
  const left = matchPose(g, 0, false)
  const canvas = e.draw({camera, left, red: matchPose(g, 1, false), ball:g.ball, size:1.42})
  return [canvas.toDataURL('image/jpeg', .96).split(',')[1], g.ball.p, left.bat.p, g.players[0].motion.phase]
}
