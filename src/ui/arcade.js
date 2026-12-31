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
  // Start from the primary pointer and follow real input on hybrid devices.
  let keyboard =
    !matchMedia('(pointer: coarse)').matches &&
    !(navigator.maxTouchPoints > 1 && /Mac|iPad|iPhone|Android/.test(navigator.userAgent))
  const keys = new Set()
  const gameKeys = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space',
    'Escape',
    'KeyM',
    'KeyR',
    'Enter',
  ])
  const axis = (plus, minus) => Number(keys.has(plus)) - Number(keys.has(minus))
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
      : V(axis('KeyW', 'KeyS'), 0, axis('KeyD', 'KeyA')).normalize()
  const command = () => {
    const hold = clock - attack.start
    if (!attack.keyboard) return gesture(attack.dx / u, attack.dy / u, hold)
    const cmd = gesture(0, 85 * axis('ArrowDown', 'ArrowUp'), hold)
    cmd.side = axis('ArrowRight', 'ArrowLeft')
    return cmd
  }
  function switchInput(useKeyboard) {
    if (keyboard === useKeyboard) return
    clear()
    keyboard = useKeyboard
  }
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
    if (id !== 'sound') clear()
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
    if (e.pointerType === 'touch' || e.pointerType === 'pen') switchInput(false)
    const hit = p.pick(x, y)
    if (hit) {
      action(hit.id)
      return
    }
    if (keyboard || paused || g.phase === 'over' || g.phase === 'point') return
    canvas.setPointerCapture(e.pointerId)
    const d = { id: e.pointerId, x, y, dx: 0, dy: 0, start: clock }
    if (x < w * 0.46 && !stick) {
      // Pressing a visible arrow should steer immediately. Elsewhere the
      // left thumb can still start a floating joystick wherever it lands.
      const cx = 127 * u,
        cy = bottom - 130 * u
      if (Math.hypot(x - cx, y - cy) <= 72 * u) {
        d.x = cx
        d.y = cy
        d.dx = x - cx
        d.dy = y - cy
      }
      stick = d
    } else if (!attack && (x >= w * 0.46 || e.pointerType === 'mouse')) attack = d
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
  function releasePointer(e) {
    if (stick?.id === e.pointerId) stick = null
    if (attack?.id === e.pointerId) attack = null
  }
  canvas.addEventListener('pointercancel', releasePointer)
  canvas.addEventListener('lostpointercapture', releasePointer)
  window.addEventListener('keydown', (e) => {
    if (!gameKeys.has(e.code) || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    e.preventDefault()
    if (e.repeat) return
    switchInput(true)
    audio.unlock()
    if (e.code === 'KeyM') return action('sound')
    if (g.phase === 'over') {
      if (e.code === 'Space' || e.code === 'Enter') action('reset')
      return
    }
    if (e.code === 'Escape' || (paused && e.code === 'Enter')) return action('pause')
    if (paused) {
      if (e.code === 'KeyR') action('reset')
      return
    }
    keys.add(e.code)
    if (e.code === 'Space' && !attack && g.phase !== 'point') attack = { keyboard: true, start: clock }
  })
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (e.code === 'Space' && attack?.keyboard) strike()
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
      if (
        receive &&
        f.over &&
        (stick || (keyboard && direction().lengthSq())) &&
        g.goal.distanceTo(g.players[0].p) > 0.65
      ) {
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
    const move = direction()
    if ((live || g.phase === 'serve') && move.lengthSq() > 0.01) {
      const at = g.players[0].p
      const tip = at.clone().addScaledVector(move, 0.89)
      const wing = V(-move.z, 0, move.x).multiplyScalar(0.13)
      const base = tip.clone().addScaledVector(move, -0.23)
      p.line([project(at), project(tip)], lime, 3 * u)
      p.line([project(base.clone().add(wing)), project(tip), project(base.sub(wing))], lime, 3 * u)
    }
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
      ? keyboard
        ? '空格发球'
        : '右侧轻点发球'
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
    if (keyboard || !(ready && g.score[0] + g.score[1] === 0)) {
      p.box(w / 2 - 80 * u, messageY - 18 * u, 160 * u, 36 * u, 18 * u, lit ? lime : '#081929e8')
      const selection = keyboard && attack && (ready || receive) ? command() : null
      const label = selection
        ? ready
          ? selection.type === 'drop'
            ? '松开发短球'
            : '松开发高球'
          : names[selection.type] +
            (selection.side < 0 ? ' · 左路' : selection.side > 0 ? ' · 右路' : ' · 中路')
        : text
      center(label, w / 2, messageY, 15, lit ? ink : white)
    }
    if (keyboard) keyboardHints(ready)
    else controls(ready, cue)
  }
  function keyboardHints(ready) {
    const y = bottom - 41 * u
    function hint(x, key, label, on) {
      const width = p.width(key, 14, 750) + 24 * u
      p.box(x, y - 16 * u, width, 32 * u, 8 * u, on ? lime : '#091c2de8', on ? lime : '#ffffff77')
      center(key, x + width / 2, y, 14, on ? ink : white, 750)
      p.text(label, x + width + 10 * u, y, 15, white, 650)
    }
    hint(26 * u, 'W A S D', '跑位', direction().lengthSq() > 0)
    hint(190 * u, 'Esc', '暂停', false)
    if (ready) hint(w - 287 * u, '空格', '轻按发高球 · 长按发短球', !!attack)
    else {
      hint(w - 320 * u, '← →', '瞄准', !!axis('ArrowRight', 'ArrowLeft'))
      hint(w - 200 * u, '↑ ↓', '高远 / 扣杀', !!axis('ArrowUp', 'ArrowDown'))
      center('空格轻按平抽 · 长按轻吊', w - 177 * u, y - 39 * u, 14)
    }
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
    else if (keyboard) {
      center('W A S D 跑位    ← → 瞄准', x, y - 50 * u, 17)
      center('轻按空格平抽，长按松开轻吊', x, y - 15 * u, 17)
      center('按住 ↑ 或 ↓ 再按空格打高远或扣杀', x, y + 20 * u, 16)
    } else {
      center('左侧控制跑位，接球时自动对位', x, y - 50 * u, 17)
      center('右侧轻点平抽，长按松手轻吊', x, y - 15 * u, 17)
      center('上滑高远，下滑扣杀，斜滑控制方向', x, y + 20 * u, 17)
    }
    p.button(
      over ? 'reset' : 'pause',
      x,
      y + 80 * u,
      180,
      over ? (keyboard ? '空格再来一局' : '再来一局') : keyboard ? 'Esc 继续比赛' : '继续比赛',
      'play',
      'main',
      51
    )
    if (!over) {
      center(keyboard ? 'R 重新开始' : '重新开始', x, y + 128 * u, 14)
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
        } else {
          // A held key won't emit another keydown when the next rally starts.
          // Keep its direction (and the captured thumb) until actual release.
          attack = null
        }
      }
    }
    scene()
  }
  requestAnimationFrame(frame)
}
