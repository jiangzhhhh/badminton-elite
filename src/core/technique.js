import { strokeForm, updateForm } from './strokeForm.js'
import { rhythm, updateRhythm } from './rhythm.js'
import { balanceState, balanceStep, settle } from './balance.js'
import { chooseStroke } from './shotChoice.js'
import { startSave, tickSave } from './rescue.js'
import { wear } from './ability.js'
import { V, mirror, clamp, smooth, lerp } from './math.js'
import { ANKLE } from './movement.js'
import { G } from './flight.js'

// The same right-handed controller runs in each athlete's own court frame.
// Match owns travel, selection and contact. This controller owns timing,
// weight transfer and the two alternating shoe contacts.
export const localPoint = (i, p) => (i ? mirror(p) : p.clone())
const shoe = (p, j, x = -0.1, z = 0.28) => p.clone().add(V(j * x, ANKLE, j * z))
export function readyMotion(i, a, serving) {
  const p = localPoint(i, a.p)
  return {
    phase: serving ? 'serve' : 'ready',
    step: 'stance',
    style: serving ? 'serve' : 'flat',
    balance: balanceState(),
    rhythm: rhythm(),
    form: strokeForm(),
    feet: [shoe(p, -1), shoe(p, 1)],
    next: 1,
    swing: null,
    landing: 1,
    footYaw: [0.3, -0.3],
    weight: 0,
    pitch: [0, 0],
    stride: 0,
    torsion: 0,
    spineSpeed: 0,
    hop: 0,
    plan: null,
    age: -1,
    load: serving ? 1 : 0,
    dip: 0,
    height: 0,
    hip: 0,
    turn: 0,
    reach: 0,
    split: 0,
    drive: V(),
    loadAxis: V(),
    brake: 0,
    prepareSplit: 0,
    gait: 0,
    push: 0,
    exchange: 0,
  }
}

export function planReception(a, i, goal, meet, choice, pace = 0) {
  const delta = localPoint(i, goal.clone().sub(a.p))
  const point = localPoint(i, meet)
  const stroke = choice ?? chooseStroke(-point.x, point.y, point.z, delta.z, 0)
  const cross = delta.x < -0.85 || Math.abs(delta.z) > 1.35
  a.motion.strike = null
  a.motion.plan = {
    style: stroke.style,
    highNet: stroke.highNet,
    wrap: stroke.wrap,
    pace,
    backhand: stroke.backhand,
    cross,
    net: delta.x > 0.7 && stroke.style === 'net',
    // A late interception gets a compact preparation, never extra time.
    pressure: stroke.pressure ?? 0,
    travel: delta,
    goal: localPoint(i, goal),
    point,
  }
}

export function strikeMotion(a, i, p, type) {
  const m = a.motion
  m.style = type === 'serve' ? 'serve' : m.plan?.style === 'net' ? 'net' : p.y < 1.14 ? 'low' : (m.plan?.style ?? 'flat')
  m.backhand = type === 'serve' ? false : m.plan?.backhand
  m.exit = null
  m.phase = 'contact'
  m.age = 0
  m.point = localPoint(i, p)
  m.load = 1
  m.shot = type
  m.plan = null
}

