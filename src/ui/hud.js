import { Paint, lime, ice, fire, white, ink } from './paint.js'
import { impactLens } from './impact.js'
import { trace, controls } from './court.js'
import { sheet, slider } from './panels.js'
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
  const top = pad + (short ? 11 : 18) * u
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
  let left = w - pad
  const item = (id, icon, on = false) => {
    p.button(id, left - (curve * u) / 2, top, curve, null, icon, on ? 'on' : 'plain', curve)
    left -= (curve + 10) * u
  }
  if (!tiny && document.fullscreenEnabled) item('fullscreen', document.fullscreenElement ? 'restore' : 'full')
  item('help', 'help')
  if (w > 355) item('sound', ui.sound ? 'sound' : 'mute')
  item('camera', 'camera', !!ui.angle || ui.orbit != null)
  const enough = left > x + ww + 210 * u
  if (enough || tiny) {
    const center = tiny ? w - pad : left - Math.min(127 * u, (left - x - ww - 100 * u) * 0.52)
    const y = tiny ? top + 54 * u : top
    let text
    if (game.mode === 'test') {
      const score = game.test.reduce((n, a) => n + a, 0)
      text = Math.min(6, game.test.length + (game.phase === 'result' ? 0 : 1)) + ' / 6     ' + score + ' 分'
    } else if (game.mode === 'rally') {
      text = game.streak + ' 连击' + (tiny ? '' : '    最佳 ' + game.best)
    }
    if (text) {
      const sx = tiny ? center - p.width(text, 14) / 2 - 27 * u : center - p.width(text, 14) / 2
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
  const y = pad + (short ? 62 : 85) * u
  const type = mine ? '正手发球' : entry.feed.type
  const state = paused
    ? '已暂停'
    : result
      ? '击球复盘'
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
  p.shadow(false)
  if (mine && edit) {
    const sw = (tiny ? 82 : 92) * u,
      sy = tiny ? y + 52 * u : y + 8 * u
    for (const [j, opt] of SERVES.entries()) {
      p.button(
        'serve' + j,
        w / 2 + (j - 1) * sw,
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
    const x = w - pad - 67 * u
    const top = pad + (short ? 63 : 76) * u + (tiny ? 44 * u : 0)
    p.button('overlay', x, top, 134, '上次对照', 'compare', game.overlay ? 'on' : 'plain', 39)
    if (game.overlay && !tiny && !short) {
      p.shadow()
      const { title, value } = game.compare.report.actual
      p.text('上次  ' + title + '  ' + value, w - pad, top + 39 * u, 14, '#aaefff', 650, 'right')
      p.shadow(false)
    }
  }
  if (game.previous && edit) {
    const x = w - pad - 68 * u
    const top = pad + (short ? 63 : 76) * u
    const yy = tiny ? top + 44 * u : top
    p.button('previous', x, yy, 137, '重练上一拍', 'rewind', 'plain', 39)
  }
}
function diagnostic(p, game, ui, bottom) {
  const { u, pad, tiny, short, w } = p
  const { report, phase, round, entry, plan } = game
  const result = phase === 'result'
  const complete = game.mode === 'test' && game.test.length === 6 && result
  let { title, value, text, tone } = result ? report.actual : report.forecast
  const drag = ui.drag?.id
  if (complete) {
    title = '挑战得分'
    value = game.test.reduce((a, v) => a + v, 0) + ' / 600'
    text = '有效回球 ' + game.test.filter((n) => n > 0).length + ' / 6   ·   本机最佳 ' + ui.high
  } else if (phase === 'edit' && game.mode === 'test') {
    title = '第 ' + (game.test.length + 1) + ' 球'
    value = ''
    tone = 'good'
    text = '本轮隐藏预测，挥拍后查看得分'
  } else if (
    phase === 'edit' &&
    drag &&
    ['feet', 'advance', 'backstep', 'body', 'arm', 'draw', 'hold'].includes(drag)
  ) {
    const angle = Math.round((plan.lean * 180) / Math.PI)
    if (drag === 'body')
      text =
        (angle < 0 ? '后倾 ' : '前倾 ') +
        Math.abs(angle) +
        '°   /   屈膝下沉 ' +
        Math.round(plan.bend * 100) +
        ' cm'
    if (drag === 'feet') {
      const dist = round.shot.poseAt(round.shot.when).pelvis.x - entry.start.x
      text =
        (plan.step < 0 ? '后撤 ' : '上步 ') +
        Math.abs(plan.step).toFixed(2) +
        ' m   /   预计移动 ' +
        Math.abs(dist).toFixed(2) +
        ' m'
    }
    if (drag === 'arm')
      text =
        '拍头高度 ' +
        round.shot.poseAt(round.shot.when).bat.p.y.toFixed(2) +
        ' m   /   ' +
        (plan.height > 0.58 ? '上手挥拍' : plan.height < -0.05 ? '低手挑球' : '中位挥拍')
    if (drag === 'draw')
      text = '引拍 ' + Math.round(plan.power * 80) + '%   /   拍面仰角 ' + Math.round(plan.open) + '°'
    if (drag === 'hold') text = '放球高度 ' + plan.drop.toFixed(2) + ' m'
  } else if (phase === 'edit' && ui.tuning && round.shot?.hit) {
    const slice = Math.round(report.cut * 100)
    text = '出球 ' + report.speed + ' km/h   /   切向占比 ' + slice + '%'
    if (ui.tuning === 'body')
      text = '拍头 ' + Math.round(round.shot.hit.speed * 3.6) + ' km/h   /   出球 ' + report.speed + ' km/h'
  }
  const color = tone === 'good' ? lime : fire
  const cy = tiny ? bottom - 79 * u : bottom
  const x = pad
  p.shadow()
  p.line(
    [
      [x, cy - 25 * u],
      [x, cy + 25 * u],
    ],
    color,
    3 * u
  )
  let tx = x + 15 * u
  const compact = short || (w / u < 930 && !tiny)
  const size = compact ? 22 : 26
  tx += p.text(title, tx, cy - 13 * u, size, white, 750)
  if (value) p.text(value, tx + 12 * u, cy - 14 * u, compact ? 23 : 29, color, 800)
  const font = p.width(text, 15, 500) > (tiny ? w - 2 * pad - 25 * u : w * 0.47) ? 13 : 15
  p.text(text, x + 15 * u, cy + 18 * u, font, '#ecf5f9', 500)
  if (result && !tiny && !complete && report.hit && !short) {
    const sub = report.contact
    p.text(sub, x + 15 * u, cy - 51 * u, 14, '#c8d9e6', 550)
  }
  p.shadow(false)
}
function playback(p, game, bottom) {
  const { u, w, pad, tiny } = p
  const { round: r, time } = game
  const x = pad + 23 * u,
    y = bottom
  const end = w - pad - 122 * u
  p.button('control', x, y, 46, null, game.paused ? 'play' : 'pause', 'main', 46)
  p.button('rate', w - pad - 83 * u, y, 62, game.speed.toFixed(2).replace(/0$/, '') + '×', null, 'plain', 42)
  p.button('exitFilm', w - pad - 21 * u, y, 42, null, 'close', 'plain', 42)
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
function dock(p, game, ui) {
  const { u, w, h, pad, tiny, short } = p
  const y = h - pad - (short ? 18 : 29) * u
  const edit = game.phase === 'edit',
    result = game.phase === 'result'
  if (game.phase === 'film') {
    playback(p, game, y)
    return
  }
  let right = w - pad
  const add = (key, width, text, icon, style = 'plain', height = 49) => {
    const x = right - (width * u) / 2
    p.button(key, x, y, width, text, icon, style, height)
    right -= (width + (short ? 8 : 12)) * u
  }
  if (edit || result) {
    diagnostic(p, game, ui, y)
    if (edit) {
      add('control', tiny ? 111 : 138, game.entry.mine ? '发球' : '挥拍', 'play', 'main', short ? 54 : 60)
      if (!game.entry.mine) {
        add('jump', tiny ? 80 : 96, '起跳', 'jump', game.plan.jump ? 'on' : 'plain')
      }
      add('adjust', tiny ? 49 : 96, tiny ? null : '调节', 'adjust', ui.tuning ? 'on' : 'plain')
      add('reset', 49, null, 'retry')
      if (game.plan.jump && !ui.tuning) {
        const width = 235 * u,
          x = w - pad - width
        const sy = y - (tiny ? 200 : 92) * u
        p.box(x, sy, width, 58 * u, 15 * u, '#071d2beb', '#ffffff44')
        slider(p, x + 17 * u, sy + 19 * u, width - 34 * u, ui.sliders.jump, game.plan.delay)
      }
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
    const recent =
      game.phase === 'feed' ? game.previous?.report : game.time >= game.round.contact ? game.report : null
    if (recent) {
      const t = recent.hit ? recent.actual.value : recent.actual.title
      p.shadow()
      p.text(t, pad, y - 12 * u, 25, white, 750)
      p.text(recent.hit ? recent.contact : recent.actual.text, pad, y + 16 * u, 14, ice, 550)
      p.shadow(false)
    }
  }
}
export class HUD extends Paint {
  draw(game, ui, view, frame, time) {
    const w = ui.width,
      h = ui.height
    const scale = clamp(Math.min(w / 1110, h / 796), 0.8, 1.55)
    this.begin(w, h, scale)
    this.pressed = ui.drag?.id
    this.short = h < 540
    this.tiny = w < 630
    this.pad = (this.short ? 22 : this.tiny ? 21 : 32) * scale
    const pulse = ui.reduced ? 0.5 : 0.5 + 0.5 * Math.cos(time * 0.0045)
    const c = this.g
    sunlight(this, view)
    const top = Math.min(h * 0.28, 208 * scale)
    this.gradient(0, top, '#041221dc', '#05142600')
    const depth = (this.tiny ? 241 : this.short ? 122 : 180) * scale
    this.gradient(h - depth, h, '#04132300', '#030e1cec')
    trace(this, view.project, game, frame, pulse, ui)
    const angle = ui.orbit == null ? ui.angle : ui.orbit > 1.55 ? 2 : 1
    controls(this, view.project, game, frame, pulse, ui.drag, angle)
    impactLens(this, game)
    header(this, game, ui)
    title(this, game)
    dock(this, game, ui)
    if (ui.tuning || game.menu) sheet(this, game, ui)
    if (ui.drag?.id === 'court' && ui.drag.moved && ui.orbit != null) {
      const mid = w * 0.5,
        j = h * 0.161
      this.box(
        mid - 110 * scale,
        j - 22 * scale,
        220 * scale,
        44 * scale,
        22 * scale,
        '#071723ed',
        '#ffffff4c',
        scale
      )
      this.line(
        [
          [mid - 52 * scale, j],
          [mid + 52 * scale, j],
        ],
        '#82a2b8',
        2.4 * scale
      )
      for (let i = 0; i < 3; i++) this.circle(mid + (i - 1) * 52 * scale, j, 3.2 * scale, white)
      this.circle(mid + (ui.orbit - 1) * 52 * scale, j, 7.6 * scale, lime, ink, 1.45 * scale)
      this.text('侧面', mid - 79 * scale, j, 14, white, 600, 'center')
      this.text('后场', mid + 79 * scale, j, 14, white, 600, 'center')
    }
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
