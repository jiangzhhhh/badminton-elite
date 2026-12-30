import { Scene, OrthographicCamera, Vector4, Color } from 'three'
import { athlete } from './athlete.js'
import { V } from '../core/math.js'

// Use the court renderer after the main image has been copied. A small
// scissored viewport keeps the extra draws independent of screen resolution.
export function portraits(renderer) {
  const scene = new Scene(),
    model = athlete(scene)
  const camera = new OrthographicCamera(-1.46, 1.46, 1.46, -1.46, 0.1, 15)
  const images = new Map()
  scene.background = new Color('#235063')
  function photo(body, ball, key) {
    if (images.has(key)) return images.get(key)
    const image = document.createElement('canvas')
    const size = Math.min(224, renderer.domElement.width, renderer.domElement.height)
    image.width = image.height = size
    const viewport = renderer.getViewport(new Vector4()),
      scissor = renderer.getScissor(new Vector4())
    const clip = renderer.getScissorTest(),
      side = size / renderer.getPixelRatio()
    const center = V(body.pelvis.x, 1.29, body.pelvis.z)
    camera.position.copy(center).add(V(2.25, 0.64, 5))
    camera.lookAt(center)
    model(body, ball)
    try {
      renderer.setScissorTest(true)
      renderer.setScissor(0, 0, side, side)
      renderer.setViewport(0, 0, side, side)
      renderer.render(scene, camera)
      const g = image.getContext('2d')
      g.drawImage(renderer.domElement, 0, renderer.domElement.height - size, size, size, 0, 0, size, size)
      // A high-contrast rim keeps the actual racket angle readable at 70px.
      const point = (p) => {
        const v = p.clone().project(camera)
        return [((1 + v.x) * size) / 2, ((1 - v.y) * size) / 2]
      }
      const [x, y] = point(body.bat.p),
        [a, b] = point(body.arm[2])
      g.strokeStyle = '#e4ff91'
      g.lineWidth = size * 0.0105
      g.beginPath()
      g.moveTo(a, b)
      g.lineTo(x + (a - x) * 0.23, y + (b - y) * 0.23)
      g.stroke()
      g.beginPath()
      g.ellipse(x, y, size * 0.045, size * 0.029, Math.atan2(y - b, x - a), 0, Math.PI * 2)
      g.stroke()
    } finally {
      renderer.setViewport(viewport)
      renderer.setScissor(scissor)
      renderer.setScissorTest(clip)
    }
    if (images.size >= 52) images.delete(images.keys().next().value)
    images.set(key, image)
    return image
  }
  return photo
}
