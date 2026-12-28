import { Paint, lime, ice, white, ink } from './paint.js'
import { impactLens } from './impact.js'
import { trace, controls } from './court.js'
import { tools } from './gestures.js'
import { sheet } from './panels.js'
import { V, clamp, smooth } from '../core/math.js'
import { SERVES } from '../core/service.js'

function sunlight(p, view) {
  // Align the soft optical bloom to the same ray as the panorama. Moving
  // around the court changes its screen position and apparent angular size.
  const eye = view.camera.position
  const [x, y, z] = view.project(V(0.868, 0.0718, -0.496).multiplyScalar(48).add(eye))
  const radius = p.h * view.camera.projectionMatrix.elements[5] * 0.06
  if (z > 1 || x < -radius || x > p.w + radius || y < -radius || y > p.h + radius) return
  p.g.save()
  p.g.globalCompositeOperation = 'screen'
  p.glow(x, y, radius, '#ffba56', 0.19)
  p.glow(x, y, radius * 0.44, '#ffe164', 0.24)
  p.g.restore()
}

function logo(p, x, y, tiny) {
  const c = p.g,
    u = p.u
  c.save()
  c.translate(x, y)
  c.scale(u, u)
  c.fillStyle = lime
  c.fill(new Path2D('M0 12 L20 -14 H29 L10 12Z M16 12L30 -7L33 2L25 12Z M29 12L34 5L37 12Z'))
  c.restore()
  if (!tiny) {
    c.save()
    c.translate(x + 46 * u, y)
    c.transform(1, 0, -0.18, 1, 0, 0)
    c.font = '900 ' + 25 * u + 'px Arial, sans-serif'
    c.textAlign = 'left'
    c.textBaseline = 'middle'
    c.fillStyle = white
    c.lineWidth = 0.75 * u
    c.strokeStyle = white
    c.strokeText('AERIS', 0, 0)
    c.fillText('AERIS', 0, 0)
    c.restore()
  }
}
function header(p, game, ui) {
  const { w, u, pad, tiny, short } = p
  const top = p.top + (short ? 11 : 18) * u
  const curve = short ? 38 : 42
  logo(p, pad, top, tiny)
  const x = pad + (tiny ? 52 : 143) * u
  p.line(
    [
      [x, top - 11 * u],
      [x, top + 11 * u],
    ],
    '#ffffff50',
    u
  )
  const ww = p.text(game.modeName, x + 17 * u, top, 16, white, 650)
  p.icon('down', x + ww + 35 * u, top, 15, lime, 2.7)
  p.zone('modes', x + ww / 2 + 24 * u, top, ww + 58 * u, 48 * u)
  let left = w - p.right
  const item = (id, icon, on = false) => {
    p.button(id, left - (curve * u) / 2, top, curve, null, icon, on ? 'on' : 'plain', curve)
    left -= Math.max(44, (curve + 10) * u)
  }
  if (!tiny && document.fullscreenEnabled) item('fullscreen', document.fullscreenElement ? 'restore' : 'full')
  item('help', 'help')
  if (w > 355) item('sound', ui.sound ? 'sound' : 'mute')
  item('camera', 'camera', !!ui.angle || ui.orbit != null)
  const start = x + ww + 57 * u
  // On a short landscape screen the comparison shares the top row.
  const inline = short && (game.compare || game.previous)
  if (inline) {
    p.compareAt = [left - 69 * u, top]
    left -= 146 * u
  } else {
    p.compareAt = [w - p.right - 68 * u, p.top + (tiny ? (game.entry.mine ? 199 : 145) : 76) * u]
  }
  p.headerRoom = [start, left, top]
  const below = tiny && !short
  if (left - start > 77 * u || below) {
    const center = below ? w - p.right : left - Math.min(127 * u, (left - start) / 2)
    const y = below ? top + 54 * u : top
    let text
    if (game.mode === 'test') {
      const score = game.test.reduce((n, a) => n + a, 0)
      text = Math.min(6, game.test.length + (game.phase === 'result' ? 0 : 1)) + ' / 6     ' + score + ' 分'
    } else if (game.mode === 'rally') {
      text = game.streak + ' 连击' + (tiny || left - start < 170 * u ? '' : '    最佳 ' + game.best)
    }
    if (text) {
      const sx = below ? center - p.width(text, 14) : center - p.width(text, 14) / 2 + 7 * u
      p.shadow()
      for (let i = 0; i < 3; i++) {
        const a = sx + (-20 + i * 5) * u
        p.line(
          [
            [a - 4 * u, y + 6 * u],
            [a + u, y - 6 * u],
          ],
          game.streak > i || i === 0 ? lime : '#f6ffd696',
          2.6 * u
        )
      }
      p.text(text, sx, y, 14, white, 650)
      if (below && game.phase === 'edit') {
        p.grips.blocked.push({ x: sx + (center - sx) / 2 - 12 * u, y, w: center - sx + 24 * u, h: 24 * u })
      }
      p.shadow(false)
    }
  }
}

