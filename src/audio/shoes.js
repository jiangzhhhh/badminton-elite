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

// Filtered sole contact and floor resonance. Only a loaded stop excites
// a narrow rubber resonance, driven by noise rather than a pitched glide.
export function shoeSample(rate, pressure, variant = 0) {
  const samples = new Float32Array(Math.ceil(rate * 0.18))
  const grip = clamp((pressure - 0.5) / 0.5)
  const duration = 0.065 + 0.075 * pressure
  const tau = Math.PI * 2
  const filter = hz => 1 - Math.exp(-tau * hz / rate)
  const sole = filter(310 + 35 * variant), cloth = filter(1700 + 120 * variant)
  const floor = filter(96), damping = Math.exp(-tau * 40 / rate)
  const pole = 2 * damping * Math.cos(tau * (1170 + 131 * variant) / rate)
  let seed = 137 + 7123 * variant, low = 0, mid = 0, high = 0, y1 = 0, y2 = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    if (t >= duration) break
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    high += cloth * (noise - high)
    mid += sole * (high - mid)
    low += floor * (mid - low)
    const ring = pole * y1 - damping * damping * y2 + (1 - damping) * noise
    y2 = y1
    y1 = ring
    const floorTone = Math.sin(tau * ((121 + 8 * variant) * t + 0.32 * (1 - Math.exp(-t * 135))))
    const tap = ((mid - low) * 0.92 + 0.105 * floorTone) * Math.exp(-t * 44)
    const brush = (high - mid) * (0.09 + 0.16 * pressure) * Math.exp(-t * 21)
    const skid = grip * 0.82 * ring * Math.sin(Math.PI * t / duration) ** 2
    const envelope = (1 - Math.exp(-t * 470)) * clamp((duration - t) / 0.024)
    samples[i] = envelope * (tap + brush + skid) * (0.65 + 0.5 * pressure)
  }
  return samples
}
