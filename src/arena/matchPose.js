import { V, clamp, smooth, mix, lerp } from '../core/math.js'
import { trunk, rig, SHAFT, UPPER, LOWER } from '../core/rig.js'
import { localPoint } from '../core/technique.js'

// Swing directions are relative to the hitting shoulder, in the right-handed
// player's court frame. The racket lags behind the leading elbow.
function overhead(t, shot) {
  const drive = smooth(t, -0.265, -0.098),
    lead = smooth(t, -0.18, -0.065)
  const elbow = mix(V(-0.3, -0.028, 0.105), V(0.245, 0.205, 0.065), drive).normalize()
  const fore = mix(V(-0.1, 0.97, 0.22), V(-0.88, 0.21, 0.36), lead).normalize()
  const hand = elbow.clone().multiplyScalar(UPPER).addScaledVector(fore, LOWER)
  const shaft = mix(V(0.16, 0.96, 0.22), V(-0.87, -0.33, 0.32), lead).normalize()
  const drop = shot === 'drop'
  return {
    hand,
    shaft,
    pole: elbow,
    extension: smooth(t, -0.098, 0),
    turn: -1.23 + 1.32 * smooth(t, -0.205, 0.005) + 0.67 * smooth(t, 0, 0.19),
    free: mix(V(0.32, 0.49, -0.09), V(0.3, -0.26, 0.18), drive),
    finish: drop ? V(0.48, -0.13, -0.24) : V(0.24, -0.4, -0.37),
    finishShaft: drop ? V(0.87, -0.41, -0.23) : V(0.13, -0.65, -0.75),
    follow: smooth(t, 0, shot === 'smash' ? 0.145 : 0.205),
  }
}
function compact(style, t, side, shot) {
  const serve = style === 'serve',
    low = style === 'low' || serve
  const net = style === 'net'
  const back = side < 0 && !serve
  const lift = shot === 'lift' || serve
  return {
    hand: net ? V(0.35, 0.12, 0.2 * side) : low ? V(0.06, -0.35, 0.31 * side) : V(0.23, 0.016, 0.39 * side),
    shaft: net ? V(0.3, 0.94, 0.14 * side) : low ? V(-0.61, -0.52, 0.6 * side) : V(-0.22, 0.69, 0.69 * side),
    pole: V(0.03, -0.58, 0.65),
    extension: smooth(t, low ? -0.17 : -0.105, 0),
    turn: side * ((serve ? -0.61 : low ? -0.23 : -0.46) + 0.68 * smooth(t, -0.115, 0.115)),
    free: V(-0.22, -0.07, -0.48),
    finish: lift ? V(0.47, 0.22, -0.18) : V(0.49, -0.05, back ? 0.19 : -0.2),
    finishShaft: lift ? V(0.44, 0.84, -0.2) : V(0.8, 0.12, -side * 0.5),
    follow: smooth(t, 0, lift ? 0.215 : 0.125),
  }
}

export function matchPose(game, i, charging) {
  const a = game.players[i],
    m = a.motion,
    pos = localPoint(i, a.p)
  const serving = m.phase === 'serve'
  const target = serving ? localPoint(i, game.ball.p) : (m.point ?? pos)
  const t = m.age,
    high = m.style === 'overhead'
  const side = high || serving || target.z > pos.z - 0.14 ? 1 : -1
  const shot = m.plan ? game.buffer?.type : m.shot
  const stroke = high ? overhead(t, shot) : compact(m.style, t, side, shot)
  const load = m.load
  const bend = 0.069 + 0.09 * m.reach - 0.043 * load * stroke.extension * (1 - stroke.follow)
  const lean = lerp(0.18, high ? -0.123 + 0.44 * smooth(t, -0.165, 0.166) : 0.25 + 0.24 * m.reach, load)
  const turn = lerp(-0.18 - 0.74 * (m.retreat ?? 0), stroke.turn, load)
  pos.x -= 0.105 * (m.check ?? 0)
  const f = {
    p: pos,
    feet: m.feet.map((foot) => foot.clone()),
    h: m.height,
    dip: m.dip,
    air: m.height > 0.002,
    yaw: 0,
  }
  const raise = 0.025 + 0.046 * load
  const sideBend = high ? 0.16 * load * stroke.extension : 0
  let b = trunk(f, lean, bend, turn, raise, m.hip, sideBend)
  const stretch =
    clamp((target.distanceTo(b.r) - 1.13) / 0.32) * stroke.extension * (1 - stroke.follow) * load
  if (stretch > 0) {
    const toward = target.clone().sub(b.r).setY(0).normalize().multiplyScalar(stretch)
    // Weight shift and a reaching shoulder for late, wide drives.
    f.p = pos.clone().addScaledVector(toward, 0.145)
    b = trunk(
      f,
      lean + 0.24 * toward.x,
      bend,
      turn + 0.38 * toward.x,
      raise,
      m.hip,
      sideBend + 0.36 * toward.z
    )
  }
  // A bent arm can still put the strings on the cork. Keep the shaft off
  // the shoulder-to-cork line unless a full extension is necessary.
  const ray = target.clone().sub(b.r)
  const distance = ray.length()
  const axis = ray.clone().normalize()
  const tangent = high ? V(0, 0.14, -1) : V(-axis.y, axis.x, 0)
  tangent.addScaledVector(axis, -axis.dot(tangent))
  if (tangent.lengthSq() < 0.001) tangent.set(0, 1, 0)
  tangent.normalize()
  const cos = clamp(
    (distance ** 2 + SHAFT ** 2 - (UPPER + LOWER - 0.004) ** 2) / (2 * Math.max(distance, 0.001) * SHAFT),
    high ? 0.8 : 0.78,
    1
  )
  const direction = axis.multiplyScalar(cos).addScaledVector(tangent, Math.sqrt(1 - cos * cos))
  const contact = ray.addScaledVector(direction, -SHAFT)
  const { extension, follow } = stroke
  const movingHand = stroke.hand.lerp(contact, extension).lerp(stroke.finish, follow)
  const wrist = mix(V(0.4, -0.115, 0.135), movingHand, load).add(b.r)
  // Pass over the shoulder on the way up instead of interpolating
  // directly through the head from a dropped racket to contact.
  const shaft = stroke.shaft.lerp(direction, extension)
  if (high) shaft.addScaledVector(V(0, 1, 0.16), 0.97 * Math.sin(Math.PI * extension))
  shaft.lerp(stroke.finishShaft, follow).normalize()
  const d = mix(V(0.6, 0.76, 0.22), shaft, load).normalize()
  const pole = mix(V(-0.3, -0.52, 1), stroke.pole, load).lerp(V(0.14, -0.45, 0.81), follow)
  const off = mix(V(0.335, -0.19, -0.15), stroke.free, load).add(b.l)
  if (serving) off.copy(target)
  if (charging && game.receiver === i && game.phase === 'live') wrist.y += 0.06 * (1 - load)
  const normal = V(1, shot === 'smash' ? -0.28 : 0.16, -0.8 * (1 - extension) * load + 0.64 * follow * load)
  return rig(b, wrist, d, normal, off, pole)
}
