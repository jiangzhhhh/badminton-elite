import { V, up, offset, clamp, mirror } from '../core/math.js'
import { reachVector } from '../core/rig.js'
import { LOAD } from '../core/movement.js'
import { windowOf } from '../core/contact.js'
import { tools, rearView } from './gestures.js'
import { gripButtons, tether } from './handles.js'
import { sample } from '../core/flight.js'
import { ink, white, ice, lime, fire } from './paint.js'

const sun = '#ffdc58'
const tau = 2 * Math.PI
function flightArc(p, project, path, t0, t1, color, dashed = true) {
  const pts = []
  const count = Math.max(12, Math.ceil((t1 - t0) * 54))
  for (let j = 0; j <= count; j++) {
    const a = sample(path, t0 + ((t1 - t0) * j) / count).p
    pts.push(project(a))
  }
  const u = p.u
  p.g.save()
  p.line(pts, '#0c182c60', 3.5 * u)
  p.g.shadowBlur = 5 * u
  p.g.shadowColor = color + 'b0'
  p.line(pts, color, 2.3 * u, dashed ? [4 * u, 7 * u] : [])
  p.g.restore()
  return pts
}
function footprint(p, project, center, rx, rz, color, width, dash = []) {
  const pts = []
  for (let j = 0; j <= 56; j++) {
    const a = (j * tau) / 56
    pts.push(project(V(center.x + rx * Math.cos(a), 0.02, center.z + rz * Math.sin(a))))
  }
  p.line(pts, color, width * p.u, dash)
}
function pin(p, project, point, color, glow) {
  const [x, y] = project(point),
    u = p.u
  p.glow(x, y, 30 * u, color, 0.32)
  p.circle(x, y, 12 * u, '#0e192648', '#0c1c29d4', 5 * u)
  p.circle(x, y, 12 * u, null, color, 2.4 * u)
  p.circle(x, y, 3.8 * u, color)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      r = (15 + 1.8 * glow) * u
    p.line(
      [
        [x + r * Math.cos(a), y + r * Math.sin(a)],
        [x + (r + 4 * u) * Math.cos(a), y + (r + 4 * u) * Math.sin(a)],
      ],
      color,
      2 * u
    )
  }
}
function ghostSwing(p, project, shot) {
  const pts = []
  for (let i = -13; i <= 12; i++) pts.push(project(shot.poseAt(shot.when + i / 240).bat.p))
  p.line(pts, '#0c193260', 3 * p.u)
  p.line(pts, '#dcffffcd', 1.6 * p.u, [3 * p.u, 4 * p.u])
}
function trail(p, project, flight, t, hold) {
  const c = p.g,
    u = p.u
  const now = sample(flight, t)
  const [x, y] = project(now.p)
  const past = sample(flight, Math.max(0, t - Math.min(0.176, 1.45 / now.v.length())))
  const [a, b] = project(past.p)
  if (Math.hypot(a - x, b - y) < 1) return
  const d = c.createLinearGradient(a, b, x, y)
  d.addColorStop(0, '#ffb43800')
  d.addColorStop(0.69, '#fed97ecc')
  d.addColorStop(1, '#ffffdd')
  const pts = []
  for (let j = 0; j <= 14; j++) pts.push(project(sample(flight, past.t + ((t - past.t) * j) / 14).p))
  c.save()
  c.globalAlpha = hold ? 0.68 : 0.97
  c.shadowColor = '#ffa530'
  c.shadowBlur = 13 * u
  p.line(pts, d, 4.4 * u)
  c.globalAlpha = 0.95
  p.line(pts, d, 1.5 * u)
  c.restore()
  p.glow(x, y, 25 * u, '#ffc02b', 0.56)
  p.circle(x, y, 3.1 * u, '#fffeda')
}

// The dotted arc follows the outer reachable radius of the shoulder + racket.
// It is a reference for extension, not an enlarged collision area.
function extension(p, project, shot, body) {
  const u = p.u
  const arc = []
  for (let i = 0; i < 45; i++) {
    const a = -0.78 + (2.5 * i) / 44
    const reference = reachVector({ height: 1.12 * Math.sin(a), reach: 1.18 })
    if (a > Math.PI * 0.5) reference.x = -Math.min(0.15, reference.x)
    arc.push(project(reference.add(body.r)))
  }
  const from = project(body.r)
  p.line(arc, '#80f6f6ab', 1.6 * u, [4 * u, 5 * u])
  p.line([from, project(body.bat.p)], '#9afbf7aa', 1.45 * u, [5 * u, 5 * u])
  p.circle(from[0], from[1], 4.6 * u, ink, ice, u * 1.5)
}

