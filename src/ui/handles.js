import { clamp } from '../core/math.js'
import { branches, tools, limits } from './gestures.js'
import { gripLayout } from './placement.js'
import { white, ice, lime, ink } from './paint.js'

const amber = '#ffdc58'
const gripColor = (id) => (id === 'time' ? amber : id === 'delay' ? lime : ice)

// A frozen scene still redraws its highlights. Do not solve placement
// again until the projection, pose or available screen space changes.
function layout(p, game, anchors, branch) {
  const frame = p.grips
  const last = p.lastLayout
  const stamp = [
    frame.left,
    frame.top,
    frame.right,
    frame.bottom,
    frame.u,
    ...Object.values(anchors).flatMap((a) => [a.x, a.y, a.r]),
    ...frame.blocked.flatMap((b) => [b.x, b.y, b.w, b.h]),
  ].join()
  if (last?.round === game.round && last.stamp === stamp) {
    if (last.branch === branch) return last.items
    frame.fixed = last.items.filter((item) => !item.extra)
  } else if (last?.round.entry === game.entry && last.u === p.u) {
    frame.previous = last.items
  }
  const items = gripLayout(frame, anchors, branch)
  p.lastLayout = { round: game.round, stamp, branch, u: p.u, items }
  return items
}

export function gripButtons(p, game, anchors, branch, rear) {
  const { u } = p
  const items = layout(p, game, anchors, branch)
  for (const { id, line } of items) {
    if (!line) continue
    const color = gripColor(id)
    p.line(line, '#05202e9c', 3.2 * u)
    p.line(line, color + 'da', 1.45 * u)
    p.circle(...line[0], 2.6 * u, color, ink, 1.1 * u)
  }
  for (const { id, x, y, width: w, height: h, w: hitWidth, h: hitHeight, anchor, extra } of items) {
    const [label, axis] = tools[id]
    const more = id in branches
    const chosen = branch === id || p.pressed === id
    const color = gripColor(id)
    const fill = chosen ? '#0b413ff2' : extra ? '#0c303fee' : '#091b2de0'
    const border = chosen ? ice : id === 'time' || extra ? color + 'a0' : '#d2faff77'
    if (chosen) p.glow(x, y, w * 0.68, color, 0.13)
    p.box(x - w / 2, y - h / 2, w, h, h / 2, fill, border, 1.2 * u)
    const guide = rear && id === 'feet' ? 'drag' : axis
    const labelX = x + (more ? 1 : 13) * u
    p.icon(guide, labelX - 30 * u, y, 19, color, 2.3)
    p.text(
      label,
      labelX,
      y - 0.25 * u,
      16,
      chosen || id === 'time' || id === 'delay' ? color : white,
      660,
      'center'
    )
    if (more) {
      const cx = x + w / 2 - 17 * u
      p.circle(cx, y, 8.8 * u, chosen ? ice : '#80efe920')
      p.icon(chosen ? 'minus' : 'plus', cx, y, 14, chosen ? ink : ice, 2.35)
    }
    p.zone(id, x, y, hitWidth, hitHeight, { pull: true, side: x < anchor.x ? -1 : 1 })
  }
}

// A dial surrounds the finger on one-axis gestures. No panel or numbers
// are needed to see the remaining travel, even on a missed stroke.
function dial(p, id, plan, x, y, r, vertical) {
  const [lo, hi] = limits[id]
  const value = plan[id === 'draw' ? 'power' : id === 'hold' ? 'drop' : id]
  const fraction = clamp((value - lo) / (hi - lo))
  const center = vertical ? Math.PI : -Math.PI / 2
  const span = Math.PI * 0.32
  const start = center - span
  const finish = start + span * 2 * (id === 'draw' ? 1 - fraction : fraction)
  const color = fraction === 0 || fraction === 1 ? '#ffca72' : ice
  const wide = r + 11 * p.u
  p.circle(x, y, wide, null, '#092334d6', 6 * p.u, start, center + span)
  p.circle(x, y, wide, null, '#adcfdb90', 2 * p.u, start, center + span)
  if (fraction > 0) {
    if (id === 'draw') p.circle(x, y, wide, null, color, 2.5 * p.u, finish, center + span)
    else p.circle(x, y, wide, null, color, 2.5 * p.u, start, finish)
  }
  p.circle(x + Math.cos(finish) * wide, y + Math.sin(finish) * wide, 4.3 * p.u, color, ink, p.u * 1.5)
}

