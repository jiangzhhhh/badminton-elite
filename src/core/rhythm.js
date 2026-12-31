import { clamp, smooth, lerp } from './math.js'
import { pursuitSpeed, wear } from './ability.js'

// Independent of the swing clock. Keep the landing, recovery and look
// direction alive even when an incoming shot replaces the stroke plan.
export function rhythm() {
  return { attack: 0, defence: 0, pace: 0, cadence: 1, rush: 0, advance: 0, cut: 0,
    sinceHit: 10, gaze: null, returnDepth: 3.6, line: 0 }
}

// Read only the outgoing shuttle. No access to the rival's next input.
// Fast descending shots invite a short reply, deep lifts buy time to defend.
export function setBase(r, type, flight, meet, followIn = 1) {
  const launch = flight.pts[0].v
  const depth = Math.abs(meet.x)
  r.sinceHit = 0
  r.attack = type === 'smash' ? 0.55 + 0.45 * smooth(launch.length(), 12, 32)
    : type === 'drop' ? 0.48 * (1 - smooth(depth, 1, 3)) : 0
  r.attack = clamp(r.attack * followIn)
  r.defence = type === 'lift' || type === 'clear' ? smooth(depth, 3, 5.6) : 0
  r.returnDepth = 3.6 - 0.71 * r.attack + 0.23 * r.defence
  r.line = clamp(meet.z * (0.16 + 0.11 * r.attack), -0.54, 0.54)
}

export function updateRhythm(g, i, dt, p, v) {
  const a = g.players[i], m = a.motion, r = m.rhythm
  r.sinceHit += dt
  const live = g.phase === 'live'
  const incoming = live && g.receiver === i && m.plan
  const left = g.contactAt - g.time
  const ease = rate => 1 - Math.exp(-rate * dt)
  const speed = v.length()
  // Do not count the time needed to cover the court as free swing time.
  const travel = incoming ? p.distanceTo(incoming.goal) / pursuitSpeed(a) : 0
  const budget = left - travel - 0.055 * wear(a)
  r.cadence = clamp(a.ability.cadence, 0.85, 1.15)
  const pace = incoming ? 1 - smooth(g.contactAt, 0.43, 0.94) : 0
  r.pace = lerp(r.pace, pace, ease(17))
  if (incoming && left > 0.13) {
    const short = 1 - smooth(budget, 0.035, 0.25)
    r.rush = lerp(r.rush, clamp(a.ability.compactness * Math.max(incoming.pressure, 0.86 * pace, short * smooth(speed, 0.7, 3))), ease(21))
  } else if (!incoming && r.sinceHit > 0.31) r.rush *= Math.exp(-12 * dt)
  const press = live && !incoming ? r.attack * smooth(r.sinceHit, 0.06, 0.24) : 0
  r.advance = lerp(r.advance, press, ease(13))
  const braking = Math.max(0, -v.dot(m.drive)) + m.brake
  r.cut = lerp(r.cut, live && !m.takeoff && !m.save ? smooth(braking, 0.12, 1.05) : 0, ease(23))

  // Smooth the gaze target in court coordinates, with a small lead on
  // incoming shots. On recovery look through the departing bird to the rival.
  const target = g.ball.p.clone()
  if (incoming) target.addScaledVector(g.ball.v, Math.min(0.044, Math.max(0, left)))
  else if (live) target.lerp(g.players[1 - i].p.clone().setY(1.42), 0.74 * smooth(r.sinceHit, 0.06, 0.31))
  if (i) {
    target.x *= -1
    target.z *= -1
  }
  if (!r.gaze) r.gaze = target
  else r.gaze.lerp(target, ease(incoming ? 43 : 25))
}
