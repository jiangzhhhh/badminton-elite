import { V, mirror, clamp, smooth, mix } from '../core/math.js'
import { trunk, rig, readyPose, SHAFT } from '../core/rig.js'

export function matchPose(game, i, charging) {
  const a = game.players[i],
    local = i ? mirror : (v) => v.clone()
  const pos = local(a.p),
    v = local(a.vel),
    speed = clamp(v.length() / 4)
  const incoming = game.phase === 'live' && game.receiver === i
  const serve = game.phase === 'serve' && game.server === i
  const swing = a.stroke && a.stroke.age < 0.46 ? a.stroke : null
  const committed = i || (game.buffer && game.time - game.buffer.at < 0.64)
  const age = swing?.age ?? (incoming ? Math.min(committed ? 0 : -0.14, game.time - game.beat) : -0.5)
  const load = swing
    ? 1 - smooth(age, 0.16, 0.46)
    : serve
      ? 0.68
      : incoming
        ? Math.max(charging ? 0.58 : 0, smooth(age, -0.47, -0.04))
        : 0
  const target = swing?.p ?? (incoming ? local(game.meet) : local(game.ball.p))
  const high = target.y > 1.76
  const jumpTime = swing?.age ?? game.time - game.beat
  const jump =
    high && load && target.y > 2.05 && (swing || committed)
      ? 0.2 * clamp(1 - ((jumpTime - 0.018) / 0.205) ** 2)
      : 0
  const feet = [-1, 1].map((j) => {
    const step = Math.sin(a.stride) * j
    return pos
      .clone()
      .add(V(-j * 0.13, 0.088 + jump + Math.max(0, j * Math.cos(a.stride)) * 0.13 * speed, j * 0.29))
      .addScaledVector(v, 0.059 * step)
  })
  const f = { p: pos, feet, yaw: 0, dip: 0.035 * speed, h: jump, air: jump > 0.01 }
  if (!load) return readyPose(f)
  const at = smooth(age, -0.135, 0),
    follow = smooth(age, 0, 0.225)
  const cross = target.z < pos.z - 0.17 ? -1 : 1
  const b = trunk(
    f,
    0.14 + 0.2 * load * follow,
    0.06 + (!high ? 0.095 * load : 0),
    load * cross * (-0.91 + 0.9 * at + 0.62 * follow),
    0.04
  )
  const wind = high ? V(0.09, 0.36, 0.22 * cross) : V(0.25, -0.36, 0.26 * cross)
  const hand = b.r.clone().add(mix(V(0.42, -0.16, 0.15), wind, load))
  const shaft = mix(
    V(0.62, 0.76, 0.19),
    high ? V(-0.73, 0.6, 0.32 * cross) : V(-0.32, -0.65, 0.67 * cross),
    load
  ).normalize()
  const arm = target.clone().sub(b.r)
  const d = arm.clone().normalize()
  const contact = target.clone().addScaledVector(d, -SHAFT)
  const finish = b.r.clone().add(V(0.44, -0.26, -0.31 * cross))
  hand.lerp(contact, at * load).lerp(finish, follow * load)
  shaft
    .lerp(d, at * load)
    .lerp(V(0.32, high ? -0.63 : 0.74, -0.56 * cross), follow * load)
    .normalize()
  const other = serve ? target : b.l.clone().add(V(0.38, load * (1 - at) * 0.5 - 0.21, -0.24))
  return rig(b, hand, shaft, V(1, 0.18, 0.12), other)
}