function balance(p, project, shot, b, time) {
  const u = p.u
  const col = b.air ? sun : shot.analysis.risky ? fire : ice
  const pos = project(b.mass)
  const floor = b.mass.clone().setY(0.018)
  const path = []
  for (let i = 0; i < 35; i++) path.push(project(shot.poseAt((Math.max(0, time) * i) / 34).mass))
  p.line(path, '#07202b99', 3 * u)
  p.line(path, col, 1.7 * u, [3 * u, 5 * u])
  for (const leg of b.legs) {
    const a = leg[2]
    if (a.y < 0.097) footprint(p, project, offset(a, V(1), 0.047), 0.172, 0.086, col, 1.7)
  }
  p.line([pos, project(floor)], col, 1.6 * u, [4 * u, 3 * u])
  footprint(p, project, floor, 0.066, 0.066, col, 1.4)
  p.circle(pos[0], pos[1], 6.5 * u, ink, col, 1.85 * u)
  p.circle(pos[0], pos[1], 2.55 * u, col)
}
function echo(p, project, game) {
  const old = game.compare.round
  const end = game.phase === 'result' ? old.end : game.time
  const aqua = '#8ae8ff'
  if (game.phase === 'edit') {
    if (!old.shot && !old.serve) return
    if (old.serve) flightArc(p, project, old.outgoing, 0, old.end, aqua)
    else {
      const past = old.shot.poseAt(old.shot.when)
      const now = game.round.shot.poseAt(game.round.shot.when)
      if (past.bat.p.distanceTo(now.bat.p) > 0.045) {
        const [x, y] = project(past.bat.p)
        p.circle(x, y, 11 * p.u, '#0a1c2955', aqua, 1.75 * p.u)
        footprint(p, project, past.pelvis, 0.36, 0.33, aqua, 1.6, [4, 6])
      }
    }
  } else if (end >= old.contact && old.outgoing) {
    flightArc(p, project, old.outgoing, 0, Math.min(old.end, end) - old.contact, aqua)
    if (end >= old.end && !old.reply)
      footprint(p, project, old.outgoing.land.p, 0.185, 0.188, aqua, 1.75, [5, 4])
  }
}
function courtTarget(p, project, valid) {
  const corners = [V(1.98, 0.014, 0), V(6.7, 0.014, 0), V(6.7, 0.014, -2.59), V(1.98, 0.014, -2.59)]
  const points = corners.map(project)
  p.g.save()
  const color = valid ? lime : ice
  p.line([...points, points[0]], color + 'b9', 1.55 * p.u, [6 * p.u, 7 * p.u])
  p.g.fillStyle = color + '17'
  p.g.fill()
  p.g.restore()
}

