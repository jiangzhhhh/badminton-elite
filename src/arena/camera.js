import * as T from 'three'
import { sample } from '../core/flight.js'
import { V, clamp, lerp, mix, deg, smooth } from '../core/math.js'

export function lens() {
  const camera = new T.PerspectiveCamera(43, 1, 0.08, 110)
  let w, h
  function resize(width, height) {
    w = width
    h = height
    camera.aspect = w / h
  }
  function set(params) {
    const { eye, yaw, down, focus } = params
    camera.position.copy(eye)
    camera.near = params.near ?? 0.08
    camera.rotation.order = 'YXZ'
    camera.rotation.set(-down, -yaw, 0)
    camera.fov = (2 * Math.atan(0.5 / focus)) / deg
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
  }
  function project(p) {
    const q = p.clone().project(camera)
    return [((q.x + 1) * w) / 2, ((1 - q.y) * h) / 2, q.z]
  }
  function intersect(x, y, anchor, axis = 'z') {
    const ray = V((2 * x) / w - 1, 1 - (2 * y) / h, 0.5)
      .unproject(camera)
      .sub(camera.position)
    const dist = (anchor[axis] - camera.position[axis]) / ray[axis]
    return ray.multiplyScalar(dist).add(camera.position)
  }
  // In perspective the same screen distance covers more court metres at
  // the far end of a lunge. Invert the projected displacement along the
  // court axis at the user's starting racket position, not at the shuttle.
  function translateX(anchor, pixels) {
    const point = anchor.clone(),
      dest = project(anchor)[0] + pixels
    let delta = 0
    for (let i = 0; i < 4; i++) {
      point.x = anchor.x + delta
      const x = project(point)[0]
      point.x += 0.025
      const rate = Math.max(8, (project(point)[0] - x) / 0.025)
      delta = clamp(delta + (dest - x) / rate, -4.8, 4.8)
    }
    return delta
  }
  return { camera, resize, set, project, intersect, translateX }
}

// The rig looks down the length of the court from the forehand sideline.
// Framing uses a virtual lens rather than scaling athletes independently.
export function compose(aspect, player, rival, mode = 'play', angle = 0) {
  const close = mode === 'edit'
  const behind = angle === 2,
    flat = angle === 1
  const eye = behind
    ? V(player.x - 5.85, 4.57, 2.55)
    : flat
      ? V(0, 2.52, 9.8)
      : close
        ? V(player.x - 4.35, 1.84, 5.74 + player.z * 0.6)
        : V(-5.35, 2.6, 10.25)
  const bearing = (p) => Math.atan2(p.x - eye.x, eye.z - p.z)
  const left = bearing(player),
    delta = bearing(rival) - left
  const span = close ? 0.58 : 0.64
  const focalX = (span * 0.5) / Math.tan(delta * 0.5)
  let focus = clamp(focalX * aspect, 0.62, close ? 1.38 : 1.24)
  if (flat) focus = Math.min(1.38, aspect * (close ? 0.9 : 0.69))
  if (behind) focus = Math.min(1.38, aspect * 0.87)
  if (aspect < 1.05) focus = Math.max(focus, close ? 1.13 : 0.87)
  const fx = focus / aspect
  const place = aspect < 1.05 ? 0.39 : behind ? 0.34 : close ? 0.265 : 0.225
  const yaw = flat ? 0 : left + Math.atan((0.5 - place) / fx)
  const d = Math.hypot(eye.x - player.x, eye.z - player.z) * Math.cos(yaw - left)
  const foot = behind ? 0.705 : close ? 0.774 : 0.736
  const down = Math.atan(eye.y / d) - Math.atan((foot - 0.5) / focus)
  return { eye, yaw, down, focus }
}
export function betweenViews(a, b, t) {
  return {
    eye: mix(a.eye, b.eye, t),
    yaw: lerp(a.yaw, b.yaw, t),
    down: lerp(a.down, b.down, t),
    focus: lerp(a.focus, b.focus, t),
  }
}

