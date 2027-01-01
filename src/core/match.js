import { setBase } from './rhythm.js'
import { chooseStroke } from './shotChoice.js'
import { bodyFlight } from './bodyShot.js'
import { saveVelocity } from './rescue.js'
import { attackPlacement, placement } from './placement.js'
import { abilities, executeSwing, exertion, pursuitSpeed, wear } from './ability.js'
import { localPoint, readyMotion, planReception, strikeMotion, updateMotion } from './technique.js'
import { matchPose, onStrings } from './matchPose.js'
import { ANKLE } from './movement.js'
import { V, clamp, smooth } from './math.js'
import { planSwing, rebound } from './strike.js'
import { aim, sliceAim, fly, sample, descend, COURT } from './flight.js'

export const names = {
  clear: '高远',
  drop: '轻吊',
  drive: '平抽',
  smash: '扣杀',
  serve: '发球',
  lift: '挑球',
}
export function gesture(x, y, hold) {
  const type =
    y < -28 ? 'clear' : y > 28 ? 'smash' : Math.abs(x) > 24 ? 'drive' : hold > 0.38 ? 'drop' : 'drive'
  return { type, side: clamp(x / 85, -1, 1), charge: clamp(hold / 0.62) }
}

export function targetFor(cmd, service, z) {
  if (cmd.target) return cmd.target.clone()
  if (service) {
    // Aim within the diagonal service box, even when steering toward the T.
    const side = -Math.sign(z)
    return V(cmd.type === 'drop' ? 2.5 : 5.85, 0.022, side * 1.54 + (cmd.side ?? 0) * 0.97)
  }
  const depth = { drop: 1.14, smash: 3.8, drive: 5.18, clear: 6.11, lift: 6.11 }
  return V(depth[cmd.type], 0.022, cmd.side * 2.27)
}
// Solve for flight time as well as direction. Lower contacts need a higher arc.
export function delivery(p, end, type, power, margin = 0) {
  const length = p.distanceTo(end)
  let t =
    type === 'clear' || type === 'lift' || type === 'serve'
      ? 1.51 + length * 0.021
      : type === 'drop'
        ? 0.98 + 0.048 * length
        : (type === 'smash' ? 0.29 : 0.42) + length * (0.055 - 0.018 * power)
  // A high interception at the tape can travel directly down. For low
  // contacts the clearance loop raises the arc only as much as necessary.
  if (type === 'drop' && Math.abs(p.x) < 1.6) t = 0.39 + 0.066 * length
  let f
  for (let i = 0; i < 22; i++) {
    const v = aim(p, end, t)
    f = fly(p, v)
    if (f.over && f.cross.clearance > margin + (type === 'smash' ? 0.035 : 0.12) && v.length() < 86) break
    if (t > 1.91) break
    t += 0.065
  }
  return f
}
// Only the stroke planner adjusts depth. Test the fast trajectory first,
// then search for the shortest safe smash in the same lane. Limit the
// requested launch speed on long diagonals so a deep shot stays reachable.
function smashAim(p, target, margin) {
  const end = target.clone()
  const trial = depth => {
    end.x = depth
    let time = 0.29 + p.distanceTo(end) * 0.0374
    let v = aim(p, end, time)
    if (v.length() > 47) {
      time *= v.length() / 47
      v = aim(p, end, time)
    }
    const f = fly(p, v)
    return f.over && f.cross.clearance >= margin ? v : null
  }
  let lo = target.x, hi = COURT.end - 0.1
  const direct = trial(lo)
  if (direct) return direct
  let best = trial(hi)
  if (!best) return delivery(p, end, 'smash', 0.976, margin).pts[0].v
  for (let n = 0; n < 8; n++) {
    const mid = (lo + hi) / 2
    const v = trial(mid)
    if (v) {
      best = v
      hi = mid
    } else lo = mid
  }
  return best
}

