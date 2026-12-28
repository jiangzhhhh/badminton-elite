import { MODES } from '../core/rally.js'
import { clamp, deg } from '../core/math.js'
import { windowOf } from '../core/contact.js'
import { lime, ice, white, ink, muted } from './paint.js'

const signed = (v) => (v > 0 ? '+' + v : String(v))
const degrees = (v) => signed(Math.round(v / deg)) + '°'
const percent = (v) => Math.round(v * 100) + '%'
const cm = (v) => signed(Math.round(v * 100)) + ' cm'
const millis = (v) => signed(Math.round(v * 1000)) + ' ms'
export const sliders = {
  jump: ['delay', '起跳时机', -0.232, 0.21, millis],
  step: ['step', '前后站位', -2.4, 2.4, cm],
  lane: ['lane', '横向修正', -1.2, 1.2, cm],
  reach: ['reach', '向前伸拍', -0.29, 1.16, cm],
  height: ['height', '拍头相对持拍肩', -0.92, 1.145, cm],
  face: ['face', '拍面开合', -26 * deg, 26 * deg, degrees],
  slice: ['slice', '挥拍偏角', -62 * deg, 62 * deg, degrees],
  power: ['power', '挥拍力度', 0.12, 1, percent],
  lean: ['lean', '躯干前倾', -0.2, 0.59, degrees],
  bend: ['bend', '屈膝下沉', 0, 0.264, (v) => Math.round(v * 100) + ' cm'],
  turn: ['turn', '转体幅度', 0, 1, percent],
  open: ['open', '拍面角度', 21, 61, (v) => Math.round(v) + '°'],
  servicePower: ['power', '引拍幅度', 0.39, 1.25, (v) => Math.round(v * 80) + '%'],
  drop: ['drop', '放球高度', 1.13, 1.36, (v) => v.toFixed(2) + ' m'],
  dir: ['dir', '发球方向', -0.37, 0.02, degrees],
}

export function slider(p, x, y, w, definition, value) {
  const [key, title, min, max, print] = definition,
    u = p.u
  const k = clamp((value - min) / (max - min)),
    px = x + k * w,
    py = y + 18 * u
  p.text(title, x, y - 2 * u, 14, white, 550)
  p.text(print(value), x + w, y - 2 * u, 14, lime, 650, 'right')
  p.line(
    [
      [x, py],
      [x + w, py],
    ],
    '#547078',
    4 * u
  )
  const zero = x + w * clamp(-min / (max - min))
  p.line(
    [
      [zero, py],
      [px, py],
    ],
    lime,
    4 * u
  )
  if (min < 0 && max > 0)
    p.line(
      [
        [zero, py - 5 * u],
        [zero, py + 5 * u],
      ],
      '#ffffffb0',
      1.4 * u
    )
  p.circle(px, py, 8.5 * u, lime, ink, 1.5 * u)
  p.zone('slider', x + w / 2, py - 4 * u, w + 26 * u, Math.max(39, 44 * u), {
    x0: x,
    x1: x + w,
    min,
    max,
    key,
  })
}

function tuner(p, game, ui) {
  const { u, w, h, pad, tiny } = p
  const serving = game.entry.mine
  const tab = ui.tuning
  let rows
  if (serving) rows = [sliders.servicePower, sliders.open, sliders.drop, sliders.dir]
  else {
    const [t0, t1] = windowOf(game.entry.feed)
    const time = ['time', '出手时机', t0 - game.entry.feed.beat, t1 - game.entry.feed.beat, millis]
    rows =
      tab === 'body'
        ? [sliders.lean, sliders.bend, sliders.turn]
        : tab === 'feet'
          ? [sliders.step, sliders.lane, game.plan.jump ? sliders.jump : time]
          : tab === 'reach'
            ? [sliders.height, sliders.reach, time]
            : [sliders.face, sliders.slice, sliders.power]
  }
  const boxW = Math.min(w - 16, 314 * u)
  const gap = Math.max(48, Math.min(65, (h / u - 196) / rows.length))
  const boxH = ((serving ? 106 : 154) + gap * rows.length) * u
  const x = tiny ? (w - boxW) / 2 : w - pad - boxW
  const y = tiny
    ? Math.max(10 * u, h - boxH - 75 * u)
    : Math.max(8 * u, Math.min(h - boxH - 105 * u, (h - boxH) * 0.5))
  const inner = x + 22 * u,
    width = boxW - 44 * u
  p.box(x, y, boxW, boxH, 20 * u, '#061723f5', '#9ddef34a', 1.25 * u)
  p.zone('panel', x + boxW * 0.5, y + boxH * 0.5, boxW, boxH)
  p.text(serving ? '正手发球' : '动作调节', inner, y + 31 * u, 19, white, 750)
  p.icon('close', x + boxW - 28 * u, y + 30 * u, 21, white)
  p.zone('close', x + boxW - 28 * u, y + 30 * u, 46 * u, 46 * u)
  if (!serving) {
    const tabs = [
      ['feet', '步法'],
      ['body', '躯干'],
      ['reach', '触点'],
      ['arm', '挥拍'],
    ]
    tabs.forEach(([id, text], i) => {
      const tx = inner + ((i + 0.5) * width) / 4
      p.button('tab-' + id, tx, y + 78 * u, width / 4 / u - 5, text, null, id === tab ? 'on' : 'plain', 37)
    })
  }
  rows.forEach((row, i) => {
    const value = row === sliders.reach ? game.round.shot.aim.target.x : game.plan[row[0]]
    slider(p, inner, y + (serving ? 68 : 117) * u + i * gap * u, width, row, value)
  })
  const helper = serving
    ? '对角发球 · 触球高度须低于 1.15 m'
    : tab === 'body'
      ? '转体会改变拍头速度和肩的位置'
      : tab === 'feet'
        ? game.plan.jump
          ? '起跳负值提前，正值延后'
          : '站位正值向前，横向正值向右手侧'
        : tab === 'reach'
          ? '伸拍受臂长限制，出手正值延后'
          : '拍面正值打开，偏角越大越接近切击'
  p.text(helper, inner, y + boxH - 21 * u, 12, muted, 500)
}

