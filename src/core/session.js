import { V, clamp, randomStream, lerp, smooth } from './math.js'
import { sample } from './flight.js'
import { playShot, shotPlan } from './contact.js'
import { service, servicePlan, serveDirection } from './service.js'
import { opening, replyTo, recoveryRun, continuation, MODES } from './rally.js'
import { assess } from './feedback.js'

export function solve(entry, plan) {
  if (entry.mine) {
    const serve = service(plan)
    return {
      entry,
      plan,
      serve,
      cue: -0.62,
      start: -0.62,
      contact: 0,
      outgoing: serve.flight,
      end: serve.flight.duration,
    }
  }
  const { feed } = entry
  const shot = playShot(feed, plan)
  const contact = feed.pause + shot.nearest.t
  const outgoing = shot.hit?.outgoing
  const end = outgoing ? contact + outgoing.duration : feed.flight.duration
  return { entry, plan, shot, cue: feed.pause, start: -entry.windup, contact, outgoing, end }
}

export function frameAt(round, time, preview = false) {
  const { cue, entry, shot, contact, serve, outgoing, reply } = round
  const dt = time - contact
  let left, red, ball
  if (serve) {
    left = serve.poseAt(time)
    red = entry.red
    if (time < 0) ball = { p: serve.corkAt(time), v: V(0, -1, 0) }
  } else {
    const { feed, source } = entry
    red = entry.redAt(time)
    left = preview ? shot.poseAt(shot.when) : time < cue ? entry.leftAt(time) : shot.poseAt(time - cue)
    ball = time < 0 && source ? { p: source.corkAt(time), v: V(0, -1, 0) } : sample(feed.flight, time)
  }
  if (dt >= 0 && outgoing) {
    ball = sample(outgoing, dt)
    if (reply) {
      red = reply.at(dt)
      left = round.run.at(dt)
    }
  }
  const corkDirection = serve || entry.source ? serveDirection(ball.v, time) : ball.v
  return { left, red, ball, corkDirection }
}

