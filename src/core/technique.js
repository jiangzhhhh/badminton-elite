import { V, mirror, clamp, smooth, lerp } from './math.js'
import { ANKLE } from './movement.js'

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
    flight: null,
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
  const time = remaining - (i ? 0 : 0.038)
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
  const side = m.plan?.travel.z < 0 ? -1 : 1
  const desired = (index, lead) => {
    const j = index * 2 - 1
    const stance = lerp(-0.1, -0.34, m.turn) + m.exchange * 0.6
    let x = lerp(stance, 0.49, m.reach),
      z = lerp(0.285, 0.18, m.reach)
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
    q.addScaledVector(v, lead)
    if (front) q.z += j * m.reach * side * 0.09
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
  if (m.plant) {
    if (m.step === 'lunge' || (m.plan?.net && m.age < 0)) {
      m.plant.elapsed += dt
      const u = clamp(m.plant.elapsed / 0.165)
      m.feet[0].copy(m.plant.rear)
      m.feet[0].y = lerp(m.feet[0].y, ANKLE, smooth(u, 0, 0.23))
      m.feet[1].copy(m.plant.from).lerp(m.plant.to, smooth(u))
      m.feet[1].y += 0.145 * Math.sin(u * Math.PI)
      if (m.feet[0].distanceTo(p) < 0.83 && m.feet[1].distanceTo(p) < 0.84) return
    }
    m.plant = null
    m.next = 0
  }
  if (m.height > 0) {
    m.swing = null
    if (!m.flight) m.flight = m.feet.map((foot) => foot.clone().sub(p))
    m.feet.forEach((foot, index) => {
      foot
        .copy(m.flight[index])
        .add(p)
        .lerp(desired(index, 0), smooth(m.age, -0.135, 0.125))
      foot.y = ANKLE + m.height * (index ? 1.08 : 1.35)
    })
    return
  }
  if (m.flight) {
    m.flight = null
    m.next = 0
  }
  if (!m.swing) {
    const error = m.feet.map((foot, k) => foot.distanceTo(desired(k, 0)))
    if (Math.max(...error) < 0.055 && speed < 0.3) return
    let k = m.next
    if (front && error[1] > 0.24 && error[0] < 0.4) k = 1
    else if (error[1 - k] > error[k] + 0.19 || (error[k] < 0.05 && speed < 0.3)) k = 1 - k
    const duration = m.step === 'malay' ? 0.09 : clamp(0.153 - speed * 0.017, 0.072, 0.15)
    const end = desired(k, duration * 1.38)
    m.swing = { k, start: m.feet[k].clone(), end, duration, elapsed: 0 }
  }
  const s = m.swing
  s.elapsed += dt
  const u = clamp(s.elapsed / s.duration)
  const foot = m.feet[s.k]
  foot.copy(s.start).lerp(s.end, smooth(u))
  foot.y += Math.sin(Math.PI * u) * (cross ? 0.155 : front ? 0.12 : 0.055 + 0.046 * run)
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
  const push = smooth(t, -0.285, -0.09)
  m.turn = overhead * (1 - smooth(t, -0.235, 0.045))
  const retreat = incoming && m.plan.travel.x < -0.85 ? smooth(-v.x, 0.5, 3.2) : 0
  m.retreat = lerp(m.retreat ?? 0, retreat, clamp(15 * dt))
  m.hip = overhead * (-0.86 + 1.28 * smooth(t, -0.275, -0.015)) - 0.64 * m.retreat * (1 - overhead)
  m.exchange = overhead * smooth(t, -0.12, 0.125)
  m.split = incoming ? Math.sin(Math.PI * clamp(g.time / 0.18)) : 0
  const net = incoming && m.plan.net
  const check = net ? Math.sin(Math.PI * clamp((0.47 - left) / 0.19)) : 0
  m.check = check
  const lunge = m.style === 'low' || m.style === 'net' ? m.load * smooth(t, -0.32, -0.03) : 0
  m.reach = lerp(m.reach, lunge, clamp(24 * dt))
  m.dip =
    0.063 * m.split +
    0.09 * check +
    0.11 * overhead * (1 - push) +
    0.082 * overhead * Math.sin(Math.PI * clamp((t - 0.14) / 0.18))
  const jumping = high && m.point?.y > 2.05 && incoming && (i || g.buffer)
  if (jumping && t >= -0.145 && !m.takeoff && t < 0) {
    const smash = g.buffer?.type === 'smash' && !i
    m.takeoff = { age: t, height: (smash ? 0.145 : 0.092) * clamp(-t / 0.12) }
  }
  if (m.takeoff) {
    const jump = m.takeoff
    jump.age += dt
    const u = clamp((jump.age + 0.145) / 0.31)
    m.height = 4 * jump.height * u * (1 - u)
    if (u >= 1) m.takeoff = null
  } else m.height = 0
  if (m.height > 0) m.step = 'scissor'
  else if (m.reach > 0.36) m.step = 'lunge'
  else if (check > 0.04) m.step = 'malay'
  else if (m.split > 0.1 && v.length() < 1.15) m.step = 'split'
  else if (incoming && m.plan.cross && v.length() > 1.45) m.step = 'crossover'
  else m.step = v.length() > 0.28 ? 'shuffle' : 'stance'
  stepFeet(m, p, v, dt)
}
