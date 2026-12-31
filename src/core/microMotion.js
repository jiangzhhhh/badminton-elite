import { lerp, smooth } from './math.js'

// 1D gradient noise with Perlin's quintic fade. Independent time offsets
// avoid synchronizing the athletes or consuming the match random stream.
function gradient(k) {
  const mixed = Math.imul(k, 0x45d9f3b)
  const hash = Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b)
  return (hash < 0 ? -1 : 1) * (1 + ((hash >>> 16) & 7) / 7)
}

function noise(time) {
  const k = Math.floor(time), u = time - k
  const fade = u ** 3 * (u * (6 * u - 15) + 10)
  return lerp(gradient(k) * u, gradient(k + 1) * (u - 1), fade)
}

export function microMotion(time, index, motion, speed) {
  const t = time * (index ? 1.07 : 1)
  const seed = index ? 387.39 : 53.16
  // Keep the exact strike, follow-through and flight path intact.
  const free = motion.phase === 'serve' ? smooth(-motion.age, 0.05, 0.17) : smooth(Math.abs(motion.age), 0.15, 0.42)
  const amount = free * (1 - 0.8 * smooth(speed, 0.25, 3)) * (1 - smooth(motion.height, 0, 0.04))
  const breath = Math.sin(t * 2.48 + seed + 0.65 * noise(seed + t * 0.44))
  return {
    shift: amount * noise(seed + 17 + t * 0.91),
    lean: amount * noise(seed + 42 + t * 0.69),
    breath: amount * breath,
    grip: amount * (0.68 * noise(seed + 71 + t * 1.8) + 0.32 * noise(seed + 9 + t * 3.4)),
  }
}