// Court graphics are projected from the simulation. The golden marker is the
// planned meeting point, not the eventual collision point or a forced hit.
export function trace(p, project, game, f, pulse, ui) {
  const r = game.round,
    { shot, entry, cue, contact, outgoing, serve } = r
  const u = p.u,
    t = game.time,
    phase = game.phase
  const edit = phase === 'edit',
    result = phase === 'result',
    film = phase === 'film'
  const active = ui.drag?.id
  if (game.overlay && game.compare) echo(p, project, game)
  if (
    shot &&
    ((film && t >= cue && t <= contact + 0.43) ||
      (edit && (['body', 'turn', 'lane', 'feet'].includes(active) || shot.plan.jump)))
  ) {
    balance(p, project, shot, f.left, edit ? shot.when : t - cue)
  }
  if (!entry.mine && t >= 0 && t < contact && !result) {
    trail(p, project, entry.feed.flight, t, edit)
    if (edit || phase === 'rewind' || phase === 'setup' || (phase === 'play' && t < shot.beat)) {
      const target = shot.expected.p
      const on = game.report.hit && game.mode !== 'test'
      p.grips.path = flightArc(p, project, entry.feed.flight, t, Math.max(t, shot.beat), sun)
      if (edit) {
        const [x, y] = project(target)
        const ground = target.clone().setY(0)
        const [gx, gy] = project(ground)
        p.line(
          [
            [x, y + 15 * u],
            [gx, gy],
          ],
          '#ffe38087',
          1.4 * u,
          [3 * u, 6 * u]
        )
        footprint(p, project, ground, 0.125, 0.125, sun, 1.6)
        if (active === 'arm') extension(p, project, shot, f.left)
        if (active === 'time') {
          const [lo, hi] = windowOf(entry.feed)
          flightArc(p, project, entry.feed.flight, lo, hi, '#ffd960', false)
          for (let i = -5; i <= 8; i++) {
            const time = entry.feed.beat + i * 0.05
            if (time < lo || time > hi) continue
            const [tx, ty] = project(sample(entry.feed.flight, time).p)
            p.circle(tx, ty, (i === 0 ? 4 : 2.4) * u, sun, ink, 1.2 * u)
          }
        }
        ghostSwing(p, project, shot)
        if (on && outgoing && ['power', 'slice', 'face', 'turn'].includes(active)) {
          const col = game.report.legal ? lime : fire
          flightArc(p, project, outgoing, 0, outgoing.duration, col)
          footprint(p, project, outgoing.land.p, 0.22, 0.2, col, 1.7)
        }
        if (!on && !['time', 'delay'].includes(active)) {
          const [bx, by] = project(f.left.bat.p)
          const length = Math.hypot(x - bx, y - by)
          if (length > 58 * u) {
            const dx = (x - bx) / length,
              dy = (y - by) / length
            const tipX = x - dx * 22 * u,
              tipY = y - dy * 22 * u
            p.line(
              [
                [bx, by],
                [tipX, tipY],
              ],
              '#fff9f2cf',
              1.5 * u,
              [3 * u, 4 * u]
            )
            if (game.mode !== 'test') {
              p.line(
                [
                  [tipX - (8 * dx - 5 * dy) * u, tipY - (8 * dy + 5 * dx) * u],
                  [tipX, tipY],
                  [tipX - (8 * dx + 5 * dy) * u, tipY - (8 * dy - 5 * dx) * u],
                ],
                '#fff9f2ef',
                1.8 * u
              )
            }
          }
        }
        const [ax, ay] = project(f.ball.p)
        p.circle(ax, ay, (18 + pulse * 3) * u, null, '#fffde59c', 1.15 * u)
      }
      pin(p, project, target, on ? lime : sun, pulse)
    }
  } else if (outgoing && t >= contact && !result) trail(p, project, outgoing, t - contact, false)
  if (serve && edit) {
    courtTarget(p, project, serve.legal)
    const path = serve.flight,
      col = serve.legal ? lime : fire
    p.grips.path = flightArc(p, project, path, 0, path.duration, col)
    footprint(p, project, path.land.p, 0.23, 0.22, col, 2.3)
    footprint(p, project, path.land.p, 0.1, 0.1, col, 1.3)
  }
  if (result || film) {
    const endT = result ? r.end : t
    if (!entry.mine && endT > 0)
      flightArc(p, project, entry.feed.flight, Math.max(0, r.cue - 0.12), Math.min(endT, contact), sun)
    if (outgoing && endT > contact) {
      const col = game.report.legal ? lime : fire
      flightArc(p, project, outgoing, 0, endT - contact, col)
      if (result || t === r.end) footprint(p, project, outgoing.land.p, 0.19, 0.19, col, 2)
      if (outgoing.net && endT - contact >= outgoing.net.t) pin(p, project, outgoing.net.p, fire, pulse)
    }
    if (result && shot && !shot.hit) {
      flightArc(p, project, entry.feed.flight, contact, entry.feed.flight.duration, fire)
      footprint(p, project, entry.feed.flight.land.p, 0.16, 0.14, fire, 1.5)
    }
    if (!entry.mine && endT >= contact) {
      const { p: pos, c } = shot.nearest
      const shoulder = shot.analysis.shoulder
      const a = project(shoulder)
      p.line([a, project(offset(shoulder, up, 1.18))], '#d4faffad', 1.5 * u, [4 * u, 6 * u])
      if (!shot.hit) p.line([project(pos), project(c.p)], fire, 3 * u)
      pin(p, project, pos, game.report.legal ? lime : fire, pulse)
    }
  }
  if (game.report.legal && t > contact && t < contact + 0.18 && !result) {
    const k = (t - contact) / 0.18
    const [x, y] = project(outgoing.pts[0].p)
    p.g.save()
    p.g.globalAlpha = 1 - k
    p.glow(x, y, (44 + 30 * k) * u, sun, 0.7)
    for (let j = 0; j < 15; j++) {
      const a = j * 2.4,
        k1 = (14 + 62 * k * (0.68 + 0.36 * Math.cos(j * 8))) * u
      const d = Math.cos(a),
        v = Math.sin(a)
      p.line(
        [
          [x + d * k1, y + v * k1],
          [x + d * (k1 + 11 * u), y + v * (k1 + 11 * u)],
        ],
        j % 2 ? white : lime,
        1.9 * u
      )
    }
    p.g.restore()
  }
}

