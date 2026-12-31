import * as T from 'three'
import { mirror } from '../core/math.js'
import { lens } from './camera.js'
import { scoreboard } from './scoreboard.js'
import { hall } from './hall.js'
import { athlete, bird } from './athlete.js'

export function world() {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    stencil: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene()
  const glass = lens()
  const { panorama, roof } = hall(scene)
  const athleteA = athlete(scene),
    athleteB = athlete(scene, true)
  let ghost, showScore
  const shuttle = bird(scene)
  function resize(w, h, dpr) {
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h, false)
    glass.resize(w, h)
  }
  function draw(shot) {
    const { camera, left, red, ball } = shot
    glass.set(camera)
    if (shot.score && !showScore) showScore = scoreboard(scene)
    showScore?.(shot.score)
    roof.visible = !camera.hideRoof
    if (shot.ghost && !ghost) ghost = athlete(scene, false, true)
    ghost?.(shot.ghost, ball.p)
    athleteA(left, ball.p)
    athleteB(red, mirror(ball.p))
    shuttle(ball.p, shot.corkDirection ?? ball.v, shot.size ?? 1.42)
    renderer.render(scene, glass.camera)
    return renderer.domElement
  }
  return { resize, draw, glass, panorama, renderer }
}
