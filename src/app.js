import { arcade } from './ui/arcade.js'
import { coach } from './ui/coach.js'
import { studio } from './ui/studio.js'
import { world } from './arena/world.js'
import { orbitView, betweenViews } from './arena/camera.js'
import { Session } from './core/session.js'
import { smooth } from './core/math.js'
import { HUD } from './ui/hud.js'
import { connect } from './ui/input.js'
import { sound } from './audio/sound.js'

const canvas = document.querySelector('canvas')
const context = canvas.getContext('2d', { alpha: false })
const background = document.createElement('canvas')
const buffer = background.getContext('2d', { alpha: false })
const hud = new HUD(context)
const audio = sound()
const read = (key, fallback) => {
  try {
    return localStorage.getItem('aeris.' + key) ?? fallback
  } catch {
    return fallback
  }
}
const save = (key, value) => {
  try {
    localStorage.setItem('aeris.' + key, value)
  } catch {}
}
const ui = {
  angle: 0,
  drag: null,
  pending: null,
  branch: null,
  high: +read('high', 0),
  sound: read('sound', 'on') === 'on',
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
}
audio.set(ui.sound)
// Touch activation may only be granted on release. Retry synchronously
// in the trusted event, even when the game consumed the press to unpause.
for (const event of ['pointerup', 'touchend', 'click']) {
  canvas.addEventListener(event, audio.unlock, { capture: true, passive: true })
}
document.addEventListener('visibilitychange', audio.restore)
window.addEventListener('pageshow', audio.restore)
window.addEventListener('focus', audio.restore)
const game = new Session({
  best: +read('best', 0),
  event(id, data) {
    if (id === 'record') save('best', data)
    if (id === 'score' && data.length === 6) {
      ui.high = Math.max(
        ui.high,
        data.reduce((a, b) => a + b, 0)
      )
      save('high', ui.high)
    }
    audio.emit(id, data)
  },
})
if (new URLSearchParams(location.search).get('mode') === 'serve') game.changeMode('serve')

function welcome(message = '') {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  canvas.width = w
  canvas.height = h
  const grad = context.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#0b2d3a')
  grad.addColorStop(1, '#06101e')
  context.fillStyle = grad
  context.fillRect(0, 0, w, h)
  context.save()
  context.translate(w * 0.5, h * 0.5)
  context.textAlign = 'center'
  context.fillStyle = '#f6ffff'
  context.font = 'italic 900 25px sans-serif'
  context.fillText('BADMINTON', 0, 8)
  if (message) {
    context.font = '16px system-ui'
    context.fillText(message, 0, 54, w * 0.91)
  }
  context.restore()
}
welcome()
let engine
try {
  engine = world()
} catch (error) {
  welcome('请开启硬件加速，用支持 WebGL 2 的浏览器打开。')
  throw error
}
const mode = new URLSearchParams(location.search).get('mode')
if (!mode || mode === 'match') arcade(canvas, context, engine, audio)
else if (mode === 'coach') coach(canvas, context, engine, audio)
else if (mode === 'studio') studio(canvas, context, engine, audio)
else classic()

function classic() {
  let dirty = true,
    last = 0,
    lastPaint = 0,
    recent = 0,
    held,
    camera,
    lastAngle = 0,
    blend,
    started = false
  let slowFrames = 0,
    lowPower = false,
    highDpi = 1,
    lowDpi = 1,
    quality = 1
  function refresh() {
    dirty = true
    recent = performance.now()
  }
  function notify(text) {
    ui.toast = { text, t: performance.now() }
    refresh()
  }
  const flush = connect(canvas, ui, game, hud, engine.glass, audio, refresh, notify)
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const style = getComputedStyle(canvas)
    const inset = (side) => parseFloat(style.getPropertyValue('--safe-' + side)) || 0
    ui.insets = { left: inset('left'), right: inset('right'), top: inset('top'), bottom: inset('bottom') }
    ui.width = w
    ui.height = h
    ui.ratio = Math.min(devicePixelRatio || 1, 2.5, Math.sqrt(4050000 / (w * h)))
    highDpi = Math.min(ui.ratio, Math.sqrt(2500000 / (w * h)))
    lowDpi = Math.min(highDpi, Math.sqrt(950000 / (w * h)))
    quality = highDpi
    if (!started) welcome()
    else sizeBuffers()
    engine.resize(w, h, quality)
    ui.drag = null
    ui.pending = null
    held = null
    blend = null
    refresh()
  }
  function sizeBuffers() {
    const { width: w, height: h, ratio } = ui
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    background.width = canvas.width
    background.height = canvas.height
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ['play', 'film'].includes(game.phase)) game.paused = true
    last = 0
    refresh()
  })
  engine.renderer.domElement.addEventListener('webglcontextrestored', () => {
    held = null
    refresh()
  })
  const moving = () => !game.paused && !game.menu && !['edit', 'result'].includes(game.phase)
  function draw(now) {
    const { width: w, height: h } = ui
    const key = game.round
    const stamp = [game.phase, game.time, ui.angle, ui.orbit, game.overlay].join()
    const frame = game.frame()
    if (camera && (ui.angle !== lastAngle || ui.recenter) && !ui.reduced) blend = { from: camera, at: now }
    lastAngle = ui.angle
    ui.recenter = false
    const dpi = lowPower && (moving() || ui.drag?.moved || blend) ? lowDpi : highDpi
    if (dpi !== quality) {
      quality = dpi
      engine.resize(w, h, dpi)
      held = null
    }
    let src = background
    if (
      !held ||
      key !== held.key ||
      stamp !== held.stamp ||
      blend ||
      game.phase === 'rewind' ||
      game.phase === 'setup'
    ) {
      camera = orbitView(game, w / h, ui)
      if (blend) {
        const k = smooth(now, blend.at, blend.at + 375)
        camera = betweenViews(blend.from, camera, k)
        if (k >= 1 || ui.drag?.moved) blend = null
      }
      const size = game.phase === 'edit' ? 1.94 : 1.68
      const source = engine.draw({ ...frame, camera, size })
      if (moving() || blend || ui.drag?.moved) {
        src = source
        held = null
      } else {
        buffer.drawImage(source, 0, 0, canvas.width, canvas.height)
        held = { key, stamp }
      }
    }
    context.drawImage(src, 0, 0, w, h)
    hud.draw(game, ui, engine.glass, frame, now)
    ui.scale = hud.u
    lastPaint = now
    dirty = false
  }
  function frame(now) {
    requestAnimationFrame(frame)
    if (!engine.panorama.image?.complete || !ui.width || document.hidden) return
    if (!started) {
      started = true
      sizeBuffers()
    }
    flush()
    const elapsed = last ? (now - last) / 1000 : 0
    last = now
    const active = moving()
    if (active && !lowPower) {
      if (elapsed > 0.036) slowFrames++
      else slowFrames = Math.max(0, slowFrames - 1)
      if (slowFrames > 9) lowPower = true
    }
    game.step(Math.min(0.067, elapsed))
    if (active) {
      dirty = true
      recent = now
    }
    const animate = !ui.reduced && now - recent < 7800 && game.phase === 'edit' && !game.menu
    if (dirty || blend || ((animate || ui.toast) && now - lastPaint > 32)) draw(now)
    if (ui.toast && now - ui.toast.t >= 1400) {
      ui.toast = null
      refresh()
    }
  }
  requestAnimationFrame(frame)
}
