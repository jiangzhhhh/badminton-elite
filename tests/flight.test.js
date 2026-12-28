import test from 'node:test'
import assert from 'node:assert/strict'
import { V, mirror, diff } from '../src/core/math.js'
import { G, DT, CORK, advance, fly, aim, sample, descend, netHeight, inside } from '../src/core/flight.js'
import { separation, impulse } from '../src/core/contact.js'
import { LONG, WIDE } from '../src/core/rig.js'
import { service, servicePlan } from '../src/core/service.js'
import { near } from './helpers.js'

test('the court, singles lines, sag and post height use metres', () => {
  near(netHeight(0), 1.524)
  near(netHeight(3.05), 1.55)
  assert.ok(inside(V(-6.7, 0, -2.59)))
  assert.ok(!inside(V(-6.74, 0, -2.59)))
  assert.ok(!inside(V(1.2, 0, 2.63)))
})

test('quadratic drag slows the shuttle and converges under step refinement', () => {
  const p = V(-3, 2.31, 0.32),
    v = V(33, 8.1, -1.1)
  const q = p.clone(),
    w = v.clone()
  for (let i = 0; i < 144; i++) advance(p, v)
  for (let i = 0; i < 576; i++) advance(q, w, DT / 4)
  assert.ok(v.x < 9 && v.x > 0)
  assert.ok(p.distanceTo(q) < 0.001)
  const fast = V(40),
    slow = V(10)
  advance(V(), fast)
  advance(V(), slow)
  assert.ok((40 - fast.x) / (10 - slow.x) > 12)
})

test('a physical net stops a low flight, while a clear falls on the opposite side', () => {
  const net = fly(V(-2, 1.3), V(14, 1))
  assert.ok(net.net && net.cross.clearance < 0)
  assert.ok(!net.over && !net.in && net.land.p.x < 0)
  const clean = fly(V(-2, 2), V(13, 3, -0.1))
  assert.ok(clean.in && clean.over && !clean.net)
  assert.ok(clean.land.p.x > 2)
  near(clean.land.p.y, CORK)
  near(descend(clean, 1.1).p.y, 1.1)
  assert.equal(sample(clean, -3), clean.pts[0])
  assert.equal(sample(clean, 6), clean.pts.at(-1))
})

test('a solved launch meets a specified point before landing', () => {
  const src = V(4.1, 2.1, -0.15),
    dest = V(-3.6, 2.42, 0.6)
  const f = fly(src, aim(src, dest, 1.29))
  assert.ok(sample(f, 1.29).p.distanceTo(dest) < 0.006)
})

test('elliptical string bed has a finite centre, rim and normal thickness', () => {
  const bat = { p: V(), n: V(1), d: V(0, 1), across: V(0, 0, -1) }
  near(separation(V(CORK * 0.5, 0.05), bat).gap, 0)
  near(separation(V(0, LONG + CORK + 0.01), bat).gap, 0.01)
  near(separation(V(0, 0, WIDE + CORK + 0.01), bat).gap, 0.01)
  const oblique = separation(V(0.03, LONG, WIDE), bat)
  assert.ok(oblique.gap > 0.01)
  near((oblique.u / LONG) ** 2 + (oblique.v / WIDE) ** 2, 1)
  const prev = { ...bat, p: V(-0.04) }
  const before = V(-5, 0, 2)
  const centre = impulse(before, bat, prev, { r: 0, u: 0, v: 0 }, DT)
  const edge = impulse(before, bat, prev, { r: 1, u: LONG, v: 0 }, DT)
  near(centre.speed, 9.6)
  assert.ok(centre.v.x > edge.v.x && edge.v.x > 0)
  assert.ok(centre.v.z > 0 && centre.v.z < before.z)
})

test('both right-handed servers release into free fall, then hit on the actual strings', () => {
  const flights = []
  for (let i = 0; i < 3; i++) {
    const plan = servicePlan(i),
      a = service(plan),
      b = service(plan, true)
    assert.ok(a.legal && b.legal)
    near(a.corkAt(-a.fall).y, plan.drop)
    near(a.corkAt(-0.16).y, plan.drop - 0.5 * G * (a.fall - 0.16) ** 2)
    near(a.poseAt(0).bat.p.distanceTo(a.corkAt(0)), 0)
    assert.ok(a.corkAt(0).y < 1.15)
    assert.ok(a.flight.land.p.x >= 1.98 && a.flight.land.p.z < 0)
    near(mirror(a.flight.land.p).distanceTo(b.flight.land.p), 0)
    near(a.flight.pts[0].p.distanceTo(a.poseAt(0).bat.p), 0)
    const contactV = V(0, -G * a.fall)
    const impact = impulse(contactV, a.poseAt(0).bat, a.poseAt(-DT).bat, { r: 0, u: 0, v: 0 }, DT)
    near(impact.v.distanceTo(a.flight.pts[0].v), 0)
    flights.push(a.flight)
  }
  assert.ok(flights[0].apex.p.y > flights[1].apex.p.y + 1)
  assert.ok(flights[1].land.p.x > flights[2].land.p.x + 1)
})

test('changing only the backswing, drop, aiming direction or pitch changes the serve', () => {
  const p = servicePlan(0),
    base = service(p)
  const variant = (delta) => service({ ...p, ...delta })
  assert.ok(variant({ power: 0.7 }).speed < base.speed - 3)
  assert.ok(variant({ open: 30 }).flight.apex.p.y < base.flight.apex.p.y - 0.7)
  assert.ok(diff(base.flight.land.p, variant({ drop: 1.14 }).flight.land.p).length() > 0.04)
  assert.ok(!variant({ dir: 0.015 }).legal)
})