// Aim through the cork with a short, fast punch. Move an impossibly
// steep target deeper in its own lane until the shot clears the tape.
function netKillAim(p, target) {
  const end = target.clone()
  const pace = 16 + 7 * smooth(p.y, 1.72, 2.23)
  for (let n = 0; n < 14; n++) {
    const time = Math.expm1(0.19 * p.distanceTo(end)) / (0.19 * pace)
    const v = aim(p, end, time)
    const f = fly(p, v)
    if (f.over && f.cross.clearance > 0.065 && v.y < 0) return v
    end.x += Math.sign(end.x) * 0.24
    if (Math.abs(end.x) > COURT.end - 0.1) break
  }
  return null
}

function returnType(type, height) {
  if (height < 1.12 && type !== 'drop') return 'lift'
  if (height < 1.88 && type === 'smash') return 'drive'
  return type
}

const sign = (i) => (i ? -1 : 1)
const reaction = 0.095
const player = (profile) => ({ p: V(), vel: V(), momentum: V(), motion: null, ability: abilities(profile) })
export class Match {
  constructor(random = Math.random, profiles = []) {
    this.random = random
    this.motionTime = 0
    this.players = [player(profiles[0]), player(profiles[1])]
    this.score = [0, 0]
    this.server = 0
    this.events = []
    this.reset()
  }
  reset(nextPoint = false) {
    this.phase = 'serve'
    this.serveAt = this.server ? 1.7 : Infinity
    this.elapsed = 0
    this.rally = 0
    this.flight = null
    this.buffer = null
    this.nextTarget = null
    this.nextAttack = false
    this.last = null
    const side = this.score[this.server] % 2 === 0 ? 1 : -1
    this.players.forEach((a, i) => {
      a.p.set(-sign(i) * (i === this.server ? 3.45 : 4.06), 0, sign(i) * side * 0.96)
      a.vel.set(0, 0, 0)
      a.momentum.set(0, 0, 0)
      if (!nextPoint) a.fatigue = 0
      a.motion = readyMotion(i, a, i === this.server)
    })
    this.ball = {
      p: this.players[this.server].p.clone().add(V(0.64 * sign(this.server), 1.04, 0.25 * sign(this.server))),
      v: V(0, -1),
    }
  }
  get swingOpen() {
    return (
      this.phase === 'live' && !this.receiver && this.flight.over && this.time >= this.beat - 1.05
    )
  }
  queueServe(cmd) {
    if (this.phase !== 'serve' || this.server || this.buffer) return
    this.buffer = cmd
    this.serveAt = this.elapsed + 0.17
    this.prepare(0, cmd)
  }
  get canPreselect() {
    // A predicted net fault must not disable the marker before scoring.
    // Keep the aim pending when there is no playable incoming trajectory.
    return (this.phase === 'live' && (this.receiver === 1 || !this.flight.over)) ||
      (this.phase === 'serve' && this.server === 1)
  }
  input(cmd) {
    // Keep the raw court position and attack intent. The incoming height is unknown and
    // the opponent may still need the serve buffer for their own stroke.
    if (this.canPreselect && cmd.target) {
      this.nextTarget = cmd.target.clone()
      this.nextAttack = !!cmd.attack
      return
    }
    if (this.phase === 'serve' && !this.server) this.hit(0, cmd)
    else if (this.swingOpen || ((cmd.target || cmd.body) && this.phase === 'live' && !this.receiver && this.flight.over)) {
      this.buffer = { ...cmd }
      this.prepare(0, cmd)
    }
  }
  prepare(i, cmd) {
    const m = this.players[i].motion
    const service = this.phase === 'serve'
    if (!service && m.plan?.miss) return
    const cut = !service && cmd.type === 'drop' && m.plan?.style === 'overhead' && m.plan.point.x <= -3
    // With enough preparation, intercept a descending clear higher on the
    // same trajectory. Late gestures still get the ordinary contact window.
    if (!service && m.plan?.style === 'overhead' && this.beat - this.time > 0.34 && !m.takeoff) {
      const early = descend(this.flight, 2.58).t
      // Let a soft drop descend into reach of the open racket face.
      this.contactAt = cmd.type === 'drop' && !cut ? this.beat : this.beat - 0.038
      if (cut || cmd.type === 'smash') this.contactAt = clamp(early, this.beat - 0.108, this.contactAt)
      m.plan.point = localPoint(i, sample(this.flight, this.contactAt).p)
    }
    const { p, v } = service ? this.ball : sample(this.flight, Math.max(this.time, this.contactAt))
    const type = service ? (cmd.type === 'drop' ? 'drop' : 'serve')
      : returnType(cmd.type, p.y)
    const opponent = this.players[1 - i]
    const body = !service && cmd.body && type !== 'lift'
    const end = cmd.body ? V(5.8, 0.022, clamp(sign(i) * opponent.p.z, -2.3, 2.3))
      : targetFor({ ...cmd, type }, service, p.z)
    end.x *= sign(i)
    // Inverse flight is only a request to the motion controller.
    // Allow extra net clearance on steep attacks from the weaker side.
    const margin = type === 'smash' && m.plan?.style === 'backhandOverhead'
      ? 2.05 * clamp(1 - this.players[i].ability.backhandPower) : 0
    // Leave room for grip and balance errors on committed smashes.
    // This changes the intended arc only, before the racket collision.
    const safety = type === 'smash' ? 0.19 * smooth(cmd.charge, 0.5, 0.9) : 0
    const aimed = body && bodyFlight(localPoint(i, p), localPoint(i, opponent.p),
      localPoint(i, opponent.vel), type, margin)
    const sliced = cut && type === 'drop' && !body ? sliceAim(p, end) : null
    const kill = !service && m.plan.highNet && !m.save && !body &&
      ['drop', 'drive', 'smash'].includes(type) && netKillAim(p, end)
    if (!service) m.plan.kill = !!kill
    let desired
    if (kill) desired = kill
    else if (cmd.attack && !body && type === 'smash') desired = smashAim(p, end, Math.max(0.23, margin))
    else if (sliced) desired = sliced.velocity
    else if (aimed) desired = localPoint(i, aimed.pts[0].v)
    else desired = delivery(p, end, type, 0.6 + 0.4 * cmd.charge, Math.max(safety, margin)).pts[0].v
    const request = planSwing(localPoint(i, v), localPoint(i, desired))
    if (sliced) request.slice = sliced.slice
    request.incoming = localPoint(i, v)
    if (service) m.strike = request
    else {
      m.plan.request = request
      this.updateSwing(i)
    }
  }
  updateSwing(i) {
    const a = this.players[i], m = a.motion
    if (!m.plan?.request || m.plan.miss) return
    const point = this.time >= this.contactAt ? localPoint(i, this.ball.p) : m.plan.point
    m.strike = executeSwing(m.plan.request, a, point, sign(i))
    m.strike.kill = m.plan.kill
  }
  hit(i, cmd) {
    const a = this.players[i], p = this.ball.p
    const service = this.phase === 'serve'
    const reach = a.p.distanceTo(V(p.x, 0, p.z))
    const quality = service
      ? 1
      : clamp(
          1 -
            0.55 * Math.max(0, reach - 0.68) -
            0.5 * Math.max(0, 1.35 - p.y) -
            0.22 * Math.abs(this.time - this.beat)
        )
    if (!service && (!a.motion.plan || a.motion.plan.miss)) return
    if (!a.motion.strike) this.prepare(i, cmd)
    const type = service ? 'serve' : a.motion.plan?.kill ? 'smash' : returnType(cmd.type, p.y)
    const candidate = { motion: { ...a.motion } }
    strikeMotion(candidate, i, p, type)
    const posed = matchPose(this, i, false, candidate.motion)
    // A committed forehand drop gets one swing. Do not keep pinning age
    // to zero and retargeting the strings to the falling cork after a miss.
    const miss = () => {
      if (!service && type === 'drop' && !candidate.motion.backhand && !a.motion.save) {
        a.motion.plan.miss = { time: this.time, point: candidate.motion.point }
      }
    }
    if (!onStrings(posed.bat, candidate.motion.point)) return miss()
    // Sample the incoming swing only, excluding the post-impact vibration.
    const dt = 1 / 48000
    const prior = matchPose(this, i, false, { ...candidate.motion, age: -dt })
    const velocity = posed.bat.p.clone().sub(prior.bat.p).multiplyScalar(1 / dt)
    const out = rebound(localPoint(i, this.ball.v), posed.bat.n, velocity)
    if (!out || out.x <= 0) return miss()
    const swing = a.motion.strike
    // A jammed stroke must unwind from the same constrained shoulder
    // solution. Re-solving against a departing cork can flip the torso.
    if (!service && !a.motion.save) swing.reachOffsets = posed.reachOffsets
    if (type === 'lift' && candidate.motion.style === 'low') swing.contactAxis = posed.bat.d.clone()
    if (!service) a.fatigue = clamp(a.fatigue + 0.065 * (swing.speed / 30) ** 2 / a.ability.endurance)
    const launch = localPoint(i, out)
    let flight = fly(p, launch, swing.slice)
    // Arcade assist only for explicit attacks. Clamp the launch slope if
    // the actual collision lost clearance. Never steer the ball in flight.
    if (cmd.attack && type === 'smash') {
      for (let n = 0; n < 4 && flight.net; n++) {
        launch.y += (0.08 - flight.cross.clearance) * launch.x / -p.x
        flight = fly(p, launch)
      }
    }
    this.startFlight(i, type, quality * (swing.stability ?? 1), flight)
  }
  startFlight(i, type, quality, flight) {
    const s = sign(i), a = this.players[i], p = this.ball.p
    this.flight = flight
    this.receiver = 1 - i
    this.time = 0
    this.phase = 'live'
    this.rally++
    this.buffer = null
    const f = this.flight
    this.beat = descend(f, 2.22).t
    // Intercept only after the net. On a flat drive, meet the shuttle where
    // the runner can actually reach it instead of sprinting past it to the net.
    let best = Infinity,
      bestTime = 0
    const runner = this.players[this.receiver]
    const speed = pursuitSpeed(runner)
    let choice
    for (const q of f.pts) {
      const depth = s * q.p.x
      if (depth < 0.08 || q.p.y < 0.17 || q.p.y > 2.5) continue
      // A player already guarding the tape can intercept a loose reply
      // before its apex, as soon as the cork is on the receiver's side.
      const guarding = Math.abs(runner.p.x) < 2.65 && depth < 1.6 && depth >= 0.18 && q.p.y <= 2.24
      if (q.t < this.beat && !guarding) continue
      // Leave space to round the head if there is time to get outside
      // the shuttle. Otherwise intercept on the racket foot, across the body.
      const around = Math.hypot(q.p.x + s * 0.55 - runner.p.x, q.p.z + s * 0.24 - runner.p.z)
      // Reserve time for braking and loading. Spend the remaining travel
      // budget on depth first, then estimate the lateral gap at contact.
      const travel = speed * Math.max(0, q.t - reaction - 0.51)
      const retreat = q.p.x + s * 0.55 - runner.p.x
      const lateralReach = Math.sqrt(Math.max(0, travel * travel - retreat * retreat))
      const shot = chooseStroke(s * q.p.x, q.p.y, -s * q.p.z,
        -s * (q.p.z - runner.p.z), q.t - reaction - around / speed, s * q.v.x, lateralReach)
      const dx = q.p.x + s * shot.forward - runner.p.x,
        dz = q.p.z + s * shot.across - runner.p.z
      const gap = Math.max(0, Math.hypot(dx, dz) - Math.max(0, q.t - reaction - 0.08) * speed - 0.44)
      const intercept = guarding && shot.highNet && gap < 0.05 && q.t > reaction + 0.08
      if (q.t < this.beat && !intercept) continue
      const emergency = (depth < 0.38 && !intercept) || q.p.y < 0.36
      const cost = (emergency ? 1.2 : 0) + gap * 3 + Math.abs(q.p.y - 2.16) * 0.7 + q.t * 0.4
      if (cost < best) {
        best = cost
        this.meet = q.p
        this.goal = runner.p.clone().add(V(dx, 0, dz))
        choice = shot
        bestTime = q.t
      }
    }
    if (best === Infinity) {
      this.meet = f.land.p
      const end = (f.net ?? f.land).p
      this.goal = V(s * clamp(s * end.x + 0.55, 0.55, 6.64), 0, clamp(end.z, -2.94, 2.94))
      this.beat = f.duration
    } else this.beat = bestTime
    const netKill = !!a.motion.plan?.kill
    const tumble = type === 'drop' ? (a.motion.plan?.backhand ? -1 : 1) * a.motion.form.brush : 0
    this.last = { type, i, quality, incoming: this.ball.v.clone(), tumble, netKill }
    this.contactAt = this.beat
    // With constant shuttle mass, the velocity change gives a common
    // impulse scale for the racket response and sound, including blocks.
    const deltaV = f.pts[0].v.distanceTo(this.ball.v)
    const impact = clamp((deltaV - 3) / 42, 0.12, 1)
    strikeMotion(a, i, p, type)
    a.motion.impact = impact
    setBase(a.motion.rhythm, type, f, this.meet, a.ability.followIn)
    // Preserve the outgoing guard before the new plan replaces its point
    // and swing. Only sample on an interrupted recovery, never per draw.
    const old = runner.motion
    if (old.phase === 'recover' && old.load > 0) {
      const pose = matchPose(this, this.receiver, false)
      const past = matchPose(this, this.receiver, false, { ...old, age: old.age - 1 / 120 })
      // Retain the outgoing velocities, not just a snapshot of the guard.
      const velocity = (now, before) => now.clone().sub(before).multiplyScalar(120).clampLength(0, 5)
      old.exit = {
        handSpeed: velocity(pose.arm[2].clone().sub(pose.r), past.arm[2].clone().sub(past.r)),
        shaftSpeed: velocity(pose.bat.d, past.bat.d),
        offSpeed: velocity(pose.off[2].clone().sub(pose.l), past.off[2].clone().sub(past.l)),
        time: 0, duration: Math.min(0.145, this.beat * 0.45),
        hand: pose.arm[2].clone().sub(pose.r), off: pose.off[2].clone().sub(pose.l),
        shaft: pose.bat.d, twist: pose.twist,
      }
    }
    const meet = sample(f, this.contactAt)
    const pace = smooth(f.pts[0].v.length(), 13, 24) * smooth(meet.v.length(), 4, 10)
    planReception(runner, this.receiver, this.goal, meet.p, choice, pace)
    if (i && f.over && this.nextTarget) {
      const target = this.nextTarget, height = runner.motion.plan.point.y
      const command = this.nextAttack ? attackPlacement({ target }, height) : placement(target, height, false)
      this.nextTarget = null
      this.nextAttack = false
      this.input(command)
    }
    this.events.push({ id: i ? 'opponent' : 'hit', quality, type, impact, exitSpeed: f.pts[0].v.length() })
  }
  canHit() {
    if (this.phase !== 'live' || !this.flight.over) return false
    const i = this.receiver,
      p = this.ball.p,
      a = this.players[i],
      dx = (p.x - a.p.x) * sign(i),
      dz = (p.z - a.p.z) * sign(i)
    return (
      sign(i) * p.x < -0.07 &&
      p.y < 2.68 &&
      p.y > 0.15 &&
      dx > -0.52 &&
      (a.motion.save ? Math.hypot(dx, dz) < 2 : Math.hypot(dx - 0.33, dz - 0.13) < 1.29)
    )
  }
  move(i, dt, stick) {
    const a = this.players[i],
      manual = !i && stick?.lengthSq() > 0.01
    const waiting = this.phase === 'serve'
    const chasing = !waiting && i === this.receiver
    let v
    if (waiting || (manual && !chasing)) {
      // Manual recovery commands velocity, not a fixed spot near centre.
      v = manual ? stick.clone().multiplyScalar(waiting ? 2.6 : 4.65) : V()
    } else {
      // Shade the straight reply. The recovery base follows our own
      // outgoing line, never the rival's next command.
      const line = this.phase === 'live' && !chasing ? (this.meet?.z ?? 0) : 0
      const r = a.motion.rhythm
      const base = V(-sign(i) * r.returnDepth, 0, this.last ? r.line : clamp(line * 0.16, -0.35, 0.35))
      v = (chasing ? this.goal.clone() : base).sub(a.p)
      const distance = v.length()
      const aligned = manual ? clamp(stick.dot(v) / Math.max(distance, 0.01)) : 0
      const sprint = pursuitSpeed(a)
      // A deep lunge stores a short push off the racket leg. Spend it
      // early, then shorten the retreat before the next split step.
      const pushSpeed = a.motion.style === 'net' ? smooth(distance, 0.6, 1.7) *
        (1 - smooth(this.time, 0.29, 0.54)) : 0
      const speed = chasing ? sprint + aligned * 1.23
        : Math.min((2.85 + 0.92 * pushSpeed + 0.92 * r.advance) * (1 - 0.24 * wear(a)), sprint)
      if (manual) {
        // Spend spare travel time on steering. Fade the detour before the
        // plant so even a reversed stick won't pull a timed shot off course.
        const spare = this.contactAt - this.time - distance / sprint
        const bias = smooth(spare, 0.19, 0.64) * (1 - aligned)
        v.addScaledVector(stick, bias * Math.min(1.5, 0.45 + distance * 0.64))
      }
      const limit = Math.min(speed, Math.sqrt(2 * a.ability.acceleration * v.length()))
      v.multiplyScalar(8).clampLength(0, limit)
      const form = a.motion.form
      const recovery = (a.motion.style === 'net' ? 0.11 : 0.23 - 0.118 * r.attack)
        + 0.081 * form.scoop * form.late - 0.042 * form.block * (1 - form.scoop)
      const delay = chasing ? (manual ? 0 : reaction) : recovery
      if (this.time < delay) {
        // Carry the previous recovery step through the visual reaction
        // window. No steering toward a direction not yet perceived.
        if (chasing) v.copy(a.vel).multiplyScalar(Math.exp(-6 * dt))
        else v.set(0, 0, 0)
      }
    }
    // A scissor kick can reorient the body, but cannot steer its flight.
    const save = a.motion.save
    if (save && (this.phase !== 'live' || save.age < (save.dive ? 0.68 : 0.23))) saveVelocity(a)
    else if (a.motion.takeoff) a.vel.copy(a.motion.takeoff.velocity)
    else {
      const m = a.motion
      const impulse = v.sub(a.vel)
      // A planted foot behind the requested impulse can push harder.
      // On reversal the same projection rewards a leading braking foot.
      const direction = localPoint(i, impulse).normalize()
      const hip = localPoint(i, a.p)
      let leverage = 0, grounded = false
      for (const foot of m.feet) {
        if (foot.y > ANKLE + 0.002) continue
        grounded = true
        leverage = Math.max(leverage, hip.clone().sub(foot).dot(direction))
      }
      const grip = clamp(leverage / 0.42)
      const extension = m.split + m.push
      // After the front foot leaves the floor, coast until the hips
      // pass over the rear support. It cannot pull the runner back.
      const coast = m.step === 'pushBack' && m.feet[1].y > ANKLE + 0.002 &&
        hip.sub(m.feet[0]).dot(direction) < -0.12
      const acceleration = !grounded || m.hop || coast ? 0 :
        a.ability.acceleration * (0.83 + 0.69 * grip + 0.28 * extension * grip)
      a.vel.add(impulse.clampLength(0, dt * acceleration * (1 - 0.25 * wear(a))))
    }
    a.p.addScaledVector(a.vel, dt)
    const box = this.score[this.server] % 2 === 0 ? 1 : -1
    const x = -sign(i) * clamp(-sign(i) * a.p.x, waiting ? 2.38 : 0.42, waiting ? 5.8 : 6.64)
    const z = waiting ? box * clamp(box * a.p.z, 0.35, 2.28) : clamp(a.p.z, -2.94, 2.94)
    if (x !== a.p.x) a.vel.x = 0
    if (z !== a.p.z) a.vel.z = 0
    a.p.set(x, 0, z)
  }
  aiCommand() {
    const r = this.random,
      b = this.players[0].p
    const side = (r() < 0.78 ? (b.z > 0 ? -1 : 1) : r() < 0.5 ? -1 : 1) * (0.54 + 0.44 * r())
    const n = r()
    const type =
      b.x < -4.55 && n < 0.53
        ? 'drop'
        : b.x > -2.5 && n < 0.64
          ? 'clear'
          : n < 0.18
            ? 'drop'
            : n < 0.48
              ? 'clear'
              : n < 0.79
                ? 'drive'
                : 'smash'
    const service = this.phase === 'serve'
    // The CPU chooses an area. The same height and depth thresholds as
    // a court tap determine the actual shot and effort on both halves.
    const target = targetFor({ type, side }, service, this.ball.p.z)
    if (service) return placement(target, this.ball.p.y, true)
    if (this.players[1].motion.plan.highNet) {
      target.x = 1.45
      return placement(target, this.players[1].motion.plan.point.y, false)
    }
    if (type === 'drive') target.x = 2.5 + 2.45 * r()
    return placement(target, this.players[1].motion.plan.point.y, false)
  }
  ai() {
    this.hit(1, this.players[1].motion.plan?.command ?? this.buffer ?? this.aiCommand())
  }
  step(dt, stick) {
    // Split at scheduled string contact so a fast racket carries through
    // the hit instead of losing a frame to the simulation tick boundary.
    const before = this.contactAt - this.time
    if (this.phase === 'live' && (this.receiver || this.buffer) && before > 1e-8 && dt - before > 1e-8) {
      const rally = this.rally
      this.step(before, stick)
      // Return at impact so the renderer can display it before follow-through.
      if (this.rally === rally) this.step(dt - before, stick)
      return
    }
    this.motionTime += dt
    this.elapsed += dt
    if (this.phase === 'point' || this.phase === 'over') {
      for (const i of [0, 1]) {
        if (this.players[i].motion.save) this.move(i, dt)
        updateMotion(this, i, dt)
      }
    }
    if (this.phase === 'point') {
      // Equal break for both sides, independent of how long a player
      // waits to serve. Only a new match fully restores stamina.
      for (const a of this.players) a.fatigue = clamp(a.fatigue - dt * 0.115 * a.ability.recovery)
      if (this.elapsed > 1.9) this.reset(true)
      return
    }
    if (this.phase === 'serve') {
      this.move(0, dt, stick)
      updateMotion(this, 0, dt)
      if (!this.server) this.ball.p.copy(this.players[0].p).add(V(0.64, 1.04, 0.25))
      const age = this.elapsed - this.serveAt
      this.players[this.server].motion.age = clamp(age, -1, 0)
      if (this.server && age >= -0.2 && !this.buffer) {
        this.buffer = this.aiCommand()
        this.prepare(1, this.buffer)
      }
      if (age >= 0) {
        if (this.server) this.ai()
        else this.hit(0, this.buffer)
      }
      return
    }
    if (this.phase !== 'live') return
    this.time = Math.abs(before - dt) < 1e-8 ? this.contactAt : this.time + dt
    this.move(0, dt, stick)
    this.move(1, dt)
    this.ball = sample(this.flight, this.time)
    // Refine once just before the swing. Never steer a shuttle in flight.
    if (!this.receiver && this.buffer?.body && this.contactAt - this.time <= 0.1 &&
        this.contactAt - this.time + dt > 0.1) this.prepare(0, this.buffer)
    const plan = this.players[1].motion.plan
    if (this.receiver && plan && !plan.command && this.contactAt - this.time < 0.42) {
      plan.command = this.aiCommand()
      this.prepare(1, plan.command)
    }
    for (const i of [0, 1]) {
      updateMotion(this, i, dt)
      exertion(this.players[i], dt)
    }
    this.updateSwing(this.receiver)
    const rally = this.rally
    if (this.canHit()) {
      if (this.receiver && this.time >= this.contactAt && this.flight.in) {
        this.ai()
        if (this.rally !== rally) return
      }
      if (!this.receiver && this.buffer && this.time >= this.contactAt) {
        this.hit(0, this.buffer)
        if (this.rally !== rally) return
      }
    }
    if (this.time >= this.flight.duration) {
      this.server = this.flight.in ? 1 - this.receiver : this.receiver
      this.nextTarget = this.buffer = null
      this.nextAttack = false
      this.score[this.server]++
      this.phase = this.score[this.server] === 11 ? 'over' : 'point'
      this.elapsed = 0
      this.reason = this.flight.net ? '下网' : !this.flight.in ? '出界' : '落地'
      this.events.push({
        id: this.server ? 'miss' : 'good',
        applause: this.phase === 'over' || this.rally >= 6,
      })
    }
  }
}
