import { corkDirection } from '../core/strike.js'
import { V, mirror, smooth } from '../core/math.js'
import { matchCamera, followMatch } from '../arena/camera.js'
import { Match } from '../core/match.js'
import { attackPlacement, bodyShot, onTorso, pickLanding, placement, targetArea } from '../core/placement.js'
import { matchPose } from '../arena/matchPose.js'
import { Paint, ice, lime, white, fire } from './paint.js'

export function arcade(canvas, c, engine, audio) {
  const p = new Paint(c),
    project = engine.glass.project
  let g = new Match(),
    w,
    h,
    u,
    bottom,
    pointer,
    chest,
    press,
    floorOnly,
    preview,
    paused = false,
    sound = true,
    previous = 0,
    clock = 0
  let serviceFade, firstPick, down, lastTap, focusAt = 0
  let lastImpact = -1,
    camera
  try {
    sound = localStorage.getItem('aeris.sound') !== 'off'
  } catch {}
  const resize = () => {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    const css = getComputedStyle(canvas)
    clear()
    camera = matchCamera(w / h, g)
    bottom = h - (parseFloat(css.getPropertyValue('--safe-bottom')) || 0)
    u = Math.min(w / 850, h / 660, 1.42)
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3600000 / (w * h)))
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    engine.resize(w, h, Math.min(ratio, Math.sqrt(1600000 / (w * h))))
    engine.glass.set(camera)
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  function clear() {
    pointer = preview = down = lastTap = null
  }
  const serving = () => g.phase === 'serve' && !g.server
  const area = () => targetArea(serving(), g.ball.p.z)
  function aim(e) {
    if (pointer !== e.pointerId) return
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) down.drag = true
    // A short tap stays attached to the moving player until release.
    if (preview?.body && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 10) return
    const height = g.players[0].motion.plan?.point.y
    const shot = !floorOnly && g.phase === 'live' && !g.receiver && bodyShot(height)
    if (shot && chest && onTorso(e.clientX, e.clientY, chest, u)) {
      if (!preview?.body) press = { x: e.clientX, y: e.clientY }
      preview = shot
      return
    }
    const target = pickLanding(engine.glass, e.clientX, e.clientY, area())
    preview = g.canPreselect ? { target } : placement(target, height, serving())
  }
  function pause() {
    clear()
    if (g.phase === 'live' || g.phase === 'serve') paused = !paused
  }
  function reset() {
    clear()
    serviceFade = firstPick = null
    g = new Match()
    paused = false
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    audio.unlock()
    if (!e.isPrimary) {
      pause()
      return
    }
    if (e.button !== 0) return
    if (paused) return pause()
    if (g.phase === 'over') return reset()
    if (g.phase !== 'live' && !(g.phase === 'serve' && (g.server || !g.buffer))) return
    // Commit on the second press. A moving camera must not shift the
    // first world-space target, and the first tap never waits for a timer.
    const first = lastTap
    lastTap = null
    if (!serving() && first && first.device === e.pointerType &&
        e.timeStamp - first.time <= 330 &&
        Math.hypot(e.clientX - first.x, e.clientY - first.y) <= (e.pointerType === 'touch' ? 36 : 18)) {
      const command = g.canPreselect
        ? { target: first.selection.target, attack: true }
        : attackPlacement(first.selection, g.players[0].motion.plan.point.y)
      if (command) {
        focusAt = clock
        g.input(command)
      }
      return
    }
    down = { x: e.clientX, y: e.clientY, time: e.timeStamp }
    canvas.setPointerCapture(e.pointerId)
    floorOnly = g.canPreselect
    pointer = e.pointerId
    aim(e)
  })
  canvas.addEventListener('pointermove', aim)
  canvas.addEventListener('pointerup', (e) => {
    if (pointer !== e.pointerId) return
    aim(e)
    let tap
    if (serving()) {
      serviceFade = { bounds: area(), start: clock }
      g.queueServe(preview)
    } else {
      firstPick ??= clock
      g.input(preview)
      if (!down.drag && e.timeStamp - down.time < 250) {
        tap = { x: e.clientX, y: e.clientY, time: e.timeStamp, device: e.pointerType, selection: preview }
      }
    }
    clear()
    lastTap = tap
  })
  for (const event of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, (e) => {
      if (pointer === e.pointerId) clear()
    })
  }
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    pause()
  })
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.code === 'Escape') pause()
    if (e.code === 'KeyR' && paused) reset()
    if (e.code === 'KeyM') {
      sound = !sound
      audio.set(sound)
      if (sound) audio.unlock()
      try {
        localStorage.setItem('aeris.sound', sound ? 'on' : 'off')
      } catch {}
    }
  })
  window.addEventListener('blur', () => {
    clear()
    if (g.phase === 'live') paused = true
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clear()
      if (g.phase === 'live') paused = true
    }
    previous = 0
  })
  const center = (s, x, y, size, color = white, weight = 700) =>
    p.text(s, x, y, size, color, weight, 'center')
  function highlight({ near, far, left, right }, opacity, service) {
    if (opacity <= 0) return
    c.save()
    c.globalAlpha = opacity
    const corners = [[near,left], [far,left], [far,right], [near,right]]
      .map(([x,z]) => project(V(x, 0, z)))
    p.line([...corners, corners[0]], '#d5ff4ac9', 1.7 * u)
    c.fillStyle = service ? '#d5ff4a30' : '#d5ff4a10'
    c.fill()
    if (service && !preview && !serviceFade) {
      const x = (near + far) / 2, z = (left + right) / 2
      const [cx, cy] = project(V(x, 0, z))
      p.circle(cx, cy, (12 + 4 * Math.sin(clock * 4)) * u, null, lime, 2 * u)
      p.circle(cx, cy, 4 * u, lime)
    }
    c.restore()
  }
  function scene() {
    const red = matchPose(g, 1, false)
    const image = engine.draw({
      camera,
      left: matchPose(g, 0, false),
      red,
      ball: g.ball,
      score: g.score,
      corkDirection: corkDirection(g.last?.incoming, g.ball.v, g.time, g.last?.tumble),
      size: 1.85,
    })
    c.drawImage(image, 0, 0, w, h)
    p.begin(w, h, u)
    const live = g.phase === 'live'
    // Keep the original diagonal while it fades. The selectable area
    // changes to the full half as soon as the serve leaves the racket.
    if (serviceFade) {
      const opacity = 1 - smooth(clock - serviceFade.start, 0, 0.6)
      highlight(serviceFade.bounds, opacity, true)
      if (!opacity) serviceFade = null
    } else if (serving() && !g.buffer) highlight(area(), 1, true)
    if (live || g.canPreselect) {
      const opacity = firstPick == null ? 1 : 1 - smooth(clock - firstPick, 0, 0.85)
      highlight(area(), opacity, false)
    }
    chest = project(mirror(red.pelvis.clone().lerp(red.neck, 0.66)))
    const selected = preview ?? (g.canPreselect ? null : g.buffer)
    const attack = selected ? selected.attack : g.nextAttack
    const target = selected?.target ?? g.nextTarget
    if (selected?.body || target) {
      const [x, y] = selected?.body ? chest : project(target)
      if (attack) {
        const r = (26 - 13 * smooth(clock - focusAt, 0, 0.21)) * u
        const arm = 8 * u
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
          const cx = x + dx * r, cy = y + dy * r
          const corner = [[cx - dx * arm, cy], [cx, cy], [cx, cy - dy * arm]]
          p.line(corner, '#07192999', 4 * u)
          p.line(corner, fire, 2.5 * u)
        }
        p.circle(x, y, 3.5 * u, fire, '#07192999', u)
      } else {
        p.circle(x, y, 16 * u, '#07192988', lime, 2 * u)
        p.circle(x, y, 5 * u, lime)
      }
    }
    p.gradient(bottom - 145 * u, h, '#03101b00', '#03101bb0')
    if (paused || g.phase === 'over') {
      const over = g.phase === 'over'
      p.box(0, 0, w, h, 0, '#02101fc9')
      center(over ? (g.server ? '对手获胜' : '比赛胜利') : '已暂停', w / 2, h / 2 - 22 * u, 30, lime)
      center(over ? '轻点再来一局' : '轻点继续比赛', w / 2, h / 2 + 24 * u, 17)
      return
    }
    if (g.phase === 'point') {
      const title = g.server ? '对手得分' : '你得分'
      p.box(w / 2 - 133 * u, h * 0.39 - 50 * u, 266 * u, 100 * u, 23 * u, '#071929ec')
      center(title, w / 2, h * 0.39 - 13 * u, 27, g.server ? fire : lime)
      center(
        g.reason + '   /   ' + g.rally + ' 拍' + (Math.max(...g.score) === 10 ? '   /   局点' : ''),
        w / 2,
        h * 0.39 + 24 * u,
        16
      )
      return
    }
    let message = ''
    if (serving()) message = g.buffer ? '发球' : preview ? '松开发球' : '点击对角区发球'
    else if (!live) message = '对手发球'
    if (message) {
      const y = bottom - 45 * u
      p.box(w / 2 - 103 * u, y - 20 * u, 206 * u, 40 * u, 20 * u, '#041827dc')
      center(message, w / 2, y, 16, serving() ? lime : white)
    }
    if (serving() && !g.score[0] && !g.score[1]) {
      const touch = matchMedia('(pointer: coarse)').matches
      center(touch ? '双指轻点暂停' : '右键暂停', w / 2, bottom - 13 * u, 12, '#ffffffbc')
    }
  }
  function frame(now) {
    requestAnimationFrame(frame)
    if (!engine.panorama.image?.complete || !w || document.hidden) return
    const dt = previous ? Math.min((now - previous) / 1000, 0.095) : 0
    previous = now
    if (!paused) {
      clock += dt
      // Stop on either hit and show the solved impact before release.
      if (clock - lastImpact >= 0.032) {
        for (let left = dt; left > 0 && !g.events.length; left -= 1 / 120) {
          g.step(Math.min(left, 1 / 120))
        }
      }
      for (const event of g.events.splice(0)) {
        audio.emit(event.id, event)
        if (event.applause) audio.emit('applause')
        // A floor drag may span the opponent's contact.
        if (event.id !== 'opponent') clear()
        if (event.id === 'good' || event.id === 'miss') serviceFade = firstPick = null
        if (event.id === 'hit' || event.id === 'opponent') lastImpact = clock
      }
      if (pointer == null) followMatch(camera, g, dt)
    }
    scene()
  }
  requestAnimationFrame(frame)
}