function timing(p, plan, d) {
  const { u } = p
  const ms = Math.round(plan[d.id] * 1000)
  const color = d.id === 'time' ? amber : lime
  const text = tools[d.id][0] + '  ' + (ms > 0 ? '+' : '') + ms + ' ms'
  const width = Math.max(p.width(text, 15, 650) + 89 * u, 174 * u)
  // Keep the timing hint on the outside of the finger, away from the
  // racket or the feet. Its side is fixed for this gesture.
  const x = clamp(d.x + d.zone.side * width * 0.35, width * 0.5 + p.pad, p.w - width * 0.5 - p.right)
  const y = Math.max(p.top + 18 * u, d.y - Math.max(55, 67 * u))
  p.box(x - width / 2, y - 19 * u, width, 38 * u, 19 * u, '#061928ed', color + '9c', u)
  p.text(text, x, y, 15, color, 650, 'center')
  for (const s of [-1, 1]) {
    p.icon(s === -1 ? 'back' : 'forward', x + s * (width / 2 - 13 * u), y, 14, white)
    p.text(s === -1 ? '早' : '晚', x + s * (width / 2 - 26 * u), y, 13, white, 550, 'center')
  }
}

// There is only one active tether. End it on the outside of the racket
// and leave the central span faint so it can't look like a second flight.
export function tether(p, game, d, anchor, inset) {
  const { u, g } = p
  const { id } = d
  const color = gripColor(id)
  const [ax, ay] = anchor
  const [x, y] = d.tip
  const dx = x - ax,
    dy = y - ay,
    length = Math.hypot(dx, dy)
  const r = Math.max(24, 27 * u)
  if (d.zone.pull && length > inset + r + 5) {
    const start = [ax + (inset * dx) / length, ay + (inset * dy) / length]
    const end = [x - (r * dx) / length, y - (r * dy) / length]
    const gradient = g.createLinearGradient(...start, ...end)
    gradient.addColorStop(0, color)
    gradient.addColorStop(0.18, color + '66')
    gradient.addColorStop(0.7, color + '45')
    gradient.addColorStop(1, color)
    p.line([start, end], '#031a2b57', 2.7 * u)
    p.line([start, end], gradient, 1.5 * u)
    p.circle(...start, 3.1 * u, color, ink, u)
    p.circle(...end, 3.2 * u, color, ink, u)
  }
  if (d.zone.pull) {
    if (Math.hypot(x - d.x, y - d.y) > r + 10 * u) {
      p.circle(d.x, d.y, 7 * u, ink, color, 1.7 * u)
      p.line(
        [
          [d.x, d.y],
          [x, y],
        ],
        color + '89',
        1.4 * u,
        [2 * u, 4 * u]
      )
    }
    p.circle(x, y, r, '#112a394a', color, 1.9 * u)
    p.circle(x, y, r + 4 * u, null, '#ffffff5a', 1 * u)
    const axis = d.rear && id === 'feet' ? 'drag' : tools[id][1]
    if (id in limits && id !== 'delay') dial(p, id, game.plan, x, y, r, axis === 'ud')
    if (axis !== 'ud') {
      p.icon('back', x - r - 13 * u, y, 17, color, 2.75)
      p.icon('forward', x + r + 13 * u, y, 17, color, 2.75)
    }
    if (axis !== 'lr') {
      p.icon('up', x, y - r - 13 * u, 17, color, 2.75)
      p.icon('down', x, y + r + 13 * u, 17, color, 2.75)
    }
  }
  if (id === 'time' || id === 'delay') timing(p, game.plan, d)
}
