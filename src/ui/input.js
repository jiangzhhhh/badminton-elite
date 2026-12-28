import { forehandArc } from '../core/rig.js'
import { V, clamp, lerp, smooth, diff } from '../core/math.js'
import { servicePlan } from '../core/service.js'

export function connect(canvas, ui, session, hud, view, audio, dirty, notify) {
  function close() {
    ui.tuning = null
    session.menu = null
  }
  function start() {
    close()
    session.toggle()
  }
  function jump() {
    if (session.phase !== 'edit' || session.entry.mine) return
    session.edit({ jump: !session.plan.jump, delay: 0 })
    if (ui.tuning) ui.tuning = 'feet'
  }
  function camera() {
    if (ui.orbit != null) {
      ui.angle = 0
      ui.orbit = null
      ui.recenter = true
      notify('已恢复默认视角')
      return
    }
    ui.angle = (ui.angle + 1) % 3
    notify(['侧后视角', '侧面视角', '后场视角'][ui.angle])
  }
  function tune(tab) {
    ui.tuning = ui.tuning === tab ? null : tab
  }
  function activate(id) {
    const game = session
    const p = game.plan
    if (id === 'control') start()
    else if (id === 'jump') jump()
    else if (id === 'reset') {
      close()
      game.reset()
      notify('已恢复初始姿势')
    } else if (id === 'next') {
      close()
      game.next()
    } else if (id === 'previous') {
      close()
      game.again(true)
    } else if (id === 'replay') {
      close()
      game.replay()
    } else if (id === 'rate')
      game.speed = game.speed === 0.4 ? 0.75 : game.speed === 0.75 ? 1 : game.speed === 1 ? 0.2 : 0.4
    else if (id === 'impact') {
      const r = game.round
      game.scrub((r.contact - r.start) / (r.end - r.start))
    } else if (id === 'exitFilm') game.finishFilm()
    else if (id === 'overlay') game.overlay = !game.overlay
    else if (id === 'camera') camera()
    else if (id === 'fullscreen') {
      const request = document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      request.catch(() => notify('当前浏览器不支持全屏'))
    } else if (id === 'sound') {
      ui.sound = !ui.sound
      audio.set(ui.sound)
      audio.unlock()
      try {
        localStorage.setItem('aeris.sound', ui.sound ? 'on' : 'off')
      } catch {}
      notify(ui.sound ? '音效已开启' : '音效已关闭')
    } else if (id === 'modes' || id === 'help') {
      close()
      game.menu = id
    } else if (id === 'close' || id === 'closeHelp') close()
    else if (id.startsWith('mode-')) {
      close()
      game.changeMode(id.slice(5))
    } else if (id.startsWith('serve')) game.revise(servicePlan(+id.at(-1)))
    else if (id === 'adjust') ui.tuning = ui.tuning ? null : 'arm'
    else if (id.startsWith('tab-')) ui.tuning = id.slice(4)
    else if (id === 'advance' || id === 'backstep')
      game.edit({ step: clamp(p.step + (id === 'advance' ? 0.1 : -0.1), -2.4, 2.4) })
    else if (['arm', 'feet', 'body', 'hold', 'draw'].includes(id)) tune(id === 'arm' ? 'reach' : id)
    else if (id === 'court') close()
    if (!['court', 'panel', 'control', 'slider', 'scrub'].includes(id)) audio.emit('tap')
    dirty()
  }
  function update(d, x, y) {
    const plan = d.plan,
      dx = x - d.x,
      dy = y - d.y
    if (d.id === 'court' && d.orbit != null) {
      ui.orbit = clamp(d.orbit + dx / (ui.width * 0.43), 0, 2)
    } else if (d.id === 'slider') {
      const { min, max, x0, x1, key } = d.zone
      let value = min + (max - min) * clamp((x - x0) / (x1 - x0))
      if (min < 0 && max > 0 && Math.abs(value) < 0.013 * (max - min)) value = 0
      const natural =
        key === 'height'
          ? { reach: clamp(d.reach.x + forehandArc(value) - forehandArc(d.reach.y), -0.29, 1.16) }
          : {}
      session.edit({ [key]: value, ...natural, ...(session.entry.mine ? { key: -1 } : {}) })
    } else if (d.id === 'scrub') {
      session.scrub(
        Math.abs(x - d.zone.hit) < 7 * ui.scale ? d.zone.target : (x - d.zone.x0) / (d.zone.x1 - d.zone.x0)
      )
    } else if (session.phase === 'edit') {
      const q = d.pixels
      if (d.id === 'feet' || d.id === 'advance' || d.id === 'backstep') {
        const delta = d.rear ? (-dy / q) * 1.48 : view.translateX(d.anchor, dx)
        session.edit({
          step: clamp(plan.step + delta, -2.4, 2.4),
          lane: d.rear ? clamp(plan.lane + dx / q, -1.2, 1.2) : plan.lane,
        })
      }
      if (d.id === 'body')
        session.edit({
          lean: clamp(plan.lean + (dx / q) * 1.65, -0.2, 0.59),
          bend: clamp(plan.bend + (dy / q) * 0.69, 0, 0.264),
        })
      if (d.id === 'arm') {
        const [sx, sy] = view.project(d.anchor)
        const move = diff(view.intersect(sx + dx, sy + dy, d.anchor), d.anchor)
        const delta = d.rear ? dx / q : clamp(move.x, -2, 2)
        const height = clamp(d.reach.y + (d.rear ? -dy / q : move.y), -0.92, 1.145)
        const arc = forehandArc(height) - forehandArc(d.reach.y)
        const side = lerp(arc, delta, smooth(Math.abs(delta), 0, Math.max(0.005, Math.abs(arc))))
        session.edit({ reach: clamp(d.reach.x + side, -0.29, 1.16), height })
      }
      if (d.id === 'draw')
        session.edit({
          power: clamp(plan.power - (dx / q) * 0.82, 0.39, 1.25),
          open: clamp(plan.open - (dy / q) * 43, 21, 61),
          key: -1,
        })
      if (d.id === 'hold') session.edit({ drop: clamp(plan.drop - (dy / q) * 0.62, 1.13, 1.36), key: -1 })
    }
    dirty()
  }
  function point(e) {
    const box = canvas.getBoundingClientRect()
    return [((e.clientX - box.left) * ui.width) / box.width, ((e.clientY - box.top) * ui.height) / box.height]
  }
  function find(x, y) {
    const nearby = hud.pick(x, y)
    if (nearby) return nearby
    if (session.phase === 'edit' && !session.entry.mine && !session.menu) {
      const pos = session.frame().left
      const [cx, cy] = view.project(pos.pelvis),
        [sx, sy] = view.project(pos.r)
      const [fx, fy] = view.project(pos.pelvis.clone().setY(0))
      if (Math.abs(x - fx) < 67 * ui.scale && y > fy - 56 * ui.scale && y < fy + 28 * ui.scale)
        return { id: 'feet' }
      if (Math.hypot(x - (sx + cx) * 0.5, y - (sy + cy) * 0.5) < 48 * ui.scale) return { id: 'body' }
    }
    return { id: 'court' }
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || ui.drag || !ui.scale) return
    e.preventDefault()
    audio.unlock()
    const [x, y] = point(e)
    const zone = find(x, y)
    const a = session.frame().left
    const [, py] = view.project(a.pelvis)
    const [, py1] = view.project(a.pelvis.clone().add(V(0, 0.1)))
    const rear =
      ui.orbit != null ? ui.orbit > 1.55 : ui.angle === 2 || (ui.angle === 0 && ui.width / ui.height < 0.86)
    const pixels = Math.max(38, Math.abs(py - py1) * 10)
    const d = (ui.drag = {
      x,
      y,
      id: zone.id,
      zone,
      pointer: e.pointerId,
      phase: session.phase,
      plan: session.plan,
      anchor: a.bat.p,
      reach: session.round.shot?.aim.target,
      pixels,
      rear,
    })
    if (
      zone.id === 'court' &&
      !ui.tuning &&
      !session.menu &&
      ['edit', 'result', 'film'].includes(session.phase)
    ) {
      d.orbit = ui.orbit ?? (rear ? 2 : ui.angle === 1 ? 0 : 1)
    }
    canvas.setPointerCapture(e.pointerId)
    if (zone.id === 'slider' || zone.id === 'scrub') update(d, x, y)
    dirty()
  })
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = point(e),
      d = ui.drag
    if (!d) {
      if (!ui.scale) return
      if (e.pointerType === 'mouse') {
        const id = find(x, y).id
        canvas.style.cursor = ['arm', 'body', 'feet', 'hold', 'draw', 'slider', 'scrub'].includes(id)
          ? 'grab'
          : ['court', 'panel'].includes(id)
            ? 'default'
            : 'pointer'
      }
      return
    }
    if (e.pointerId !== d.pointer || d.phase !== session.phase) return
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < 5) return
    if (
      d.orbit == null &&
      !['arm', 'body', 'feet', 'hold', 'draw', 'slider', 'scrub', 'backstep', 'advance'].includes(d.id)
    ) {
      if (Math.hypot(x - d.x, y - d.y) > 16) d.cancelled = true
      return
    }
    d.moved = true
    ui.pending = { d, x, y }
  })
  function flush() {
    const pending = ui.pending
    ui.pending = null
    if (pending && pending.d === ui.drag && pending.d.phase === session.phase)
      update(pending.d, pending.x, pending.y)
  }
  canvas.addEventListener('pointerup', (e) => {
    const d = ui.drag
    if (!d || e.pointerId !== d.pointer) return
    flush()
    ui.drag = null
    dirty()
    if (d.phase === session.phase && !d.moved && !d.cancelled) activate(d.id)
  })
  canvas.onlostpointercapture = (e) => {
    if (ui.drag?.pointer === e.pointerId) {
      ui.drag = null
      ui.pending = null
      dirty()
    }
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const k = e.key.toLowerCase()
    if (
      ![
        ' ',
        'enter',
        'escape',
        '?',
        'v',
        'j',
        'r',
        'a',
        'd',
        'w',
        's',
        'arrowleft',
        'arrowright',
        'arrowup',
        'arrowdown',
      ].includes(k)
    )
      return
    e.preventDefault()
    audio.unlock()
    if (k === 'escape') {
      if (session.phase === 'film' && !session.menu) session.finishFilm()
      close()
    } else if (session.menu) return
    else if (k === ' ' || k === 'enter') start()
    else if (k === '?') activate('help')
    else if (k === 'v') camera()
    else if (k === 'j') jump()
    else if (k === 'r') {
      if (session.phase === 'result') session.again()
      else session.reset()
    } else if (session.phase === 'film' && (k === 'arrowleft' || k === 'arrowright')) {
      const r = session.round
      session.scrub((session.time - r.start + (k === 'arrowleft' ? -0.016667 : 0.016667)) / (r.end - r.start))
    } else if (session.phase === 'edit') {
      const dir = ['a', 'arrowleft', 's', 'arrowdown'].includes(k) ? -1 : 1
      const pl = session.plan
      if (session.entry.mine) {
        if (['a', 'd', 'arrowleft', 'arrowright'].includes(k))
          session.edit({ power: clamp(pl.power + dir * 0.025, 0.39, 1.25), key: -1 })
        else session.edit({ open: clamp(pl.open + dir, 21, 61), key: -1 })
      } else if (k === 'a' || k === 'd') session.edit({ step: clamp(pl.step + dir * 0.08, -2.4, 2.4) })
      else if (['arrowright', 'arrowleft'].includes(k))
        session.edit({ reach: clamp(pl.reach + dir * 0.05, -0.29, 1.16) })
      else {
        const height = clamp(pl.height + dir * 0.065, -0.92, 1.145)
        const reach = clamp(
          session.round.shot.aim.target.x + forehandArc(height) - forehandArc(pl.height),
          -0.29,
          1.16
        )
        session.edit({ height, reach })
      }
    }
    dirty()
  })
  return flush
}
