import { V, clamp, deg, diff, smooth, yawF } from './math.js'

// Broad motion envelopes for the match rig, in radians. The grip angle
// includes the handle in the palm, not just anatomical wrist flexion.
export const limits = {
  trunk: 75 * deg, neck: 78 * deg, toe: 52 * deg,
  gripMin: 12 * deg, gripMax: 110 * deg,
}

export function relative(angle, base, range) {
  return base + clamp(angle - base, -range, range)
}

// Measure ankle flexion in the plane of the shoe, not the camera.
export function anklePitch([, knee, ankle], yaw, pitch) {
  const shin = diff(knee, ankle)
  const tilt = Math.atan2(shin.dot(yawF(yaw)), shin.y)
  return clamp(clamp(pitch, -0.85, 0.42), -1.05 - tilt, 0.85 - tilt)
}

// The two-bone solver already bounds flexion. Its remaining degree of
// freedom is rotation around the shoulder-wrist line. Keep the elbow on
// the outside of the chest, dropping it as the arm reaches forward.
export function elbowGuide(body, target, side, desired) {
  const reach = diff(target, side > 0 ? body.r : body.l).normalize()
  const down = Math.max(0, -reach.dot(body.spine))
  const guide = body.side.clone().multiplyScalar(side)
    .addScaledVector(body.spine, -0.65)
    .addScaledVector(body.front, -0.85 * down)
  guide.addScaledVector(reach, -guide.dot(reach))
  if (guide.lengthSq() < 0.01) return desired ?? body.front
  guide.normalize()
  if (!desired) return guide
  const bias = desired.clone().addScaledVector(reach, -desired.dot(reach))
  // Fade an ambiguous or inverted hint out before it can switch IK branches.
  return guide.lerp(bias.normalize(), smooth(bias.dot(guide), -0.55, 0.28))
}

// Rotate the string bed as a unit. The collision solver must see the same
// limited shaft and face as the player, including on a missed shot.
export function limitGrip(arm, d, normal) {
  const fore = diff(arm[2], arm[1]).normalize()
  // Swivel around the shoulder-to-grip line first. This leaves both bone
  // lengths, the grip position and the contact normal unchanged.
  const reach = diff(arm[2], arm[0]).normalize()
  const axial = reach.dot(fore) * reach.dot(d)
  const a = fore.dot(d) - axial
  const b = V().crossVectors(fore, d).dot(reach)
  const radius = Math.hypot(a, b)
  if (radius > 1e-6) {
    // The forearm-shaft dot product on this circle is axial + a cos u
    // + b sin u. Choose the nearer solution, fading at the branch cut.
    const phase = Math.atan2(b, a)
    const wanted = clamp(fore.dot(d), Math.cos(limits.gripMax - 0.06), Math.cos(limits.gripMin + 0.06))
    const arc = Math.acos(clamp((wanted - axial) / radius, -1, 1))
    const swivel = clamp(phase - Math.sign(phase || 1) * arc, -1, 1) * smooth(Math.abs(b), 0, 0.12)
    arm[1].sub(arm[0]).applyAxisAngle(reach, swivel).add(arm[0])
    fore.copy(arm[2]).sub(arm[1]).normalize()
  }
  const angle = fore.angleTo(d)
  // Ease into the stop over a fraction of a degree. A hard clamp
  // changes the velocity discontinuously while the cork is on the bed.
  const band = 0.006
  const easeLimit = gap => gap >= band ? 0 : gap <= -band ? -gap :
    (band - gap) ** 2 / (4 * band)
  const correction = easeLimit(angle - limits.gripMin) - easeLimit(limits.gripMax - angle)
  if (!correction) return
  const axis = V().crossVectors(fore, d)
  if (axis.lengthSq() < 1e-10) axis.crossVectors(fore, normal)
  if (axis.lengthSq() < 1e-10) axis.crossVectors(fore, Math.abs(fore.y) < 0.9 ? V(0, 1) : V(1))
  axis.normalize()
  d.applyAxisAngle(axis, correction)
  normal.applyAxisAngle(axis, correction)
}
