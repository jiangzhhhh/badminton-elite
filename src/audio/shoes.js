import { ANKLE } from '../core/movement.js'
import { clamp } from '../core/math.js'

// A loaded sole squeaks when it arrests fast travel or cuts across it.
// Keep this separate from the gameplay queue, which stops the clock.
export function shoeSounds(emit) {
  const tracks = new WeakMap()
  return (game, dt) => {
    if (game.phase !== 'live') return
    for (const [i, { motion, vel }] of game.players.entries()) {
      let track = tracks.get(motion)
      if (!track) {
        track = { approach: vel.clone(), age: 0, cooldown: 0, count: 0 }
        tracks.set(motion, track)
      }
      track.cooldown -= dt
      track.age += dt
      const planted = !motion.takeoff && !motion.hop && motion.feet.some(foot => foot.y <= ANKLE + 0.004)
      if (!planted || track.cooldown > 0) {
        track.approach.set(0, 0, 0)
        continue
      }
      const speed = vel.length()
      const peak = track.approach.length()
      const stop = peak - speed >= 2.2
      const cut = speed > 1.8 && vel.dot(track.approach) < 0.64 * speed * peak
      if (track.age <= 0.125 && peak >= 3.3 && (stop || cut)) {
        const pressure = clamp(0.38 + 0.32 * (peak - 3.3) + 0.12 * (track.approach.distanceTo(vel) - 2.2))
        emit('shoe', { pressure, opponent: i === 1, step: ++track.count })
        track.cooldown = 0.42
        track.approach.set(0, 0, 0)
      } else if (track.age > 0.125 || speed > peak || vel.dot(track.approach) >= 0.99 * peak * peak) {
        track.approach.copy(vel)
        track.age = 0
      }
    }
  }
}

// A rubber sole alternately grips and slips. Excite a narrow, irregular
// resonance in short pulses, with no continuous air noise or footstep bed.
export function shoeSample(rate, pressure, variant = 0) {
  const samples = new Float32Array(Math.ceil(rate * 0.18))
  const duration = 0.047 + 0.096 * pressure
  const tau = Math.PI * 2
  const damping = Math.exp(-tau * 15 / rate)
  const pitch = 1440 + 123 * variant
  let seed = 137 + 7123 * variant, jitter = 0, y1 = 0, y2 = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    if (t >= duration) break
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    jitter += (noise - jitter) * (350 / rate)
    const hz = pitch + 680 * jitter + 130 * Math.exp(-t * 90)
    const pole = 2 * damping * Math.cos(tau * hz / rate)
    const ring = pole * y1 - damping * damping * y2 + (1 - damping) * noise
    y2 = y1
    y1 = ring
    const pulse = 0.75 + 0.25 * Math.sin(tau * (31 + variant * 4) * t)
    const envelope = (1 - Math.exp(-t * 680)) * clamp((duration - t) / 0.029)
    samples[i] = envelope * pulse * Math.tanh(13 * ring) * (0.25 + 0.31 * pressure)
  }
  return samples
}
