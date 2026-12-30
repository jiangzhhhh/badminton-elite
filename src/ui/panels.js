import { MODES } from '../core/rally.js'
import { lime, ice, white, muted } from './paint.js'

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
  const modes = [...MODES, { id: 'studio', name: '动作实验室', description: '正手高远球 · 编排关键帧' }]
  const slot = (height - 87 * u) / modes.length
  modes.forEach(({ id, name, description }, i) => {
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
    p.icon(['feather', 'rise', 'ud', 'lr', 'jump', 'aim', 'clock', 'drag'][i], ax, cy, 22, is ? lime : ice)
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
  p.text('球场手势', x + 25 * u, y + 36 * u, 23, white, 750)
  p.icon('close', x + width - 31 * u, y + 34 * u, 22, white)
  p.zone('close', x + width - 31 * u, y + 34 * u, 48 * u, 48 * u)
  const lines = [
    ['aim', '球位', '黄圈和白圈对应同一时刻的球和拍头。'],
    ['clock', '出手', '横拖黄圈旁的「出手」，向左提前，向右推迟。'],
    ['drag', '球拍', '拖拍头旁的按钮。点 ＋ 调拍面、挥向和力度。'],
    ['rotate', '身体', '横拖前后倾，下拖屈膝。点 ＋ 拧转躯干。'],
    ['lr', '站位', '横拖上步或后撤。后场视角改为前后左右移动。'],
    ['jump', '起跳', '打开起跳，再横拖「蹬地」。左早右晚。'],
    ['feather', '发球', '左拉引拍，上拖抬高放球点，观察球路。'],
    ['camera', '观察', '拖空地换视角。回放时点触球或最近点定格。'],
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

export function sheet(p, game) {
  if (game.menu) {
    p.g.fillStyle = '#030d1db0'
    p.g.fillRect(0, 0, p.w, p.h)
    p.zone('close', p.w / 2, p.h / 2, p.w, p.h)
    if (game.menu === 'modes') modes(p, game)
    else tutorial(p)
  }
}
