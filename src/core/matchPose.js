import { shapeStroke } from './strokeForm.js'
import { saveWeight } from './rescue.js'
import { elbowGuide, limitGrip, limits, relative, anklePitch } from './joints.js'
import { microMotion } from './microMotion.js'
import { backhand, wear } from './ability.js'
import { V, clamp, smooth, mix, lerp, yawR } from './math.js'
import { limb, trunk, rig, SHAFT, UPPER, LOWER, LONG, WIDE } from './rig.js'
import { THIGH, SHIN, HIPS, ANKLE, HIP } from './movement.js'
import { netHead, contactShaft } from './strike.js'
import { localPoint } from './technique.js'

// Swing directions are relative to the hitting shoulder, in the right-handed
// player's court frame. The racket lags behind the leading elbow.
function overhead(t, shot, m) {
  const drop = shot === 'drop'
  const rush = m.pressure ?? 0
  const drive = smooth(t, -0.213, -0.062)
  // Sweep the upper arm through an arc. Normalizing a linear mix of
  // nearly opposite vectors would snap the elbow through mid-swing.
  const angle = lerp(-1.49 + 0.46 * rush, 0.98, drive)
  const elbow = V(Math.sin(angle), Math.cos(angle), 0.36 + 0.46 * Math.sin(drive * Math.PI)).normalize()
  const lag = clamp(m.spineSpeed / 6)
  const coil = smooth(t, -0.58, -0.265) * (1 - smooth(t, -0.235, -0.085)) * (1 - rush)
  const fold = smooth(t, -0.184, -0.089) * (1 - 0.35 * rush)
  const fore = V(-0.1 - 0.52 * fold, 0.96 - 0.76 * fold, 0.27 + 0.13 * lag).normalize()
  const hand = elbow.clone().multiplyScalar(UPPER).addScaledVector(fore, LOWER)
  hand.x -= 0.108 * coil
  hand.y += 0.043 * coil
  const extension = smooth(t, -0.119, 0)
  return {
    hand,
    pole: elbow.clone().lerp(V(0.48, -0.38, 0.88), smooth(t, -0.117, -0.057)),
    extension,
    turn: -1.23 + 1.39 * m.torsion + 0.63 * smooth(t, 0.002, 0.153)
      - 0.37 * smooth(t, 0.166, 0.39) + rush * 0.28 * (1 - extension),
    free: mix(V(0.46 - 0.21 * coil, 0.425 + 0.19 * coil, -0.12),
      V(0.20, -0.27, 0.16), smooth(t, -0.228, -0.035)),
    finish: drop ? V(0.48, -0.13, -0.24) : V(0.18, -0.405, -0.40),
    follow: smooth(t, 0, shot === 'smash' ? 0.208 : 0.242),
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
// Back to the net, lift the elbow out toward the sideline while the
// folded forearm trails. The shoulder follows the spring-driven hip turn.
function rearBackhand(t, m) {
  const lead = smooth(t, -0.186, -0.092)
  const elbow = mix(V(-0.36, -0.83, -0.43), V(0.14, 0.34, -0.91), lead).normalize()
  const fore = mix(V(-0.46, 0.84, -0.3), V(-0.83, 0.38, 0.4), lead).normalize()
  return {
    hand: elbow.clone().multiplyScalar(UPPER).addScaledVector(fore, LOWER),
    pole: elbow.lerp(V(-0.62, -0.5, -0.55), smooth(t, -0.107, -0.018)),
    turn: 2.53 - 1.02 * m.torsion - 0.9 * smooth(t, 0.025, 0.32),
    extension: smooth(t, -0.103, 0),
    // Chest-local balance arm opens out on the drive, then folds back in.
    free: mix(V(0.29, -0.25, -0.2), V(0.12, -0.43, -0.33), lead * (1 - smooth(t, 0.04, 0.28))),
    shaft: mix(V(-0.41, 0.83, 0.32), V(-0.8, -0.41, -0.12), lead).normalize(),
    finish: V(0.46, 0.025, -0.24),
    finishShaft: V(0.84, 0.24, -0.56),
    follow: smooth(t, 0.015, 0.235),
  }
}

// The racket elbow moves out first. The forearm opens from across
// the chest and the thumb side of the grip leads the short finish.
function frontBackhand(t, lift) {
  const lead = smooth(t, -0.32, -0.105)
  return {
    hand: mix(V(0.23, -0.12, -0.27), V(0.31, -0.19, -0.31), lead),
    shaft: mix(V(0.22, 0.74, -0.65), V(0.42, -0.16, -0.89), lead).normalize(),
    pole: V(0.58, -0.48, 0.78),
    extension: smooth(t, -0.145, -0.034),
    turn: 0.45 + 0.58 * lead - 0.21 * smooth(t, 0.015, 0.20),
    free: V(-0.055, -0.345, -0.505),
    finish: V(0.45, lift ? 0.10 : -0.03, -0.25),
    finishShaft: V(0.45, lift ? 0.64 : 0.26, -0.72).normalize(),
    follow: smooth(t, 0.062, lift ? 0.24 : 0.17),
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

// Bound the horizontal reach of both legs before solving torso height.
// Moving the pelvis beyond this circle would pull a knee off its shoe.
function supportedTrunk(f, lean, bend, turn, raise, hip, side) {
  const radius = Math.sqrt((THIGH + SHIN - 0.005) ** 2 - 0.46 ** 2)
  const p = f.p.clone()
  const axis = yawR(hip)
  for (let k = 0; k < 2; k++) {
    const delta = p.clone().addScaledVector(axis, k ? HIPS : -HIPS).sub(f.feet[k]).setY(0)
    const d = delta.length()
    if (d > radius) p.addScaledVector(delta, radius / d - 1)
  }
  return trunk({ ...f, p }, clamp(lean, -0.55, 1.05), bend,
    relative(turn, hip, limits.trunk), raise, hip, clamp(side, -0.64, 0.64))
}

// Solve only the distance the arm and shaft cannot cover. Each column is
// the change in reach from one bounded trunk adjustment. The leg IK inside
// trunk() retains the planted shoes and limits how far the hips can rise.
const REACH = UPPER + LOWER + SHAFT - 0.005
function reachCork(f, body, target, angles, weight, swing, forehand, held) {
  // With a prescribed face normal the grip must lie on a circle around
  // the cork. Bring the shoulder within arm's reach of that circle.
  const limit = swing ? REACH - SHAFT : REACH
  function gap(shoulder) {
    if (!swing) return shoulder.distanceTo(target)
    const ray = target.clone().sub(shoulder)
    const axial = ray.dot(swing.normal)
    const radial = ray.addScaledVector(swing.normal, -axial).length()
    const reach = Math.hypot(axial, radial - SHAFT)
    // Leave room across the face for a forehand grip instead of
    // collapsing the wrist directly under the racket head.
    if (forehand) return Math.max(reach, limit + 0.45 - radial)
    return reach
  }
  if (!weight || (!held && gap(body.r) <= limit)) return body
  const [lean, bend, turn, raise, hip, side] = angles
  const q = held ? held.slice() : [0, 0, 0, 0, 0, 0, 0]
  const pose = () => supportedTrunk(
    { ...f, p: f.p.clone().add(V(q[0] * 0.105, 0, q[1] * 0.105)) },
    lean + q[2] * 0.26, bend + q[3] * 0.105, turn + q[4] * 0.32,
    raise + q[5] * 0.05, hip, side + q[6] * 0.24
  )
  for (let k = 0; !held && k < 5; k++) {
    const distance = gap(body.r)
    if (distance <= limit + 0.0001) break
    const gradient = q.map((value, j) => {
      q[j] = value + 0.001
      const gain = distance - gap(pose().r)
      q[j] = value
      return gain / 0.001
    })
    const scale = (distance - limit) / gradient.reduce((sum, g) => sum + g * g, 0.0002)
    for (let j = 0; j < q.length; j++) q[j] = clamp(q[j] + scale * gradient[j], -1, 1)
    body = pose()
  }
  for (let j = 0; j < q.length; j++) q[j] *= weight
  const result = pose()
  result.reachOffsets = q
  return result
}

// The grip can rotate around the face normal without changing where
// the strings meet the cork. Check the constrained elbow and wrist too:
// the nearest grip can force the wrist past its stop on a jammed drop.
function fitForehandGrip(body, ray, direction, normal, pole, t) {
  const radial = ray.clone().addScaledVector(normal, -ray.dot(normal))
  const radius = radial.length()
  if (radius < 1e-6) return
  const angleFor = length => Math.acos(clamp(
    (ray.lengthSq() + SHAFT ** 2 - length ** 2) / (2 * SHAFT * radius), -1, 1))
  const max = angleFor(UPPER + LOWER - 0.006)
  if (!max) return
  const min = angleFor(0.17)
  const gap = axis => {
    const shaft = axis.clone()
    const wrist = body.r.clone().add(ray).addScaledVector(shaft, -SHAFT)
    const arm = limb(body.r, wrist, elbowGuide(body, wrist, 1, pole))
    limitGrip(arm, shaft, normal.clone())
    return arm[2].clone().addScaledVector(shaft, SHAFT).sub(body.r).distanceTo(ray)
  }
  let error = gap(direction)
  if (error < 0.0001 && Math.abs(direction.dot(normal)) < 1e-5) return
  radial.normalize()
  let best
  for (const angle of [-0.25, 0.25, -0.5, 0.5, -0.85, 0.85, -1.2, 1.2]) {
    const turn = Math.sign(angle) * clamp(Math.abs(angle), min, max)
    const alternative = radial.clone().applyAxisAngle(normal, turn)
    const distance = gap(alternative)
    if (distance < error || distance < 0.0001) {
      best = alternative
      error = distance
    }
    if (error < 0.0001) break
  }
  if (best) direction.lerp(best, 1 - smooth(Math.abs(t), 0.05, 0.16)).normalize()
}

// A dive releases both feet. Trail the legs behind the hips, then tuck
// one knee under the body before returning to the normal foot targets.
function saveTrunk(f, b, save, weight) {
  const { dir, dive, age } = save
  const yaw = Math.atan2(-dir.z, dir.x)
  const hip = lerp(b.pelvisYaw, yaw, weight)
  const turn = lerp(b.twist, yaw, weight)
  const lateral = yawR(hip)
  const air = dive && age > 0.105 && age < 0.29
  const feet = f.feet.map((foot, k) => {
    if (!dive) return foot
    const lift = Math.sin(Math.PI * clamp((age - 0.08) / 0.29))
    const tuck = smooth(age, 0.45, 0.72)
    const ankle = f.p.clone().addScaledVector(dir, -0.85 + (k ? 0.78 : 0.23) * tuck)
      .addScaledVector(lateral, k ? 0.21 : -0.23)
    ankle.y = ANKLE + lift * (k ? 0.19 : 0.29)
    return mix(foot, ankle, weight)
  })
  const floor = dive ? 0.21 + 0.19 * (1 - smooth(age, 0.18, 0.31)) : 0.52
  const height = lerp(b.pelvis.y, floor, weight)
  const lean = b.lean * (1 - weight)
  const pitch = weight * (dive ? 1.48 : 0.89)
  return trunk({ ...f, feet, pitch, prone: dive ? weight : 0, air,
    p: mix(b.pelvis, f.p, weight).setY(0), h: 0, dip: HIP - height },
    lean, 0, turn, 0.04, hip)
}

// Test the same elliptical string bed that is drawn by the renderer.
// A stretched reach can still make contact off centre along the shaft.
export function onStrings(bat, cork) {
  const delta = cork.clone().sub(bat.p)
  const radial = (delta.dot(bat.d) / LONG) ** 2 + (delta.dot(bat.across) / WIDE) ** 2
  return Math.abs(delta.dot(bat.n)) < 0.001 && radial <= 1
}

export function matchPose(game, i, charging, m = game.players[i].motion) {
  const a = game.players[i],
    pos = localPoint(i, a.p)
  const idle = microMotion(game.motionTime, i, m, a.vel.length())
  const serving = m.phase === 'serve'
  const target = serving ? localPoint(i, game.ball.p) : (m.point ?? pos)
  const t = m.age,
    high = m.style === 'overhead',
    back = m.style === 'backhandOverhead'
  const side = (m.backhand ?? backhand(m.style, target.z - pos.z)) ? -1 : 1
  const frontBack = m.style === 'net' && side < 0
  const shot = m.strike?.slice ? 'smash' : m.plan ? (m.plan.command ?? game.buffer)?.type : m.shot
  const stroke = back ? rearBackhand(t, m) : high ? overhead(t, shot, m)
    : frontBack ? frontBackhand(t, shot === 'lift') : compact(m.style, t, side, shot)
  const r = m.rhythm
  const rush = r.rush
  // A compact block starts in front of the ribs. Keep full reach at
  // impact and let the legs continue the incoming stride underneath it.
  if (!high && !back && !frontBack && !serving) {
    const block = rush * (1 - stroke.extension)
    stroke.hand.lerp(V(0.37, -0.10, 0.095 * side), block * 0.78)
    stroke.shaft.lerp(V(0.65, 0.71, 0.23 * side), block * 0.74).normalize()
    stroke.turn *= 1 - 0.48 * block
    stroke.finish.lerp(V(0.38, -0.055, 0.04), 0.71 * rush)
  }
  const swing = m.strike
  const softForehand = !!swing && !swing.kill && !back && !high && side > 0 && shot === 'drop'
  const net = m.style === 'net' && swing
  if (net && !frontBack) {
    stroke.extension = smooth(t, -0.155, -0.035)
    stroke.follow = smooth(t, 0.055, 0.24)
    stroke.finish = V(0.34, -0.02, 0.17 * side)
    stroke.finishShaft = V(0.35, 0.83, 0.33 * side)
  }
  const form = m.form
  if (!high && !back && !serving) shapeStroke(stroke, form, side, t, frontBack)
  const windup = smooth(t, -0.46, -0.16) * (1 - smooth(t, -0.11, -0.008))
  const wrap = high ? form.around * m.load : 0
  // Tired athletes sag and let the racket drop between shots. Blend
  // into the constrained grip before contact so the strings still drive the ball.
  const sag = wear(a) * smooth(Math.abs(t), 0.08, 0.32)
  const load = m.load
  // Opposite arm and leg lead the stride. Fade travel out before contact
  // so wrist IK and the shoulder turn own the last part of the stroke.
  const moving = smooth(Math.abs(t), 0.105, 0.34) * (1 - load * (high || back ? 1 : 0.64))
  const gait = m.gait * moving
  const run = m.drive.length() * moving
  const lateral = m.drive.z * moving
  const netReach = m.style === 'net' ? m.reach * load : 0
  const drive = m.loadAxis.clone().multiplyScalar(moving)
  const balance = m.balance
  const readyLoad = Math.max(m.prepareSplit, m.split, balance.guard.value * (1 - load))
  const reset = high ? smooth(t, 0.15, 0.32 - 0.048 * rush) : 0
  const recover = smooth(r.sinceHit, 0.125, 0.295) * (1 - smooth(r.sinceHit, 0.36, 0.64))
  const loose = smooth(Math.abs(t), 0.09, 0.27) * (1 - load)
  const chase = loose * smooth(m.drive.x, 0.12, 0.86)
  const brace = loose * Math.max(r.pace, r.cut, readyLoad)
  const land = smooth(m.landing, 0, 0.067) * (1 - smooth(m.landing, 0.07, 0.265))
    * (m.touchdown ?? 0)
  const bend = 0.069 + 0.09 * m.reach - 0.043 * load * stroke.extension * (1 - stroke.follow)
  const arch = high ? smooth(t, -0.31, -0.148) * (1 - smooth(t, -0.146, -0.004)) : 0
  const overheadLean = -0.117 - (0.25 + 0.14 * form.late) * arch + 0.55 * smooth(t, -0.135, 0.117)
  // The shoulders trail a braking hip and come forward as the leg drives.
  // Keep space between the shoulder and grip on a low forehand.
  const lowReach = net && !frontBack ? form.scoop * (1 - smooth(target.y, 0.64, 1.02)) * load : 0
  const lean = (0.105 * form.scoop - 0.089 * form.brush) * load - 0.22 * lowReach
    + 0.12 * chase + 0.104 * brace + 0.13 * r.advance * recover + 0.17 * land + 0.24 * moving * Math.max(0, m.drive.x) + 0.10 * drive.x
    + 0.12 * readyLoad + 0.12 * netReach - 0.22 * m.push + 0.14 * sag + 0.037 * idle.lean
    + lerp(0.18 + 0.084 * (m.retreat ?? 0), back ? -0.08 : high ? overheadLean : 0.25 + 0.24 * m.reach, load)
  const carry = m.exit ? (1 - smooth(m.exit.time, 0, m.exit.duration)) * smooth(-t, 0.075, 0.165) : 0
  let turn = -0.69 * lateral - 0.80 * gait + 0.06 * idle.shift
    + lerp(-0.18 - 1.03 * (m.retreat ?? 0), stroke.turn, load)
  turn -= 0.31 * wrap * windup + 0.57 * lowReach
  if (carry) turn = lerp(turn, m.exit.twist, carry)
  // Sit over the back shoe, drive the hips under the shoulders and
  // keep the upper body moving forward while the legs switch.
  if (high) pos.x += load * (-0.105 * (1 - smooth(t, -0.36, -0.21)) + 0.062 * arch)
  const shift = smooth(Math.abs(t), 0.04, 0.16)
  pos.x += balance.x.value * shift
  pos.z += balance.z.value * shift
  pos.z += m.weight + 0.048 * idle.shift
  pos.x -= 0.105 * (m.check ?? 0) + 0.08 * m.push
  pos.addScaledVector(m.drive, 0.064 * moving)
  pos.addScaledVector(drive, 0.032)
  pos.x += 0.06 * netReach
  const f = {
    p: pos,
    feet: m.feet.map((foot) => foot.clone()),
    h: m.height,
    dip: m.dip + 0.034 * sag - (0.009 + 0.011 * sag) * idle.breath,
    air: m.height > 0.002,
    yaw: 0,
  }
  const raise = 0.025 + 0.046 * load + 0.007 * idle.breath
  let sideBend = 0.24 * lateral + 0.09 * drive.z + (back ? -0.22 * load : high ? 0.16 * load * stroke.extension : 0)
  sideBend -= wrap * (0.36 * windup + 0.12 * stroke.extension * (1 - stroke.follow))
  let b = supportedTrunk(f, lean, bend, turn, raise, m.hip, sideBend)
  const stretch =
    clamp((target.distanceTo(b.r) - 1.13) / 0.32) * (high ? smooth(t, -0.21, -0.06) : stroke.extension) * (1 - stroke.follow) * load
  if (stretch > 0) {
    const toward = target.clone().sub(b.r).setY(0).normalize().multiplyScalar(stretch)
    // Weight shift and a reaching shoulder for late, wide drives.
    f.p = pos.clone().addScaledVector(toward, 0.145)
    sideBend += 0.36 * toward.z
    b = supportedTrunk(
      f,
      lean + 0.24 * toward.x,
      bend,
      turn + 0.38 * toward.x,
      raise,
      m.hip,
      sideBend
    )
  }
  const contactWeight = load * (1 - smooth(Math.abs(t), 0.005, 0.085))
  if (contactWeight) {
    b = reachCork(f, b, target, [b.lean, bend, b.twist, raise, m.hip, sideBend], contactWeight, swing, softForehand, t > 0 && swing?.reachOffsets)
  }
  // Glide the shoulder girdle over the rib cage. The racket shoulder
  // retracts during preparation, then reaches forward, while the other
  // shoulder folds back. The last centimetres belong to contact IK.
  const elevation = high || back ? load * (1 - stroke.follow) : 0
  const glide = elevation * (1 - contactWeight)
  const release = smooth(t, -0.165, -0.043)
  b.r.addScaledVector(b.front, glide * lerp(-0.036, 0.048, release))
    .addScaledVector(b.spine, glide * (0.012 + 0.026 * release))
  b.l.addScaledVector(b.front, glide * lerp(0.035, -0.024, release))
  const rescue = saveWeight(m.save)
  if (rescue) b = saveTrunk(f, b, m.save, rescue)
  // A bent arm can still put the strings on the cork. Keep the shaft off
  // the shoulder-to-cork line unless a full extension is necessary.
  const ray = (net && !net.kill ? netHead(net, target, t, side * form.brush, form.scoop) : target.clone()).sub(b.r)
  // Release the world-space target once the shuttle leaves the strings.
  if (high && t > 0) ray.lerp(V(0.5, 0.97, 0.12), smooth(t, 0, 0.105))
  const distance = ray.length()
  const axis = ray.clone().normalize()
  const tangent = high ? V(0, 0.14, -1) : V(-axis.y, axis.x, 0)
  tangent.addScaledVector(axis, -axis.dot(tangent))
  if (tangent.lengthSq() < 0.001) tangent.set(0, 1, 0)
  tangent.normalize()
  // Respect both limits of the two-link arm, including shots close to the chest.
  const shaftCos = (arm) =>
    (distance ** 2 + SHAFT ** 2 - arm ** 2) / (2 * Math.max(distance, 0.001) * SHAFT)
  const cos = clamp(high ? 0.8 : 0.78, Math.min(1, shaftCos(UPPER + LOWER - 0.004)), Math.min(1, shaftCos(0.14)))
  const direction = swing
    ? contactShaft(swing, axis, tangent, shaftCos(UPPER + LOWER - 0.004), shaftCos(0.14))
    : axis.multiplyScalar(cos).addScaledVector(tangent, Math.sqrt(1 - cos * cos))
  // Keep a low lift on its contact axis while the body starts recovering.
  if (swing?.contactAxis && t > 0) direction.lerp(swing.contactAxis, 1 - smooth(t, 0.025, 0.09)).normalize()
  if (side < 0 && form.block > 0.1 && swing && !back && !net && Math.abs(direction.dot(swing.normal)) < 1e-5) {
    // On a thumb-side block, keep the grip below eye level. Stay on
    // the circle of possible grips for this face and retain elbow flexion.
    const span = Math.acos(clamp(shaftCos(UPPER + LOWER - 0.006) / Math.max(0.001, direction.dot(axis)), -1, 1))
    direction.applyAxisAngle(swing.normal, Math.min(span, 0.66 * form.block))
  }
  if (net && form.brush > 0.01 && !frontBack && Math.abs(direction.dot(swing.normal)) < 1e-5) {
    // Roll around the face normal to keep the hand below a soft net shot.
    const rotated = direction.clone().applyAxisAngle(swing.normal, -0.93 * form.brush)
    if (rotated.dot(axis) >= shaftCos(UPPER + LOWER - 0.005)) direction.copy(rotated)
  }
  if (softForehand && Math.abs(t) < 0.16) {
    fitForehandGrip(b, ray, direction, swing.normal, stroke.pole, t)
  }
  if (back && swing && Math.abs(direction.dot(swing.normal)) < 1e-5) {
    // Rotate the grip around the string normal, preserving the planned
    // face while extending the forearm without locking the elbow.
    const projected = axis.dot(direction)
    if (projected > 0.001) {
      const angle = Math.acos(clamp(shaftCos(0.595) / projected, -1, 1))
      direction.applyAxisAngle(swing.normal, Math.min(0.5, angle))
    }
  }
  if ((high || back) && swing && t < 0) {
    // Lead with the elbow, extending towards the expected grip before
    // settling onto the exact, reach-limited contact orientation.
    const up = (back ? V(-0.4, 1, -0.41) : V(0.36, 1, 0)).normalize()
    direction.lerp(up, 1 - smooth(t, -0.068, 0)).normalize()
  }
  const contact = ray.addScaledVector(direction, -SHAFT)
  const { extension, follow } = stroke
  const movingHand = stroke.hand.lerp(contact, extension).lerp(stroke.finish, follow)
  if (high) {
    // Carry the hand out in front before crossing the non-racket hip.
    movingHand.x += 0.18 * Math.sin(Math.PI * follow)
    movingHand.y -= 0.085 * Math.sin(Math.PI * follow)
  }
  // Unwind into a forward guard after the cross-body finish.
  movingHand.lerp(V(0.39, -0.08, -0.11), reset)
  const wrist = mix(V(0.4, -0.115, 0.135), movingHand, load).add(b.r)
  const shaft = high
    ? whip(t, shot, direction, stroke.lag)
    : stroke.shaft.lerp(direction, back && t < 0 ? smooth(t, -0.03, 0) : extension).lerp(stroke.finishShaft, follow).normalize()
  const d = mix(V(0.6, 0.76, 0.22), shaft, load).normalize()
  d.lerp(V(0.76, 0.62, -0.15), reset * load).normalize()
  // Perturb the grip before IK. The planted feet and the non-racket
  // hand holding the shuttle retain their world-space targets.
  wrist.y += 0.021 * idle.grip - 0.092 * sag
  if (idle.grip || sag) d.applyAxisAngle(V(0, 0, 1), 0.088 * idle.grip - 0.27 * sag)
  const pole = mix(V(-0.3, -0.52, 1), stroke.pole, load).lerp(back ? V(-0.2, -0.81, -0.45) : V(0.14, -0.45, 0.81), follow)
  if (back) {
    const guide = b.side.clone().addScaledVector(b.spine, -0.6).addScaledVector(b.front, 0.3)
    pole.lerp(guide, smooth(load, 0, 0.55) * smooth(t, -0.19, -0.095))
  }
  if (wrap) {
    wrist.z -= 0.18 * wrap * windup
    d.lerp(V(-0.71, 0.27, -0.64), 0.45 * wrap * windup).normalize()
  }
  const off = V(0.335, -0.19, -0.15)
  let offPole
  if (back) {
    // Rotate both IK targets with the shoulder before the torso turns away.
    const weight = smooth(load, 0, 0.45)
    const local = (x, y, z) => b.front.clone().multiplyScalar(x).addScaledVector(b.spine, y).addScaledVector(b.side, z)
    off.lerp(local(stroke.free.x, stroke.free.y, stroke.free.z), weight)
    offPole = V(-0.38, -0.36, -1.12).lerp(local(-0.86, -0.64, -0.38), weight)
  } else if (!frontBack) off.lerp(stroke.free, load)
  // Use the free arm for balance, drawing it behind the last net stride.
  off.x += 0.78 * gait - 0.12 * m.push - 0.22 * netReach
  off.z -= 0.16 * land + 0.09 * reset * load
  off.x += 0.09 * land
  off.z -= 0.16 * run + 0.20 * readyLoad
  off.y += 0.12 * run + 0.11 * netReach + 0.095 * readyLoad
  if (frontBack) {
    // Sweep out from the chest, keeping the elbow behind the wrist as
    // the shoulders turn. Fade the running swing before the final step.
    const spread = smooth(t, -0.36, -0.025) * (1 - smooth(t, 0.06, 0.32))
    const reach = mix(V(0.17, -0.30, -0.29), stroke.free, spread)
    const balance = b.front.clone().multiplyScalar(reach.x)
      .addScaledVector(b.spine, reach.y).addScaledVector(b.side, reach.z)
    off.lerp(balance, load)
    offPole = b.front.clone().multiplyScalar(-1).addScaledVector(b.spine, -0.45)
      .addScaledVector(b.side, -0.32)
    offPole.lerp(b.side.clone().negate().addScaledVector(b.spine, -0.65)
      .addScaledVector(b.front, -0.85 * Math.max(0, -off.clone().normalize().dot(b.spine))), 1 - load)
  }
  if (!frontBack && !back) {
    // Counterbalance on landing; fold the free arm back in as the
    // first stride carries the racket shoulder forward.
    off.lerp(V(0.04, -0.19, -0.49), recover * r.advance * 0.83)
    off.lerp(V(-0.12 + 0.46 * gait, -0.19, -0.43), 0.58 * chase)
  }
  off.z += 0.21 * wrap * windup
  if (m.cushion && !frontBack) {
    off.x -= 0.14 * m.cushion
    off.y += 0.13 * m.cushion
  }
  off.add(b.l)
  // Carry the racket in front on the way to the net instead of pumping
  // both arms like a sprinter. Recover the head first after the stroke.
  const guard = m.style === 'net' ? moving * Math.max(0, m.drive.x) : 0
  wrist.x += 0.16 * guard - 0.32 * gait
  d.lerp(V(0.79, 0.55, 0.15), 0.72 * guard).normalize()
  wrist.y += 0.09 * run + 0.105 * readyLoad
  wrist.z += 0.085 * run
  const intercept = balance.guard.value * (1 - load)
  wrist.x += 0.072 * intercept
  wrist.z -= 0.12 * intercept
  d.lerp(V(0.52, 0.84, -0.07), intercept * 0.65).normalize()
  // Let the elbow fold while running. The wrist stays clear of the
  // chest and leads the racket back up before the next split step.
  const guardWeight = Math.max(chase, brace, r.advance * recover) * smooth(Math.abs(t), 0.09, 0.21)
  if (guardWeight && !serving && !rescue) {
    const guide = b.r.clone().add(V(0.34 - 0.09 * gait, -0.14 + 0.16 * brace, -0.04 - 0.12 * brace))
    wrist.lerp(guide, 0.88 * guardWeight)
    d.lerp(V(0.57, 0.81 - 0.38 * r.pace, -0.18 - 0.56 * r.pace), 0.9 * guardWeight).normalize()
  }
  if (serving) off.lerp(target, 1 - smooth(t, -0.13, -0.025))
  if (charging && game.receiver === i && game.phase === 'live') wrist.y += 0.06 * (1 - load)
  const normal = V(1, shot === 'smash' ? -0.28 : 0.16, -0.8 * (1 - extension) * load + 0.64 * follow * load)
  if (swing) normal.lerp(swing.normal, load * extension * (1 - follow))
  // Fold the forearm about the leading elbow, then let the grip go
  // first. A late command only gets the preparation there is time for.
  const cock = net?.kill ? load * form.kill * smooth(t, -0.17, -0.085) : 0
  const fold = cock * (1 - smooth(t, -0.088, -0.021))
  const lag = cock * (1 - smooth(t, -0.072, -0.016))
  if (fold) {
    const [, elbow, hand] = limb(b.r, wrist, elbowGuide(b, wrist, 1, pole))
    const fore = hand.sub(elbow)
    const hinge = V().crossVectors(fore, V(-1, 0, 0)).normalize()
    wrist.copy(elbow).add(fore.applyAxisAngle(hinge, 0.32 * fold))
    pole.lerp(elbow.sub(b.r), fold)
  }
  if (net?.kill) {
    // Reach with the grip first. Rotate through contact about the grip
    // with angular speed v/r, then brake within a short follow-through.
    const span = t < 0 ? 0.76 : 0.46
    const angle = span * Math.tanh(t * swing.speed / (SHAFT * span)) - (frontBack ? 0.33 : 0.22) * lag
    const axis = V().crossVectors(direction, swing.normal).normalize()
    const arc = direction.clone().applyAxisAngle(axis, angle)
    const weight = load * smooth(t, -0.159, -0.071) * (1 - smooth(t, 0.025, 0.16))
    d.lerp(arc, weight).normalize()
    normal.lerp(swing.normal.clone().applyAxisAngle(axis, angle), weight)
  }
  if (swing && !net) {
    // Rotate the shaft through the planned contact about the grip. Blend
    // out to the ordinary wind-up and follow-through away from impact.
    // Check the racket on drops and tired, low-speed swings to avoid
    // catching the shuttle during the follow-through.
    const soft = (shot === 'drop' || swing.speed < 7) && t > 0
    const release = soft ? smooth(t, 0.075, 0.175)
      : back ? smooth(Math.abs(t), 0.035, 0.107)
      : smooth(Math.abs(t), 0.008, high ? 0.075 : 0.11)
    const blend = load * (1 - release)
    const span = soft ? 0.14 : high ? 1.85 : back ? 1.47 : 1.15
    // Check the forward arc after impact while the shuttle clears the frame.
    const arcTime = high && t > 0 ? t / (1 + 12 * t) : t
    // Cut across the cork while retaining the planned normal velocity.
    const cut = swing.slice ? 0.52 + 0.26 * clamp(swing.slice) : 0
    const angle = span * Math.tanh(arcTime * swing.speed / (SHAFT * span * Math.cos(cut)))
    const across = V().crossVectors(direction, swing.normal).normalize()
    if (cut) across.applyAxisAngle(direction, cut)
    const arc = direction.clone().applyAxisAngle(across, angle)
    d.lerp(arc, blend).normalize()
    if ((!high && !back) || soft) wrist.lerp(target.clone().addScaledVector(direction, -SHAFT), blend)
  }
  if (carry && !rescue) {
    const exit = m.exit
    const drift = exit.time * (1 - exit.time / exit.duration)
    wrist.lerp(b.r.clone().add(exit.hand).addScaledVector(exit.handSpeed, drift), carry)
    off.lerp(b.l.clone().add(exit.off).addScaledVector(exit.offSpeed, drift), carry)
    d.lerp(exit.shaft.clone().addScaledVector(exit.shaftSpeed, drift), carry).normalize()
  }
  if (rescue) {
    const { dir, dive } = m.save
    // Brace with the free hand and keep reaching on a miss, even after
    // the score changes. Leave the contact pose to the string solver.
    const brace = b.l.clone().addScaledVector(dir, 0.28).addScaledVector(b.side, -0.22)
    brace.y = dive ? 0.065 : b.l.y - 0.25
    // Keep the palm down while the chest pushes up, then release it.
    const plant = dive ? smooth(m.save.age, 0.16, 0.29) * (1 - smooth(m.save.age, 0.56, 0.76)) : 0
    brace.addScaledVector(dir, -0.28 * plant)
    off.lerp(brace, Math.max(rescue, plant))
    if (plant) offPole = (offPole ?? b.side.clone().negate().addScaledVector(b.spine, -0.65)).addScaledVector(b.front, -0.5 * plant)
    const after = m.plan ? 0 : smooth(t, 0.055, 0.18)
    const reach = rescue * (!swing || game.phase !== 'live' ? 1 : after)
    wrist.lerp(b.r.clone().addScaledVector(dir, 0.58).addScaledVector(b.side, 0.07)
      .setY(Math.max(0.1, b.r.y - 0.18)), reach)
    d.lerp(dir, reach).normalize()
    pole.lerp(b.side, rescue)
  }
  b.footYaw = m.footYaw.map((angle, k) => relative(angle, b.pelvisYaw + (k ? -0.33 : 0.33), limits.toe))
  b.footPitch = m.pitch.map((angle, k) => anklePitch(b.legs[k], b.footYaw[k], angle))
  // Forearm supination opens the folded racket into the strike.
  const roll = back
    ? load * (0.57 * (1 - smooth(t, -0.084, 0)) - 0.48 * smooth(t, 0, 0.077))
    : high ? load * (0.68 * smooth(t, 0, 0.084) * (1 - reset) - 0.37 * arch)
    : net?.kill ? -side * 0.28 * lag
    : side * load * (form.brush * 0.49 + form.scoop * 0.62 + form.punch * 0.28)
      * (0.62 * smooth(t, 0.004, 0.083) - 0.42 * (1 - smooth(t, -0.097, -0.004)))
  // A short recoil against the face normal, followed by damped flex.
  // Start strictly after contact so the string test and launch stay exact.
  if (m.impact && t > 0 && t < 0.21 && !m.plan) {
    const envelope = m.impact * Math.exp(-17 * t) * (1 - smooth(t, 0.15, 0.21))
    const across = V().crossVectors(d, normal).normalize()
    d.applyAxisAngle(across, -0.103 * envelope * Math.sin(2 * Math.PI * 13 * t))
    wrist.addScaledVector(normal.clone().normalize(), -0.017 * envelope * Math.sin(2 * Math.PI * 8 * t))
  }
  const pose = rig(b, wrist, d, normal, off, pole, roll, { offPole })
  pose.gaze = r.gaze?.clone()
  pose.roll = roll
  // Elastic bow between the grip and throat. Both endpoints remain on
  // the solved racket axis, so the string bed and collision agree.
  const effort = clamp((swing?.speed ?? 0) / 28)
  const wind = smooth(t, -0.103, -0.035) * (1 - smooth(t, -0.035, 0))
  const ring = t > 0 ? Math.sin(88 * t) * Math.exp(-21 * t) : 0
  pose.flex = load * (high || back ? 1 : 0.45) * (0.014 * effort * wind - 0.012 * (m.impact ?? 0) * ring)
  if (frontBack || (side < 0 && form.block > 0.1)) {
    const press = smooth(t, -0.115, 0) * (1 - smooth(t, 0.04, 0.18))
    pose.thumb = load * (frontBack ? 1 : form.block) * (0.75 + 0.25 * press)
  }
  return pose
}