// Do not rotate into an unrequested swing. Wait in the loaded stance
// until a shot is queued. A late return can skip the optional wind-up.
function advanceStroke(g, i, m, dt) {
  const incoming = g.phase === 'live' && g.receiver === i && m.plan
  const striking = m.phase === 'contact' || m.phase === 'follow' || m.phase === 'recover'
  if (striking) {
    m.age += dt
    const compact = m.rhythm.rush
    const end = 0.48 - 0.115 * compact
    const release = m.style === 'net' ? 0.27 : 0.24 - 0.065 * compact
    if (m.age < release || (!incoming && m.age < end)) {
      m.phase = m.age < 0.033 ? 'contact' : m.age < 0.205 ? 'follow' : 'recover'
      m.load = 1 - smooth(m.age, 0.19 - 0.048 * compact, end)
      return
    }
  }
  if (!incoming) {
    m.phase = 'ready'
    m.load = 0
    m.age = -1
    return
  }
  const plan = m.plan
  if (plan.miss) {
    m.phase = 'miss'
    m.age = g.time - plan.miss.time
    m.point = plan.miss.point
    m.load = 1 - smooth(m.age, 0.095, 0.31)
    return
  }
  if (m.exit) {
    m.exit.time += dt
    if (m.exit.time >= m.exit.duration) m.exit = null
  }
  m.style = plan.style
  m.backhand = plan.backhand
  const remaining = g.beat - g.time
  const armed = i || !!g.buffer || !!m.save
  const time = g.contactAt - g.time
  // Track the actual cork if the planned interception is out of reach.
  m.point = armed && time <= 0 ? localPoint(i, g.ball.p) : plan.point
  m.age = armed ? -Math.max(0, time) : Math.min(-0.22, -remaining)
  const high = m.style === 'overhead' || m.style === 'backhandOverhead'
  const early = high ? 0.92 : 0.48
  const load = smooth(m.age, -early, high ? -0.42 : -0.19)
  m.load = Math.min(load, m.load + dt * (7 + 3 * m.rhythm.rush) * (1 - 0.28 * wear(g.players[i])))
  if (!armed && remaining < -0.12) {
    m.load = 1 - smooth(-remaining, 0.12, 0.32)
    m.phase = 'miss'
    return
  }
  if (!m.load) m.phase = 'track'
  else if (!high) m.phase = m.age < -0.13 ? 'prepare' : 'reach'
  else if (m.age < -0.58) m.phase = 'sideOn'
  else if (m.age < -0.28) m.phase = 'racketUp'
  else if (m.age < -0.17) m.phase = 'drive'
  else if (m.age < -0.085) m.phase = 'elbowLead'
  else m.phase = 'accelerate'
}

