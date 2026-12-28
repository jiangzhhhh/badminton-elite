// Single-canvas vector HUD. Drawing a control also registers its touch bounds.
export const lime = '#d5ff4a',
  ice = '#79f9ee',
  fire = '#ffa472',
  white = '#f8fcff'
export const ink = '#091b26',
  panel = 'rgba(6,22,36,.91)',
  muted = '#b9cdd5'
const fontStack = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif'
const glyph = {
  play: 'M6 3 L21 12 L6 21Z',
  pause: 'M7 4V20 M17 4V20',
  back: 'M15 5L8 12L15 19',
  forward: 'M9 5L16 12L9 19',
  next: 'M4 5L15 12L4 19Z M19 5V19',
  down: 'M5 9L12 16L19 9',
  up: 'M5 15L12 8L19 15',
  retry: 'M3 4V10H9 M3.6 10A8.5 8.5 0 1 1 5.3 17',
  rewind: 'M20 5L11 12L20 19Z M10 5L1 12L10 19Z',
  rotate: 'M15 6Q12 4 9 6 M20 12A8 4 0 1 1 14 8 M19 6L22 10L17 11',
  camera: 'M3 7H7L9 4H15L17 7H21V20H3Z M16 13A4 4 0 1 1 8 13 A4 4 0 1 1 16 13',
  mute: 'M3 9H7L12 5V19L7 15H3Z M16 9L22 15 M22 9L16 15',
  sound: 'M2 9H6L11 5V19L6 15H2Z M15 8Q19 12 15 16 M18 5Q25 12 18 19',
  full: 'M3 9V3H9 M15 3H21V9 M3 15V21H9 M15 21H21V15',
  restore: 'M3 9H9V3 M15 3V9H21 M3 15H9V21 M15 21V15H21',
  help: 'M8.5 8C9 3 16.5 3 16 8C16 11 12 10.5 12 14 M12 18V18.5',
  close: 'M5 5L19 19M19 5L5 19',
  aim: 'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12 M12 1V6M12 18V23M1 12H6M18 12H23',
  adjust:
    'M3 6H8M13 6H21M3 12H14M19 12H21M3 18H6M11 18H21 M13 6A2.5 2.5 0 1 1 8 6A2.5 2.5 0 1 1 13 6 M19 12A2.5 2.5 0 1 1 14 12A2.5 2.5 0 1 1 19 12 M11 18A2.5 2.5 0 1 1 6 18A2.5 2.5 0 1 1 11 18',
  clock: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M12 6V12L16 14',
  jump: 'M4 20H20 M12 16V3 M6 9L12 3L18 9',
  rise: 'M3 19H21 M5 13L11 7L16 11L21 5 M16 5H21V10',
  check: 'M4 13L9 18L20 6',
  drag: 'M12 2V22M8 6L12 2L16 6 M8 18L12 22L16 18 M2 12H22 M6 8L2 12L6 16 M18 8L22 12L18 16',
  lr: 'M2 12H22 M7 7L2 12L7 17 M17 7L22 12L17 17',
  ud: 'M12 2V22 M7 7L12 2L17 7 M7 17L12 22L17 17',
  replay: 'M4 10A8.5 8.5 0 1 1 5.3 17M3 4V10H9 M10 9L15 12L10 15Z',
  plus: 'M5 12H19M12 5V19',
  minus: 'M5 12H19',
  compare: 'M10 2L10 22 M6 5H3V19H6 M14 5H21V19H14',
  arrow: 'M3 12H20M14 6L20 12L14 18',
  feather: 'M4 17L6 20L10 19L21 5L18 3L15 5L14 2L10 4L4 17Z M6 14L12 17 M8 14L15 5 M3 18Q2 22 6 21',
}
const paths = Object.fromEntries(Object.entries(glyph).map(([k, v]) => [k, new Path2D(v)]))
export class Paint {
  constructor(ctx) {
    this.g = ctx
    this.targets = []
  }
  begin(w, h, scale) {
    this.w = w
    this.h = h
    this.u = scale
    this.g.lineWidth = 1
    this.g.lineCap = this.g.lineJoin = 'round'
    this.targets.length = 0
  }
  zone(id, x, y, w, h, options = {}) {
    this.targets.push({ id, x, y, w, h, ...options })
  }
  pick(x, y) {
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const b = this.targets[i]
      if (Math.abs(x - b.x) <= b.w * 0.5 && Math.abs(y - b.y) <= b.h * 0.5) return b
    }
  }
  box(x, y, w, h, r, fill, stroke, line = 1) {
    const c = this.g
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = line
      c.stroke()
    }
  }
  circle(x, y, r, fill, stroke, line = 1, start = 0, end = Math.PI * 2) {
    const c = this.g
    c.beginPath()
    c.arc(x, y, r, start, end)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = line
      c.stroke()
    }
  }
  line(points, color, width = 1, dash = []) {
    const c = this.g
    c.beginPath()
    c.setLineDash(dash)
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
    c.setLineDash([])
  }
  font(size, weight = 600, style = '') {
    this.g.font = style + ' ' + weight + ' ' + size * this.u + 'px ' + fontStack
  }
  width(text, size, weight = 600) {
    this.font(size, weight)
    return this.g.measureText(text).width
  }
  text(value, x, y, size, color = white, weight = 600, align = 'left', style = '') {
    const c = this.g
    this.font(size, weight, style)
    c.fillStyle = color
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillText(value, x, y)
    return c.measureText(value).width
  }
  icon(name, x, y, size, color, width = 2) {
    const c = this.g,
      f = (size * this.u) / 24
    c.save()
    c.translate(x, y)
    c.scale(f, f)
    c.translate(-12, -12)
    c.lineWidth = width
    c.strokeStyle = c.fillStyle = color
    if (name === 'play') c.fill(paths[name])
    else c.stroke(paths[name])
    c.restore()
  }
  gradient(y0, y1, color1, color2) {
    const c = this.g
    const g = c.createLinearGradient(0, y0, 0, y1)
    g.addColorStop(0, color1)
    g.addColorStop(1, color2)
    c.fillStyle = g
    c.fillRect(0, y0, this.w, y1 - y0)
  }
  glow(x, y, r, color, alpha = 1) {
    const c = this.g
    c.save()
    c.globalAlpha *= alpha
    const a = c.createRadialGradient(x, y, 0, x, y, r)
    a.addColorStop(0, color)
    a.addColorStop(1, color + '00')
    c.fillStyle = a
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
    c.restore()
  }
  button(id, x, y, width, label, icon, style = 'plain', height = 46) {
    const u = this.u,
      w = width * u,
      h = height * u,
      main = style === 'main',
      on = style === 'on'
    const press = this.pressed === id
    const fg = main ? ink : on ? lime : white
    const fill = main ? (press ? '#ebffa4' : lime) : on ? '#142e30ef' : press ? '#284b60' : '#0b1d2dcd'
    if (main) this.glow(x, y, w * 0.64, '#bdfa1d', 0.09)
    this.box(x - w / 2, y - h / 2, w, h, h / 2, fill, on ? lime : main ? '#edffa9' : '#f2faff4a', 1.1 * u)
    const size = main ? 19 : 15
    const gap = icon && label ? 8 : 0
    const dx = label ? this.width(label, size, 700) + gap * u : 0
    if (icon) this.icon(icon, x - dx / 2, y, main ? 23 : 20, fg, icon === 'help' ? 2.8 : 2)
    if (label)
      this.text(
        label,
        x + (icon ? (((main ? 23 : 20) + gap) * u) / 2 : 0),
        y - 0.4 * u,
        size,
        fg,
        700,
        'center'
      )
    this.zone(id, x, y, Math.max(42, w), Math.max(42, h))
  }
  shadow(visible = true) {
    this.g.shadowBlur = visible ? 6 * this.u : 0
    this.g.shadowOffsetY = visible ? 2 * this.u : 0
    this.g.shadowColor = visible ? 'rgba(0,0,0,.71)' : 'transparent'
  }
}