// Keep the horizon level, then solve pitch and field of view for the actual
// heights of the shuttle arc, feet and landing. The start is the preferred
// close framing. No point is warped or scaled relative to court coordinates.
function include(camera, aspect, samples) {
  const { eye, yaw } = camera
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const tests = samples.map(([p, top = 0.115, bottom = 0.815]) => {
    const dx = p.x - eye.x,
      dz = p.z - eye.z
    const depth = Math.max(0.01, dx * s - dz * c)
    return { alt: Math.atan2(p.y - eye.y, depth), x: dx * c + dz * s, y: p.y - eye.y, depth, top, bottom }
  })
  const original = camera.focus
  let lo = 0.22,
    hi = original,
    down = camera.down
  for (let n = 0; n < 10; n++) {
    const f = n === 0 ? hi : (lo + hi) * 0.5
    let upper = 1.51,
      lower = -1.51
    for (const { alt, top, bottom } of tests) {
      upper = Math.min(upper, Math.atan((0.5 - top) / f) - alt)
      lower = Math.max(lower, Math.atan((0.5 - bottom) / f) - alt)
    }
    const pitch = clamp(camera.down, lower, upper)
    if (
      lower <= upper &&
      tests.every((q) => {
        const depth = q.depth * Math.cos(pitch) - q.y * Math.sin(pitch)
        return Math.abs(f * q.x) < 0.951 * 0.5 * aspect * depth
      })
    ) {
      down = pitch
      lo = f
      if (n === 0) break
    } else hi = f
  }
  camera.down = down
  camera.focus = lo
  return camera
}

const servePullback = 0.32

// Keep the serving arm large enough to inspect at the replay's contact
// marker. Using simulation time also makes a backwards scrub follow the
// same camera path. The editor and normal playback keep the entire court.
function serveReplay(round, time, aspect, angle, wide) {
  const yaw = angle === 2 ? 1.36 : angle === 1 ? 0 : 0.46
  const down = angle === 2 ? 0.32 : 0.11
  const focus = Math.min(1.53, aspect * 1.34)
  const base = round.entry.start
  const eye = base.clone().add(V(0.235, 0.94, 0.38))
  eye.addScaledVector(V(-Math.sin(yaw), Math.tan(down), Math.cos(yaw)), 4.05)
  const near = { eye, yaw, down, focus }
  const live = betweenViews(near, wide, smooth(time, 0, servePullback))
  const cork = time < 0 ? round.serve.release : sample(round.outgoing, time).p
  return include(live, aspect, [
    [base, 0.1, 0.86],
    [cork, 0.137, 0.826],
  ])
}

// The held camera only uses information known at the freeze. Editing the
// strike must never chase the user's pointer with a shifting camera.
export function director(game, aspect, angle) {
  const r = game.round,
    { entry } = r
  const p = entry.start,
    rival = V(3.6, 0, -0.35)
  const tactical = aspect < 0.86 && angle === 0 ? 2 : angle
  const edit = compose(aspect, p, rival, 'edit', tactical)
  const wide = compose(aspect, p, rival, 'play', tactical)
  const locked = [[p], [rival]]
  const moving = [[p], [rival]]
  if (!entry.mine) {
    const { flight, pause, beat } = entry.feed
    const at = sample(flight, beat).p
    const ground = V(Math.min(p.x, Math.max(-6.3, at.x - 0.57)), 0, at.z - 0.3)
    const lead = sample(flight, pause).p
    locked.push([lead, 0.148], [at, 0.155], [ground, 0.1, 0.815])
    if (flight.apex.t > pause) locked.push([flight.apex.p, 0.092])
    moving.push([flight.apex.p, 0.13], [flight.land.p, 0.08, 0.82], [ground])
    include(edit, aspect, locked)
  }
  if (entry.mine && game.phase === 'edit') {
    const anchor = V(2.8, 4.34, -0.39)
    return include(wide, aspect, [[p], [rival], [anchor, 0.125], [V(6.7, 0, -0.32)]])
  }
  if (r.outgoing && (entry.mine || game.phase !== 'feed')) {
    const flight = r.outgoing
    const landing = r.reply ? sample(flight, r.reply.contact).p : flight.land.p
    moving.push([flight.apex.p, 0.136], [landing, 0.085, 0.827], [flight.pts[0].p])
  }
  include(wide, aspect, moving)
  if (entry.mine && game.phase === 'film' && game.time < servePullback)
    return serveReplay(r, game.time, aspect, tactical, wide)
  if (entry.mine) return wide
  const t = game.time
  if (game.phase === 'result') {
    const shot = r.outgoing
    if (shot) locked.push([shot.apex.p, 0.136], [shot.land.p, 0.08, 0.805])
    locked.push([r.shot.nearest.p, 0.13], [r.shot.poseAt(r.shot.nearest.t).pelvis.setY(0)])
    return include(edit, aspect, locked)
  }
  if (game.phase === 'edit' || game.phase === 'rewind' || game.phase === 'setup') return edit
  const k = smooth(t, r.start + (r.cue - r.start) * 0.18, r.cue) * (1 - smooth(t, r.contact, r.contact + 0.5))
  const live = betweenViews(wide, edit, k)
  if (game.phase === 'feed' && game.previous) {
    const last = game.previous.round
    const start = director({ phase: 'play', time: last.end, round: last }, aspect, angle)
    return betweenViews(start, live, smooth(t, 0, r.cue))
  }
  const flight = r.outgoing && t >= r.contact ? r.outgoing : entry.feed.flight
  const ball = sample(flight, flight === r.outgoing ? t - r.contact : t)
  return include(live, aspect, [[ball.p, 0.1, 0.834]])
}

