import { CORK } from '../core/flight.js'
import { LONG, WIDE } from '../core/rig.js'
import { diff } from '../core/math.js'
import { ink, fire, ice, lime, white } from './paint.js'

// A view in the racket frame. On a miss the inset rotates about the shaft
// until the separation vector lies in the screen plane. A near edge-on view
// is meaningful here: the cork may be in front of or behind the strings.
export function impactLens(p, game) {
  const { shot, contact } = game.round
  if (!shot || p.tiny || p.short) return
  if (
    game.phase !== 'result' &&
    !(game.phase === 'film' && game.paused && Math.abs(game.time - contact) < 0.015)
  )
    return
  const c = p.g,
    u = p.u
  const r = 77 * u,
    x = p.w - p.pad - 86 * u
  const y = p.pad + (139 + (game.compare ? 88 : 0)) * u
  const { bat, c: near, p: point } = shot.nearest
  const q = diff(point, bat.p)
  const gap = diff(point, near.p)
  const a = shot.hit ? 0 : Math.atan2(gap.dot(bat.n), gap.dot(bat.across))
  const face = Math.cos(a),
    normal = Math.sin(a)
  const radius = Math.max(0.165, q.length() + CORK + 0.02)
  const scale = r / radius
  const dx = (q.dot(bat.across) * face + q.dot(bat.n) * normal) * scale
  const dy = -q.dot(bat.d) * scale
  const w = Math.max(2 * u, Math.abs(face) * WIDE * scale),
    h = LONG * scale
  const color = shot.hit && shot.hit.quality > 0.46 ? lime : fire
  c.save()
  c.translate(x, y)
  p.circle(0, 0, r, '#081b2de3', '#def4ff70', 1.2 * u)
  for (let i = 0; i < 40; i++) {
    const t = (Math.PI * i) / 20,
      cs = Math.cos(t),
      sn = Math.sin(t),
      d = i % 5 === 0 ? 7 : 3
    p.line(
      [
        [cs * (r - 2 * u), sn * (r - 2 * u)],
        [cs * (r - d * u), sn * (r - d * u)],
      ],
      '#a9d4ee72',
      1.2 * u
    )
  }
  function oval(rx, ry, line, width, fill) {
    c.beginPath()
    c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    c.strokeStyle = line
    c.lineWidth = width * u
    c.stroke()
  }
  p.line(
    [
      [0, h],
      [0, r - 3 * u],
    ],
    white,
    2.5 * u
  )
  oval(w, h, white, 2, '#80d8f117')
  if (w > 6 * u) {
    c.save()
    c.clip()
    for (let i = -6; i <= 6; i++) {
      p.line(
        [
          [-w, (i * h) / 7],
          [w, (i * h) / 7],
        ],
        '#bbeaff61',
        0.7 * u
      )
      if (Math.abs(i) < 5)
        p.line(
          [
            [(i * w) / 5, -h],
            [(i * w) / 5, h],
          ],
          '#bbeaff61',
          0.7 * u
        )
    }
    oval(w * 0.5, h * 0.5, ice, 1, '#67fff727')
    c.restore()
  }
  if (shot.hit && game.overlay && game.compare?.round.shot?.hit) {
    const prev = game.compare.round.shot.nearest.c
    p.circle(prev.v * scale, -prev.u * scale, Math.max(4 * u, CORK * scale), null, ice, 2 * u)
  }
  if (!shot.hit) {
    const sx = near.v * face * scale,
      sy = -near.u * scale
    p.line(
      [
        [sx, sy],
        [dx, dy],
      ],
      fire,
      1.8 * u,
      [3 * u, 4 * u]
    )
    p.circle(sx, sy, 2.7 * u, white)
  }
  const cork = Math.max(4.4 * u, scale * CORK)
  p.glow(dx, dy, cork * 2.2, color, 0.35)
  p.circle(dx, dy, cork, color, ink, 1.3 * u)
  p.circle(dx - cork * 0.18, dy - cork * 0.28, cork * 0.34, white)
  c.restore()
  const apart = Math.hypot(near.u, near.v)
  const text = shot.hit
    ? '距拍心 ' + (apart * 100).toFixed(1) + ' cm'
    : '最近间距 ' + (near.gap * 100).toFixed(1) + ' cm'
  const width = p.width(text, 14) + 34 * u
  p.box(x - width / 2, y + r + 7 * u, width, 32 * u, 16 * u, '#07192de6', '#def4ff55', u)
  p.text(text, x, y + r + 23 * u, 14, white, 650, 'center')
}
