import { impactSample, smashStrength } from './impact.js'

// Synthesis only. Audio starts after a user gesture, including on iOS Safari.
export function sound() {
  let ctx, master, noise
  let enabled = true, pending = null
  const impacts = new Map()
  const smashes = new Map()
  function playSample(cache, key, generate, rate, volume) {
    if (!cache.has(key)) {
      const waveform = generate(ctx.sampleRate)
      const buffer = ctx.createBuffer(1, waveform.length, ctx.sampleRate)
      buffer.getChannelData(0).set(waveform)
      cache.set(key, buffer)
    }
    const src = ctx.createBufferSource()
    const level = ctx.createGain()
    src.buffer = cache.get(key)
    src.playbackRate.value = rate
    level.gain.value = volume
    src.connect(level).connect(master)
    src.start()
  }
  // Keep only the latest impact while Web Audio starts. Never replay
  // a stale rally when the browser finally grants permission.
  function flushImpact() {
    if (!pending || ctx.state !== 'running') return
    const event = pending
    pending = null
    if (performance.now() - event.time <= 250) emit(event.id, event.data)
  }
  function unlock() {
    if (!enabled || !window.AudioContext) return
    if (!ctx) {
      ctx = new AudioContext()
      ctx.addEventListener('statechange', flushImpact)
      master = ctx.createGain()
      master.gain.value = 0.37
      master.connect(ctx.destination)
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.42, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().then(flushImpact).catch(() => {})
  }
  function tone(hz, end, duration, volume, delay = 0, type = 'sine') {
    const time = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(hz, time)
    osc.frequency.exponentialRampToValueAtTime(end, time + duration)
    gain.gain.setValueAtTime(0.001, time)
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    osc.connect(gain).connect(master)
    osc.start(time)
    osc.stop(time + duration + 0.02)
  }
  function hush(hz, end, duration, volume, rise = 0.01) {
    const time = ctx.currentTime
    const src = ctx.createBufferSource(),
      band = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    src.buffer = noise
    band.type = 'bandpass'
    band.Q.value = 0.87
    band.frequency.setValueAtTime(hz, time)
    band.frequency.exponentialRampToValueAtTime(end, time + duration)
    gain.gain.setValueAtTime(0.001, time)
    gain.gain.exponentialRampToValueAtTime(volume, time + rise)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    src.connect(band).connect(gain).connect(master)
    src.start()
    src.stop(time + duration)
  }
  function emit(id, data) {
    if (!ctx || !enabled || document.hidden) return
    if (ctx.state !== 'running') {
      if (id === 'hit' || id === 'opponent') {
        pending = { id, data, time: performance.now() }
        unlock()
      }
      return
    }
    if (id === 'hit' || id === 'opponent') {
      pending = null
      const smash = data?.type === 'smash' && Number.isFinite(data.exitSpeed)
      const strength = smash ? smashStrength(data.exitSpeed) : (data?.impact ?? 0.5)
      const rate = smash ? 0.94 + 0.1 * strength : 0.96 + 0.06 * (data?.quality ?? 0.8)
      const volume = (id === 'hit' ? 1 : 0.72) * (0.96 + strength * 0.72)
      const levels = smash ? 24 : 8
      const power = Math.round(strength * levels) / levels
      playSample(smash ? smashes : impacts, power, hz => impactSample(hz, power, smash), rate, volume)
    } else if (id === 'applause') {
      hush(980, 1450, 0.42, 0.2, 0.12)
      for (let i = 0; i < 24; i++) {
        const at = i * 0.031 + Math.random() * 0.028
        tone(900 + Math.random() * 550, 270, 0.05, 0.06 * (1 - i / 27), at, 'triangle')
      }
    } else if (id === 'plant') {
      tone(114, 65, 0.08, 0.13)
      hush(820, 395, 0.095, 0.19)
    } else if (id === 'swish') hush(430, 2460, 0.26, 0.29, 0.108)
    else if (id === 'net') hush(1000, 380, 0.24, 0.36)
    else if (id === 'good' || id === 'lock') {
      tone(784, 810, 0.15, 0.18)
      tone(1175, 1185, 0.22, 0.16, 0.061)
      if (id === 'good') tone(1568, 1570, 0.35, 0.14, 0.137)
    } else if (id === 'miss') tone(247, 141, 0.24, 0.16)
    else if (id === 'freeze') tone(713, 890, 0.13, 0.076)
    else if (id === 'reset') hush(1900, 550, 0.17, 0.13)
    else if (id === 'start') tone(535, 870, 0.146, 0.15)
    else if (id === 'tap') tone(618, 520, 0.057, 0.097)
  }
  return {
    unlock,
    restore() {
      if (document.hidden) pending = null
      else if (ctx) unlock()
    },
    emit,
    set(value) {
      enabled = value
      if (!enabled) pending = null
      if (master) master.gain.value = value ? 0.37 : 0
    },
  }
}
