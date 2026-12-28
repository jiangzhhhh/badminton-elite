import { Vector3 } from 'three'

export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const up = V(0, 1),
  forward = V(1),
  right = V(0, 0, 1)
export const tau = Math.PI * 2,
  deg = Math.PI / 180
export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(x, hi))
export const lerp = (a, b, t) => a + (b - a) * t
export const mix = (a, b, t) => a.clone().lerp(b, t)
export const diff = (a, b) => a.clone().sub(b)
export const sum = (a, b) => a.clone().add(b)
export const scaled = (v, k) => v.clone().multiplyScalar(k)
export const offset = (v, d, k) => v.clone().addScaledVector(d, k)
export const smooth = (x, lo = 0, hi = 1) => {
  const t = clamp((x - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}
export const easeOut = (x) => 1 - (1 - clamp(x)) ** 3
export const horizontal = (p) => V(p.x, 0, p.z)
export const yawF = (a) => V(Math.cos(a), 0, -Math.sin(a))
export const yawR = (a) => V(Math.sin(a), 0, Math.cos(a))
export const mirror = (v) => V(-v.x, v.y, -v.z)
export function randomStream(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}
export const pick = (list, rand) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))]
export const range = (rand, a, b) => lerp(a, b, rand())