// Display the direction the strings actually face, the path taken by the
// racket and the twist of the shoulders. These come from the solved pose.
function guides(p, project, action, body, shot) {
  const u = p.u
  const arrow = (a, b, col) => {
    const theta = Math.atan2(b[1] - a[1], b[0] - a[0])
    const wing = (t) => [b[0] - 9 * u * Math.cos(theta + t), b[1] - 9 * u * Math.sin(theta + t)]
    p.line([a, b], '#041623ac', 4 * u)
    p.line([a, b], col, 2.3 * u)
    p.line([wing(-0.55), b, wing(0.55)], col, 2.3 * u)
  }
  if (action === 'face' || action === 'open') {
    const { p: c, n, d } = body.bat
    const edge = [project(offset(c, d, -0.22)), project(offset(c, d, 0.22))]
    p.line(edge, '#091b26c9', 5 * u)
    p.line(edge, white, 2.8 * u)
    arrow(project(c), project(offset(c, n, 0.55)), ice)
  } else if (action === 'turn') {
    const points = []
    for (let i = 0; i <= 20; i++) points.push(project(shot.poseAt(shot.when - 0.17 + 0.014 * i).r))
    p.line(points, '#071d2db9', 5 * u)
    p.line(points, ice, 2.2 * u)
    arrow(points.at(-2), points.at(-1), ice)
    p.line([project(body.l), project(body.r)], '#ffffffc0', 1.4 * u, [5 * u, 4 * u])
  } else if (action === 'slice' || action === 'power') {
    const swing = []
    for (let j = -10; j <= 10; j++) swing.push(project(shot.poseAt(shot.when + 0.003 * j).bat.p))
    p.line(swing, '#061a29ad', 5 * u)
    p.line(swing, ice, 2.6 * u)
    arrow(swing.at(-2), swing.at(-1), ice)
  }
}

// Protect the projected silhouette and the two moments of the shuttle
// (the freeze and the intended contact). The opponent and the previous
// attempt are lower-priority landmarks on a crowded screen.
function protect(p, project, f, anchors) {
  const u = p.u
  const disc = ([x, y], radius, weight = 60) =>
    p.grips.avoid.push({ x, y, w: radius * 2, h: radius * 2, weight })
  for (const { x, y, r } of new Set(Object.values(anchors))) disc([x, y], Math.max(r + 2 * u, 20, 18 * u), 95)
  const b = f.left
  const head = offset(b.neck, b.spine, 0.173).add(V(0.051))
  disc(project(head), 22 * u)
  disc(project(f.ball.p), 22 * u, 95)
  for (const point of [b.l, b.r, b.neck, b.pelvis, b.legs[0][2], b.legs[1][2]]) disc(project(point), 16 * u)
  for (const point of [b.arm[1], b.arm[2], b.off[2], b.legs[0][1], b.legs[1][1]])
    disc(project(point), 10 * u, 18)
  for (const point of [f.red.neck, f.red.pelvis]) disc(project(mirror(point)), 21 * u, 6)
  if (f.ghost)
    for (const point of [f.ghost.bat.p, f.ghost.neck, f.ghost.pelvis]) disc(project(point), 16 * u, 3)
}

