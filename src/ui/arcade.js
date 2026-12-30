import { V, clamp } from '../core/math.js'
import { sample } from '../core/flight.js'
import { Match, gesture, names, targetFor } from '../core/match.js'
import { matchPose } from '../arena/matchPose.js'
import { Paint, ice, lime, white, ink, fire } from './paint.js'

export function arcade(canvas, c, engine, audio) {
  const p = new Paint(c),
    project = engine.glass.project
  let g = new Match(),
    w,
    h,
    u,
    top,
    bottom,
    stick,
    attack,
    paused = false,
    sound = true,
    previous = 0,
    clock = 0
  let notice = '',
    until = 0,
    flash = -1
  try {
    sound = localStorage.getItem('aeris.sound') !== 'off'
  } catch {}
  const keys = new Set()
  const resize = () => {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    const css = getComputedStyle(canvas)
    top = parseFloat(css.getPropertyValue('--safe-top')) || 0
    bottom = h - (parseFloat(css.getPropertyValue('--safe-bottom')) || 0)
    u = Math.min(w / 850, h / 660, 1.42)
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3600000 / (w * h)))
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    engine.resize(w, h, Math.min(ratio, Math.sqrt(1600000 / (w * h))))
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  const clear = () => {
    stick = attack = null
    keys.clear()
  }
  const direction = () =>
    stick
      ? V(-stick.dy, 0, stick.dx)
          .multiplyScalar(1 / (50 * u))
          .clampLength(0, 1)
      : V(
          +keys.has('ArrowUp') - keys.has('ArrowDown'),
          0,
          +keys.has('ArrowRight') - keys.has('ArrowLeft')
        ).normalize()
  const command = () => gesture(attack.dx / u, attack.dy / u, clock - attack.start)
  function notify(s, d = 0.6) {
    notice = s
    until = clock + d
  }
  function strike() {
    if (!attack) return
    const cmd = command()
    if (g.phase === 'live' && g.receiver === 1) notify('等对手回球')
    else if (g.phase === 'live' && !g.swingOpen) notify('太早了 · 再挥一次')
    g.input(cmd)
    attack = null
  }
  function action(id) {
    clear()
    if (id === 'pause') paused = !paused
    if (id === 'reset') {
      g = new Match()
      paused = false
      until = 0
    }
    if (id === 'sound') {
      sound = !sound
      audio.set(sound)
      audio.unlock()
      try {
        localStorage.setItem('aeris.sound', sound ? 'on' : 'off')
      } catch {}
    }
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    audio.unlock()
    const x = e.clientX,
      y = e.clientY
    const hit = p.pick(x, y)
    if (hit) {
      action(hit.id)
      return
    }
    if (paused || g.phase === 'over' || g.phase === 'point') return
    canvas.setPointerCapture(e.pointerId)
    const d = { id: e.pointerId, x, y, dx: 0, dy: 0, start: clock }
    if (x < w * 0.46 && !stick) stick = d
    else if (!attack && (x >= w * 0.46 || e.pointerType === 'mouse')) attack = d
  })
  function motion(e) {
    for (const d of [attack, stick])
      if (d && d.id === e.pointerId) {
        d.dx = e.clientX - d.x
        d.dy = e.clientY - d.y
      }
  }
  canvas.addEventListener('pointermove', motion)
  canvas.addEventListener('pointerup', (e) => {
    motion(e)
    if (stick?.id === e.pointerId) stick = null
    if (attack?.id === e.pointerId) strike()
  })
  canvas.addEventListener('pointercancel', clear)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return
    audio.unlock()
    if (e.code === 'Escape' && g.phase !== 'over') action('pause')
    if (paused) return
    keys.add(e.code)
    if (e.code === 'Space') {
      if (g.phase === 'over') action('reset')
      else if (!attack) attack = { x: w - 142 * u, y: bottom - 140 * u, dx: 0, dy: 0, start: clock }
    }
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (e.code === 'Space' && attack && !attack.id) strike()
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
  function scene() {
    const camera = {
      eye: V(-12.55, 6.75, 0),
      yaw: Math.PI / 2,
      down: 0.535,
      focus: Math.min(1.144, (w / h) * 1.04),
    }
    const image = engine.draw({
      camera,
      left: matchPose(g, 0, !!attack),
      red: matchPose(g, 1, false),
      ball: g.ball,
      size: 1.85,
    })
    c.drawImage(image, 0, 0, w, h)
    p.begin(w, h, u)
    const live = g.phase === 'live',
      receive = live && !g.receiver
    if (live) {
      const f = g.flight
      ring(f.land.p, 0.3, receive ? '#ffda76' : white, '#ffffff25')
      if (receive && f.over && stick && g.goal.distanceTo(g.players[0].p) > 0.65) {
        const start = project(g.players[0].p),
          end = project(g.goal)
        p.line([start, end], ice, 2 * u, [5 * u, 6 * u])
        ring(g.goal, 0.28, ice, '#68faff24')
      }
      const trail = []
      for (let j = 10; j >= 0; j--) trail.push(project(sample(f, g.time - j * 0.012).p))
      p.line(trail, '#fff18988', 4 * u)
      p.line(trail, white, 1.6 * u)
    }
    ring(g.players[0].p, 0.5, g.canHit() && receive ? lime : ice, '#68faff16')
    if (attack && (receive || (g.phase === 'serve' && !g.server))) {
      const aim = targetFor(command(), !live, g.ball.p.z)
      ring(aim, 0.36, lime, '#d5ff4a42')
      ring(aim, 0.12, lime)
    }
    const [bx, by] = project(g.ball.p)
    p.glow(bx, by, 23 * u, '#ffe16a', 0.55)
    p.circle(bx, by, 4.8 * u, '#fffbd1', '#ffd453', 1.5 * u)
    if (clock - flash < 0.22) {
      const t = (clock - flash) / 0.22
      c.globalAlpha = 1 - t
      p.circle(bx, by, (10 + 32 * t) * u, null, lime, 3 * u)
      c.globalAlpha = 1
    }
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
    if (by < top + 80 * u && live) p.circle(bx, Math.max(9 * u, by), 5 * u, '#fffbd1', '#ffd453', 1.5 * u)
    p.button('sound', w - 89 * u, y, 44, '', sound ? 'sound' : 'mute')
    if (g.phase !== 'over') p.button('pause', w - 34 * u, y, 44, '', paused ? 'play' : 'pause')
    if (paused || g.phase === 'over') {
      panel()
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
    const ready = g.phase === 'serve' && !g.server
    const cue = g.swingOpen
    const text = ready
      ? '右侧轻点发球'
      : !live
        ? '对手发球'
        : cue
          ? g.buffer
            ? '已准备'
            : '挥拍！'
          : clock < until
            ? notice
            : g.rally + ' 拍'
    const lit = cue || ready
    const messageY = bottom - 41 * u
    if (!(ready && g.score[0] + g.score[1] === 0)) {
      p.box(w / 2 - 80 * u, messageY - 18 * u, 160 * u, 36 * u, 18 * u, lit ? lime : '#081929e8')
      center(text, w / 2, messageY, 15, lit ? ink : white)
    }
    controls(ready, cue)
  }
  function controls(ready, cue) {
    const x = stick?.x ?? 127 * u,
      y = stick?.y ?? bottom - 130 * u
    p.circle(x, y, 69 * u, '#06172266', '#ddffff88', 1.5 * u)
    for (let j = 0; j < 4; j++) {
      c.save()
      c.translate(x, y)
      c.rotate((j * Math.PI) / 2)
      p.line(
        [
          [-6 * u, -49 * u],
          [0, -55 * u],
          [6 * u, -49 * u],
        ],
        ice,
        2 * u
      )
      c.restore()
    }
    const v = direction()
    p.circle(x + v.z * 46 * u, y - v.x * 46 * u, 28 * u, '#95e9ef6e', '#eeffffe0', 2 * u)
    if (!stick) center('辅助跑位', x, y + 91 * u, 15)
    const a = attack?.x ?? w - 128 * u,
      b = attack?.y ?? bottom - 133 * u
    const active = cue || ready || !!attack
    p.circle(a, b, 66 * u, active ? '#d5ff4add' : '#08182788', active ? lime : '#ffffff88', 2 * u)
    if (attack) {
      const cmd = command()
      p.circle(a, b, 72 * u, null, white, 4 * u, -Math.PI / 2, Math.PI * 2 * cmd.charge - Math.PI / 2)
      p.line(
        [
          [a, b],
          [a + attack.dx, b + attack.dy],
        ],
        white,
        4 * u
      )
      center(
        ready ? (cmd.type === 'drop' ? '发短球' : '发高球') : names[cmd.type],
        clamp(a, 50 * u, w - 50 * u),
        Math.max(32 * u, b - 91 * u),
        19,
        lime
      )
    } else {
      center(ready ? '发球' : '挥拍', a, b, 22, active ? ink : white, 850)
      center(ready ? '轻点发高球' : '↑ 高远', a, b - 34 * u, 13, active ? ink : white)
      center(ready ? '长按发短球' : '↓ 扣杀', a, b + 34 * u, 13, active ? ink : white)
      center(ready ? '斜线发球' : '左右滑动瞄准', a, b + 91 * u, 14)
    }
    if (ready && g.score[0] + g.score[1] === 0) {
      p.shadow()
      center('左侧拖动跑位   ·   右侧轻点发球', w / 2, bottom - 42 * u, 17)
      p.shadow(false)
    }
  }
  function panel() {
    const over = g.phase === 'over'
    p.targets = []
    p.box(0, 0, w, h, 0, '#03101ba6')
    const x = w / 2,
      y = h / 2
    p.box(x - 223 * u, y - 155 * u, 446 * u, 310 * u, 28 * u, '#091d2df7', '#ffffff50')
    center(over ? (g.server ? '对手获胜' : '比赛胜利') : '暂停', x, y - 108 * u, 29, lime)
    if (over) center(g.score.join('  :  '), x, y - 29 * u, 50)
    else {
      center('左侧预判站位，顺着来球方向推杆加速', x, y - 50 * u, 17)
      center('右侧轻点平抽，长按松手轻吊', x, y - 15 * u, 17)
      center('上滑高远，下滑扣杀，斜滑控制方向', x, y + 20 * u, 17)
    }
    p.button(over ? 'reset' : 'pause', x, y + 80 * u, 180, over ? '再来一局' : '继续比赛', 'play', 'main', 51)
    if (!over) {
      center('重新开始', x, y + 128 * u, 14)
      p.zone('reset', x, y + 128 * u, 125 * u, 37 * u)
    }
  }
  function frame(now) {
    requestAnimationFrame(frame)
    if (!engine.panorama.image?.complete || !w || document.hidden) return
    const dt = previous ? Math.min((now - previous) / 1000, 0.095) : 0
    previous = now
    if (!paused) {
      clock += dt
      const v = direction()
      for (let remaining = dt; remaining > 0; remaining -= 1 / 120)
        g.step(Math.min(remaining, 1 / 120) * g.pace, v)
      for (const event of g.events.splice(0)) {
        audio.emit(event.id, event)
        if (event.applause) audio.emit('applause')
        if (event.id === 'hit' || event.id === 'opponent') {
          if (event.id === 'hit') flash = clock
          if (event.type === 'smash') audio.emit('swish')
          notify((event.id === 'hit' ? '你 · ' : '对手 · ') + names[event.type], 0.42)
        } else clear()
      }
    }
    scene()
  }
  requestAnimationFrame(frame)
}
