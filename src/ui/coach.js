import { Paint, ice, lime, ink, white, fire } from './paint.js'
import { strip } from './poses.js'
import { betweenViews } from '../arena/camera.js'
import { V, clamp, lerp, smooth } from '../core/math.js'
import { sample } from '../core/flight.js'
import {
  entry,
  origin,
  home,
  ballAt,
  limits,
  along,
  real,
  local,
  intended,
  simulate,
  START,
  END,
} from '../core/studio.js'
import { reference, experiment, examples, parts, clocks, point, pull, shift, outcome } from '../core/coach.js'

const gold = '#ffdb65',
  blue = '#76c7ff'
const stages = [
  [START, '准备', 'base'],
  [-0.76, '架拍', 'free'],
  [-0.32, '转体', 'body'],
  [-0.135, '顶肘', 'elbow'],
  [-0.1, '倒拍', 'bat'],
  [0, '击球', 'bat'],
  [0.155, '随挥', 'hand'],
]
const mainParts = ['elbow', 'bat', 'hand', 'body', 'free', 'base', 'feet']
const extra = {
  bat: 'face',
  face: 'bat',
  hand: 'roll',
  roll: 'hand',
  body: 'flank',
  flank: 'body',
  base: 'hip',
  hip: 'base',
  feet: 'jump',
  jump: 'feet',
}
const routes = [
  ['coach', '正手高远球'],
  ['studio', '快照编辑器'],
  ['rally', '自由对练'],
  ['serve', '正手发球'],
]
const copy = (value) => structuredClone(value)
function prepare(p) {
  p.cards = stages.map(([t, label]) => ({ t, label }))
  return p
}
export function coach(canvas, ctx, engine, audio) {
  const p = new Paint(ctx),
    reel = strip(engine.renderer),
    project = engine.glass.project
  const base = prepare(reference()),
    demo = simulate(base)
  let plan = copy(base),
    run = demo,
    changed = false
  let t = -0.135,
    part = 'elbow',
    time = -origin - entry.windup,
    phase = 'demo',
    rate = 0.65
  let menu = '',
    compare = true,
    sound = true,
    angle = 0.48,
    zoom = 1,
    example = -1
  let w,
    h,
    u,
    top,
    bottom,
    dock,
    ratio,
    dirty = true,
    previous = 0,
    layout,
    drag,
    pinch
  let anchors = [],
    curve = [],
    path = [],
    lastSolve = 0,
    needsSolve = false
  const pointers = new Map(),
    history = []
  const edit = () => phase === 'edit'
  const active = () => phase === 'demo' || phase === 'play'
  const touch = () => {
    dirty = true
  }
  const frameTime = () => (edit() ? real(plan, t) : time)
  const clip = (t) => clamp(t, START, END)
  const homeView = () => {
    angle = 0.48
    zoom = 1
  }
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    u = clamp(Math.min(w / 1060, h / 760), 0.72, 1.35)
    const css = getComputedStyle(canvas)
    top = parseFloat(css.getPropertyValue('--safe-top')) || 0
    bottom = h - (parseFloat(css.getPropertyValue('--safe-bottom')) || 0)
    dock = bottom - (h < 510 ? 111 : 135) * u
    ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3800000 / (w * h)))
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    engine.resize(w, h, Math.min(ratio, Math.sqrt(1650000 / (w * h))))
    reel.reveal()
    touch()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  function camera() {
    const distance = 5.35,
      focus = ((distance * (dock / h - 0.145)) / 2.96) * zoom
    const eye = V(home.x - distance * Math.sin(angle), 1.9, home.z + distance * Math.cos(angle))
    const close = {
      eye,
      focus,
      yaw: angle + Math.atan(((w / h) * 0.136) / focus),
      down: Math.atan(1.9 / distance) - Math.atan((dock / h - 0.55) / focus),
    }
    const wide = { eye: V(-1.45, 3.35, 12.5), focus: Math.min(0.86, (w / h) * 0.86), yaw: 0.09, down: 0.1 }
    if (edit()) return close
    const out = smooth(time, run.contact + 0.045, run.contact + 0.48)
    return betweenViews(close, wide, clamp(1 - smooth(time, -0.98, -0.3) + out))
  }
  function snapshot() {
    return { plan: copy(plan), t, part, example }
  }
  function solve() {
    changed = JSON.stringify(plan) !== JSON.stringify(base)
    run = changed ? simulate(plan) : demo
    lastSolve = performance.now()
    needsSolve = false
    touch()
  }
  function commit(before) {
    if (JSON.stringify(before.plan) !== JSON.stringify(plan)) {
      history.push(before)
      if (history.length > 45) history.shift()
      solve()
    }
  }
  function restore(s) {
    plan = s.plan
    t = s.t
    part = s.part
    example = s.example
    solve()
    reel.reveal()
  }
  function select(at, id) {
    t = clip(at)
    part = id
    phase = 'edit'
    menu = ''
    reel.reveal()
    touch()
  }
  function play() {
    if (phase === 'demo') {
      select(-0.135, 'elbow')
      return
    }
    if (phase === 'play') {
      phase = 'pause'
      return
    }
    if (phase !== 'pause') time = run.start
    phase = 'play'
    menu = ''
    audio.emit('start')
  }
  function draw() {
    const s = frameTime(),
      now = origin + s
    const left = edit() ? intended(plan, t) : run.at(s)
    const out = run.hit?.outgoing
    const ball =
      !edit() && now < 0
        ? { p: entry.source.corkAt(now), v: V(0, -1) }
        : !edit() && out && s >= run.contact
          ? sample(out, s - run.contact)
          : ballAt(s)
    const showGhost = compare && (changed || needsSolve)
    const ghost = showGhost ? (edit() ? intended(base, s) : demo.at(s)) : null
    const image = engine.draw({ camera: camera(), left, red: entry.redAt(now), ball, ghost, size: 1.58 })
    ctx.drawImage(image, 0, 0, w, h)
    p.begin(w, h, u)
    anchors = []
    path = []
    curve = []
    if (pinch || (drag?.id === 'orbit' && drag.moved)) return
    if (edit()) handles(left)
    else traces(s)
    header()
    if (phase === 'demo') {
      p.gradient(h - 125 * u, h, '#03162200', '#02131cf0')
      p.text('示范  /  正手高远球', w / 2, bottom - 48 * u, 19, white, 750, 'center')
      p.button('skip', w - 83 * u, bottom - 48 * u, 132, '直接试试', 'next', 'main')
      return
    }
    if (edit() || phase === 'done' || phase === 'pause') report()
    layout = reel.paint(p, {
      plan,
      t: edit() ? t : clip(local(plan, time)),
      editing: false,
      phase,
      rate,
      dock,
      bottom,
      guided: true,
      drag: null,
    })
    if (menu) popup()
  }
  function header() {
    const y = top + 35 * u,
      room = w / u
    p.gradient(0, y + 58 * u, '#04121ef0', '#04121e00')
    if (room > 840) {
      p.text('///', 22 * u, y, 24, lime, 900, 'left', 'italic')
      p.text('AERIS', 60 * u, y, 23, white, 900, 'left', 'italic')
    }
    p.button('mode', (room > 840 ? 235 : 86) * u, y, 152, '正手高远球', 'down', 'plain', 41)
    if (phase === 'demo') return
    let x = w - 12 * u
    const btn = (id, label, icon, width = 42, on = false) => {
      p.button(id, x - (width * u) / 2, y, width, label, icon, on ? 'on' : 'plain', 42)
      x -= (width + 9) * u
    }
    btn('help', '', 'help')
    if (room > 900) btn('sound', '', sound ? 'sound' : 'mute')
    btn('camera', '', 'camera')
    if (room > 630) btn('ghost', '原动作', 'compare', 107, compare)
    if (edit()) {
      if (changed || history.length) btn('undo', '', 'retry')
      if (changed) btn('reset', '还原', 'rewind', 91)
      if (room > 640) btn('examples', '试一试', 'rise', 106)
      else btn('examples', '', 'rise')
    } else {
      btn('edit', '改动作', 'back', 110, true)
      if (room > 780) btn('impact', run.hit ? '触球' : '最近点', 'aim', 101)
    }
  }
  function traces(s) {
    function flight(sim, color, dash) {
      const out = sim.hit?.outgoing
      if (!out || s < sim.contact) return
      const pts = out.pts.filter((f) => f.t <= s - sim.contact || phase === 'done').map((f) => project(f.p))
      p.line(pts, color, 2.6 * u, dash)
      if (phase === 'done') p.circle(...project(out.land.p).slice(0, 2), 11 * u, color + '55', color, 2)
    }
    if (compare && changed) flight(demo, blue, [6, 6])
    flight(run, lime, [10, 4])
    if (s < 0.37 && s > -0.55) {
      const pts = Array.from({ length: 38 }, (_, i) => project(run.at(s - (37 - i) * 0.004).bat.p))
      p.line(pts, ice, 2.3 * u)
    }
  }
  function handles(pose) {
    const [cx, cy] = project(point(pose, part))
    const flightFocus = Math.abs(t) < 0.04 || drag?.id === 'curve'
    if (flightFocus) {
      curve = Array.from({ length: 121 }, (_, i) => {
        const at = lerp(...limits, i / 120)
        return [...project(ballAt(at).p).slice(0, 2), at]
      })
      const [a, b] = project(ballAt(plan.beat).p)
      p.line(curve, '#261d1377', 5 * u)
      p.line(curve, gold, 2.5 * u, [9, 6])
      p.circle(a, b, 17 * u, '#ffdd5522', gold, 2.4 * u)
      const X = clamp(a + 102 * u, 69 * u, w - 74 * u),
        Y = clamp(b, top + 95 * u, dock - 45 * u)
      p.line(
        [
          [a, b],
          [X, Y],
        ],
        gold,
        1.3 * u
      )
      p.box(X - 59 * u, Y - 19 * u, 118 * u, 38 * u, 19 * u, '#231f15ef', gold)
      p.text('沿球路拖动', X, Y, 15, gold, 700, 'center')
      p.zone('curve', X, Y, 118 * u, 45 * u, { grip: true })
    }
    const inMotion = drag?.moved && ['joint', 'timing', 'curve'].includes(drag.id)
    if (drag?.id === 'curve') return
    function trace(planRef, id) {
      const points = []
      for (let i = 0; i <= 96; i++) {
        const at = lerp(Math.max(START, t - 0.36), Math.min(END, t + 0.26), i / 96)
        points.push([...project(point(intended(planRef, at), id)).slice(0, 2), at])
      }
      return points
    }
    if (!['feet', 'jump', 'face', 'roll'].includes(part)) {
      if (changed && compare) p.line(trace(base, part), blue, 2 * u, [5, 5])
      path = trace(plan, part)
      p.line(path, '#08273499', 5 * u)
      p.line(path, ice, 2.3 * u)
      // Space arrows by projected distance so a slow joint does not collect a pile of markers.
      let gap = 0
      for (let i = 1; i < path.length; i++) {
        const [x, y] = path[i],
          dx = x - path[i - 1][0],
          dy = y - path[i - 1][1],
          len = Math.hypot(dx, dy)
        gap += len
        if (gap < 62 * u || len < 0.1 || Math.hypot(x - cx, y - cy) < 25 * u) continue
        const a = (dx * u) / len,
          b = (dy * u) / len
        p.line(
          [
            [x - 8 * a - 4 * b, y - 8 * b + 4 * a],
            [x, y],
            [x - 8 * a + 4 * b, y - 8 * b - 4 * a],
          ],
          ice,
          2.6 * u
        )
        gap = 0
      }
    }
    const list = [...mainParts]
    if (!list.includes(part)) list.push(part)
    if (extra[part] && !list.includes(extra[part])) list.push(extra[part])
    for (const id of list) {
      const [x, y] = project(point(pose, id))
      if (id !== part && !inMotion && id !== extra[part]) {
        p.circle(x, y, 6 * u, '#092738ed', white, 1.7 * u)
        p.circle(x, y, 2 * u, white)
      }
      anchors.push({ x, y, id })
    }
    p.glow(cx, cy, 34 * u, lime, 0.4)
    p.circle(cx, cy, 12 * u, '#07192299', lime, 2.5 * u)
    p.circle(cx, cy, 4 * u, lime)
    if (inMotion) {
      p.line(
        [
          [cx, cy],
          [drag.px, drag.py],
        ],
        lime,
        1.5 * u,
        [5, 4]
      )
      return
    }
    // Place only the selected handle and its related action next to the pose.
    const occupied = []
    function label(id, x, y, secondary) {
      const text = parts[id],
        width = 84 * u
      let best
      for (const sign of [1, -1])
        for (const dy of [0, -45, 45, -88, 88]) {
          const X = clamp(x + sign * (secondary ? 118 : 102) * u, width / 2 + 8, w - width / 2 - 8)
          const Y = clamp(y + dy * u, top + 92 * u, dock - 42 * u)
          let cost = Math.abs(dy) + (sign < 0 ? 20 : 0)
          for (const a of anchors) if (Math.hypot(a.x - X, a.y - Y) < 60 * u) cost += 165
          for (const [a, b] of occupied) if (Math.abs(a - X) < 98 * u && Math.abs(b - Y) < 49 * u) cost += 450
          if (X > w - 280 * u && Y < top + 270 * u) cost += 240
          if (flightFocus && X > cx && Y < cy + 49 * u) cost += 280
          if (along(path, X, Y).distance < 40 * u) cost += 90
          if (!best || cost < best.cost) best = { cost, X, Y }
        }
      const { X, Y } = best
      occupied.push([X, Y])
      const c = secondary ? white : lime
      p.line(
        [
          [x, y],
          [X, Y],
        ],
        '#01132080',
        3.6 * u
      )
      p.line(
        [
          [x, y],
          [X, Y],
        ],
        c,
        1.6 * u
      )
      p.box(
        X - width / 2,
        Y - 19 * u,
        width,
        38 * u,
        19 * u,
        secondary ? '#0a2131ed' : '#142b27f5',
        c,
        1.4 * u
      )
      const icon = ['body', 'hip', 'roll', 'face'].includes(id) ? 'rotate' : id === 'jump' ? 'jump' : 'drag'
      p.icon(icon, X - 23 * u, Y, 18, c)
      p.text(text, X + 10 * u, Y, 16, c, 700, 'center')
      p.zone('joint', X, Y, width, 46 * u, { part: id })
    }
    label(part, cx, cy, false)
    if (extra[part]) {
      const second = anchors.find((a) => a.id === extra[part])
      label(second.id, second.x, second.y, true)
    }
  }
  function report() {
    const x = w - 24 * u,
      y = top + 78 * u,
      small = h < 530
    const W = (small ? 220 : 251) * u,
      L = x - W
    const [tag, metric] = outcome(run)
    const out = run.hit?.outgoing,
      ref = demo.hit.outgoing
    const H = (small ? 133 : 166) * u
    p.box(L, y, W, H, 19 * u, '#071b2dec', '#b1e8fa45', 1)
    const name = example >= 0 ? examples[example].label : changed ? '我的动作' : '示范动作'
    p.text(name, L + 16 * u, y + 23 * u, 16, white, 700)
    p.text(tag, x - 15 * u, y + 23 * u, 16, out?.in ? lime : fire, 700, 'right')
    const ax = L + 16 * u,
      ay = y + H - 44 * u
    const far = Math.max(6.8, out?.land.p.x ?? 0),
      high = Math.max(4.2, out?.apex.p.y ?? 0)
    const px = (q) => ax + ((q + 5.2) / (far + 5.2)) * (W - 32 * u)
    const py = (q) => ay - (q / high) * (H - 84 * u)
    p.line(
      [
        [ax, ay],
        [x - 16 * u, ay],
      ],
      '#9ec5d5aa',
      1.2
    )
    for (const l of [0, 6.7])
      p.line(
        [
          [px(l), ay + 3],
          [px(l), l ? ay - 4 : py(1.524)],
        ],
        white,
        1.5 * u
      )
    function arc(f, color, dash) {
      if (!f) return
      p.line(
        f.pts.map((s) => [px(s.p.x), py(s.p.y)]),
        color,
        2 * u,
        dash
      )
      p.circle(px(f.land.p.x), ay, 4 * u, color)
    }
    if (changed && compare) arc(ref, blue, [4, 4])
    arc(out, changed ? lime : blue, [])
    const speed = run.hit ? '拍速 ' + metric : '差 ' + metric
    const delta = out ? out.land.p.x - ref.land.p.x : 0
    p.text(speed, ax, ay + 22 * u, small ? 12 : 14, white, 650)
    const info = !out
      ? '最近间距'
      : !changed
        ? '距底线 ' + (6.7 - ref.land.p.x).toFixed(2) + ' m'
        : out.net
          ? '触网'
          : (delta < 0 ? '短 ' : '远 ') + Math.abs(delta).toFixed(2) + ' m'
    p.text(info, x - 15 * u, ay + 22 * u, small ? 12 : 14, changed ? lime : blue, 650, 'right')
    if (!edit()) return
    const timing = clocks[part] || part === 'jump'
    if (timing) {
      const Y = y + H + 35 * u,
        X = L + W / 2
      const moving = drag?.id === 'timing' || (drag?.id === 'joint' && part === 'jump')
      const delay = part === 'jump' ? plan.jump : plan.timing[clocks[part]]
      const stamp = delay != null && Math.abs(delay) > 0.001
      const msg =
        part === 'jump' && delay == null
          ? '点一下起跳'
          : moving || stamp
            ? (part === 'jump' ? '起跳 ' : parts[part] + ' ') +
              (delay < 0 ? '早' : '晚') +
              Math.abs(Math.round(delay * 1000)) +
              ' ms'
            : parts[part] + '时机'
      p.box(L, Y - 22 * u, W, 44 * u, 22 * u, '#081d2ce8', moving ? lime : '#beefff69')
      p.icon('back', L + 19 * u, Y, 17, ice)
      p.icon('forward', x - 19 * u, Y, 17, ice)
      p.text(msg, X, Y, 15, white, 650, 'center')
      if (!moving && !stamp && part !== 'jump') {
        p.text('早', L + 40 * u, Y, 14, ice, 600, 'center')
        p.text('晚', x - 40 * u, Y, 14, ice, 600, 'center')
      }
      p.zone('timing', X, Y, W, 48 * u, { center: X })
    }
    if (!small && !changed && !drag) {
      const tip =
        part === 'elbow'
          ? '拖动手肘，或试试让它早点向前'
          : part === 'bat'
            ? '拉动拍头，观察挥拍路径'
            : '拖动亮点，试着改变这一拍'
      p.shadow()
      p.text(tip, w / 2, dock - 19 * u, 16, white, 600, 'center')
      p.shadow(false)
    }
  }
  function popup() {
    p.targets = []
    p.box(0, 0, w, h, 0, '#02101fcc')
    p.zone('close', w / 2, h / 2, w, h)
    const rows =
      menu === 'mode'
        ? routes.map((r) => r[1])
        : menu === 'examples'
          ? examples.map((a) => a.label)
          : [
              '点下方小人，停在想改变的瞬间。',
              '点关节，沿亮线拖出新的运动路径。',
              '横拖右侧时机，向左提前、向右推迟。',
              '选击球快照，沿金色球路拖动球位。',
              '蓝色是示范，绿色是修改后的预测。',
              '点挥拍看结果，拖空白换角度。',
            ]
    const step = Math.min(59 * u, (h - 100 * u) / rows.length)
    const W = Math.min(w - 22, 412 * u),
      H = rows.length * step + 85 * u,
      L = (w - W) / 2,
      Y = (h - H) / 2
    p.box(L, Y, W, H, 22 * u, '#0a2031', '#b1eaff55')
    p.icon('close', L + W - 32 * u, Y + 33 * u, 22, white)
    p.text(
      menu === 'mode' ? '选择训练' : menu === 'examples' ? '从示范出发，只改一处' : '怎样改动作',
      L + 22 * u,
      Y + 34 * u,
      19,
      lime
    )
    rows.forEach((row, i) => {
      const y = Y + 63 * u + step * (i + 0.5)
      if (menu !== 'help') {
        p.box(L + 13 * u, y - step * 0.44, W - 26 * u, step * 0.88, 12 * u, '#18374b')
        p.icon('forward', L + W - 37 * u, y, 18, ice)
        p.zone('option', w / 2, y, W - 24 * u, step, { i })
      }
      p.text(row, L + 28 * u, y, 16, white, 600)
    })
  }
  function find(x, y) {
    const button = p.pick(x, y)
    if (button) return button
    if (!edit() || menu) return { id: 'orbit' }
    const onCurve = along(curve, x, y).distance < 21 * u
    let picked,
      distance = Math.max(21, 22 * u)
    for (const a of anchors) {
      const d = Math.hypot(a.x - x, a.y - y)
      if (d < distance) {
        picked = { id: 'joint', part: a.id }
        distance = d
      }
    }
    if (onCurve && (!picked || picked.part === 'bat' || distance > 10 * u)) return { id: 'curve' }
    if (picked) return picked
    const q = along(path, x, y)
    if (q.distance < 17 * u) return { id: 'joint', part, at: q.t }
    return { id: 'orbit' }
  }
  function choose(d) {
    switch (d.id) {
      case 'skip':
        select(-0.135, 'elbow')
        break
      case 'edit':
        select(phase === 'pause' ? local(plan, time) : t, part)
        break
      case 'play':
        play()
        break
      case 'impact':
        time = run.contact
        phase = 'pause'
        break
      case 'rate':
        rate = rate === 0.65 ? 1 : rate === 1 ? 0.25 : 0.65
        break
      case 'camera':
        angle = angle > 1 ? 0 : angle < 0.1 ? 0.48 : 1.32
        zoom = 1
        break
      case 'ghost':
        compare = !compare
        break
      case 'sound':
        sound = !sound
        audio.set(sound)
        break
      case 'undo':
        if (history.length) restore(history.pop())
        break
      case 'reset':
        plan = copy(base)
        example = -1
        select(-0.135, 'elbow')
        homeView()
        break
      case 'mode':
      case 'help':
      case 'examples':
        if (phase === 'play') phase = 'pause'
        menu = d.id
        break
      case 'close':
        menu = ''
        break
      case 'option':
        if (menu === 'mode') {
          const mode = routes[d.i][0]
          if (mode !== 'coach') location.search = '?mode=' + mode
        } else if (menu === 'examples') {
          example = d.i
          plan = prepare(experiment(example))
          const ex = examples[example]
          compare = true
          select(ex.t, ex.part)
        }
        menu = ''
        break
      case 'joint':
      case 'timing':
        if (d.id === 'timing' && Math.abs(d.x - d.center) > 62 * u) {
          shift(plan, part, Math.sign(d.x - d.center) * 0.01)
          example = -1
        } else if (part === 'jump') {
          plan.jump = plan.jump == null ? -0.19 : null
          example = -1
        }
        break
    }
  }
  function move(d, x, y) {
    const dx = x - d.x,
      dy = y - d.y
    d.px = x
    d.py = y
    d.moved ||= Math.hypot(dx, dy) > 4
    if (d.id === 'orbit' && d.moved) angle = clamp(d.angle + (dx / w) * 2.8, -0.22, 1.46)
    if (d.id === 'card') {
      const i = d.moved ? clamp((x - d.layout.left) / d.layout.step, 0, stages.length - 1) : d.index
      const a = stages[Math.floor(i)],
        b = stages[Math.ceil(i)]
      select(lerp(a[0], b[0], i % 1), stages[Math.round(i)][2])
    }
    if (d.id === 'strip' && d.moved) reel.pan(d.scroll, dx)
    if (d.id === 'joint') {
      part = d.part
      t = d.at ?? d.before.t
    }
    if (d.id === 'curve' || ((d.id === 'joint' || d.id === 'timing') && d.moved)) {
      plan = copy(d.before.plan)
      example = -1
      if (d.id === 'curve') {
        plan.beat = along(d.path, d.ax + dx, d.ay + dy).t
        t = 0
      } else if (d.id === 'timing') {
        shift(plan, part, (dx * 0.0014) / u)
      } else pull(plan, t, part, project, dx, dy, u)
      needsSolve = true
    }
    touch()
  }
  const distance = () => {
    const [a, b] = pointers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    audio.unlock()
    const x = e.clientX,
      y = e.clientY
    pointers.set(e.pointerId, { x, y })
    canvas.setPointerCapture(e.pointerId)
    if (pointers.size === 2) {
      if (drag) restore(drag.before)
      drag = null
      pinch = { distance: Math.max(5, distance()), zoom }
      return
    }
    if (pinch || pointers.size !== 1) return
    const hit = find(x, y)
    drag = { ...hit, x, y, angle, before: snapshot(), layout }
    if (hit.id === 'curve') {
      const [a, b] = project(ballAt(plan.beat).p)
      const keep = hit.grip || Math.hypot(x - a, y - b) < 20 * u
      Object.assign(drag, { path: curve, ax: keep ? a : x, ay: keep ? b : y })
    }
    move(drag, x, y)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch && pointers.size === 2) {
      zoom = clamp((pinch.zoom * distance()) / pinch.distance, 0.66, 1.38)
      touch()
    } else if (drag) move(drag, e.clientX, e.clientY)
  })
  function release(e) {
    if (!pointers.delete(e.pointerId)) return
    if (!pointers.size) pinch = null
    const d = drag
    drag = null
    if (d) {
      if (e.type === 'pointercancel') restore(d.before)
      else {
        move(d, e.clientX, e.clientY)
        if (!d.moved) choose(d)
        if (d.id !== 'undo') commit(d.before)
      }
    }
    touch()
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') menu = ''
    if (e.code === 'Space' && !menu) {
      e.preventDefault()
      play()
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const direction = e.key === 'ArrowLeft' ? -1 : 1
      select(clip(local(plan, frameTime()) + direction / 60), part)
    }
    touch()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'play') phase = 'pause'
    previous = 0
    touch()
  })
  function frame(now) {
    requestAnimationFrame(frame)
    if (!engine.panorama.image?.complete || !w || document.hidden) return
    const dt = previous ? Math.min(0.11, (now - previous) / 1000) : 0
    previous = now
    if (needsSolve && now - lastSolve > 85) solve()
    if (active() && !menu) {
      const before = time
      const speed = phase === 'demo' ? (time < -0.32 ? 1.3 : time < 0.18 ? 0.4 : 1.3) : rate
      time += dt * speed
      if (before < run.contact && time >= run.contact) audio.emit(run.hit ? 'hit' : 'miss', run.hit)
      if (time >= run.end + (phase === 'demo' ? 0.58 : 0)) {
        if (phase === 'demo') select(-0.135, 'elbow')
        else {
          time = run.end
          phase = 'done'
        }
      }
      dirty = true
    }
    if (dirty) {
      draw()
      dirty = false
    }
  }
  requestAnimationFrame(frame)
}
