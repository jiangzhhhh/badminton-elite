import { ice, ink, lime, white } from './paint.js'
import { portraits } from '../arena/portrait.js'
import { motionTarget, skeleton, ballAt, real, tracks } from '../core/studio.js'
import { clamp } from '../core/math.js'

const gold = '#ffdb65'
export function strip(renderer) {
  const photo = portraits(renderer)
  let scroll = 0,
    limit = 0,
    follow = true
  function pan(start, dx) {
    follow = false
    scroll = clamp(start - dx, 0, limit)
  }
  function reveal() {
    follow = true
  }
  function restore(offset) {
    follow = false
    scroll = offset
  }

  function paint(
    p,
    { plan, t, track, localOnly, editing, dock, bottom, drag, phase, rate, hit, guided = false }
  ) {
    const { w, u, g } = p
    const small = p.h < 510
    const h = bottom - dock,
      cy = dock + h * 0.51
    const cards = localOnly ? plan.rows[track] : plan.cards
    const nearest = cards.reduce((a, c, i) => (Math.abs(c.t - t) < Math.abs(cards[a].t - t) ? i : a), 0)
    const end = w - (guided ? 137 : small ? 95 : 109) * u
    const gap = guided ? Math.max(12, 19 * u) : Math.max(42, 44 * u),
      padding = 8 * u
    const width = clamp((end - 2 * padding - gap) / cards.length - gap, 68 * u, 99 * u)
    const step = width + gap
    const height = Math.min(h - 16 * u, width * 1.26)
    const content = step * cards.length + gap
    limit = Math.max(0, content + 2 * padding - end)
    const left = limit ? padding : (end - content) / 2
    const focus = left + gap / 2 + step * (nearest + 0.5)
    if (follow || phase === 'play') {
      const margin = Math.min(end / 2, width / 2 + gap + 10)
      scroll = clamp(scroll, focus - end + margin, focus - margin)
      follow = false
    }
    scroll = clamp(scroll, 0, limit)
    const X = (i) => left + gap / 2 + i * step - scroll
    const middle = (i) => X(i + 0.5)
    const baseY = cy - height / 2
    p.gradient(dock - 36 * u, bottom, '#02101b00', '#04121ff7')
    p.zone('strip', end / 2, cy, end, h, { scroll })
    g.save()
    g.beginPath()
    g.rect(0, dock - 2 * u, end, h + 2 * u)
    g.clip()
    const ball = ballAt(plan.beat).p
    for (let i = 0; i < cards.length; i++) {
      const x = middle(i),
        f = cards[i]
      if (x + width / 2 < 0 || x - width / 2 > end) continue
      const active = nearest === i
      const sliding =
        editing &&
        drag?.id === 'card' &&
        drag.index === i &&
        drag.moved &&
        !drag.pan &&
        f.t !== 0 &&
        i > 0 &&
        i < cards.length - 1
      const shift = sliding ? clamp((drag.px - drag.x) * 0.28, -gap * 0.35, gap * 0.35) : 0
      const y = baseY - (sliding ? 6 * u : 0)
      g.save()
      g.translate(shift, 0)
      const a = x - width / 2,
        r = 14 * u
      const pose = motionTarget(plan, f.t)
      const key = JSON.stringify([pose, plan.feet, plan.beat, plan.jump, plan.jump != null ? f.t : 0])
      const image = photo(skeleton(plan, pose, real(plan, f.t)), ball, key)
      const color = active ? lime : f.t === 0 ? gold : white
      g.save()
      g.shadowColor = active ? '#d4fd4933' : '#00101eb0'
      g.shadowBlur = 12 * u
      p.box(a, y, width, height, r, ink)
      g.restore()
      g.save()
      g.beginPath()
      g.roundRect(a, y, width, height, r)
      g.clip()
      const size = Math.min(height * 0.87, width * 1.15)
      p.box(a, y, width, height, 0, '#235063')
      g.drawImage(image, x - size / 2, y, size, size)
      const shade = g.createLinearGradient(0, y, 0, y + height)
      shade.addColorStop(0, '#92eff82e')
      shade.addColorStop(0.46, '#16415700')
      shade.addColorStop(0.7, '#071a291c')
      shade.addColorStop(1, '#031524f5')
      p.box(a, y, width, height, 0, shade)
      if (active) p.box(a, y + height - 21 * u, width, 22 * u, 0, lime)
      g.restore()
      p.box(
        a,
        y,
        width,
        height,
        r,
        null,
        active ? lime : f.t === 0 ? gold : '#c1ecf574',
        (active ? 2.8 : 1.1) * u
      )
      const label = f.label || (f.t === 0 ? '击球' : tracksLabel(track, i))
      p.text(label, x, y + height - 11 * u, 13, active ? ink : color, 700, 'center')
      g.restore()
      if (x > 0 && x < end)
        p.zone('card', x, cy, width, height, { index: i, scroll, overflow: limit > 0, active, time: f.t })
    }
    for (let i = 0; i <= cards.length; i++) {
      const x = X(i)
      if (x < 0 || x > end) continue
      if (guided) continue
      if (editing && drag?.id === 'card' && drag.moved && !drag.pan) continue
      if (!editing) {
        if (i && i < cards.length) p.icon('forward', x, cy, 18, i <= nearest ? lime : '#d9faff80')
      } else if (localOnly) {
        if (i && i < cards.length) {
          const px = x + (cards[i].peak - 0.5) * gap
          p.circle(px, cy, 15 * u, '#2c2b1dec', gold, 1.25 * u)
          g.save()
          g.translate(px, cy)
          g.scale(u, u)
          g.fillStyle = gold
          g.fill(new Path2D('M2 -10L-7 1H-1L-3 10L7 -2H1Z'))
          g.restore()
          p.zone('pulse', x, cy, gap, h, { index: i, peak: cards[i].peak, gap, scroll })
        }
      } else if (!i || i === cards.length || cards[i].t - cards[i - 1].t >= 0.06 - 1e-9) {
        p.circle(x, cy, 15 * u, '#092132eb', '#c9faffaa', 1.25 * u)
        p.icon('plus', x, cy, 18, ice, 2.4)
        p.zone('insert', x, cy, gap, Math.max(48, 58 * u), { index: i, scroll })
      }
    }
    g.restore()
    if (editing && drag?.id === 'card' && drag.moved && !drag.pan) {
      const x = clamp(middle(drag.index), 65 * u, end - 65 * u)
      p.box(x - 55 * u, dock - 44 * u, 110 * u, 36 * u, 18 * u, ink, ice)
      const dt = Math.round(1000 * (real(plan, t) - real(plan, drag.time)))
      const tip = dt ? (dt < 0 ? '早 ' : '晚 ') + Math.abs(dt) + ' ms' : t === 0 ? '沿球路调节' : '固定姿势'
      p.text(tip, x, dock - 26 * u, 15, ice, 700, 'center')
    }
    const current = cards[nearest]
    if (editing && !localOnly && current.inserted && !drag) {
      const x = clamp(middle(nearest), 58 * u, end - 58 * u)
      if (middle(nearest) > 0 && middle(nearest) < end)
        p.button('remove', x, dock - 21 * u, 90, '移除', 'minus', 'plain', 36)
    }
    if (editing && track) {
      const x = w - 62 * u
      p.button(
        'detail',
        x,
        dock - 28 * u,
        106,
        localOnly ? '全身' : tracksLabel(track),
        localOnly ? 'back' : 'rise',
        localOnly ? 'on' : 'plain',
        40
      )
    }
    const px = (w + end) / 2
    const title =
      guided && phase === 'edit'
        ? '挥拍'
        : phase === 'play'
          ? '暂停'
          : phase === 'pause'
            ? '继续'
            : phase === 'done'
              ? '重播'
              : '播放'
    p.button(
      'play',
      px,
      cy - 11 * u,
      guided ? 116 : small ? 76 : 89,
      title,
      phase === 'play' ? 'pause' : 'play',
      'main',
      small ? 46 : 54
    )
    p.text(rate + '×', px, cy + 30 * u, 15, white, 700, 'center')
    p.zone('rate', px, cy + 32 * u, w - end, 34 * u)
    if (!guided && !editing)
      p.button('contact', w - 66 * u, dock - 29 * u, 112, hit ? '触球' : '最近点', 'aim', 'plain', 42)
    if (limit) {
      const y = bottom - 4 * u
      p.line(
        [
          [12, y],
          [end - 12, y],
        ],
        '#fff4',
        2
      )
      const factor = (end - 24) / (limit + end)
      p.line(
        [
          [12 + scroll * factor, y],
          [12 + (scroll + end) * factor, y],
        ],
        ice,
        3
      )
    }
    return { left: middle(0), step, scroll }
  }
  return { paint, reveal, pan, restore, offset: () => scroll }
}
function tracksLabel(track, index) {
  const name = tracks[track]
  return index === undefined ? name + '节奏' : name + ' ' + (index + 1)
}
