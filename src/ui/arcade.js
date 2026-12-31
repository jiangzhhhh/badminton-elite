import { corkDirection } from '../core/strike.js'
import { V, mirror } from '../core/math.js'
import { matchCamera, followMatch } from '../arena/camera.js'
import { Match, names } from '../core/match.js'
import { bodyShot, onTorso, pickLanding, placement, targetArea } from '../core/placement.js'
import { matchPose } from '../arena/matchPose.js'
import { Paint, ice, lime, white, fire } from './paint.js'

export function arcade(canvas, c, engine, audio) {
  const p = new Paint(c),
    project = engine.glass.project
  let g = new Match(),
    w,
    h,
    u,
    top,
    bottom,
    pointer,
    chest,
    press,
    preview,
    paused = false,
    sound = true,
    previous = 0,
    clock = 0
  let notice = '',
    until = 0,
    lastImpact = -1,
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
    top = parseFloat(css.getPropertyValue('--safe-top')) || 0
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
    pointer = preview = null
  }
  function notify(s, d = 0.6) {
    notice = s
    until = clock + d
  }
  const serving = () => g.phase === 'serve' && !g.server
  const receiving = () => g.phase === 'live' && !g.receiver && g.flight.over
  const area = () => targetArea(serving(), g.ball.p.z)
  function aim(e) {
    if (pointer !== e.pointerId) return
    // A short tap stays attached to the moving player until release.
    if (preview?.body && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 10) return
    const height = g.players[0].motion.plan?.point.y
    const shot = receiving() && bodyShot(height)
    if (shot && chest && onTorso(e.clientX, e.clientY, chest, u)) {
      if (!preview?.body) press = { x: e.clientX, y: e.clientY }
      preview = shot
      return
    }
    const target = pickLanding(engine.glass, e.clientX, e.clientY, area())
    preview = placement(target, g.players[0].motion.plan?.point.y, serving())
  }
  function pause() {
    clear()
    if (g.phase === 'live' || g.phase === 'serve') paused = !paused
  }
  function reset() {
    clear()
    g = new Match()
    paused = false
    until = 0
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
    if ((!serving() || g.buffer) && !receiving()) return
    canvas.setPointerCapture(e.pointerId)
    pointer = e.pointerId
    aim(e)
  })
  canvas.addEventListener('pointermove', aim)
  canvas.addEventListener('pointerup', (e) => {
    if (pointer !== e.pointerId) return
    aim(e)
    if (serving()) g.queueServe(preview)
    else g.input(preview)
    clear()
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
  function ring(v, r, color, fill) {
    const points = []
    for (let j = 0; j <= 48; j++) {
      const a = (j * Math.PI) / 24
      points.push(project(V(v.x + r * Math.cos(a), 0.025, v.z + r * Math.sin(a))))
    }
    p.line(points, color, 2 * u)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
  }
  function highlight() {
    const { near, far, left, right } = area()
    const corners = [[near,left], [far,left], [far,right], [near,right]]
      .map(([x,z]) => project(V(x, 0, z)))
    p.line([...corners, corners[0]], '#d5ff4ac9', 1.7 * u)
    c.fillStyle = serving() ? '#d5ff4a30' : '#d5ff4a10'
    c.fill()
    if (serving() && !preview && !g.buffer) {
      const x = (near + far) / 2, z = (left + right) / 2
      const [cx, cy] = project(V(x, 0, z))
      p.circle(cx, cy, (12 + 4 * Math.sin(clock * 4)) * u, null, lime, 2 * u)
      p.circle(cx, cy, 4 * u, lime)
    }
  }
  function scene() {
    const red = matchPose(g, 1, false)
    const image = engine.draw({
      camera,
      left: matchPose(g, 0, false),
      red,
      ball: g.ball,
      corkDirection: corkDirection(g.last?.incoming, g.ball.v, g.time),
      size: 1.85,
    })
    c.drawImage(image, 0, 0, w, h)
    p.begin(w, h, u)
    const live = g.phase === 'live',
      receive = live && !g.receiver
    if (serving() || receiving()) highlight()
    if (live) {
      const f = g.flight
      ring(f.land.p, 0.3, receive ? '#ffda76' : white, '#ffffff25')
    }
    ring(g.players[0].p, 0.5, g.canHit() && receive ? lime : ice, '#68faff16')
    const selected = preview ?? g.buffer
    chest = project(mirror(red.pelvis.clone().lerp(red.neck, 0.66)))
    const available = receiving() && bodyShot(g.players[0].motion.plan?.point.y)
    if (available && (!selected || selected.body)) {
      const [x, y] = chest
      const r = 17 * u
      const color = selected ? lime : '#ffffffad'
      for (const side of [-1, 1]) {
        const edge = x + side * r
        p.line([[edge - side * 5 * u, y - r / 2], [edge, y - r / 2],
          [edge, y + r / 2], [edge - side * 5 * u, y + r / 2]], color, 2 * u)
      }
      if (selected) {
        const label = selected.type === 'smash' ? '追身杀' : '追身抽'
        const cx = x + (x < w / 2 ? 1 : -1) * 78 * u
        p.box(cx - 35 * u, y - 13 * u, 70 * u, 26 * u, 13 * u, '#071929ee')
        center(label, cx, y, 14, lime)
      }
    }
    if (selected?.target) {
      const [x, y] = project(selected.target)
      p.circle(x, y, 16 * u, '#07192988', lime, 2 * u)
      p.circle(x, y, 5 * u, lime)
      const label = serving() ? (selected.type === 'drop' ? '短发球' : '高发球') : names[selected.type]
      const ly = Math.max(top + 90 * u, y - (preview ? 60 : 36) * u)
      p.box(x - 35 * u, ly - 13 * u, 70 * u, 26 * u, 13 * u, '#071929ee')
      center(label, x, ly, 14, lime)
    }
    const [, by] = project(g.ball.p)
    p.gradient(0, top + 123 * u, '#03101be6', '#04152500')
    p.gradient(bottom - 145 * u, h, '#03101b00', '#03101bb0')
    const y = top + 41 * u
    p.text('AERIS', 25 * u, y, 25, white, 900, 'left', 'italic')
    p.text(' /  11 分制', 108 * u, y, 13, lime, 750)
    const scoreX = w / 2
    if (by < top + 80 * u && live) c.globalAlpha = 0.23
    p.box(scoreX - 166 * u, y - 24 * u, 332 * u, 48 * u, 24 * u, '#061526ed', '#ffffff42')
    for (const i of [0, 1]) {
      const s = i ? 1 : -1,
        color = i ? fire : ice
      center(i ? 'RIVAL' : 'BRISON', w / 2 + s * 98 * u, y, 15, color, 850)
      center(g.score[i], w / 2 + s * 27 * u, y, 26, white, 850)
      if (g.server === i) p.circle(w / 2 + s * 146 * u, y, 4 * u, lime)
    }
    center('·', w / 2, y, 22)
    c.globalAlpha = 1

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
    if (clock < until) message = notice
    else if (serving()) message = g.buffer ? '发球' : preview ? '松开发球' : '点击对角区发球'
    else if (!live) message = '对手发球'
    else if (receiving()) message = preview ? '松手确认' : g.buffer ? '已瞄准 · 可改点' : '点击对方半场回球'
    if (message) {
      const y = bottom - 45 * u
      p.box(w / 2 - 103 * u, y - 20 * u, 206 * u, 40 * u, 20 * u, '#041827dc')
      center(message, w / 2, y, 16, serving() || receive ? lime : white)
    }
    if (available && !selected && !paused) center('点对手上身打追身球', w / 2, bottom - 13 * u, 12, '#ffffffcc')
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
        clear()
        until = 0
        if (event.id === 'hit' || event.id === 'opponent') {
          lastImpact = clock
          if (event.id === 'hit') notify(names[event.type], 0.4)
        }
      }
      if (pointer == null) followMatch(camera, g, dt)
    }
    scene()
  }
  requestAnimationFrame(frame)
}
