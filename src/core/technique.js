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
    feet: [shoe(p, -1), shoe(p, 1)],
    next: 1,
    swing: null,
    landing: 1,
    footYaw: [0.3, -0.3],
    weight: 0,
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
    exchange: 0,
  }
}

export function planReception(a, i, goal, meet) {
  const delta = localPoint(i, goal.clone().sub(a.p))
  const net = Math.abs(meet.x) < 1.6
  const style = net ? 'net' : meet.y >= 1.88 ? 'overhead' : meet.y < 1.28 ? 'low' : 'flat'
  const cross = delta.x < -0.85 || Math.abs(delta.z) > 1.35
  a.motion.plan = {
    style,
    cross,
    net: delta.x > 0.7 && net,
    travel: delta,
    goal: localPoint(i, goal),
    point: localPoint(i, meet),
  }
}

export function strikeMotion(a, i, p, type) {
  const m = a.motion
  m.style = type === 'serve' ? 'serve' : p.y < 1.14 ? 'low' : (m.plan?.style ?? 'flat')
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
    if (m.age < 0.24 || (!incoming && m.age < 0.48)) {
      m.phase = m.age < 0.033 ? 'contact' : m.age < 0.205 ? 'follow' : 'recover'
      m.load = 1 - smooth(m.age, 0.19, 0.48)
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
  m.style = plan.style
  m.point = plan.point
  const remaining = g.beat - g.time
  const armed = i || !!g.buffer
  const time = g.contactAt - g.time
  m.age = armed ? -Math.max(0, time) : Math.min(-0.22, -remaining)
  const high = m.style === 'overhead'
  const early = high ? 0.92 : 0.48
  const load = smooth(m.age, -early, high ? -0.42 : -0.19)
  m.load = Math.min(load, m.load + dt * 7)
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
  const cross = m.step === 'crossover'
  const front = m.step === 'lunge'
  const lateral = Math.abs(v.z) > Math.abs(v.x)
  const leadLeg = v.z > 0 ? 1 : 0
  if (m.takeoff) {
    const jump = m.takeoff,
      u = jump.time / jump.duration
    for (let k = 0; k < 2; k++) {
      const j = 2 * k - 1
      const exchange = smooth(u, k ? 0.19 : 0.08, k ? 0.93 : 0.78)
      const foot = m.feet[k]
      const tuck = Math.sin(Math.PI * u) ** 2
      // Fold the racket leg later, then bring it forward to catch the body.
      foot
        .copy(jump.launch[k])
        .lerp(V(j * 0.305, ANKLE, j * 0.218), exchange)
        .add(p)
      foot.y = ANKLE + m.height + tuck * (k ? 0.16 : 0.095)
      foot.x -= tuck * (k ? 0.24 : 0.11)
      foot.z += j * tuck * 0.09
      m.footYaw[k] = lerp(jump.yaw[k], k ? -0.12 : 0.66, exchange)
    }
    return
  }
  if (m.hop > 0) {
    for (let k = 0; k < 2; k++) {
      const j = k * 2 - 1
      m.feet[k].copy(m.splitStart[k]).lerp(shoe(p, j, -0.075, 0.355), smooth(m.hop, 0, 1))
      m.feet[k].y = ANKLE + m.height
    }
    return
  }
  const side = m.plan?.travel.z < 0 ? -1 : 1
  const desired = (index, lead) => {
    const j = index * 2 - 1
    const stance = lerp(-0.1, -0.34, m.turn) + m.exchange * 0.6
    let x = lerp(stance, 0.49, m.reach),
      z = lerp(0.285, 0.18, m.reach)
    if (lateral && !cross && !front) {
      // Chassé: open with the outside shoe, close with the trailing shoe.
      z = lerp(z, index === leadLeg ? 0.31 : 0.185, run)
      x = lerp(x, -0.075, run)
    }
    if (cross) {
      x = lerp(x, -0.14, run)
      z = lerp(z, 0.1, run)
      if (Math.abs(v.z) > Math.abs(v.x)) x = -0.16 * side
    }
    if (m.step === 'malay') {
      x = 0.07
      z = 0.34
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
    if (front) q.z += j * m.reach * side * 0.09
    if (lead && speed > 0.45) {
      const reach = q.clone().sub(p)
      if (reach.length() > 0.58) q.copy(p).add(reach.setLength(0.58)).setY(ANKLE)
    }
    return q
  }
  // Brake on the non-racket leg, then place the racket foot beyond the
  // pelvis. Leave the rear shoe planted while the body travels over it.
  if (
    m.plan?.net &&
    m.age >= -0.205 &&
    m.age < 0 &&
    m.style === 'net' &&
    p.distanceTo(m.plan.goal) < 0.94 &&
    m.feet[0].distanceTo(m.plan.goal) < 0.75 &&
    !m.plant
  ) {
    m.plant = {
      from: m.feet[1].clone(),
      to: shoe(m.plan.goal, 1, 0.43, 0.17),
      elapsed: 0,
      rear: m.feet[0].clone(),
    }
    m.swing = null
  }
  if (m.plant && m.age > 0.19) {
    m.plant = null
    m.next = 1
  }
  if (m.plant) {
    if (m.step === 'lunge' || (m.plan?.net && m.age < 0)) {
      m.plant.elapsed += dt
      const u = clamp(m.plant.elapsed / 0.165)
      m.feet[0].copy(m.plant.rear)
      m.feet[0].y = lerp(m.feet[0].y, ANKLE, smooth(u, 0, 0.23))
      m.feet[1].copy(m.plant.from).lerp(m.plant.to, smooth(u))
      m.feet[1].y += 0.145 * Math.sin(u * Math.PI)
      if (m.feet[0].distanceTo(p) < 0.688 && m.feet[1].distanceTo(p) < 0.84) return
    }
    m.plant = null
    m.next = 0
  }
  if (m.landing < 0.057) return
  if (!m.swing) {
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
    const duration = m.step === 'malay' ? 0.095 : clamp(0.17 - speed * 0.017, 0.082, 0.156)
    const end = desired(k, duration * 1.32)
    const yaw = front && k === 1 ? -0.15 : clamp(m.hip * 0.69 + (k ? -0.31 : 0.31) - v.z * 0.075, -1.34, 1.34)
    m.swing = {
      k,
      yaw,
      fromYaw: m.footYaw[k],
      lift:
        (cross ? 0.154 : front ? 0.105 : 0.07 + 0.04 * run) *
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
  const urgency = trailing.dot(v) > 0 ? smooth(trailing.length(), 0.355, 0.58) : 0
  s.elapsed += dt * (1 + urgency * 1.4)
  const u = clamp(s.elapsed / s.duration)
  const foot = m.feet[s.k]
  // Correct only the swinging shoe, then lock its world-space landing.
  if (u < 0.76 && speed > 1.2) {
    const goal = desired(s.k, s.duration * (1 - u) + 0.043)
    s.end.add(goal.sub(s.end).clampLength(0, dt * 3.7))
  }
  foot.copy(s.start).lerp(s.end, smooth(u))
  foot.y += Math.sin(Math.PI * u) ** 1.5 * s.lift
  m.footYaw[s.k] = lerp(s.fromYaw, s.yaw, smooth(u))
  m.weight = lerp(m.weight, (s.k ? -0.045 : 0.045) * Math.sin(Math.PI * u), clamp(dt * 25))
  if (u >= 1) {
    m.next = 1 - s.k
    m.swing = null
  }
}

export function updateMotion(g, i, dt) {
  const a = g.players[i],
    m = a.motion,
    p = localPoint(i, a.p),
    v = g.phase === 'live' ? localPoint(i, a.vel) : V()
  advanceStroke(g, i, m, dt)
  const t = m.age,
    high = m.style === 'overhead',
    incoming = g.phase === 'live' && g.receiver === i && m.plan
  const left = g.beat - g.time
  const overhead = high ? m.load : 0
  m.turn = overhead * (1 - smooth(t, -0.235, 0.045))
  const retreat = incoming && m.plan.travel.x < -0.85 ? smooth(-v.x, 0.5, 3.2) : 0
  m.retreat = lerp(m.retreat ?? 0, retreat, clamp(15 * dt))
  m.hip = overhead * (-0.86 + 1.28 * smooth(t, -0.3, -0.052)) - 0.64 * m.retreat * (1 - overhead)
  // Damped trunk response to the hip drive. Acceleration of the pelvis
  // stretches the chain, then the rib cage catches and overtakes it.
  const drive = smooth(t, -0.3, -0.052) * overhead
  const accel = 37 * 37 * (drive - m.torsion) - 2 * 0.85 * 37 * m.spineSpeed
  m.spineSpeed += accel * dt
  m.torsion += m.spineSpeed * dt
  m.exchange = overhead * smooth(t, -0.12, 0.125)
  m.split = incoming ? Math.sin(Math.PI * clamp((g.time - 0.097) / 0.134)) : 0
  const net = incoming && m.plan.net
  const check = net ? Math.sin(Math.PI * clamp((0.47 - left) / 0.19)) : 0
  m.check = check
  const lunge = m.style === 'low' || m.style === 'net' ? m.load * smooth(t, -0.32, -0.03) : 0
  m.reach = lerp(m.reach, lunge, clamp(24 * dt))
  m.landing += dt
  m.hop = 0
  m.height = 0
  const smash = !i && g.buffer?.type === 'smash'
  const jumpLead = smash ? 0.23 : 0.167
  const eligible = incoming && high && m.point.y > 2.05 && (i || g.buffer)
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
    m.takeoff = {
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
      m.takeoff = null
      m.landing = 0
      m.next = 0
      for (const foot of m.feet) foot.y = ANKLE
    }
  } else if (incoming && g.time < 0.104 && left > 0.32 && m.landing > 0.15 && v.length() < 1.75) {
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
  const compression =
    overhead * (0.04 + 0.1 * smooth(t, -0.46, -0.35)) * (1 - smooth(t, -jumpLead - 0.115, -jumpLead))
  m.dip =
    0.072 * m.split +
    0.09 * check +
    compression +
    0.135 * Math.sin(Math.PI * clamp(m.landing / 0.205)) +
    0.028 * smooth(v.length(), 0.4, 3.3)
  if (m.takeoff) m.step = 'scissor'
  else if (m.hop) m.step = 'split'
  else if (m.landing < 0.11) m.step = 'land'
  else if (m.reach > 0.36) m.step = 'lunge'
  else if (check > 0.04) m.step = 'malay'
  else if (m.split > 0.1 && v.length() < 1.15) m.step = 'split'
  else if (incoming && m.plan.cross && v.length() > 1.45) m.step = 'crossover'
  else m.step = v.length() > 0.28 ? 'shuffle' : 'stance'
  if (!m.swing) m.weight *= Math.exp(-22 * dt)
  stepFeet(m, p, v, dt)
  m.moving = v.length() > 0.35
}
