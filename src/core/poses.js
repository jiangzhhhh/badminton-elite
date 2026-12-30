import { clamp, lerp } from './math.js'
import { values } from './studio.js'

// Retiming a pose carries the hidden joint keys on either side with it.
// The neighbouring poses and contact at time zero stay anchored.
export function movePose(plan, index, seconds) {
  const { cards, rows } = plan
  const card = cards[index],
    prev = cards[index - 1],
    next = cards[index + 1]
  if (!prev || !next || card.t === 0) return card.t
  const a = prev.t,
    b = next.t,
    t = card.t
  const to = clamp(t + seconds, a + 0.03, b - 0.03)
  for (const row of Object.values(rows)) {
    const here = row.find((key) => key.t === t)
    if (here?.sampled) {
      here.v = values(row, t)
      delete here.sampled
    }
    for (const key of row) {
      if (key.t <= a || key.t >= b) continue
      key.t =
        key.t === t ? to : key.t < t ? lerp(a, to, (key.t - a) / (t - a)) : lerp(to, b, (key.t - t) / (b - t))
    }
  }
  return (card.t = to)
}

export function insertPose(plan, index) {
  const { cards, rows } = plan
  const prev = cards[index - 1],
    next = cards[index]
  const t = !prev ? next.t - 0.2 : !next ? prev.t + 0.2 : (prev.t + next.t) / 2
  const inserted = 1 + Math.max(...cards.map((c) => c.inserted || 0))
  if (prev && next && next.t - prev.t < 0.06 - 1e-9) return null
  for (const row of Object.values(rows)) {
    if (row.some((f) => Math.abs(f.t - t) < 1e-8)) continue
    const key = { t, v: values(row, t), peak: 0.5, inserted, sampled: !!(prev && next) }
    row.push(key)
    row.sort((a, b) => a.t - b.t)
  }
  cards.splice(index, 0, { t, label: !prev ? '起势' : !next ? '收拍' : '过渡', inserted })
  return t
}

export function removePose(plan, index) {
  const { cards, rows } = plan
  const card = cards[index]
  if (!card?.inserted) return
  cards.splice(index, 1)
  for (const row of Object.values(rows)) {
    const i = row.findIndex((f) => f.inserted === card.inserted)
    if (i !== -1) row.splice(i, 1)
  }
  return cards[Math.min(index, cards.length - 1)].t
}
