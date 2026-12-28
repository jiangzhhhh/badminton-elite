import { clamp } from '../core/math.js'
import { branches, primary, serving } from './gestures.js'

// Work in projected CSS pixels throughout. A handle's centre, visible pill
// and full touch target all use the same position, even on a Retina display.
const overlaps = (a, b, gap) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap

// A short leader ends on the nearer round end of the pill.
function leader({ x, y, width, height, anchor }) {
  const dx = clamp(anchor.x - x, (height - width) / 2, (width - height) / 2)
  const vx = x + dx - anchor.x,
    vy = y - anchor.y
  const d = Math.hypot(vx, vy)
  if (d < anchor.r + height / 2 + 3) return null
  const at = (t) => [anchor.x + (vx * t) / d, anchor.y + (vy * t) / d]
  return [at(anchor.r), at(d - height / 2)]
}

function cross([a, b], [c, d]) {
  const side = ([x, y], [u, v], [px, py]) => (u - x) * (py - y) - (v - y) * (px - x)
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

function intersects(line, b) {
  const [[x, y], [tx, ty]] = line
  const dx = tx - x,
    dy = ty - y
  // Separating axes of a line segment and an axis-aligned rectangle.
  return (
    Math.abs(x + tx - 2 * b.x) <= b.w + Math.abs(dx) &&
    Math.abs(y + ty - 2 * b.y) <= b.h + Math.abs(dy) &&
    Math.abs((x - b.x) * dy - (y - b.y) * dx) * 2 <= b.w * Math.abs(dy) + b.h * Math.abs(dx)
  )
}

// Search outward from the object's right side. At each horizontal offset
// the nearest free row is either the desired row or an obstacle's edge.
// Keep UI hit regions strictly disjoint; object clearance and sightlines
// are ranked separately so a crowded portrait view still has usable grips.
function place(frame, origin, box, taken, extra) {
  const { u, left, right, top, bottom, avoid, path } = frame
  const { w, h } = box
  const gap = Math.max(3, 4 * u)
  const pitch = Math.max(50, 56 * u)
  const step = w / 2 + origin.r + (extra ? 12 : 32) * u
  const idealX = origin.x + step,
    idealY = origin.y + (extra ? 0 : 12 * u)
  const min = left + w / 2,
    max = right - w / 2
  const lo = top + h / 2,
    hi = bottom - h / 2
  if (lo > hi || min > max) return null
  const previous = !extra && frame.previous?.find((p) => p.id === box.id)
  const obstacles = [...taken, ...avoid]
  const cost = (x, y, limit) => {
    const dx = x - origin.x,
      dy = y - origin.y
    const shape = { x, y, w, h }
    if (taken.some((b) => overlaps(shape, b, gap - 0.01))) return Infinity
    // Keep a fingertip away from the target even when the leader is diagonal.
    const clear = Math.hypot(Math.max(0, Math.abs(dx) - w / 2), Math.max(0, Math.abs(dy) - h / 2))
    // One unit of cost is a handle pitch of displacement from the
    // preferred spot. Blocking a joint or another leader costs much more.
    const distance = Math.hypot(dx, dy)
    let score = ((Math.abs(dx) - step) / pitch) ** 2 + ((y - idealY) / pitch) ** 2
    if (!extra && clear < origin.r + 10 * u) score += 8
    if (!extra && distance < Math.max(63, 70 * u)) score += 12
    if (!extra && distance > 3.1 * pitch) score += 4
    if (dx < 0) score += 13
    else if (dx < w / 2) score += 2.5
    if (dy < -pitch / 2) score += 0.5 + Math.max(0, -dy / pitch - 0.9) * 2
    if (previous) {
      const oldX = previous.x - previous.anchor.x,
        oldY = previous.y - previous.anchor.y
      // Prefer following a small edit without swapping neighbouring labels.
      score += Math.min(2.5, (Math.hypot(dx - oldX, dy - oldY) / pitch) * 1.5)
    }
    if (score >= limit) return score
    for (const b of avoid) if (overlaps(shape, b, 2 * u)) score += b.weight
    if (path.some(([px, py]) => Math.abs(px - x) < w / 2 + 4 * u && Math.abs(py - y) < h / 2 + 4 * u))
      score += 4
    if (score >= limit || extra) return score
    const line = leader({ ...shape, ...box, anchor: origin })
    if (line)
      for (const b of avoid) {
        if (b.weight < 90 || Math.hypot(b.x - origin.x, b.y - origin.y) < b.w * 0.6) continue
        if (intersects(line, { ...b, w: b.w * 0.7, h: b.h * 0.7 })) score += 3
      }
    for (const b of taken) {
      if (line && b.anchor && intersects(line, b)) score += 24
      if (b.line && intersects(b.line, shape)) score += 24
      if (line && b.line && cross(line, b.line)) score += 9
      if (
        (box.id === 'feet' && b.id === 'body' && y <= b.y) ||
        (box.id === 'body' && b.id === 'feet' && y >= b.y)
      )
        score += 24
      if (
        b.anchor &&
        Math.abs(b.anchor.y - origin.y) > pitch * 0.6 &&
        (origin.y - b.anchor.y) * (y - b.y) < 0 &&
        Math.abs(b.x - x) < w * 1.2
      )
        score += 8
    }
    return score
  }
  let best = null
  const testColumn = (x) => {
    const ys = [
      idealY,
      origin.y + pitch * 0.68,
      origin.y - pitch * 0.5,
      origin.y + pitch,
      origin.y - pitch,
      lo,
      hi,
      hi - h - gap,
      lo + h + gap,
    ]
    if (previous) ys.push(origin.y + previous.y - previous.anchor.y)
    for (const b of obstacles) {
      if (Math.abs(x - b.x) >= (w + b.w) / 2 + gap) continue
      const dy = (h + b.h) / 2 + gap
      ys.push(b.y + dy, b.y - dy)
    }
    for (let y of ys) {
      y = clamp(y, lo, hi)
      const score = cost(x, y, best?.score ?? Infinity)
      if (score < (best?.score ?? Infinity)) best = { x, y, score }
    }
  }
  if (previous) testColumn(clamp(origin.x + previous.x - previous.anchor.x, min, max))
  for (const shift of [0, 0.45, -0.38, 0.9, -0.85, 1.4, 2.05, 2.75]) {
    testColumn(clamp(idealX + shift * pitch, min, max))
    if (best?.score < 0.01) break
  }
  if (!best || best.score >= 8) {
    for (const sign of [-1, 1]) testColumn(clamp(origin.x - step + sign * 0.2 * pitch, min, max))
    // Also consider narrow gaps between touch zones on very small screens.
    for (const b of taken) {
      const d = (w + b.w) / 2 + gap
      testColumn(clamp(b.x + d, min, max))
      testColumn(clamp(b.x - d, min, max))
    }
    testColumn(min)
    testColumn(max)
  }
  return best
}

function size(id, u) {
  const width = id in branches ? Math.max(84, 100 * u) : Math.max(68, 81 * u)
  const height = Math.max(35, 41 * u)
  return { id, width, height, w: width + 4, h: Math.max(44, 48 * u) }
}

function primaryGrips(frame, anchors) {
  // Solve the small cluster in both directions. A locally ideal racket
  // position can otherwise push the foot grip above the player's head.
  const ids = anchors.arm ? [...primary, ...(anchors.delay ? ['delay'] : [])] : serving
  const vertical = [...ids].sort((a, b) => anchors[a].y - anchors[b].y)
  const horizontal = [...ids].sort((a, b) => anchors[a].x - anchors[b].x)
  const orders = [ids, vertical, [...vertical].reverse(), horizontal, [...horizontal].reverse()]
  let best = Infinity,
    items = []
  const seen = new Set()
  for (const order of orders) {
    const key = order.join()
    if (seen.has(key)) continue
    seen.add(key)
    const group = []
    const occupied = [...frame.blocked]
    let score = 0
    for (const id of order) {
      const anchor = anchors[id]
      if (!anchor) continue
      const box = size(id, frame.u)
      const spot = place(frame, anchor, box, occupied, false)
      if (!spot) {
        score += 1e6
        continue
      }
      score += spot.score
      if (score >= best) break
      const item = { anchor, ...box, x: spot.x, y: spot.y }
      item.line = leader(item)
      occupied.push(item)
      group.push(item)
    }
    if (score < best) {
      best = score
      items = group
    }
    if (best < 0.05) break
  }
  return items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
}

export function gripLayout(frame, anchors, branch) {
  const { u } = frame
  const items = frame.fixed ? [...frame.fixed] : primaryGrips(frame, anchors)
  const taken = [...frame.blocked, ...items]
  // Expand next to the chosen pill without displacing any primary grip.
  const parent = items.find((item) => item.id === branch)
  if (parent && branch in branches) {
    const group = branches[branch]
    const origin = { x: parent.x, y: parent.y, r: parent.width / 2 }
    const box = size(group[0], u)
    const h = box.h
    const pitch = h + Math.max(5, 6 * u)
    const stack = place(frame, origin, { ...box, h: h + pitch * (group.length - 1) }, taken, true)
    for (const [i, id] of group.entries()) {
      const spot =
        stack && stack.score < 55
          ? { x: stack.x, y: stack.y + (i - (group.length - 1) / 2) * pitch }
          : place(frame, origin, box, taken, true)
      if (spot) {
        const item = { ...box, id, anchor: anchors[branch], x: spot.x, y: spot.y, extra: true }
        items.push(item)
        taken.push(item)
      }
    }
  }
  return items
}