function modes(p, game) {
  const { u, w, h } = p
  const height = Math.min(600 * u, h - 20),
    width = Math.min(458 * u, w - 24)
  const x = (w - width) / 2,
    y = (h - height) / 2
  p.box(x, y, width, height, 23 * u, '#081a29f9', '#98cbe33f', 1.3 * u)
  p.zone('panel', x + width / 2, y + height / 2, width, height)
  p.text('选择训练', x + 25 * u, y + 36 * u, 23, white, 700)
  p.icon('close', x + width - 30 * u, y + 34 * u, 22, white)
  p.zone('close', x + width - 30 * u, y + 34 * u, 48 * u, 48 * u)
  const slot = (height - 87 * u) / MODES.length
  MODES.forEach(({ id, name, description }, i) => {
    const cy = y + 67 * u + slot * (i + 0.5)
    const is = game.mode === id
    p.box(
      x + 14 * u,
      cy - slot * 0.45,
      width - 28 * u,
      slot * 0.9,
      12 * u,
      is ? '#243e38' : '#142a3b',
      is ? '#d5ff4a99' : '#f4ffff0a',
      u
    )
    const ax = x + 39 * u
    p.icon(['feather', 'rise', 'ud', 'lr', 'jump', 'aim', 'clock'][i], ax, cy, 22, is ? lime : ice)
    const detail = slot > 52 * u
    p.text(name, ax + 25 * u, cy - (detail ? 11 : 0) * u, 17, is ? lime : white, 700)
    if (detail) p.text(description, ax + 25 * u, cy + 11 * u, 13, muted, 450)
    p.icon(is ? 'check' : 'forward', x + width - 40 * u, cy, 17, is ? lime : muted)
    p.zone('mode-' + id, x + width / 2, cy, width - 24 * u, slot)
  })
}

function tutorial(p) {
  const { u, w, h } = p
  const width = Math.min(578 * u, w - 24),
    height = Math.min(498 * u, h - 22)
  const x = (w - width) / 2,
    y = (h - height) / 2
  p.box(x, y, width, height, 23 * u, '#081a29f9', '#98cbe34f', 1.3 * u)
  p.zone('panel', x + width / 2, y + height / 2, width, height)
  p.text('掌握击球点', x + 25 * u, y + 36 * u, 23, white, 750)
  p.icon('close', x + width - 31 * u, y + 34 * u, 22, white)
  p.zone('close', x + width - 31 * u, y + 34 * u, 48 * u, 48 * u)
  const lines = [
    ['aim', '看球', '黄圈是预计球位，白圈是拍头。拖空地转视角。'],
    ['lr', '站位', '横拖鞋子上网或后撤，后场视角改为纵拖。'],
    ['drag', '身体', '横拖控制前后倾，向下拖动屈膝。'],
    ['feather', '球拍', '拖动拍头。高球在身前上方打，低球向上挑。'],
    ['jump', '起跳', '起跳后不能再蹬地。负值提前，正值延后。'],
    ['adjust', '调节', '点标签可微调。拍面、转体和力度都会影响球路。'],
    ['replay', '复盘', '重练同一拍，蓝色残影是上次的动作。'],
  ]
  const row = (height - 131 * u) / lines.length
  lines.forEach(([icon, title, body], i) => {
    const cy = y + 64 * u + row * (i + 0.5)
    const tx = x + 25 * u
    p.icon(icon, tx + 10 * u, cy, 22, i ? ice : lime)
    p.text(title, tx + 34 * u, cy, 15, white, 700)
    const max = width - 128 * u
    const size = Math.min(14, (14 * max) / p.width(body, 14, 450))
    p.text(body, tx + 82 * u, cy, size, muted, 450)
    if (i !== lines.length - 1)
      p.line(
        [
          [tx, cy + row / 2],
          [x + width - 25 * u, cy + row / 2],
        ],
        '#ffffff1c',
        1
      )
  })
  if (width > 475 * u)
    p.text('空格  播放    J  起跳    V  视角    R  重练', x + 24 * u, y + height - 34 * u, 12, muted, 500)
  p.button('closeHelp', x + width - 75 * u, y + height - 35 * u, 106, '知道了', null, 'main', 42)
}

export function sheet(p, game, ui) {
  if (game.menu) {
    p.g.fillStyle = '#030d1db0'
    p.g.fillRect(0, 0, p.w, p.h)
    p.zone('close', p.w / 2, p.h / 2, p.w, p.h)
    if (game.menu === 'modes') modes(p, game)
    else tutorial(p)
  } else tuner(p, game, ui)
}