// Dragging the empty court lets the viewer examine the same instant from
// anywhere between a perpendicular side camera and the rear camera.
export function orbitView(game, aspect, ui) {
  if (ui.orbit == null) return director(game, aspect, ui.angle)
  const q = ui.orbit
  const primary = director(game, aspect, 3)
  return betweenViews(primary, director(game, aspect, q < 1 ? 1 : 2), Math.abs(q - 1))
}

// A longer lens fills the screen without exaggerating the difference
// between the two halves. Keep the optical axis on the centre line.
const baseline = V(-16.5, 7.6, 0)
const serviceFrame = 0.61

function frameCourt(camera) {
  const q = camera.push
  camera.eye.copy(baseline).multiplyScalar(1 - 0.11 * q)
  // Keep the net centred as the focal length changes.
  camera.down = 0.45
  camera.focus = Math.min(1.24 + 0.95 * q, camera.widthLimit)
}

export function matchCamera(aspect, game) {
  const camera = {
    eye: baseline.clone(),
    near: 3.8,
    yaw: Math.PI / 2,
    // The baseline dolly passes behind the first row of suspended lights.
    hideRoof: true,
    widthLimit: aspect * 1.41,
    push: game?.phase === 'serve' ? serviceFrame : 0,
    velocity: 0,
  }
  frameCourt(camera)
  return camera
}

export function followMatch(camera, game, dt) {
  let target = game.phase === 'serve' ? serviceFrame : 0
  if (game.phase === 'live') {
    const [near, far] = game.players
    const next = sample(game.flight, game.time + 0.42).p
    const height = Math.max(game.ball.p.y, next.y)
    const depth = Math.max(Math.abs(game.ball.p.x), Math.abs(next.x))
    const spread = far.p.x - near.p.x
    const rear = Math.max(-near.p.x, game.receiver === 0 ? -game.goal.x : 0)
    const close = 0.55 * (1 - smooth(spread, 3, 10)) + 0.45 * (1 - smooth(depth, 1, 6))
    // Reserve headroom under the score as the far player retreats.
    // Anticipate the lift rather than zooming back in at its apex.
    const farDepth = Math.max(far.p.x, game.receiver === 1 ? game.goal?.x ?? 0 : 0)
    const headroom = 1 - 0.58 * smooth(farDepth, 2.1, 5.6)
    const upper = game.flight.apex
    const arc = upper.t > game.time && upper.t - game.time < 0.6 ? Math.max(height, upper.p.y) : height
    target = Math.min(headroom, 0.48 + 0.52 * close) *
      (1 - smooth(arc, 2.35, 4.1)) * (1 - smooth(rear, 3.6, 6.1))
  }
  // Exact critically damped spring. Pull back faster to reveal a high
  // clear, but ease into the forecourt without chasing each shuttle bounce.
  const omega = target < camera.push ? 9 : 5
  const error = camera.push - target
  const drive = camera.velocity + omega * error
  const decay = Math.exp(-omega * dt)
  camera.push = clamp(target + (error + drive * dt) * decay)
  camera.velocity = (camera.velocity - omega * drive * dt) * decay
  frameCourt(camera)
}
