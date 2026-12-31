import { ANKLE } from '../core/movement.js'
import { clamp } from '../core/math.js'

// Observe the animated shoes at simulation frequency. Never put a footfall
// into the match event queue, which stops the clock and clears the aim.
export function shoeSounds(emit) {
  const tracks = new WeakMap()
  return (game, dt) => {
    if (game.phase !== 'live') return
    for (const [i, { motion, vel }] of game.players.entries()) {
      let track = tracks.get(motion)
      if (!track) {
        track = { raised: [false, false], previous: vel.clone(), cooldown: 0, count: 0 }
        tracks.set(motion, track)
      }
      track.cooldown -= dt
      let landed = false
      for (const [k, foot] of motion.feet.entries()) {
        const lift = foot.y - ANKLE
        if (lift > 0.015) track.raised[k] = true
        if (track.raised[k] && lift < 0.004 && !motion.takeoff && !motion.hop) {
          track.raised[k] = false
          landed = true
        }
      }
      // Compare with recent travel to catch a braking step even when
      // horizontal speed has already fallen close to zero at touchdown.
      const speed = vel.length()
      const previous = track.previous.length()
      const brake = Math.max(0, track.previous.distanceTo(vel) - Math.max(0, speed - previous))
      track.previous.lerp(vel, 1 - Math.exp(-dt / 0.09))
      if (!landed || track.cooldown > 0 || Math.max(speed, previous) < 0.85) continue
      const pressure = clamp(0.11 * speed + 0.36 * brake + (motion.step === 'lunge' ? 0.22 : 0))
      emit('shoe', { pressure, opponent: i === 1, step: ++track.count })
      track.cooldown = 0.15
    }
  }
}

// Short scuff underneath an intermittent rubber squeak. More load holds
// the stick-slip vibration longer. Local noise keeps match randomness intact.
export function shoeSample(rate, pressure) {
  const samples = new Float32Array(Math.ceil(rate * 0.18))
  const duration = 0.053 + 0.105 * pressure
  let seed = 137, phase = 0, low = 0, rough = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate, u = t / duration
    if (u >= 1) break
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += (noise - low) * 0.09
    rough += (noise - rough) * 0.55
    const scuff = (rough - low) * Math.exp(-t * 35)
    const hz = 930 + 460 * Math.sin(Math.PI * u) + 140 * pressure + 310 * low
    phase += 2 * Math.PI * hz / rate
    const chatter = 0.66 + 0.34 * Math.sin(2 * Math.PI * (44 * t + 95 * t * t))
    const rubber = Math.sin(phase) + 0.36 * Math.sin(2 * phase) + 0.14 * Math.sin(3 * phase)
    const envelope = (1 - Math.exp(-t * 700)) * (1 - u) ** 1.5
    samples[i] = envelope * (0.46 * scuff + (0.02 + 0.41 * pressure ** 2) * chatter * rubber)
  }
  return samples
}
