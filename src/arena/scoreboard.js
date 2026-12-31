import * as T from 'three'
import { COURT } from '../core/flight.js'
import { Shapes, shaded } from './geometry.js'

// Seven-segment lamps. Coordinates run clockwise from the top, then across.
const digits = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']
function digit(c, x, value) {
  const bars = [[0,-48,0],[24,-24,1],[24,24,1],[0,48,0],[-24,24,1],[-24,-24,1],[0,0,0]]
  for (const name of digits[value]) {
    const [dx, dy, vertical] = bars[name.charCodeAt(0) - 97]
    c.save()
    c.translate(x + dx, dy)
    if (vertical) c.rotate(Math.PI / 2)
    c.beginPath()
    c.moveTo(-22, 0)
    for (const [a,b] of [[-15,-7],[15,-7],[22,0],[15,7],[-15,7]]) c.lineTo(a,b)
    c.closePath()
    c.fill()
    c.restore()
  }
}

export function scoreboard(scene) {
  const mount = new T.Group()
  scene.add(mount)
  mount.position.z = -COURT.post
  mount.rotation.y = -Math.PI / 2
  // Post clamp, cantilever and two short suspension straps.
  const frame = new Shapes()
    .block(0x253c51, 0, 1.44, 0, 0.096, 0.14, 0.098)
    .block(0x324b60, -0.66, 1.47, 0, 1.38, 0.047, 0.05)
    .block(0x92aab5, -0.66, 1.494, 0, 1.38, 0.009, 0.052)
  for (const x of [-1.17, -0.32]) frame.block(0x172939, x, 1.39, 0, 0.055, 0.17, 0.045)
  frame.build(shaded(), mount)
  const panel = new T.Group()
  mount.add(panel)
  panel.position.set(-0.745, 1.085, 0)
  panel.rotation.x = -0.21
  new Shapes().block(0x112435, 0, 0, 0, 1.30, 0.512, 0.075)
    .block(0x658193, 0, 0, 0.04, 1.28, 0.494, 0.012).build(shaded(), panel)

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const c = canvas.getContext('2d')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const face = new T.Mesh(new T.PlaneGeometry(1.25, 0.47), new T.MeshBasicMaterial({ map }))
  face.position.z = 0.048
  panel.add(face)
  let previous
  return score => {
    mount.visible = !!score
    if (!score || (score[0] === previous?.[0] && score[1] === previous?.[1])) return
    previous = score.slice()
    c.fillStyle = '#06111a'
    c.fillRect(0, 0, 512, 192)
    c.fillStyle = '#dbe7f2'
    for (const y of [72, 120]) c.fillRect(249, y - 7, 14, 14)
    score.forEach((value, side) => {
      c.save()
      c.fillStyle = c.shadowColor = side ? '#ff9948' : '#56fff1'
      c.shadowBlur = 10
      c.translate(side ? 380 : 132, 96)
      c.scale(1.15, 1.15)
      const text = String(value)
      // The two right-hand segments of a 1 occupy only a narrow column.
      const widths = [...text].map(n => n === '1' ? 36 : 62)
      let x = -(widths.reduce((sum, width) => sum + width, 0) + 18 * (text.length - 1)) / 2
      widths.forEach((width, i) => {
        digit(c, x + width / 2 - (text[i] === '1' ? 24 : 0), text[i])
        x += width + 18
      })
      c.restore()
    })
    map.needsUpdate = true
  }
}