// One shoe stays planted in court coordinates until the other touches down.
// Predict the centre of the next support interval from the player's velocity.
function stepFeet(m, p, v, dt) {
  const speed = v.length(),
    run = clamp(speed / 3.7)
  m.pitch.fill(0)
  m.stride *= Math.exp(-22 * dt)
  const cross = m.step === 'crossover'
  const approach = m.step === 'approach'
  const returning = m.step === 'recover' || m.step === 'pushBack'
  const opening = m.step === 'launch'
  const front = m.step === 'lunge'
  const lateral = Math.abs(v.z) > Math.abs(v.x)
  const leadLeg = v.z > 0 ? 1 : 0
  if (m.takeoff) {
    const jump = m.takeoff,
      u = jump.time / jump.duration
    for (let k = 0; k < 2; k++) {
      const j = 2 * k - 1
      if (jump.parallel) {
        // Lateral interception: land wide without exchanging the legs.
        const lift = Math.sin(Math.PI * u)
        m.feet[k].copy(jump.launch[k]).lerp(V(j * 0.085, ANKLE, j * 0.39), smooth(u)).add(p)
        m.feet[k].x -= 0.17 * lift
        m.feet[k].y += m.height + lift * (k ? 0.09 : 0.15)
        m.footYaw[k] = lerp(jump.yaw[k], -j * 0.33, smooth(u))
        m.pitch[k] = -0.54 * lift
        continue
      }
      const exchange = smooth(u, k ? 0.245 : 0.075, k ? 0.71 : 0.62)
      const foot = m.feet[k]
      // Draw both heels behind the hips before the racket leg kicks through.
      const tuck = smooth(u, 0, 0.39) * (1 - smooth(u, 0.4, k ? 0.72 : 0.87))
      const scale = clamp(jump.duration / 0.44)
      // Fold the racket leg later, then bring it forward to catch the body.
      foot
        .copy(jump.launch[k])
        .lerp(V(j * 0.34, ANKLE, j * 0.218), exchange)
        .add(p)
      foot.y = lerp(jump.launch[k].y, ANKLE, smooth(u, 0, 0.28)) + m.height + tuck * scale * (k ? 0.29 : 0.215)
      // Fold the trailing heel first. Separate the knees vertically while
      // passing, then drive the racket knee forward before touchdown.
      const pass = Math.sin(Math.PI * smooth(u, 0.14, 0.65))
      foot.y += scale * pass * (k ? 0.114 : -0.044)
      foot.x -= tuck * scale * (k ? 0.29 : 0.25)
      if (k) {
        foot.x += 0.145 * Math.sin(Math.PI * smooth(u, 0.49, 1))
        foot.y += 0.096 * smooth(u, 0.65, 1)
      }
      m.pitch[k] = -0.84 * tuck + (k ? 0.2 : -0.14) * smooth(u, 0.62, 1)
      // Scissor around the airborne hip. Retract the free heel and open
      // the racket knee toward the first recovery stride on a jump smash.
      const kick = smooth(jump.duration, 0.28, 0.45) * Math.sin(Math.PI * u) ** 2
      foot.x += (k ? 0.13 : -0.071) * kick
      foot.y += (k ? 0.061 : 0.094) * kick
      m.pitch[k] -= 0.19 * kick
      foot.z += j * tuck * 0.09
      foot.z += m.form.around * kick * (k ? 0.18 : 0.06)
      foot.x += m.form.around * kick * (k ? 0.09 : -0.05)
      m.footYaw[k] = lerp(jump.yaw[k], k ? -0.12 : 0.66, exchange)
    }
    return
  }
  if (m.hop > 0) {
    for (let k = 0; k < 2; k++) {
      const j = k * 2 - 1
      // Land a little wider, loading the foot opposite the first push.
      const landing = shoe(p, j, -0.075, 0.355 + 0.074 * m.form.block)
      m.pitch[k] = -0.28 * Math.sin(Math.PI * m.hop)
      m.feet[k].copy(m.splitStart[k]).lerp(landing, smooth(m.hop))
      m.feet[k].y += m.height
    }
    return
  }
  const side = (m.plan?.travel.z ?? v.z) < 0 ? -1 : 1
  const desired = (index, lead) => {
    const j = index * 2 - 1
    const stance = lerp(-0.1, -0.34, m.turn) + m.exchange * 0.6
    let x = lerp(stance, 0.49, m.reach),
      z = lerp(0.285 + 0.13 * m.form.block, 0.18 + 0.1 * m.form.block, m.reach)
    if (lateral && !cross && !front && !approach) {
      // Chassé: open with the outside shoe, close with the trailing shoe.
      z = lerp(z, index === leadLeg ? 0.31 : 0.185, run)
      x = lerp(x, -0.075, run)
    }
    if (cross) {
      // The trailing foot passes in front on a lateral run. Separate
      // the shoes in depth so the ankles never have to pass through one another.
      const across = smooth(Math.abs(v.z) / speed, 0.52, 0.87)
      x = lerp(-0.055, -0.19 * side, across)
      z = lerp(0.16, -0.055, across)
    }
    if (approach || (opening && !lateral)) {
      x = -0.045
      z = 0.16
    }
    if (returning && !lateral) {
      // Bring the extended racket foot under the body. Let the other
      // leg lead the retreat and open out again as speed falls.
      x = lerp(-0.09, 0.055, run)
      z = lerp(0.30, 0.17, run)
    }
    if (m.step === 'malay') {
      x = 0.07
      z = 0.34
    }
    if (m.style === 'backhandOverhead' && !returning) {
      // Cross the racket foot toward the rear corner, then push off it.
      const pivot = 2.7 * m.load
      x = lerp(x, -0.055, m.load) + 0.3 * Math.sin(Math.PI * m.load)
      z = lerp(z, 0.39, m.load) * Math.cos(pivot)
    }
    const q = shoe(p, j, x, z)
    if (lead) {
      const placement = v.clone().multiplyScalar(lead)
      if (m.plan) {
        const remaining = m.plan.goal.clone().sub(p)
        if (placement.dot(remaining) > 0) {
          // Uniform speed prediction undershoots on the first accelerating step.
          const gap = remaining.length()
          const travel = Math.min(gap, speed * lead + 12.5 * lead * lead, 4.8 * lead)
          placement.lerp(remaining.setLength(travel), 1 - smooth(speed, 1.2, 4.6))
          placement.clampLength(0, gap)
        }
      }
      q.add(placement)
    }
    // Catch a reversal with the outside foot. Limit the extra reach to
    // 16 cm and leave the support point alone through the entire step.
    const catchStep = m.balance.catch
    if (!front && !cross && catchStep.lengthSq() > 0 && q.clone().sub(p).dot(catchStep) > 0)
      q.addScaledVector(catchStep, 0.34)
    if (front) q.z += j * m.reach * side * 0.09
    if (lead && speed > 0.45) {
      const reach = q.clone().sub(p)
      const radius = cross || approach ? 0.68 : 0.58
      if (reach.length() > radius) q.copy(p).add(reach.setLength(radius)).setY(ANKLE)
    }
    return q
  }
  // Brake on the non-racket leg, then place the racket foot beyond the
  // pelvis. Leave the rear shoe planted while the body travels over it.
  if (
    m.plan?.net &&
    m.age >= -0.226 &&
    m.age < 0 &&
    m.style === 'net' &&
    !m.plan.planted &&
    p.distanceTo(m.plan.goal) < 1.12 &&
    (m.feet[0].distanceTo(m.plan.goal) < (m.plan.backhand ? 0.92 : 0.75) ||
      (m.age > -0.13 && !m.plan.backhand && m.feet[0].distanceTo(p.clone().addScaledVector(v, -m.age)) < 0.69)) &&
    !m.plant
  ) {
    m.plan.planted = true
    const line = m.plan.backhand ? m.plan.point.clone().sub(p) : m.plan.travel
    const angle = clamp(Math.atan2(line.z, line.x), -0.92, 0.92)
    // Turn the racket shoe down the approach line and keep it clear of the net.
    const reach = 0.56 + 0.12 * m.form.late - 0.17 * m.form.kill
    const to = shoe(m.plan.goal, 1, reach * Math.cos(angle), 0.145 + 0.49 * Math.sin(angle))
    // A late plant can only reach as far as the hips will travel
    // before the heel lands. Never pull the support shoe along with it.
    if (m.plan.backhand) to.z -= 0.29
    const rear = m.feet[0]
    const landing = p.clone().addScaledVector(v, Math.max(0, -m.age - 0.035))
    const stride = to.clone().sub(rear).setY(0).clampLength(0, m.plan.backhand ? 1.22 : 1.28)
    to.copy(rear).add(stride).setY(ANKLE)
    if (p.distanceTo(m.plan.goal) > 0.7)
      to.sub(landing).clampLength(0, 0.61).add(landing).setY(ANKLE)
    to.x = Math.min(-0.23, to.x)
    // Finish the braking foot's descent before lifting the racket foot.
    const settle = clamp((m.feet[0].y - ANKLE) / 4, 0, 0.045)
    m.plant = {
      settle,
      from: m.feet[1].clone(),
      to,
      toe: -angle - 0.06,
      duration: clamp(-m.age - settle - 0.025, 0.082, 0.192),
      elapsed: -settle,
      yaw: m.footYaw[1],
      rear: m.feet[0].clone(),
    }
    m.swing = null
  }
  // Keep the front shoe loaded through braking. Lift it only once
  // momentum is carrying the hips back toward the rear support.
  const unloading = m.plant && m.age > 0.09 &&
    p.clone().sub(m.plant.rear).setY(0).dot(v) < -0.4 &&
    p.clone().addScaledVector(v, 0.12).distanceTo(m.plant.rear) < 0.32
  if (m.plant && (unloading || m.age > 0.26)) {
    m.plant = null
    m.next = 1
  }
  if (m.plant) {
    if (front || m.step === 'pushBack' || (m.plan?.net && m.age < 0)) {
      m.plant.elapsed += dt
      const u = clamp(m.plant.elapsed / m.plant.duration)
      m.feet[0].copy(m.plant.rear)
      m.feet[0].y = m.plant.elapsed < 0
        ? lerp(m.plant.rear.y, ANKLE, smooth(m.plant.elapsed, -m.plant.settle, 0)) : ANKLE
      m.feet[1].copy(m.plant.from).lerp(m.plant.to, smooth(u))
      // Swing the heel through, roll onto the sole, then drive back.
      m.footYaw[1] = lerp(m.plant.yaw, m.plant.toe, smooth(u))
      const heel = smooth(u, 0.48, 0.91) * (1 - smooth(m.plant.elapsed - m.plant.duration, -0.015, 0.054))
      const roll = smooth(m.plant.elapsed - m.plant.duration, 0, 0.086)
      m.pitch[0] = -0.32 * roll * smooth(p.distanceTo(m.feet[0]), 0.24, 0.61)
      m.pitch[1] = heel * 0.41 - 0.17 * m.push * roll
      m.feet[1].y += 0.118 * Math.sin(u * Math.PI) + 0.019 * heel
      const rearLimit = u === 1 ? 0.82 : 0.748
      if (m.feet[0].distanceTo(p) < rearLimit && m.feet[1].distanceTo(p) < 0.84) return
    }
    m.plant = null
    m.next = 0
  }
  if (m.landing < 0.068 && !m.parallelLanding) {
    // The left leg absorbs the landing first, the right catches the body.
    const catchUp = 1 - smooth(m.landing, 0, 0.062)
    m.feet[1].y = ANKLE + 0.096 * catchUp
    m.pitch[1] = 0.20 * catchUp
    m.pitch[0] = -0.14 * catchUp
    return
  }
  if (!m.swing) {
    if (m.style === 'backhandOverhead' && speed < 0.9 && m.age > -0.21 && m.age < 0.11) return
    const error = m.feet.map((foot, k) => foot.distanceTo(desired(k, 0)))
    if (Math.max(...error) < 0.084 && speed < 0.36) return
    let k = m.next
    if (!m.moving && lateral && speed > 0.35) k = leadLeg
    if (front && error[1] > 0.24 && error[0] < 0.4) k = 1
    else if (error[1 - k] > error[k] + 0.19 || (error[k] < 0.05 && speed < 0.3)) k = 1 - k
    if (m.moving && speed > 1.65 && !front) k = m.next
    if (speed > 0.35) {
      // Release the trailing shoe first if it would be out of reach when
      // the next foot lands. This matters most on the push back from a lunge.
      const next = p.clone().addScaledVector(v, 0.145)
      const strain = m.feet.map((foot) => foot.distanceTo(next))
      if (Math.max(...strain) > 0.57 && Math.abs(strain[1] - strain[0]) > 0.08)
        k = Number(strain[1] > strain[0])
    }
    if (m.step === 'pushBack' && m.feet[1].x - p.x > 0.32) k = 1
    // Long running strides cover ground. Save the quick short step
    // for the check before the lunge and for the final adjustment.
    const tempo = m.rhythm.cadence + 0.10 * m.rhythm.advance + 0.13 * m.rhythm.cut + 0.09 * m.rhythm.pace
    const duration = (m.step === 'malay' ? 0.115 : approach || cross ? 0.148
      : returning ? 0.162 : clamp(0.17 - speed * 0.015, 0.105, 0.156)) / tempo
    const end = desired(k, duration * 1.32)
    if (m.plan?.net && k === 0 && m.age > -0.43 && m.age < -0.16 && p.distanceTo(m.plan.goal) > 1.3) {
      // Place the braking foot a half stride behind the anticipated hips.
      const behind = m.plan.goal.clone().addScaledVector(m.plan.travel.clone().normalize(), -0.48)
      end.lerp(behind.setY(ANKLE), 0.68).sub(p).clampLength(0, 0.66).add(p).setY(ANKLE)
    }
    const yaw = !returning && m.style === 'backhandOverhead' && m.load > 0.2
      ? (k ? 1.78 : 1.24) * m.load
      : front && k === 1 ? -0.15 : clamp(m.hip * 0.69 + (k ? -0.31 : 0.31) - v.z * 0.075, -1.34, 1.34)
    // Pick a passing side once so the foot cannot flip sides halfway
    // through the stride. Curve the ankle around the planted shoe.
    const path = end.clone().sub(m.feet[k]).setY(0)
    const normal = V(-path.z, 0, path.x).normalize()
    const offset = m.feet[k].clone().sub(m.feet[1 - k]).dot(normal)
    const crossing = lateral && (cross || (opening && m.plan.cross))
    if (crossing ? normal.x * (k === leadLeg ? -1 : 1) < 0 : offset < 0) normal.negate()
    m.swing = {
      normal, crossing,
      k,
      yaw,
      fromYaw: m.footYaw[k],
      lift:
        (cross ? 0.19 : approach || opening ? 0.155 : front ? 0.105 : 0.07 + 0.04 * run) *
        clamp(end.distanceTo(m.feet[k]) / 0.36, 0.26, 1),
      start: m.feet[k].clone(),
      end,
      duration,
      elapsed: 0,
    }
  }
  const s = m.swing
  const support = m.feet[1 - s.k]
  const trailing = p.clone().sub(support)
  // Shorten the swing when a reversal puts the support leg under tension.
  const urgency = trailing.dot(v) > 0 ? smooth(trailing.length(), 0.405, 0.61) : 0
  s.elapsed += dt * (1 + urgency * 1.15)
  const u = clamp(s.elapsed / s.duration)
  const foot = m.feet[s.k]
  // Correct only the swinging shoe, then lock its world-space landing.
  if (u < 0.76 && speed > 1.2) {
    const goal = desired(s.k, s.duration * (1 - u) + 0.043)
    s.end.add(goal.sub(s.end).clampLength(0, dt * 3.7))
  }
  foot.copy(s.start).lerp(s.end, smooth(u))
  const clearance = foot.clone().sub(support).setY(0)
  const gap = clearance.length()
  if (gap < 0.36 && (s.crossing || returning || cross)) {
    const landing = smooth(u, 0.8, 1) * smooth(gap, 0.16, 0.22)
    const arc = (1 - smooth(gap, 0.135, 0.36)) * smooth(u, 0, 0.16) * (1 - landing)
    foot.addScaledVector(s.normal, arc * clamp(0.207 - clearance.dot(s.normal), 0, 0.27))
  }
  // Draw the heel up early on acceleration and reach with the toe on
  // braking. Both offsets vanish before the shoe becomes a support.
  const cycle = Math.sin(Math.PI * u)
  const sprint = run * (approach || returning || cross ? 1 : 0.4)
  const drive = sprint * (1 - m.rhythm.cut)
  foot.y += cycle ** 1.5 * (s.lift + drive * (0.055 + 0.059 * Math.cos(Math.PI * u)))
  foot.addScaledVector(m.drive, -0.083 * cycle ** 2 * drive)
  m.footYaw[s.k] = lerp(s.fromYaw, s.yaw, smooth(u))
  m.stride = Math.sin(Math.PI * u) * run
  m.pitch[s.k] = -(0.48 + 0.29 * drive) * m.stride * (1 - smooth(u, 0.37, 0.88))
    + 0.21 * m.rhythm.cut * cycle * smooth(u, 0.4, 0.8)
  m.weight = lerp(m.weight, (s.k ? -0.065 : 0.065) * Math.sin(Math.PI * u), clamp(dt * 25))
  if (u >= 1) {
    m.next = 1 - s.k
    m.swing = null
  }
}

