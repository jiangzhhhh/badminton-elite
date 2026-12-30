import { forehandArc } from '../core/rig.js'
import { V, clamp } from '../core/math.js'
import { servicePlan } from '../core/service.js'
import { branches, tools, dragPose, rearView } from './gestures.js'

export function connect(canvas, ui, session, hud, view, audio, dirty, notify) {
  function close() {
    ui.branch = null
    session.menu = null
  }
  function start() {
    close()
    session.toggle()
  }
  function jump() {
    if (session.phase !== 'edit' || session.entry.mine) return
    session.edit({ jump: !session.plan.jump, delay: 0 })
    ui.branch = null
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
  function activate(id) {
    const game = session
    if (!(id in branches)) ui.branch = null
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
      if (id === 'mode-studio') location.search = '?mode=studio'
      else game.changeMode(id.slice(5))
    } else if (id.startsWith('serve')) game.revise(servicePlan(+id.at(-1)))
    else if (id in branches) ui.branch = ui.branch === id ? null : id
    else if (id === 'court') close()
    if (!['court', 'panel', 'control', 'scrub'].includes(id)) audio.emit('tap')
    dirty()
  }

  function update(d, x, y) {
    d.tip = [x, y]
    if (d.id === 'court' && d.orbit != null) {
      ui.orbit = clamp(d.orbit + (x - d.x) / (ui.width * 0.43), 0, 2)
    } else if (d.id === 'scrub') {
      session.scrub(
        Math.abs(x - d.zone.hit) < 7 * ui.scale ? d.zone.target : (x - d.zone.x0) / (d.zone.x1 - d.zone.x0)
      )
    } else if (session.phase === 'edit' && d.id in tools) {
      session.edit(dragPose(d, x, y, view, session.entry.feed))
    }
    dirty()
  }
  function point(e) {
    const box = canvas.getBoundingClientRect()
    return [((e.clientX - box.left) * ui.width) / box.width, ((e.clientY - box.top) * ui.height) / box.height]
  }
  function find(x, y, pointerType) {
    const hit = hud.pick(x, y)
    if (hit) return hit
    // A finger anywhere on the scene orbits it. Mouse and pen users can
    // still grab a racket, shoulder, shuttle or pair of shoes directly.
    if (pointerType !== 'touch' && session.phase === 'edit' && !session.menu) {
      const target = hud.parts.find((b) => Math.abs(b.x - x) <= b.w / 2 && Math.abs(b.y - y) <= b.h / 2)
      if (target) return target
    }
    return { id: 'court' }
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || ui.drag || !ui.scale) return
    e.preventDefault()
    audio.unlock()
    const [x, y] = point(e)
    const zone = find(x, y, e.pointerType)
    const a = session.frame().left
    const [, py] = view.project(a.pelvis)
    const [, py1] = view.project(a.pelvis.clone().add(V(0, 0.1)))
    const rear = rearView(ui)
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
      scale: ui.scale,
      tip: [x, y],
      rear,
    })
    if (zone.id === 'court' && !session.menu && ['edit', 'result', 'film'].includes(session.phase)) {
      d.orbit = ui.orbit ?? (rear ? 2 : ui.angle === 1 ? 0 : 1)
    }
    canvas.setPointerCapture(e.pointerId)
    if (zone.id === 'scrub') update(d, x, y)
    dirty()
  })
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = point(e),
      d = ui.drag
    if (!d) {
      if (!ui.scale) return
      if (e.pointerType === 'mouse') {
        const id = find(x, y, e.pointerType).id
        canvas.style.cursor =
          id in tools || id === 'scrub' ? 'grab' : ['court', 'panel'].includes(id) ? 'default' : 'pointer'
      }
      return
    }
    if (e.pointerId !== d.pointer || d.phase !== session.phase) return
    const threshold = d.zone.pull && !(d.id in branches) ? 2.5 : 5
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < threshold) return
    if (d.orbit == null && !(d.id in tools) && d.id !== 'scrub') {
      if (Math.hypot(x - d.x, y - d.y) > 16) d.cancelled = true
      return
    }
    if (!d.moved && (d.id === 'court' || d.id in branches)) ui.branch = null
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
  function cancel() {
    if (!ui.drag) return
    ui.drag = null
    ui.pending = null
    dirty()
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (ui.drag?.pointer === e.pointerId) cancel()
  }
  window.addEventListener('blur', cancel)
  canvas.oncontextmenu = (e) => e.preventDefault()
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || ui.drag) return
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
