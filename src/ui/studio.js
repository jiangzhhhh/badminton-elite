import { Paint, white, ice, ink, muted, fire, lime } from './paint.js'
import { V, clamp, lerp, smooth } from '../core/math.js'
import { sample } from '../core/flight.js'
import { betweenViews } from '../arena/camera.js'
import {
  START,
  END,
  initial,
  simulate,
  intended,
  entry,
  origin,
  home,
  ballAt,
  limits,
  tracks,
  anchor,
  keyAt,
  adjust,
  along,
  real,
  local,
} from '../core/studio.js'

const gold = '#ffdb65',
  blue = '#76c7ff'
const names = {
  ...tracks,
  hand: '手腕',
  body: '肩膀',
  base: '骨盆',
  roll: '旋前',
  lean: '倾身',
  left: '左脚',
  right: '右脚',
  face: '拍面',
  bat: '拍头',
  elbow: '手肘',
}
const group = (id) => ({ lean: 'base', left: 'base', right: 'base', face: 'bat' })[id] || id
const ms = (t) => (t > 0.0005 ? '+' : '') + Math.round(t * 1000) + ' ms'
const copy = (value) => structuredClone(value)
const stages = [
  ['准备', 'base', 0],
  ['架拍', 'elbow', 1],
  ['转身', 'body', 1],
  ['蹬转', 'hip', 2],
  ['顶肘', 'elbow', 3],
  ['击球', 'bat', 4],
  ['随挥', 'body', 5],
]
const title = '正手高远球'