export function updateMotion(g, i, dt) {
  const a = g.players[i],
    m = a.motion,
    p = localPoint(i, a.p),
    v = g.phase === 'live' || g.phase === 'serve' ? localPoint(i, a.vel) : V()
  updateRhythm(g, i, dt, p, v)
  if (g.phase !== 'serve') advanceStroke(g, i, m, dt)
  updateForm(g, i, dt, p)
  const t = m.age,
    high = m.style === 'overhead',
    back = m.style === 'backhandOverhead',
    incoming = g.phase === 'live' && g.receiver === i && m.plan
  const left = g.beat - g.time
  const overhead = high ? m.load : 0
  m.turn = overhead * (1 - smooth(t, -0.235, 0.045))
  const retreat = incoming && m.plan.travel.x < -0.85 ? smooth(-v.x, 0.5, 3.2) : 0
  m.retreat = lerp(m.retreat ?? 0, retreat, clamp(15 * dt))
  m.hip = overhead * (-0.86 + 1.28 * smooth(t, -0.3, -0.052)) - 0.92 * m.retreat * (1 - overhead)
  // Damped trunk response to the hip drive. Acceleration of the pelvis
  // stretches the chain, then the rib cage catches and overtakes it.
  const drive = back ? m.load * smooth(t, -0.31, -0.09) : smooth(t, -0.3, -0.052) * overhead
  if (back) {
    m.hip = 2.04 * m.load - 0.91 * drive
    m.hip *= 1 - smooth(t, 0.04, 0.365)
  }
  // A late racket-foot plant weakens the impulse transmitted to the chest.
  const support = back ? 1 - 0.3 * smooth(m.feet[1].y - ANKLE, 0.01, 0.1) : 1
  const accel = 37 * 37 * (drive * support - m.torsion) - 2 * 0.85 * 37 * m.spineSpeed
  m.spineSpeed += accel * dt
  m.torsion += m.spineSpeed * dt
  m.exchange = overhead * smooth(t, -0.12, 0.125)
  m.split = incoming && !m.save ? Math.sin(Math.PI * clamp((g.time - 0.097) / 0.134)) : 0
  const net = incoming && m.plan.net
  const check = net ? Math.sin(Math.PI * clamp((0.47 - left) / 0.19)) : 0
  m.check = check
  const lunge = m.style === 'low' || m.style === 'net' ? m.load * smooth(t, -0.32, -0.03) * (1 - 0.76 * m.form.kill) : 0
  m.reach = lerp(m.reach, lunge, clamp(24 * dt))
  m.landing += dt
  m.hop = 0
  m.height = 0
  const smash = (i ? m.plan?.command : g.buffer)?.type === 'smash'
  const jumpLead = (smash || m.strike?.slice ? 0.23 : 0.167) * (1 - 0.23 * wear(a)) * (1 - 0.26 * m.rhythm.rush)
  const eligible = incoming && !m.save && high && m.point.y > 2.05 && (i || g.buffer)
  // Limit a rushed take-off to the remaining preparation and avoid jumping
  // across a distant interception. Set the lateral impulse just once.
  if (
    eligible &&
    !m.takeoff &&
    t >= -jumpLead &&
    t < -0.094 &&
    p.distanceTo(m.plan.goal) < 0.28 &&
    v.length() < 1.65
  ) {
    const duration = -2 * t
    const velocity = g.goal
      .clone()
      .sub(a.p)
      .multiplyScalar(1 / -t)
      .clampLength(0, 1.06)
    const travel = m.plan.travel
    m.takeoff = {
      parallel: smash && m.point.x > -4.4 && Math.abs(travel.z) > Math.max(1.1, 1.4 * Math.abs(travel.x)),
      time: 0,
      duration,
      velocity,
      launch: m.feet.map((foot) => foot.clone().sub(p)),
      yaw: [...m.footYaw],
    }
    m.swing = null
  }
  if (m.takeoff) {
    const j = m.takeoff
    j.time = Math.min(j.duration, j.time + dt)
    m.height = 0.5 * G * j.time * (j.duration - j.time)
    if (j.time >= j.duration) {
      m.parallelLanding = j.parallel
      m.touchdown = clamp(j.duration / 0.45)
      m.takeoff = null
      m.landing = 0
      m.next = 0
      m.feet[0].y = ANKLE
    }
  } else if (incoming && !m.save && g.time < 0.104 && (m.splitStart ||
    (g.time <= dt + 1e-6 && left > 0.32 && m.landing > 0.15 && v.length() < 1.75))) {
    if (!m.splitStart) {
      m.splitStart = m.feet.map((foot) => foot.clone())
      m.swing = null
    }
    m.hop = g.time / 0.104
    m.height = 0.5 * G * g.time * (0.104 - g.time)
  } else if (m.splitStart) {
    m.splitStart = null
    for (const foot of m.feet) foot.y = ANKLE
    m.next = Math.abs(v.z) > Math.abs(v.x) ? Number(v.z > 0) : Number(v.x < 0)
  }
  // Let the legs unload after a scored kill even though world motion stops.
  const settling = m.strike?.kill && (g.phase === 'point' || g.phase === 'over')
  const legSpeed = settling ? a.vel.length() * (1 - smooth(g.elapsed, 0, 0.115)) : v.length()
  const compression =
    overhead * (0.04 + 0.1 * smooth(t, -0.46, -0.35)) * (1 - smooth(t, -jumpLead - 0.115, -jumpLead))
  m.dip =
    (back ? 0.103 * m.load * (1 - smooth(t, -0.31, -0.076)) : 0) +
    0.12 * m.split +
    0.074 * check +
    0.048 * m.stride +
    compression +
    0.028 * smooth(legSpeed, 0.4, 3.3)
  const speed = v.length()
  const returning = g.phase === 'live' && !incoming && !m.save && m.style !== 'serve'
  // Finish the same loaded step when a winner lands during the push-off.
  const pushBack = (returning || (!incoming && m.strike?.kill)) && m.style === 'net' && t >= 0.075 && t < 0.27
  const opening = incoming && g.time > 0.104 && g.time < 0.232 && m.plan.travel.length() > 0.65
  const approaching = incoming && m.plan.net && left > 0.22
  // Blend the lean and arm counter-swing separately from foot contacts.
  // Keep the stroke solver in full control through impact and takeoff.
  const free = !m.save && !m.takeoff && m.landing > 0.1
  const travel = free ? smooth(speed, 0.4, 3.5) : 0
  m.drive.lerp(v.clone().normalize().multiplyScalar(travel), 1 - Math.exp(-16 * dt))
  const pressure = incoming ? m.rhythm.rush : 0
  m.pressure = lerp(m.pressure ?? 0, pressure, 1 - Math.exp(-15 * dt))
  const freeTurn = smooth(Math.abs(t), 0.105, 0.34) * (1 - m.load)
  if (m.style === 'net' && m.backhand) m.hip += 0.58 * m.load * smooth(t, -0.36, -0.085)
  // A small hip drive leads the racket shoulder on either side.
  if (m.style === 'net') m.hip += (m.backhand ? -1 : 1) * m.load * m.form.kill *
    (-0.14 + 0.22 * smooth(t, -0.19, -0.045))
  m.hip += freeTurn * (0.85 * m.gait - 0.76 * m.drive.z)
  // Retain the angular velocity of the pelvis when switching from
  // running to hitting. Release to the authored drive before contact.
  settle(m.balance.yaw, m.hip, 31, dt)
  m.hip = lerp(m.hip, m.balance.yaw.value, smooth(Math.abs(t), 0.075, 0.27))
  m.push = pushBack ? Math.sin(Math.PI * (t - 0.075) / 0.195) : 0
  // Read the opponent's wind-up before the shuttle departs. Do not
  // anticipate its direction until the receiver has landed.
  const preload = returning && !m.takeoff && m.landing > 0.18 ?
    1 - smooth(g.contactAt - g.time, 0.038, 0.235) : 0
  m.prepareSplit = lerp(m.prepareSplit, preload, 1 - Math.exp(-36 * dt))
  // On a short exchange start raising the racket while recovering.
  const quick = returning ? (1 - smooth(left, 0.18, 0.49)) * smooth(t, 0.08, 0.22) : 0
  settle(m.balance.guard, Math.max(preload, quick, incoming ? (1 - m.load) * pressure : 0), 30, dt)
  const lag = v.clone().sub(localPoint(i, a.momentum))
  const brake = -lag.dot(m.drive)
  m.brake = lerp(m.brake, free ? smooth(brake, 0.24, 1.55) : 0, 1 - Math.exp(-22 * dt))
  m.loadAxis.lerp(free ? lag.clampLength(0, 2.2) : V(), 1 - Math.exp(-20 * dt))
  // Sink on deceleration, then extend the support leg on exit.
  balanceStep(m, p, v, dt)
  m.dip += 0.092 * m.prepareSplit + m.balance.knee.value + 0.035 * m.brake - 0.048 * m.push
    + 0.036 * (free ? smooth(legSpeed, 0.4, 3.5) : 0) * (1 - m.stride)
  const open = smooth(Math.abs(t), 0.09, 0.23)
  m.dip += open * (0.063 * m.rhythm.cut + 0.071 * m.rhythm.pace + 0.042 * m.rhythm.advance)
  if (m.takeoff) m.step = m.takeoff.parallel ? 'sideJump' : 'scissor'
  else if (m.hop) m.step = 'split'
  else if (m.landing < 0.11) m.step = 'land'
  else if (pushBack) m.step = 'pushBack'
  else if (returning && (t < 0 || t > 0.075) && speed > 0.28) m.step = 'recover'
  else if (m.plant || m.reach > 0.36) m.step = 'lunge'
  else if (check > 0.04) m.step = 'malay'
  else if (m.split > 0.1 && v.length() < 1.15) m.step = 'split'
  else if (opening) m.step = 'launch'
  else if (incoming && m.plan.cross && speed > 1.45 && (!approaching || Math.abs(v.z) > Math.abs(v.x))) {
    m.step = 'crossover'
  } else if (approaching && speed > 0.45) m.step = 'approach'
  else m.step = v.length() > 0.28 ? 'shuffle' : 'stance'
  if (!m.swing) m.weight *= Math.exp(-22 * dt)
  stepFeet(m, p, v, dt)
  // Absorb the landing through knee flexion, then extend on push-off.
  const impact = m.plant ? m.plant.elapsed - m.plant.duration : -1
  const sink = smooth(impact, -0.1, 0.07) * (1 - smooth(m.age, 0.10, 0.24))
  m.cushion = lerp(m.cushion ?? 0, sink, 1 - Math.exp(-32 * dt))
  const form = m.form
  const brace = smooth(t, -0.32, -0.085) * (1 - smooth(t, 0.055, 0.28)) * m.load
  m.dip += (0.135 + 0.045 * form.late) * m.cushion * (1 - 0.8 * form.kill)
    + brace * (0.105 * form.scoop + 0.097 * form.block)
    + 0.038 * (m.touchdown ?? 0) * smooth(m.landing, 0, 0.065) * (1 - smooth(m.landing, 0.09, 0.23))
  const stride = clamp((m.feet[1].x - m.feet[0].x) * m.drive.x +
    (m.feet[1].z - m.feet[0].z) * m.drive.z, -0.55, 0.55)
  m.gait = lerp(m.gait, stride, 1 - Math.exp(-24 * dt))
  if (incoming && g.flight.over && m.phase !== 'recover') startSave(a, p, v, g.contactAt - g.time)
  tickSave(m, dt)
  m.moving = v.length() > 0.35
}
