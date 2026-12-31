// Bundle against either revision. A fixed sideline dolly follows the same
// high serve, jump smash and crosscourt block at 120 simulation steps/s.
import { Match } from '../src/core/match.js'
import { matchPose } from '../src/core/matchPose.js'
import { V, smooth } from '../src/core/math.js'
import { world } from '../src/arena/world.js'

const g = new Match(() => 0.5)
g.server = 1
g.reset()
g.hit(1, { type: 'clear', charge: 0.6, side: 0.85 })
g.input({ type: 'smash', target: V(3.8, 0.022, 0), charge: 0.48 })
const e = world()
e.resize(672, 672, 1)
let time = -g.contactAt
window.renderFrame = frame => {
  const end = frame / 120
  while (time < end - 1e-9) {
    if (!g.receiver && !g.buffer) g.input({ type: 'drop', target: V(1, 0.022, 2), charge: 0.4 })
    const dt = Math.min(1 / 120, end - time)
    g.step(dt)
    time += dt
  }
  const follow = smooth(frame, 35, 201)
  const back = smooth(frame, 204, 291)
  const yaw = 0.56
  const x = -5.28 + 4.29 * follow - 1.5 * back
  const z = 1.8 - 3.3 * follow + 1.15 * back
  const camera = { eye: V(x - 5 * Math.sin(yaw), 1.8, z + 5 * Math.cos(yaw)),
    yaw, down: 0.072 + 0.11 * smooth(frame, 2, 48), focus: 1.37 + 0.25 * smooth(frame, 10, 63), hideRoof: true }
  const left = matchPose(g, 0, false)
  const canvas = e.draw({ camera, left, red: matchPose(g, 1, false), ball: g.ball, size: 1.42 })
  return [canvas.toDataURL('image/jpeg', 0.96).split(',')[1], g.ball.p, left.bat.p, g.players[0].motion.phase, g.rally]
}