function title(p, game) {
  const { pad, u, tiny, short, w } = p
  const { phase, round: r, entry, paused } = game
  const edit = phase === 'edit',
    result = phase === 'result'
  const mine = entry.mine
  const y = p.top + (short ? 62 : 85) * u
  const type = mine ? '正手发球' : entry.feed.type
  const state = paused
    ? '已暂停'
    : result
      ? game.report.actual.title
      : phase === 'film'
        ? '慢动作'
        : edit
          ? mine
            ? '准备发球'
            : entry.source
              ? '接发准备'
              : '回球准备'
          : phase === 'feed'
            ? '对手来球'
            : phase === 'setup'
              ? '预演击球点'
              : phase === 'rewind'
                ? '准备'
                : '进行中'
  p.shadow(true)
  const col = edit ? lime : white
  if (edit || paused) p.icon('pause', pad + 8 * u, y, 15, col, 4.5)
  else p.circle(pad + 6 * u, y, 4 * u, result ? ice : lime)
  p.text(state, pad + 21 * u, y, 13, col, 700)
  if (!short && !tiny) {
    const text = result && game.mode === 'test' ? '+' + game.report.point + ' 分' : type
    p.text(text, pad, y + 35 * u, 30, white, 750)
  } else p.text(type, pad + 86 * u, y, 15, white, 700)
  if (edit) {
    const width = (short || tiny ? 156 : 134) * u
    const h = (short || tiny ? 26 : 70) * u
    p.grips.blocked.push({ x: pad + width / 2, y: y + h / 2 - 13 * u, w: width, h })
  }
  p.shadow(false)
  if (mine && edit) {
    const [start, end, row] = p.headerRoom
    const inline = end - start >= 232 * u
    const sw = inline ? Math.min((end - start) / 3, 92 * u) : (tiny ? 82 : 92) * u
    const sx = inline ? clamp(w / 2, start + 1.5 * sw, end - 1.5 * sw) : w / 2
    const sy = inline ? row : tiny && !short ? y + 52 * u : y + 8 * u
    for (const [j, opt] of SERVES.entries()) {
      p.button(
        'serve' + j,
        sx + (j - 1) * sw,
        sy,
        sw / u - 6,
        opt.name,
        null,
        r.plan.key === j ? 'main' : 'plain',
        40
      )
    }
  }
  if (game.compare && (edit || result || phase === 'film')) {
    const [x, top] = p.compareAt
    p.button('overlay', x, top, 134, '上次对照', 'compare', game.overlay ? 'on' : 'plain', 39)
    if (game.overlay && !tiny && !short) {
      p.shadow()
      const { title, value } = game.compare.report.actual
      const text = '上次  ' + title + '  ' + value
      p.text(text, w - p.right, top + 39 * u, 14, '#aaefff', 650, 'right')
      if (edit) {
        const width = p.width(text, 14, 650)
        p.grips.blocked.push({ x: w - p.right - width / 2, y: top + 39 * u, w: width, h: 24 * u })
      }
      p.shadow(false)
    }
  }
  if (game.previous && edit) {
    const [x, top] = p.compareAt
    p.button('previous', x, top, 137, '重练上一拍', 'rewind', 'plain', 39)
  }
}
function playback(p, game, bottom) {
  const { u, w, pad, tiny } = p
  const { round: r, time } = game
  const x = pad + 23 * u,
    y = bottom
  const end = w - p.right - 122 * u
  p.button('control', x, y, 46, null, game.paused ? 'play' : 'pause', 'main', 46)
  p.button(
    'rate',
    w - p.right - 83 * u,
    y,
    62,
    game.speed.toFixed(2).replace(/0$/, '') + '×',
    null,
    'plain',
    42
  )
  p.button('exitFilm', w - p.right - 21 * u, y, 42, null, 'close', 'plain', 42)
  const left = x + 44 * u
  const k = clamp((time - r.start) / (r.end - r.start))
  const at = left + k * (end - left),
    hit = left + ((r.contact - r.start) / (r.end - r.start)) * (end - left)
  p.line(
    [
      [left, y],
      [end, y],
    ],
    '#d9ebff6e',
    4 * u
  )
  p.line(
    [
      [left, y],
      [at, y],
    ],
    lime,
    4 * u
  )
  p.line(
    [
      [hit, y - 8 * u],
      [hit, y + 8 * u],
    ],
    white,
    2 * u
  )
  p.circle(at, y, 8 * u, white, ink, 1.5 * u)
  const cue = game.report.hit ? '触球' : '最近点'
  const span = p.width(cue, 12) + 24 * u
  p.box(hit - span / 2, y - 43 * u, span, 28 * u, 14 * u, '#0c263aed', '#aff1fb72', u)
  p.text(cue, hit, y - 29 * u, 12, white, 600, 'center')
  if (!tiny)
    p.text(
      (time - r.contact >= 0 ? '+' : '') + (time - r.contact).toFixed(2) + ' s',
      left,
      y - 25 * u,
      13,
      white,
      600
    )
  const target = (r.contact - r.start) / (r.end - r.start)
  p.zone('scrub', (left + end) / 2, y, end - left + 18, 40 * u, { x0: left, x1: end, target, hit })
  p.zone('impact', hit, y - 32 * u, span + 12 * u, 34 * u)
}
function dock(p, game) {
  const { u, w, tiny, short } = p
  const y = p.bottom
  const edit = game.phase === 'edit',
    result = game.phase === 'result'
  if (game.phase === 'film') {
    playback(p, game, y)
    return
  }
  let right = w - p.right
  const add = (key, width, text, icon, style = 'plain', height = 49) => {
    const x = right - (width * u) / 2
    p.button(key, x, y, width, text, icon, style, height)
    right -= (width + (short ? 8 : 12)) * u
  }
  if (edit || result) {
    if (edit) {
      add('control', tiny ? 111 : 138, game.entry.mine ? '发球' : '挥拍', 'play', 'main', short ? 54 : 60)
      if (!game.entry.mine) {
        add('jump', tiny ? 80 : 96, '起跳', 'jump', game.plan.jump ? 'on' : 'plain')
      }
      add('reset', 49, null, 'retry')
    } else {
      const test = game.mode === 'test'
      const passed = game.report.legal
      const next = test && game.test.length === 6 ? '再挑战' : '下一球'
      if (test || passed) add('next', 130, next, 'arrow', 'main', 56)
      else add('control', 136, '同球重练', 'retry', 'main', 56)
      if (!test) add(passed ? 'control' : 'next', 109, passed ? '重练' : next, passed ? 'retry' : 'arrow')
      add('replay', tiny ? 52 : 103, tiny ? null : '回放', 'replay')
    }
  } else {
    const waiting = game.paused
    add(
      'control',
      waiting ? 112 : 50,
      waiting ? '继续' : null,
      waiting ? 'play' : 'pause',
      waiting ? 'main' : 'plain',
      50
    )
  }
}
export class HUD extends Paint {
  draw(game, ui, view, frame, time) {
    const w = ui.width,
      h = ui.height
    const scale = clamp(Math.min(w / 1110, h / 796), 0.8, 1.55)
    this.begin(w, h, scale)
    this.pressed = ui.drag?.id
    this.short = h < 540 && w > h
    this.tiny = w < 630
    this.parts = []
    const margin = (this.short ? 22 : this.tiny ? 21 : 32) * scale
    const safe = ui.insets
    this.pad = Math.max(margin, safe.left + 6)
    this.right = Math.max(margin, safe.right + 6)
    this.top = Math.max(margin, safe.top + 12)
    this.bottom = h - Math.max(margin, safe.bottom + 9) - (this.short ? 18 : 29) * scale
    this.grips = {
      u: scale,
      left: safe.left + 9,
      right: w - safe.right - 9,
      top: this.top + (this.short ? 11 : 18) * scale + Math.max(22, 23 * scale) + 5,
      bottom: h - safe.bottom - 12,
      blocked: [],
      avoid: [],
      path: [],
    }
    const pulse = ui.reduced ? 0.5 : 0.5 + 0.5 * Math.cos(time * 0.0045)
    const c = this.g
    sunlight(this, view)
    const rotating = ui.drag?.moved && ui.drag.orbit != null
    const pulling = game.phase === 'edit' && ui.drag?.moved && ui.drag.id in tools
    if (!rotating && !pulling) {
      this.gradient(0, Math.min(h * 0.28, 208 * scale), '#041221dc', '#05142600')
      this.gradient(h - 106 * scale, h, '#04132300', '#030e1caf')
    }
    trace(this, view.project, game, frame, pulse, ui)
    if (rotating) return
    if (pulling) return controls(this, view.project, game, frame, ui)
    impactLens(this, game)
    header(this, game, ui)
    title(this, game)
    dock(this, game)
    this.grips.blocked.push(...this.targets)
    controls(this, view.project, game, frame, ui)
    if (game.menu) sheet(this, game)
    if (ui.toast) {
      const interval = (time - ui.toast.t) / 1000
      if (interval < 1.4) {
        c.globalAlpha = 1 - smooth(interval, 1.1, 1.4)
        const width = this.width(ui.toast.text, 15) + 48 * scale
        this.box((w - width) / 2, h * 0.184, width, 42 * scale, 21 * scale, ink, '#ffffff5c')
        this.text(ui.toast.text, w / 2, h * 0.184 + 21 * scale, 15, white, 600, 'center')
        c.globalAlpha = 1
      }
    }
  }
}