export function controls(p, project, game, f, ui) {
  if (game.phase !== 'edit') return
  const { u } = p
  const b = f.left
  const shot = game.round.shot
  const active = ui.drag?.id
  const arm = project(b.bat.p)
  const [x, y] = arm
  const [topX, topY] = project(offset(b.bat.p, b.bat.d, 0.13))
  const radius = clamp(Math.hypot(topX - x, topY - y) + 6 * u, 17 * u, 34 * u)
  const racket = ['arm', 'face', 'draw', 'open', 'power', 'slice'].includes(active)
  const extended =
    active === 'arm' &&
    shot &&
    (Math.abs(shot.plan.reach - shot.aim.target.x) > 0.01 ||
      shot.plan.height >= 1.145 ||
      shot.plan.height <= -0.92)
  const accent = extended ? fire : racket ? ice : white
  p.glow(x, y, radius * 1.7, ice, racket ? 0.31 : 0.12)
  p.circle(x, y, radius, null, '#051e2ebb', 3.5 * u)
  p.circle(x, y, radius, null, accent, 1.7 * u)
  const part = (id, [x, y], w, h) => p.parts.push({ id, x, y, w: w * u, h: h * u })
  part(shot ? 'arm' : 'draw', arm, 48, 48)
  const anchors = {}
  const pinAt = (id, [x, y], r) => {
    anchors[id] = { x, y, r }
  }
  pinAt(shot ? 'arm' : 'draw', arm, radius)
  if (!shot) {
    const held = project(f.ball.p)
    part('hold', held, 45, 45)
    p.circle(held[0], held[1], 16 * u, null, active === 'hold' ? ice : sun, 1.8 * u)
    pinAt('hold', held, 16 * u)
    pinAt('dir', project(game.round.outgoing.land.p), 12 * u)
    anchors.open = anchors.draw
  } else {
    const feet = b.pelvis.clone().setY(0.017)
    const body = project(offset(b.pelvis, b.spine, 0.235))
    const shoes = project(feet)
    const stance = ['feet', 'lane', 'delay'].includes(active)
    const torso = ['body', 'turn'].includes(active)
    part('feet', [shoes[0], shoes[1] - 10 * u], 106, 50)
    part('body', body, 56, 80)
    const rx = clamp(0.27 + Math.abs(b.legs[0][2].x - b.legs[1][2].x) / 2, 0.38, 0.8)
    footprint(p, project, feet, rx, 0.4, stance ? ice : '#b6e9f39e', stance ? 2.3 : 1.35)
    if (!active || torso) {
      p.circle(...body.slice(0, 2), (torso ? 8 : 5.5) * u, '#062031ce', torso ? ice : '#cbfcffbf', 1.6 * u)
      p.circle(...body.slice(0, 2), 2.3 * u, ice)
    }
    if (shot.goal.distanceTo(feet) > 0.2) {
      footprint(p, project, shot.goal, 0.18, 0.18, '#ffffffa6', 1.5, [3, 5])
      p.line([shoes, project(shot.goal)], '#ffffffad', 1.2 * u, [3 * u, 4 * u])
    }
    pinAt('body', body, 7 * u)
    pinAt('feet', shoes, 10 * u)
    pinAt('time', project(shot.expected.p), 19 * u)
    if (shot.plan.jump) pinAt('delay', project(shot.path.at(shot.takeoff + LOAD).p), 8 * u)
    if (active === 'delay') {
      const launch = shot.takeoff + LOAD
      const jump = []
      for (let j = 0; j <= 28; j++) jump.push(project(shot.poseAt(launch + 0.018 * j).mass))
      p.line(jump, ice, 2 * u, [3 * u, 4 * u])
      p.circle(anchors.delay.x, anchors.delay.y, 7 * u, ink, ice, 2 * u)
    }
  }
  if (active in tools && ui.drag.moved) {
    guides(p, project, active, b, shot)
    const target = active === 'turn' ? 'body' : active === 'lane' ? 'feet' : active
    const a = anchors[target] ?? anchors.arm
    if (a) tether(p, game, ui.drag, [a.x, a.y], a.r)
    return
  }
  protect(p, project, f, anchors)
  gripButtons(p, game, anchors, ui.branch, rearView(ui))
}
