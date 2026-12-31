// Use the outgoing cork speed in m/s, before aerodynamic drag.
export const smashStrength = speed => Math.max(0, Math.min(1, (speed - 12) / 32))

// Mono impulse response of the cork, string bed, frame and first hall reflections.
// The mixer caches a small set of dynamics. No audio file or network is needed.
export function impactSample(rate, strength, smash = false) {
  const samples = new Float32Array(Math.ceil(rate * 0.32))
  const omega = 2 * Math.PI
  let seed = 71, low = 0, mid = 0
  const snap = 0.32 + 0.84 * strength
  const pitch = 0.94 + 0.14 * strength
  const air = 1 - Math.exp(-omega * 7800 / rate)
  const wood = 1 - Math.exp(-omega * 1750 / rate)
  const blast = smash ? 0.1 + strength : 0
  const body = 1 - Math.exp(-omega * 620 / rate)
  let rumble = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const n = seed / 2147483648 - 1
    mid += air * (n - mid)
    low += wood * (mid - low)
    const transient = (mid - low) * Math.exp(-t * 217) * (1.4 + strength)
    const frame = Math.sin(omega * (195 * t + 0.86 * (1 - Math.exp(-t * 160)))) * Math.exp(-t * 89)
    const ring = Math.sin(omega * pitch * 1130 * t) * Math.exp(-t * 46)
      + 0.51 * Math.sin(omega * pitch * 1733 * t) * Math.exp(-t * 82)
      + 0.33 * Math.sin(omega * pitch * 2681 * t) * Math.exp(-t * 125)
    const attack = 1 - Math.exp(-t * 6000)
    let signal = snap * (transient + 0.66 * frame + 0.48 * ring + low * Math.exp(-t * 64))
    if (blast) {
      // A sharp pressure front opens into a pitched-down thump and a
      // diffuse burst. The second harmonic carries on small speakers.
      rumble += body * (low - rumble)
      const phase = omega * ((137 - 46 * strength) * t + 1.88 * (1 - Math.exp(-t * 103)))
      const thump = (Math.sin(phase) + 0.46 * Math.sin(2 * phase)) * Math.exp(-t * (85 - 45 * strength))
      const crack = (mid - low) * 1.7 * Math.exp(-t * 124)
      const burst = (3.8 * rumble + 1.5 * (mid - low)) * Math.exp(-t * (68 - 38 * strength))
      signal += blast * (crack + thump + burst)
    }
    samples[i] = Math.tanh(attack * signal)
  }
  for (const [delay, gain] of [[0.023, 0.14], [0.041, 0.11], [0.073, 0.075], [0.107, 0.048]]) {
    const lag = Math.round(delay * rate)
    for (let i = lag; i < samples.length; i++) samples[i] += gain * samples[i - lag]
  }
  if (smash) {
    // Leave room for simultaneous shoe sounds and fade the reflected tail.
    for (let i = 0; i < samples.length; i++) {
      const fade = Math.min(1, (samples.length - 1 - i) / (rate * 0.025))
      samples[i] = 0.94 * Math.tanh(samples[i] * 1.35) * fade
    }
  }
  return samples
}
