import { V, clamp, smooth, mix, lerp } from '../core/math.js'
import { trunk, rig, SHAFT, UPPER, LOWER } from '../core/rig.js'
import { localPoint } from '../core/technique.js'

// Swing directions are relative to the hitting shoulder, in the right-handed
// player's court frame. The racket lags behind the leading elbow.
function overhead(t, shot, m) {
  const drop = shot === 'drop'
  const drive = smooth(t, -0.236, -0.064)
  // Sweep the upper arm through an arc. Normalizing a linear mix of
  // nearly opposite vectors would snap the elbow through mid-swing.
  const angle = lerp(-1.68, 0.94, drive)
  const elbow = V(Math.sin(angle), Math.cos(angle), 0.36 + 0.46 * Math.sin(drive * Math.PI)).normalize()
  const lag = clamp(m.spineSpeed / 6)
  const fold = smooth(t, -0.191, -0.083)
  const fore = V(-0.1 - 0.81 * fold, 0.96 - 0.76 * fold, 0.27 + 0.13 * lag).normalize()
  const hand = elbow.clone().multiplyScalar(UPPER).addScaledVector(fore, LOWER)
  const extension = smooth(t, -0.093, 0.006)
  return {
    hand,
    pole: elbow.clone().lerp(V(0.48, -0.38, 0.88), smooth(t, -0.117, -0.057)),
    extension,
    turn: -1.23 + 1.39 * m.torsion + 0.52 * smooth(t, 0.002, 0.184),
    free: mix(V(0.36, 0.49, -0.14), V(0.24, -0.32, 0.14), smooth(t, -0.19, -0.012)),
    finish: drop ? V(0.48, -0.13, -0.24) : V(0.22, -0.30, -0.505),
    follow: smooth(t, -0.004, shot === 'smash' ? 0.246 : 0.252),
    lag,
  }
}

// In the shoulder frame the racket drops behind the accelerating hand.
// Match angular velocity on both sides of impact, then dissipate it over
// the follow-through. The forward arc passes above the head.
function whip(t, shot, dir, lag) {
  const angle = Math.atan2(dir.x, dir.y)
  const drop = shot === 'drop'
  const back = drop ? -1.54 : -1.97
  const start = drop ? -0.121 : -0.092
  const wind = smooth(t, -0.226, start)
  const rest = 0.16 + (back - 0.16) * wind - 0.15 * lag * wind
  const phase = clamp(1 - t / start)
  const exponent = shot === 'smash' ? 2.45 : 2
  const speed = (exponent * (angle - back)) / -start
  const finish = drop ? 1.78 : 1.97
  const duration = (3 * (finish - angle)) / Math.max(speed, 1)
  const end = 1 - (1 - clamp(t / duration)) ** 3
  const tilt = t < 0 ? lerp(rest, angle, phase ** exponent) : lerp(angle, finish, end)
  const z = lerp(lerp(0.22, 0.4, wind), dir.z, phase * phase * (3 - 2 * phase))
  const lateral = lerp(z, drop ? -0.31 : -0.84, smooth(t, 0, 0.148))
  const radius = Math.sqrt(Math.max(0, 1 - lateral * lateral))
  return V(radius * Math.sin(tilt), radius * Math.cos(tilt), lateral)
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
  const stroke = high ? overhead(t, shot, m) : compact(m.style, t, side, shot)
  const load = m.load
  const bend = 0.069 + 0.09 * m.reach - 0.043 * load * stroke.extension * (1 - stroke.follow)
  const arch = high ? smooth(t, -0.31, -0.148) * (1 - smooth(t, -0.146, -0.004)) : 0
  const overheadLean = -0.117 - 0.25 * arch + 0.55 * smooth(t, -0.135, 0.117)
  const lean = lerp(0.18 + 0.084 * (m.retreat ?? 0), high ? overheadLean : 0.25 + 0.24 * m.reach, load)
  const turn = lerp(-0.18 - 1.03 * (m.retreat ?? 0), stroke.turn, load)
  // Sit over the back shoe, drive the hips under the shoulders and
  // keep the upper body moving forward while the legs switch.
  if (high) pos.x += load * (-0.105 * (1 - smooth(t, -0.36, -0.21)) + 0.062 * arch)
  pos.z += m.weight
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
  // Release the world-space target once the shuttle leaves the strings.
  if (high && t > 0) ray.lerp(V(0.5, 0.97, 0.12), smooth(t, 0, 0.105))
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
  if (high) {
    // Carry the hand out in front before crossing the non-racket hip.
    movingHand.x += 0.18 * Math.sin(Math.PI * follow)
    movingHand.y -= 0.085 * Math.sin(Math.PI * follow)
  }
  const wrist = mix(V(0.4, -0.115, 0.135), movingHand, load).add(b.r)
  const shaft = high
    ? whip(t, shot, direction, stroke.lag)
    : stroke.shaft.lerp(direction, extension).lerp(stroke.finishShaft, follow).normalize()
  const d = mix(V(0.6, 0.76, 0.22), shaft, load).normalize()
  const pole = mix(V(-0.3, -0.52, 1), stroke.pole, load).lerp(V(0.14, -0.45, 0.81), follow)
  const off = mix(V(0.335, -0.19, -0.15), stroke.free, load).add(b.l)
  if (serving) off.copy(target)
  if (charging && game.receiver === i && game.phase === 'live') wrist.y += 0.06 * (1 - load)
  const normal = V(1, shot === 'smash' ? -0.28 : 0.16, -0.8 * (1 - extension) * load + 0.64 * follow * load)
  b.footPitch = [...m.pitch]
  b.footYaw = [...m.footYaw]
  const pronation = high ? load * (0.46 * smooth(t, 0, 0.11) - 0.22 * arch) : 0
  return rig(b, wrist, d, normal, off, pole, pronation)
}