export class Session {
  constructor({ seed = Date.now(), best = 0, event = () => {} } = {}) {
    this.random = randomStream(seed)
    this.emit = event
    this.best = best
    this.previous = null
    this.menu = null
    this.paused = false
    this.first = true
    this.speed = 0.4
    this.changeMode('rally')
  }
  seed() {
    return Math.floor(this.random() * 0x100000000)
  }
  changeMode(mode) {
    this.mode = mode
    this.myServe = mode === 'serve'
    this.modeName = MODES.find((m) => m.id === mode).name
    this.streak = 0
    this.test = []
    this.previous = null
    this.menu = null
    if (mode === 'test') {
      this.lineup = ['deep', 'flat', 'short', 'deep', 'flat', 'short']
      for (let i = this.lineup.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1))
        const swap = this.lineup[i]
        this.lineup[i] = this.lineup[j]
        this.lineup[j] = swap
      }
    }
    this.enter(opening(mode === 'test' ? this.lineup[0] : mode, this.seed(), false, this.first))
    this.first = false
  }
  enter(entry, skip = false, plan = null) {
    this.entry = entry
    this.paused = false
    this.menu = null
    this.compare = null
    this.phase = entry.mine || skip ? 'edit' : 'feed'
    this.revise(plan ?? (entry.mine ? entry.server : shotPlan(entry.feed)))
    this.time = this.phase === 'edit' ? this.round.cue : this.round.start
    this.highlight = null
    this.phaseAge = 0
    this.overlay = false
    this.attempt = 0
  }
  revise(plan) {
    this.round = solve(this.entry, plan)
    this.report = assess(this.round)
    this.plan = plan
  }
  edit(changes) {
    if (this.phase !== 'edit') return
    let p = { ...this.plan, ...changes }
    if (!this.entry.mine) {
      p = shotPlan(this.entry.feed, p)
    }
    const before = this.report.hit
    this.revise(p)
    if (this.mode !== 'test' && this.report.hit && !before) this.emit('lock')
  }
  reset() {
    if (this.phase !== 'edit') return
    this.revise(this.entry.mine ? servicePlan(0) : shotPlan(this.entry.feed))
    this.emit('reset')
  }
  begin() {
    if (this.phase !== 'edit') return
    const r = this.round
    if (this.mode === 'rally' && this.report.legal) {
      const from = r.serve ? this.entry.red : this.entry.redAt(r.contact)
      r.reply = replyTo(r.outgoing, from, this.entry.seed)
      if (r.reply) {
        r.end = r.contact + r.reply.contact
        r.run = recoveryRun(r.reply, r.shot, r.serve)
      }
    }
    this.menu = null
    this.phase = r.serve ? 'play' : 'rewind'
    this.phaseAge = 0
    this.time = r.cue
    this.paused = false
    this.emit('start')
  }
  next() {
    if (this.mode === 'test' && this.test.length >= 6) {
      this.changeMode('test')
      return
    }
    this.previous = null
    const serve = this.mode === 'rally' && !this.myServe
    this.myServe = serve || this.mode === 'serve'
    this.streak = 0
    this.enter(opening(this.mode === 'test' ? this.lineup[this.test.length] : this.mode, this.seed(), serve))
  }
  again(keepPrevious = false) {
    const last = keepPrevious
      ? this.previous
      : {
          entry: this.entry,
          plan: this.plan,
          round: this.round,
          report: this.report,
          streak: this.priorStreak ?? this.streak,
          attempt: this.attempt,
        }
    if (!last || this.mode === 'test') return
    this.previous = null
    this.streak = last.streak
    this.enter(last.entry, true, last.plan)
    this.compare = last
    this.overlay = true
    this.attempt = last.attempt + 1
    this.emit('reset')
  }
  replay() {
    if (this.phase !== 'result') return
    this.menu = null
    this.time = this.round.start
    this.phase = 'film'
    this.paused = false
    this.phaseAge = 0
  }
  scrub(fraction) {
    const r = this.round
    this.phase = 'film'
    this.paused = true
    this.time = lerp(r.start, r.end, clamp(fraction))
    if (Math.abs(this.time - r.contact) < 1e-8) this.time = r.contact
  }
  finishFilm() {
    this.phase = 'result'
    this.time = this.round.contact
    this.paused = false
    this.phaseAge = 0
  }
  result() {
    const { entry, plan, round, report, streak, attempt } = this
    this.priorStreak = streak
    if (this.mode === 'test') {
      this.test.push(report.point)
      this.emit('score', this.test)
    }
    if (report.legal && this.mode === 'rally') {
      this.streak++
      this.best = Math.max(this.streak, this.best)
      this.emit('record', this.best)
    }
    if (round.reply) {
      const next = continuation(round.reply, round.run, this.seed())
      this.enter(next)
      this.previous = { entry, plan, round, report, streak, attempt }
      this.emit('opponent')
    } else {
      this.phase = 'result'
      this.paused = false
      this.time = round.contact
      this.phaseAge = 0
      this.emit(report.legal ? 'good' : 'miss')
    }
  }
  toggle() {
    if (this.menu) {
      this.menu = null
      return
    }
    if (this.phase === 'edit') this.begin()
    else if (this.phase === 'result') this.mode === 'test' ? this.next() : this.again()
    else this.paused = !this.paused
  }
  step(dt) {
    if (this.menu || this.paused) return
    this.phaseAge += dt
    const r = this.round
    if (this.phase === 'feed') {
      const old = this.time
      const speed = Math.min(0.78, r.cue / 0.63)
      if (old < 0 && old + dt * 0.9 >= 0) {
        this.time = (dt + old / 0.9) * speed
        this.emit('opponent')
      } else this.time += dt * (old < 0 ? 0.9 : speed)
      if (this.time >= r.cue) {
        this.time = r.cue
        this.phase = 'setup'
        this.phaseAge = 0
        this.emit('freeze')
      }
    } else if (this.phase === 'setup') {
      if (this.phaseAge >= 0.35) {
        this.phase = 'edit'
        this.phaseAge = 0
      }
    } else if (this.phase === 'rewind') {
      if (this.phaseAge > 0.285) {
        this.phase = 'play'
        this.phaseAge = 0
      }
    } else if (this.phase === 'play' || this.phase === 'film') {
      const prev = this.time
      const speed =
        this.phase === 'film'
          ? this.speed
          : Math.abs(prev - r.contact) < 0.079
            ? 0.26
            : prev < r.contact
              ? 0.79
              : 0.91
      this.time = Math.min(r.end, prev + dt * speed)
      if (r.shot && this.phase === 'play') {
        for (const step of r.shot.path.steps) {
          const plant = r.cue + step.t + step.duration
          if (prev < plant && plant <= this.time && step.from.distanceTo(step.dest) > 0.18) this.emit('plant')
        }
      }
      if (prev < r.contact - 0.13 && this.time >= r.contact - 0.13) this.emit('swish')
      if (prev < r.contact && this.time >= r.contact && r.outgoing) this.emit('hit', this.report)
      if (r.outgoing?.net) {
        const net = r.contact + r.outgoing.net.t
        if (prev < net && this.time >= net) this.emit('net')
      }
      if (this.time >= r.end) {
        if (this.phase === 'film') this.finishFilm()
        else this.result()
      }
    }
  }
  frame() {
    const r = this.round
    const f = frameAt(r, this.time, this.phase === 'edit')
    if (this.phase === 'setup') f.left = r.shot.poseAt(r.shot.when * smooth(this.phaseAge, 0, 0.35))
    if (this.phase === 'rewind') f.left = r.shot.poseAt(r.shot.when * (1 - smooth(this.phaseAge, 0, 0.285)))
    if (this.overlay && this.compare) {
      const past = this.compare.round
      const edit = this.phase === 'edit'
      const t = this.phase === 'result' ? past.contact : Math.min(this.time, past.end)
      if (this.phase === 'rewind')
        f.ghost = past.shot.poseAt(past.shot.when * (1 - smooth(this.phaseAge, 0, 0.285)))
      else if (this.phase === 'result' || this.phase === 'film' || edit || this.time >= r.cue)
        f.ghost = frameAt(past, t, edit).left
    }
    return f
  }
}