export function studio(canvas, ctx, engine, audio) {
  const p = new Paint(ctx),
    { project } = engine.glass
  let plan = initial(),
    sim = simulate(plan),
    lastRun,
    compare = false
  let phase = 'feed',
    time = -origin - entry.windup,
    t = 0,
    track = '',
    rate = 0.65,
    menu = '',
    sound = true
  let w,
    h,
    u,
    ratio,
    top,
    bottom,
    yaw = 0.48,
    zoom = 0.78,
    scale = 1,
    center = (START + END) / 2
  let path = [],
    drag,
    prior = 0,
    dirty = true,
    stamp = '',
    markers = [],
    zoomGesture
  const undo = [],
    redo = [],
    pointers = new Map()
  const invalidate = () => (dirty = true)
  const cache = document.createElement('canvas'),
    buffer = cache.getContext('2d')
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (!w || !h) return
    u = clamp(Math.min(w / 1060, h / 760), 0.72, 1.35)
    const styles = getComputedStyle(canvas)
    top = parseFloat(styles.getPropertyValue('--safe-top')) || 0
    bottom = h - (parseFloat(styles.getPropertyValue('--safe-bottom')) || 0)
    ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3900000 / (w * h)))
    canvas.width = cache.width = Math.round(w * ratio)
    canvas.height = cache.height = Math.round(h * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    engine.resize(w, h, Math.min(ratio, Math.sqrt(1950000 / (w * h))))
    stamp = ''
    invalidate()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  const live = () => phase === 'feed' || phase === 'play'
  const editing = () => phase === 'edit'
  const dock = () => bottom - (h < 510 ? 111 : 139) * u
  const projectBall = (s) => project(ballAt(s).p)
  const bounds = () => {
    const span = (END - START) / scale
    center = clamp(center, START + span / 2, END - span / 2)
    const a = center - span / 2
    const left = w < 570 ? 66 : 129 * u,
      right = w - (w < 570 ? 24 : 43 * u)
    return {
      x: (s) => left + ((s - a) / span) * (right - left),
      to: (x) => clamp(a + ((x - left) * span) / (right - left), START, END),
      left,
      right,
      span,
    }
  }
  function camera() {
    const distance = 5.35,
      focus = ((distance * (dock() / h - 0.145)) / 2.96) * zoom
    const eye = V(home.x - distance * Math.sin(yaw), 1.9, home.z + distance * Math.cos(yaw))
    const near = {
      eye,
      focus,
      yaw: yaw + Math.atan(((w / h) * 0.097) / focus),
      down: Math.atan(1.9 / distance) - Math.atan((dock() / h - 0.55) / focus),
    }
    const wide = { eye: V(-1.45, 3.35, 12.5), focus: Math.min(0.86, (w / h) * 0.86), yaw: 0.09, down: 0.1 }
    let k = 0
    if (phase === 'feed') k = 1 - smooth(time, -0.94, 0)
    else if (!editing())
      k = 1 - smooth(time, -0.92, -0.15) + smooth(time, sim.contact + 0.04, sim.contact + 0.48)
    return betweenViews(near, wide, clamp(k))
  }
  function drawScene() {
    const edit = editing(),
      s = edit ? real(plan, t) : time
    const now = s + origin
    const left = edit ? intended(plan, t) : sim.at(s)
    const outgoing = sim.hit?.outgoing
    const ball =
      now < 0
        ? { p: entry.source.corkAt(now), v: V(0, -1) }
        : !edit && phase !== 'feed' && outgoing && s >= sim.contact
          ? sample(outgoing, s - sim.contact)
          : ballAt(edit ? plan.beat : s)
    const ghost = compare
      ? lastRun
        ? lastRun.at(s)
        : edit
          ? sim.at(s)
          : intended(plan, local(plan, s))
      : null
    const id = [phase, s, yaw, zoom, compare, JSON.stringify(plan)].join('/')
    if (stamp !== id) {
      const source = engine.draw({ camera: camera(), left, red: entry.redAt(now), ball, ghost, size: 1.52 })
      buffer.drawImage(source, 0, 0, cache.width, cache.height)
      stamp = id
    }
    ctx.drawImage(cache, 0, 0, w, h)
    p.begin(w, h, u)
    if ((drag?.id === 'orbit' && drag.moved) || zoomGesture?.scene) return
    if (phase === 'feed') {
      p.gradient(0, 110 * u, '#061523dc', '#06152300')
      p.text('AERIS   /   正手高远球', 25 * u, top + 36 * u, 19, white, 800)
      p.button('skip', w - 76 * u, top + 36 * u, 114, '跳过来球', 'next')
      return
    }
    if (edit) drawRig(left)
    else drawTrace(s)
    header()
    timeline()
    if (menu) popup()
  }

  function drawRig(pose) {
    path = Array.from({ length: 145 }, (_, i) => {
      const s = lerp(...limits, i / 144)
      return [...projectBall(s).slice(0, 2), s]
    })
    const [x, y] = projectBall(plan.beat)
    const active = drag?.id === 'curve'
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, top + 46 * u, w, dock() - top - 46 * u)
    ctx.clip()
    p.line(path, '#1a170c78', 6 * u)
    p.line(path, gold, active ? 4 * u : 2.6 * u, [9 * u, 6 * u])
    for (let i = 8; i < path.length; i += 14) p.circle(...path[i].slice(0, 2), 3.6 * u, gold)
    p.glow(x, y, 45 * u, gold, 0.38)
    p.circle(x, y, 19 * u, '#ffda651a', gold, 2.4 * u)
    if (track && !active) {
      const pts = Array.from({ length: 65 }, (_, i) =>
        project(anchor(intended(plan, lerp(START, END, i / 64)), track))
      )
      p.line(pts, '#11233199', 4 * u)
      p.line(pts, ice, 1.7 * u)
      for (const f of plan.rows[track]) {
        const [a, b] = project(anchor(intended(plan, f.t), track))
        p.circle(a, b, 4 * u, ink, ice, 1.6 * u)
      }
    }
    ctx.restore()
    const bx = clamp(x + 93 * u, 72 * u, w - 74 * u),
      by = clamp(y + 6 * u, top + 92 * u, dock() - 32 * u)
    p.line(
      [
        [x + 17 * u, y],
        [bx - 56 * u, by],
      ],
      gold,
      1.5 * u
    )
    p.box(bx - 58 * u, by - 18 * u, 116 * u, 36 * u, 18 * u, '#231f15ec', gold)
    p.text(active ? ballAt(plan.beat).p.y.toFixed(2) + ' m' : '沿球路拖动', bx, by, 15, gold, 700, 'center')
    p.zone('curveGrip', bx, by, 116 * u, 44 * u)
    if (active) {
      p.line(
        [
          [x, y],
          [drag.px, drag.py],
        ],
        gold,
        1.6 * u,
        [4, 5]
      )
      return
    }
    const occupied = [
      [bx, by, 83 * u],
      [x, y, 42 * u],
    ]
    const ids = ['bat', 'hand', 'elbow', 'body', 'base', 'left', 'right']
    if (track === 'bat') ids.push('face')
    if (track === 'hand' || track === 'roll') ids.push('roll')
    if (track === 'base' || track === 'hip') ids.push('hip', 'lean')
    markers = []
    for (const id of ids) {
      const [a, b] = project(anchor(pose, id))
      const selected = track === group(id)
      const color = selected ? lime : white
      const moving = drag?.id === 'joint' && drag.moved
      if (moving && drag.part !== id) continue
      if (!moving && track && !selected) {
        p.circle(a, b, 5 * u, ink, white, 1.5 * u)
        markers.push({ a, b, id })
        continue
      }
      let best
      for (const sx of [1, -1])
        for (const dy of [0, 39, -39, 70, -70, 102, -102]) {
          const cx = clamp(a + sx * (id === 'face' || id === 'roll' ? 118 : 83) * u, 42 * u, w - 42 * u)
          const cy = clamp(b + dy * u, top + 90 * u, dock() - 28 * u)
          let cost = Math.abs(dy) + (sx === 1 ? 0 : 19) + Math.abs(cx - a) / 5
          if (id === 'left' && sx === 1) cost += 25
          for (const [ox, oy, r] of occupied)
            if (Math.abs(cx - ox) < r + 34 * u && Math.abs(cy - oy) < 45 * u) cost += 500
          for (const part of ids) {
            const [px, py] = project(anchor(pose, part))
            if (Math.hypot(px - cx, py - cy) < 49 * u) cost += 220
          }
          if (along(path, cx, cy).distance < 34 * u) cost += 200
          if (!best || cost < best.cost) best = { cx, cy, cost }
        }
      const { cx, cy } = best
      occupied.push([cx, cy, 39 * u])
      p.line(
        [
          [a, b],
          [cx, cy],
        ],
        '#071923b0',
        3.5 * u
      )
      p.line(
        [
          [a, b],
          [cx, cy],
        ],
        color,
        1.35 * u
      )
      p.circle(a, b, 5.2 * u, ink, color, 2 * u)
      const rotation = ['body', 'hip', 'roll', 'face'].includes(id)
      p.box(
        cx - 35 * u,
        cy - 17 * u,
        70 * u,
        34 * u,
        17 * u,
        selected ? '#1a352cf5' : '#081b2be6',
        selected ? lime : '#e8fbff9a'
      )
      p.icon(rotation ? 'rotate' : id === 'bat' || id === 'hand' ? 'lr' : 'drag', cx - 19 * u, cy, 15, color)
      p.text(names[id], cx + 8 * u, cy, 14, color, 700, 'center')
      p.zone('joint', cx, cy, 72 * u, Math.max(42, 42 * u), { part: id })
      markers.push({ a, b, id })
    }
    if (drag?.id === 'joint' && drag.moved) {
      const m = markers[0]
      if (m)
        p.line(
          [
            [m.a, m.b],
            [drag.px, drag.py],
          ],
          lime,
          1.5 * u,
          [4, 5]
        )
    }
  }
  function drawTrace(s) {
    const out = sim.hit?.outgoing
    if (out && s >= sim.contact) {
      const pts = out.pts.filter((f) => f.t <= s - sim.contact).map((f) => project(f.p))
      p.line(pts, lime, 2.5 * u, [7, 5])
      if (compare && lastRun?.hit) {
        p.line(
          lastRun.hit.outgoing.pts.map((f) => project(f.p)),
          blue,
          2 * u,
          [6, 5]
        )
      }
      if (phase === 'done') p.circle(...project(out.land.p).slice(0, 2), 12 * u, '#dbff5333', lime, 2 * u)
    }
    const n = clamp(Math.floor((s - START) * 240), 0, sim.speeds.length - 1)
    if (s < 0.55)
      for (let j = Math.max(1, n - 62); j <= n; j += 2) {
        const line = [j - 1, j + 1].map((i) => project(sim.at(START + i / 240).bat.p))
        p.line(line, sim.speeds[j] > 10 ? gold : ice, 2.5 * u)
      }
  }
  function header() {
    const y = top + 36 * u,
      compact = w < 860 * u
    p.gradient(0, y + 60 * u, '#03121cf0', '#03121c00')
    if (!compact) {
      p.text('///', 23 * u, y, 24, lime, 900, 'left', 'italic')
      p.text('AERIS', 61 * u, y, 23, white, 900, 'left', 'italic')
    }
    p.button('mode', compact ? 80 * u : 239 * u, y, 152, title, 'down', 'plain', 40)
    let right = w - 33 * u
    const btn = (id, label, icon, width = 42, on = false) => {
      right -= ((width - 42) * u) / 2
      p.button(id, right, y, width, label, icon, on ? 'on' : 'plain', 41)
      right -= (width / 2 + 29) * u
    }
    btn('help', '', 'help')
    if (!compact) btn('sound', '', sound ? 'sound' : 'mute')
    btn('view', '', 'camera')
    if (!compact || w > 620 * u) btn('compare', lastRun ? '上次对照' : '目标对照', 'compare', 115, compare)
    if (editing()) {
      if (!compact) btn('reset', '复原', 'retry', 90)
      else if (w > 530 * u) btn('reset', '', 'retry')
      btn('redo', '', 'forward')
      btn('undo', '', 'back')
      if (!compact) {
        const x = w - 28 * u,
          Y = top + 106 * u
        p.box(x - 163 * u, Y - 21 * u, 176 * u, 72 * u, 15 * u, '#051c2ac9', '#ffffff33')
        p.shadow()
        p.text('击球高度', x - 82 * u, Y, 14, muted, 500, 'right')
        p.text(ballAt(plan.beat).p.y.toFixed(2) + ' m', x, Y, 19, gold, 750, 'right')
        p.text('准备时间', x - 82 * u, Y + 30 * u, 14, muted, 500, 'right')
        p.text((plan.beat - START).toFixed(2) + ' s', x, Y + 30 * u, 19, white, 750, 'right')
        p.shadow(false)
      }
    } else {
      p.button('edit', w - 78 * u, top + 91 * u, 122, '继续编辑', 'back', 'on', 42)
      if (phase === 'done') result()
    }
  }
  function result() {
    const out = sim.hit?.outgoing
    const x = 21 * u,
      y = top + 79 * u
    const label = !out
      ? '挥空'
      : out.net
        ? '下网'
        : !out.in
          ? '界外'
          : out.land.p.x > 5.4
            ? '后场落点'
            : '落在界内'
    p.box(x, y, 230 * u, 142 * u, 18 * u, '#061a29ed', '#ccffff55')
    p.text(label, x + 17 * u, y + 26 * u, 21, out?.in ? lime : fire)
    const lines = out
      ? [
          ['拍头速度', sim.hit.speed.toFixed(1) + ' m/s'],
          ['最高点', out.apex.p.y.toFixed(2) + ' m'],
          ['距对方底线', Math.abs(6.7 - out.land.p.x).toFixed(2) + ' m'],
        ]
      : [
          ['最近间距', (sim.nearest.c.gap * 100).toFixed(1) + ' cm'],
          ['最近时刻', ms(sim.contact - plan.beat)],
          ['峰值拍速', Math.max(...sim.speeds).toFixed(1) + ' m/s'],
        ]
    lines.forEach(([a, b], i) => {
      p.text(a, x + 17 * u, y + (60 + i * 29) * u, 14, muted)
      p.text(b, x + 211 * u, y + (60 + i * 29) * u, 16, white, 700, 'right')
    })
  }
  function overview() {
    return stages
      .map(([label, k, i]) => ({ label, k, key: plan.rows[k].find((f) => f.stage === label) }))
      .filter((a) => a.key)
  }
  function labelStages() {
    for (const [label, k, i] of stages) plan.rows[k][i].stage = label
  }
  labelStages()
  function timeline() {
    const compact = w < 690 * u,
      small = h < 510
    const y = dock(),
      cy = y + (small ? 27 : 34) * u,
      bar = y + (small ? 74 : 94) * u
    const { x, left, right } = bounds()
    p.box(0, y, w, h - y, 0, '#071925f7')
    p.line(
      [
        [0, y],
        [w, y],
      ],
      '#98dada60',
      1
    )
    const z = editing() ? t : clamp(local(plan, time), START, END)
    p.button(
      'track',
      compact ? 55 * u : 70 * u,
      cy,
      compact ? 96 : 114,
      track ? tracks[track] : '全身',
      'down',
      track ? 'on' : 'plain',
      41
    )
    p.text(ms(real(plan, z) - plan.beat), (compact ? 114 : 148) * u, cy, 17, ice, 700)
    if (track && editing() && w > 490 * u) {
      p.button('add', (compact ? 217 : 245) * u, cy, 41, '', 'plus', 'plain', 40)
      p.button('remove', (compact ? 267 : 294) * u, cy, 41, '', 'minus', 'plain', 40)
      if (!compact && w > 880 * u) p.text('拖动节点调时间 · 拖闪电调发力', 334 * u, cy, 14, muted, 500)
    } else if (editing() && w > 870 * u) {
      p.text('拖动关节摆姿态  ·  选择下方动作帧', w * 0.48, cy, 14, muted, 500, 'center')
    }
    if (!editing() && w > 715 * u) {
      p.button('contact', w * 0.445, cy, 104, sim.hit ? '触球' : '最近点', 'aim', 'plain', 40)
    }
    if (!editing() && w > 950 * u) {
      const n = clamp(Math.round((time - START) * 240), 0, sim.speeds.length - 1)
      p.text(
        '拍头  ' + (phase === 'done' && sim.hit ? sim.hit.speed : sim.speeds[n]).toFixed(1) + ' m/s',
        w * 0.59,
        cy,
        16,
        ice,
        600,
        'center'
      )
    }
    const playLabel =
      phase === 'play' ? '暂停' : phase === 'pause' ? '继续' : phase === 'done' ? '重播' : '播放'
    p.button('play', w - 72 * u, cy, 116, playLabel, phase === 'play' ? 'pause' : 'play', 'main', 46)
    if (w > 605 * u) p.button('rate', w - 180 * u, cy, 78, rate + '×', '', 'plain', 40)
    if (!compact && w > 850 * u)
      p.button('zoom', w - 263 * u, cy, 67, scale === 1 ? '2×' : '1×', 'clock', 'plain', 40)
    p.zone('scrub', w / 2, bar + 3 * u, w, 54 * u)
    const clipX = left - 12 * u
    if (w >= 570) {
      p.text(track ? '局部帧' : '动作帧', 24 * u, bar, 15, white, 650)
      if (track) p.zone('all', 51 * u, bar, 96 * u, 55 * u)
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(clipX - 13 * u, bar - 34 * u, w - clipX + 13 * u, 80 * u)
    ctx.clip()
    for (let i = -105; i <= 36; i++) {
      if (i % 2) continue
      const X = x(i / 100)
      p.line(
        [
          [X, bar - 14 * u],
          [X, bar - (i % 10 ? 17 : 21) * u],
        ],
        '#94bfd077',
        1
      )
    }
    p.line(
      [
        [left, bar],
        [right, bar],
      ],
      '#445c6d',
      3 * u
    )
    p.line(
      [
        [left, bar],
        [clamp(x(z), left, right), bar],
      ],
      ice,
      2.5 * u
    )
    if (!editing()) {
      const peak = Math.max(...sim.speeds, 1)
      for (const [run, color] of [
        [compare && lastRun, blue],
        [sim, lime],
      ]) {
        if (!run) continue
        const pts = run.speeds
          .slice(0, Math.ceil((real(plan, END) - START) * 240) + 1)
          .map((v, i) => [x(local(plan, START + i / 240)), bar + 11 * u - (34 * u * v) / peak])
        p.line(pts, color, 1.8 * u)
      }
    }
    const items = track
      ? plan.rows[track].map((key) => ({ key, k: track }))
      : overview().sort((a, b) => a.key.t - b.key.t)
    let lastLabel = -100
    items.forEach(({ key, k, label }, i) => {
      const X = x(key.t),
        active = Math.abs(key.t - z) < 0.009
      if (track && i > 0 && editing()) {
        const a = x(items[i - 1].key.t),
          width = X - a
        if (width > 60 * u) {
          const px = a + width * key.peak
          p.box(a + 7 * u, bar - 5 * u, width - 14 * u, 10 * u, 5 * u, '#286259')
          p.circle(px, bar, 12 * u, '#20352a', gold, 1 * u)
          ctx.save()
          ctx.translate(px, bar)
          ctx.scale(u, u)
          ctx.fillStyle = gold
          ctx.fill(new Path2D('M2 -9L-6 1H-1L-3 9L6 -2H1Z'))
          ctx.restore()
          if (px >= left && px <= right) p.zone('peak', px, bar, 32 * u, 41 * u, { k, i })
        }
      }
      if (X < left - 1 || X > right + 1) return
      const color = active ? lime : key.t === 0 ? gold : white
      ctx.save()
      ctx.translate(X, bar)
      ctx.rotate(Math.PI / 4)
      const r = (active ? 8 : 6) * u
      p.box(-r, -r, r * 2, r * 2, 2 * u, active ? lime : ink, color, 2 * u)
      ctx.restore()
      if (active || (X - lastLabel > 48 * u && Math.abs(X - x(z)) > 44 * u)) {
        p.text(
          label || ms(real(plan, key.t) - plan.beat),
          X,
          bar + 23 * u,
          track ? 11 : 14,
          color,
          600,
          'center'
        )
        lastLabel = X
      }
      if (editing())
        p.zone('key', X, bar + 5 * u, Math.max(30, 38 * u), 50 * u, { k, i: plan.rows[k].indexOf(key) })
    })
    const cursor = x(z)
    p.line(
      [
        [cursor, bar - 24 * u],
        [cursor, bar + 11 * u],
      ],
      lime,
      2 * u
    )
    p.circle(cursor, bar - 24 * u, 4 * u, lime)
    ctx.restore()
  }
  function popup() {
    p.targets = []
    p.box(0, 0, w, h, 0, '#00111a88')
    p.zone('close', w / 2, h / 2, w, h)
    const rows =
      menu === 'track'
        ? [['', '全身'], ...Object.entries(tracks)]
        : menu === 'mode'
          ? [
              ['studio', '动作实验室 · 正手高远球'],
              ['rally', '自由对练'],
              ['serve', '正手发球'],
            ]
          : [
              '沿金色虚线拖球，选择击球点。',
              '点时间轴上的菱形，拖动关节摆姿态。',
              '点「全身」选择部位，左右拖帧调时间。',
              '点 ＋ 添加帧，选中后点 − 删除。',
              '拖动闪电，改变这段动作的加速节奏。',
              '双指缩放场景或时间轴，拖空白转视角。',
              '播放后点「继续编辑」，可与上次对照。',
            ]
    const step = Math.min(51 * u, (h - 88 * u) / rows.length)
    const W = Math.min(w - 22, menu === 'help' ? 450 * u : 320 * u),
      H = rows.length * step + 65 * u,
      X = (w - W) / 2,
      Y = (h - H) / 2
    p.box(X, Y, W, H, 20 * u, '#0b2233fa', '#719098')
    p.text(
      menu === 'track' ? '动作轨道' : menu === 'mode' ? '选择训练' : '动作实验室',
      X + 23 * u,
      Y + 30 * u,
      19,
      lime
    )
    p.icon('close', X + W - 29 * u, Y + 30 * u, 20, white)
    rows.forEach((row, i) => {
      const cy = Y + 54 * u + step * (i + 0.5)
      if (menu === 'help') p.text(row, X + 20 * u, cy, 15, white, 500)
      else {
        p.box(X + 10 * u, cy - step * 0.45, W - 20 * u, step * 0.9, 8 * u, '#193447')
        p.text(row[1], X + 24 * u, cy, 16, row[0] === track ? lime : white)
        p.zone('option', w / 2, cy, W - 20 * u, step, { value: row[0] })
      }
    })
  }
  function snapshot() {
    return { plan: copy(plan), t, track }
  }
  function remember(state) {
    if (JSON.stringify(state.plan) === JSON.stringify(plan)) return
    undo.push(state)
    if (undo.length > 64) undo.shift()
    redo.length = 0
    sim = simulate(plan)
  }
  function history(from, to) {
    if (!from.length) return
    to.push(snapshot())
    const state = from.pop()
    plan = state.plan
    t = state.t
    track = state.track
    sim = simulate(plan)
  }
  function edit() {
    if (!editing() && phase !== 'feed') lastRun = sim
    phase = 'edit'
    time = t = 0
    track = ''
    center = (START + END) / 2
    scale = 1
    stamp = ''
  }
  function play() {
    if (phase === 'play') phase = 'pause'
    else {
      if (phase !== 'pause') {
        time = START
        audio.emit('start')
      }
      phase = 'play'
    }
  }
  function tap(d) {
    const id = d.id
    if (id === 'mode' || id === 'help' || id === 'track') {
      if (phase === 'play') phase = 'pause'
      menu = id
    } else if (id === 'close') menu = ''
    else if (id === 'option') {
      if (menu === 'track') {
        track = d.value
      } else if (d.value !== 'studio') location.search = '?mode=' + d.value
      menu = ''
    } else if (id === 'all') track = ''
    else if (id === 'compare') compare = !compare
    else if (id === 'sound') {
      sound = !sound
      audio.set(sound)
    } else if (id === 'view') {
      yaw = yaw > 0.98 ? 0 : yaw < 0.1 ? 0.48 : 1.34
      zoom = 0.78
    } else if (id === 'reset') {
      plan = initial()
      labelStages()
      edit()
      zoom = 0.78
      yaw = 0.48
    } else if (id === 'undo') history(undo, redo)
    else if (id === 'redo') history(redo, undo)
    else if (id === 'edit' && phase === 'pause') {
      const pos = clamp(local(plan, time), START, END)
      edit()
      t = Math.abs(pos) < 0.012 ? 0 : pos
    } else if (id === 'skip' || id === 'edit') edit()
    else if (id === 'contact') {
      phase = 'pause'
      time = sim.contact
      center = clamp(local(plan, time), START, END)
    } else if (id === 'play') play()
    else if (id === 'rate') rate = rate === 0.65 ? 1 : rate === 1 ? 0.25 : 0.65
    else if (id === 'zoom') {
      scale = scale === 1 ? 2 : 1
      center = t
    } else if (id === 'add') t = keyAt(plan.rows[track], t).t
    else if (id === 'remove') {
      const row = plan.rows[track],
        i = row.findIndex((f) => Math.abs(t - f.t) < 0.012)
      if (i > 0 && i < row.length - 1 && row[i].t !== 0) row.splice(i, 1)
    } else if (id === 'orbit') track = ''
    else if (id === 'node') t = d.at
  }
  function find(x, y) {
    const button = p.pick(x, y)
    if (button) return button
    if (!editing() || menu) return { id: 'orbit' }
    if (along(path, x, y).distance < Math.max(21, 23 * u)) return { id: 'curve' }
    let best = 23,
      part
    for (const m of markers) {
      const dist = Math.hypot(m.a - x, m.b - y)
      if (dist < best) {
        part = m.id
        best = dist
      }
    }
    if (part) return { id: 'joint', part }
    if (track) {
      for (const f of plan.rows[track]) {
        const [a, b] = project(anchor(intended(plan, f.t), track))
        if (Math.hypot(a - x, b - y) < 20) return { id: 'node', at: f.t }
      }
    }
    return { id: 'orbit' }
  }
  function update(d, x, y) {
    const dx = x - d.x,
      dy = y - d.y
    d.px = x
    d.py = y
    d.moved ||= Math.hypot(dx, dy) > 4
    if (d.id === 'curve' || d.id === 'curveGrip') {
      const point = along(path, d.ax + dx, d.ay + dy)
      plan.beat = point.t
      t = 0
      center = 0
    } else if (d.id === 'joint') {
      track = group(d.part)
      if (d.moved) {
        plan = copy(d.before.plan)
        adjust(plan, t, d.part, project, dx, dy)
      }
    } else if (d.id === 'scrub') {
      t = bounds().to(x)
      if (!editing()) {
        time = real(plan, t)
        phase = 'pause'
      }
    } else if (d.id === 'key' || d.id === 'peak') {
      const row = plan.rows[d.k],
        f = row[d.i],
        a = row[d.i - 1],
        b = row[d.i + 1]
      if (d.id === 'peak') {
        f.peak = clamp(d.old.peak + (dx * d.seconds) / (f.t - a.t), 0.23, 0.77)
        t = lerp(a.t, f.t, f.peak)
      } else {
        if (a && b && d.moved && f.t !== 0) {
          f.t = clamp(
            d.old.t + dx * d.seconds,
            Math.max(a.t + 0.012, d.old.t > 0 ? 0.012 : START),
            Math.min(b.t - 0.012, d.old.t < 0 ? -0.012 : END)
          )
        }
        t = f.t
      }
    } else if (d.id === 'node') {
      t = d.at
      if (d.moved) {
        plan = copy(d.before.plan)
        adjust(plan, t, track, project, dx, dy)
      }
    } else if (d.id === 'orbit' && d.moved) yaw = clamp(d.yaw - (dx / w) * 2.8, -0.22, 1.46)
    invalidate()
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
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x, y })
    if (pointers.size === 2) {
      if (drag) {
        plan = drag.before.plan
        t = drag.before.t
        track = drag.before.track
        drag = null
      }
      zoomGesture = { distance: Math.max(5, distance()), zoom, scale, scene: y < dock() }
      return
    }
    if (pointers.size > 1 || zoomGesture) return
    const hit = find(x, y)
    const { left, right, span } = bounds()
    drag = {
      ...hit,
      x,
      y,
      yaw,
      before: snapshot(),
      seconds: span / (right - left),
      old: hit.k ? copy(plan.rows[hit.k][hit.i]) : null,
    }
    if (hit.id === 'curve' || hit.id === 'curveGrip') {
      const [a, b] = projectBall(plan.beat)
      const keep = hit.id === 'curveGrip' || Math.hypot(a - x, b - y) < 19 * u
      drag.ax = keep ? a : x
      drag.ay = keep ? b : y
    }
    update(drag, x, y)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (zoomGesture && pointers.size === 2) {
      const f = distance() / zoomGesture.distance
      if (zoomGesture.scene) zoom = clamp(zoomGesture.zoom * f, 0.6, 1.45)
      else {
        scale = clamp(zoomGesture.scale * f, 1, 5)
        center = t
      }
      invalidate()
    } else if (drag) update(drag, e.clientX, e.clientY)
  })
  function release(e) {
    if (!pointers.delete(e.pointerId)) return
    if (!pointers.size) zoomGesture = null
    const d = drag
    drag = null
    if (d) {
      if (e.type === 'pointercancel') {
        plan = d.before.plan
        t = d.before.t
        track = d.before.track
      } else {
        update(d, e.clientX, e.clientY)
        if (!d.moved) tap(d)
        if (!['undo', 'redo'].includes(d.id)) remember(d.before)
      }
    }
    invalidate()
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'play') phase = 'pause'
    invalidate()
  })
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault()
      phase === 'feed' ? edit() : play()
    }
    if (e.key === 'Escape') {
      menu = ''
      edit()
    }
    if (editing() && (e.metaKey || e.ctrlKey) && e.key === 'z') {
      e.preventDefault()
      history(undo, redo)
    }
    invalidate()
  })
  canvas.addEventListener('dblclick', (e) => {
    if (editing() && track && e.clientY > dock() + 54 * u) {
      const prev = snapshot()
      t = keyAt(plan.rows[track], bounds().to(e.clientX)).t
      remember(prev)
      invalidate()
    }
  })
  function frame(now) {
    requestAnimationFrame(frame)
    if (!engine.panorama.image?.complete || !w || document.hidden) return
    const dt = prior ? Math.min(0.105, (now - prior) / 1000) : 0
    prior = now
    if (live() && !menu) {
      const before = time
      time += dt * (phase === 'feed' ? 1.4 : rate)
      if (phase === 'feed' && time >= 0) {
        edit()
        audio.emit('freeze')
      } else if (phase === 'play') {
        if (before < sim.contact && time >= sim.contact) audio.emit(sim.hit ? 'hit' : 'miss', sim.hit)
        if (time >= sim.end) {
          time = sim.end
          phase = 'done'
        }
      }
      dirty = true
    }
    if (dirty) {
      drawScene()
      dirty = false
    }
  }
  requestAnimationFrame(frame)
}
