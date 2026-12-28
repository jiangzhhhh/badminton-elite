import test from 'node:test'
import assert from 'node:assert/strict'
import { gripLayout } from '../src/ui/placement.js'
import { branches, primary, serving } from '../src/ui/gestures.js'
import { near } from './helpers.js'

const pt = (x, y, r = 10) => ({ x, y, r })
const frame = (width, height, u = 1, inset = 0) => ({
  u,
  left: inset + 9,
  right: width - inset - 9,
  top: height < 500 ? 54 : 80,
  bottom: height - 18,
  blocked: [{ x: width - inset - 138, y: height - 42, w: 264, h: 62 }],
  avoid: [],
  path: [],
})
const obstacle = ({ x, y, r }) => ({ x, y, w: 2 * r, h: 2 * r, weight: 95 })
function check(frame, items, ids) {
  assert.deepEqual(
    items.map((i) => i.id),
    ids
  )
  for (const [i, a] of items.entries()) {
    assert.ok(a.h >= 44 && a.w >= 44)
    assert.ok(a.x - a.w / 2 >= frame.left && a.x + a.w / 2 <= frame.right)
    assert.ok(a.y - a.h / 2 >= frame.top && a.y + a.h / 2 <= frame.bottom)
    for (const b of [...items.slice(i + 1), ...frame.blocked]) {
      assert.ok(
        Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2,
        a.id + ' overlaps ' + (b.id ?? 'transport')
      )
    }
  }
}

test('dragging a target moves its own handle by the same distance in open space', () => {
  const viewport = frame(1366, 1024, 1.23)
  const scene = { arm: pt(360, 230, 32), time: pt(680, 335, 19), body: pt(327, 542), feet: pt(300, 800) }
  const first = gripLayout(viewport, scene)
  check(viewport, first, primary)
  for (const item of first) {
    const a = scene[item.id]
    assert.ok(item.x - a.x > 70 && item.x - a.x < 170 && item.y >= a.y)
    const [edge, cap] = item.line
    near(Math.hypot(edge[0] - a.x, edge[1] - a.y), a.r)
    assert.ok(cap[0] > edge[0] && cap[0] < item.x)
    const moved = { ...scene, [item.id]: pt(a.x + 16, a.y + 25, a.r) }
    const next = gripLayout({ ...viewport, previous: first }, moved)
    for (const b of next) {
      const before = first.find((k) => k.id === b.id)
      near(b.x - before.x, b.id === item.id ? 16 : 0)
      near(b.y - before.y, b.id === item.id ? 25 : 0)
    }
  }
})

test('overlapping ball and racket get distinct nearby grips, clear of the flight and player', () => {
  const view = frame(1194, 834)
  const anchors = { arm: pt(380, 284, 30), time: pt(383, 285, 20), body: pt(304, 502), feet: pt(290, 676) }
  view.avoid = Object.values(anchors).map(obstacle)
  view.path = Array.from({ length: 120 }, (_, i) => [380 + i, 284 - i * 1.2])
  const grips = gripLayout(view, anchors)
  check(view, grips, primary)
  for (const g of grips) {
    assert.ok(g.x > g.anchor.x)
    assert.ok(Math.hypot(g.x - g.anchor.x, g.y - g.anchor.y) < 162)
    assert.ok(!view.path.some(([x, y]) => Math.abs(g.x - x) < g.w / 2 && Math.abs(g.y - y) < g.h / 2))
  }
})

test('small landscape, tablet and portrait keep jump and expanded gestures tappable without displacing primary grips', () => {
  for (const [w, h, u, inset] of [
    [1194, 834, 1.05, 0],
    [1366, 1024, 1.23, 0],
    [726, 332, 0.8, 0],
    [844, 390, 0.8, 47],
    [390, 844, 0.8, 0],
    [568, 320, 0.8, 0],
  ]) {
    const viewport = frame(w, h, u, inset)
    const anchors = {
      arm: pt(0.35 * w, 0.34 * h, 20 * u),
      time: pt(0.335 * w, 0.33 * h, 18 * u),
      body: pt(0.29 * w, 0.57 * h),
      feet: pt(0.28 * w, 0.75 * h),
      delay: pt(0.29 * w, 0.76 * h),
    }
    viewport.avoid = Object.values(anchors).map(obstacle)
    const ids = [...primary, 'delay']
    const first = gripLayout(viewport, anchors)
    check(viewport, first, ids)
    for (const [key, more] of Object.entries(branches)) {
      const next = gripLayout(viewport, anchors, key)
      check(viewport, next, [...ids, ...more])
      assert.deepEqual(next.slice(0, first.length), first)
    }
  }
})

test('forehand controls use the held shuttle, racket and landing, including at the right edge', () => {
  const viewport = frame(844, 390, 0.8, 47)
  const head = pt(168, 265, 19)
  const anchors = { hold: pt(260, 204, 14), draw: head, open: head, dir: pt(785, 250, 12) }
  viewport.avoid = Object.values(anchors).map(obstacle)
  const first = gripLayout(viewport, anchors)
  check(viewport, first, serving)
  assert.ok(first.find((i) => i.id === 'dir').x < anchors.dir.x)
  for (const a of first) assert.ok(Math.hypot(a.x - a.anchor.x, a.y - a.anchor.y) < 160)
  const left = gripLayout(viewport, { ...anchors, dir: pt(554, 181) })
  assert.ok(left.find((i) => i.id === 'dir').x > 554)
})
