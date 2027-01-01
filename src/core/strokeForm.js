import { V, smooth, clamp, lerp } from './math.js'
import { wear } from './ability.js'

// Continuous weights, in the receiver's frame. Keep them through impact
// so a departing shuttle cannot change the follow-through of the hitter.
export function strokeForm() {
  return { brush: 0, scoop: 0, block: 0, punch: 0, kill: 0, around: 0, late: 0 }
}

export function updateForm(g, i, dt, p) {
  const a = g.players[i], m = a.motion, plan = m.plan, f = m.form
  const reading = plan && m.age < 0 && !plan.miss && !m.save
  if (!reading && m.age >= 0 && m.age < 0.19) return
  const shot = reading && (i ? plan.command : g.buffer)?.type
  const y = reading ? plan.point.y : 0
  const net = reading && plan.style === 'net'
  const low = 1 - smooth(y, 0.58, 1.42)
  const spare = reading ? -m.age - p.distanceTo(plan.goal) / a.ability.runSpeed : 0
  const late = reading ? clamp(0.48 * m.rhythm.rush + 0.34 * (1 - smooth(spare, 0, 0.21))
    + 0.25 * low + 0.18 * wear(a)) : 0
  const defence = reading && !net && y < 1.88 ? (plan.pace ?? 0) : 0
  const high = reading && plan.style === 'overhead'
  const k = 1 - Math.exp(-dt * (reading ? 28 : 13))
  f.late = lerp(f.late, late, k)
  f.brush = lerp(f.brush, net && !plan.kill && shot === 'drop' ? smooth(y, 0.83, 1.32) * (1 - 0.65 * late) : 0, k)
  f.kill = lerp(f.kill, net && plan.kill ? 1 : 0, k)
  f.scoop = lerp(f.scoop, shot === 'lift' ? Math.max(low, late * 0.74) : 0, k)
  f.block = lerp(f.block, defence, k)
  f.punch = lerp(f.punch, shot === 'drive' ? defence : 0, k)
  f.around = lerp(f.around, high ? Math.max(plan.wrap ?? 0, smooth(-plan.point.z, 0.42, 1.65)) *
    (1 - 0.45 * late) : 0, k)
}

// Shape the preparation and exit; the constrained string solver owns contact.
export function shapeStroke(stroke, f, side, t, frontBack) {
  const { brush, scoop, block, punch, kill } = f
  const prep = 1 - smooth(t, -0.19, -0.055)
  const lead = smooth(t, -0.32, -0.14)
  const compact = block * (1 - scoop)
  stroke.hand.lerp(V(0.37, -0.14, -0.085), compact)
  stroke.shaft.lerp(V(0.72, 0.31, side * 0.62), compact)
  stroke.turn = lerp(stroke.turn, side * (-0.13 + (0.21 + 0.31 * punch) * smooth(t, -0.085, 0.12)), compact)
  if (side < 0) stroke.turn += compact * 0.62 * smooth(t, -0.24, -0.035) * (1 - smooth(t, 0.035, 0.24))
  stroke.finish.lerp(V(0.28 + 0.24 * punch, -0.10 + 0.13 * punch, -0.12), compact)
  stroke.finishShaft.lerp(V(0.65, 0.57, side * 0.43), compact)
  stroke.hand.lerp(V(0.44, 0.08, side * 0.12), brush)
  stroke.shaft.lerp(V(0.81, 0.36, side * 0.39), brush)
  stroke.finish.lerp(V(0.42, 0.01, -0.13 * side), brush)
  stroke.finishShaft.lerp(V(0.79, 0.44, -0.32 * side), brush)
  stroke.hand.lerp(V(0.33, -0.12 - 0.25 * lead, side * 0.18), scoop)
  stroke.shaft.lerp(V(0.69, -0.68, 0.28 * side), scoop)
  stroke.finish.lerp(V(0.48, 0.21, 0.03), scoop)
  stroke.finishShaft.lerp(V(0.36, 0.88, -side * 0.24), scoop)
  // High guard, lead with the handle, then snap the head down. Leave
  // the final centimetres to the same moving-string solver on either side.
  const drive = smooth(t, -0.144, 0.033)
  stroke.turn = lerp(stroke.turn, frontBack ? 1.06 - 0.23 * drive : -0.44 + 0.46 * drive, kill)
  stroke.hand.lerp(V(0.31, 0.21, 0.15 * side), kill)
  stroke.extension = lerp(stroke.extension, smooth(t, -0.137, -0.009), kill)
  stroke.finish.lerp(V(0.39, 0.17, 0.09 * side), kill)
  stroke.shaft.lerp(V(0.21, 0.96, 0.16 * side), kill)
  stroke.finishShaft.lerp(V(0.81, 0.56, 0.15 * side), kill)
  stroke.follow = lerp(stroke.follow, smooth(t, 0.012 + 0.042 * scoop + 0.01 * kill, 0.155 + 0.074 * scoop + 0.012 * kill), Math.max(scoop, kill, compact))
  if (!frontBack) stroke.free.lerp(V(-0.5, 0.07, -0.29), Math.max(scoop, brush))
  stroke.free.lerp(V(-0.14, -0.27, -0.35), compact)
  stroke.extension = lerp(stroke.extension, lead * (1 - 0.32 * prep), brush * prep)
}
