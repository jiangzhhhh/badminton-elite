import { clamp, deg, diff, lerp, smooth } from '../core/math.js'
import { forehandArc } from '../core/rig.js'
import { windowOf } from '../core/contact.js'

// The fingertip is a remote handle. Only the displacement since pointerdown
// enters the solver. Picking up a handle again never resets the last pose.
export const primary = ['arm', 'time', 'body', 'feet']
export const serving = ['hold', 'draw', 'open', 'dir']
export const branches = {
  arm: ['face', 'slice', 'power'],
  body: ['turn'],
  feet: ['lane'],
}
export const limits = {
  delay: [-0.232, 0.21],
  lane: [-1.2, 1.2],
  turn: [0, 1],
  slice: [-62 * deg, 62 * deg],
  face: [-26 * deg, 26 * deg],
  power: [0.12, 1],
  open: [21, 61],
  dir: [-0.37, 0.02],
  draw: [0.39, 1.25],
  hold: [1.13, 1.36],
}
export function rearView(ui) {
  return ui.orbit != null
    ? ui.orbit > 1.55
    : ui.angle === 2 || (ui.angle === 0 && ui.width / ui.height < 0.86)
}
export const tools = {
  time: ['出手', 'lr'],
  delay: ['蹬地', 'lr'],
  arm: ['球拍', 'drag'],
  body: ['身体', 'drag'],
  feet: ['站位', 'lr'],
  hold: ['放球', 'ud'],
  draw: ['引拍', 'lr'],
  open: ['拍面', 'ud'],
  dir: ['方向', 'lr'],
  turn: ['转体', 'lr'],
  face: ['拍面', 'ud'],
  slice: ['挥向', 'lr'],
  power: ['力度', 'ud'],
  lane: ['横移', 'lr'],
}

export function dragPose(d, x, y, view, feed) {
  const { plan, id, pixels: q, rear } = d
  const dx = x - d.x,
    dy = y - d.y
  // Fine motion in the middle, more travel near the edge of a short screen.
  const span = Math.max(58, 80 * d.scale)
  const travel = (s) => {
    const k = s / span
    return k * (0.56 + 0.44 * Math.abs(k))
  }
  const horizontal = travel(dx),
    up = travel(-dy)
  if (id === 'time') {
    const [a, b] = windowOf(feed)
    return { time: clamp(plan.time + horizontal * 0.3, a - feed.beat, b - feed.beat) }
  }
  const set = (key, delta) => ({ [key]: clamp(plan[key] + delta, ...limits[id]) })
  if (id === 'delay') return set(id, horizontal * 0.22)
  if (id === 'lane') return set(id, horizontal)
  if (id === 'turn') return set(id, horizontal * 0.8)
  if (id === 'slice') return set(id, horizontal * 62 * deg)
  if (id === 'power') return set(id, up * 0.61)
  if (id === 'face') return set(id, up * 26 * deg)
  if (id === 'open') return { ...set(id, up * 28), key: -1 }
  if (id === 'dir') return { ...set(id, horizontal * 0.25), key: -1 }
  if (id === 'hold') return { ...set('drop', (-dy / q) * 0.62), key: -1 }
  if (id === 'draw') {
    const draw = { ...set('power', (-dx / q) * 0.82), key: -1 }
    if (!d.zone.pull) draw.open = clamp(plan.open - (dy / q) * 43, ...limits.open)
    return draw
  }
  if (id === 'feet') {
    const delta = rear ? (-dy / q) * 1.48 : view.translateX(d.anchor, dx)
    return {
      step: clamp(plan.step + delta, -2.4, 2.4),
      lane: rear ? clamp(plan.lane + dx / q, ...limits.lane) : plan.lane,
    }
  }
  if (id === 'body')
    return {
      lean: clamp(plan.lean + (dx / q) * 1.65, -0.2, 0.59),
      bend: clamp(plan.bend + (dy / q) * 0.69, 0, 0.264),
    }
  if (id === 'arm') {
    const [sx, sy] = view.project(d.anchor)
    const move = diff(view.intersect(sx + dx, sy + dy, d.anchor), d.anchor)
    const delta = rear ? dx / q : clamp(move.x, -2, 2)
    const height = clamp(d.reach.y + (rear ? -dy / q : move.y), -0.92, 1.145)
    const arc = forehandArc(height) - forehandArc(d.reach.y)
    const side = lerp(arc, delta, smooth(Math.abs(delta), 0, Math.max(0.005, Math.abs(arc))))
    return { reach: clamp(d.reach.x + side, -0.29, 1.16), height }
  }
}
