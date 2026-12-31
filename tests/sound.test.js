import test from 'node:test'
import assert from 'node:assert/strict'
import { sound } from '../src/audio/sound.js'

test('deferred impact plays once, never after expiry, mute or leaving the page', async t => {
  let ctx, now = 0, plays = 0
  class Context extends EventTarget {
    state = 'suspended'
    sampleRate = 44100
    constructor() { super(); ctx = this }
    createGain() { return { gain: {}, connect() {} } }
    createBuffer(_, size) { return { getChannelData: () => new Float32Array(size) } }
    createBufferSource() {
      return { playbackRate: {}, connect: next => next, start: () => { plays++ } }
    }
    async resume() {}
    run() {
      this.state = 'running'
      this.dispatchEvent(new Event('statechange'))
    }
  }
  t.mock.method(performance, 'now', () => now)
  globalThis.window = { AudioContext: Context }
  globalThis.AudioContext = Context
  globalThis.document = { hidden: false }
  t.after(() => {
    delete globalThis.window
    delete globalThis.AudioContext
    delete globalThis.document
  })
  const audio = sound()
  audio.unlock()
  audio.emit('hit')
  now += 70
  ctx.run()
  await Promise.resolve()
  assert.equal(plays, 1)
  for (const cancel of [
    () => { now += 251 },
    () => { audio.set(false); audio.set(true) },
    () => { document.hidden = true; audio.restore(); document.hidden = false },
  ]) {
    ctx.state = 'interrupted'
    audio.emit('opponent')
    cancel()
    ctx.run()
    assert.equal(plays, 1)
  }
})
