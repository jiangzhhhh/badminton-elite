const cm = (x) => Math.round(Math.abs(x) * 100)
const gapText = (n) => (cm(n) < 1 ? '不足 1 cm' : cm(n) + ' cm')
const distance = (m) => Math.abs(m).toFixed(2) + ' m'

// Every observation below comes from the trace. In particular, a rim strike
// remains a collision and may still clear the net or win the rally.
export function assess(round) {
  const { shot, serve, outgoing } = round
  const hit = !!serve || !!shot?.hit
  const serviceFault = !!serve && !serve.legal
  const legal = !!outgoing?.in && !serviceFault
  const c = serve ? outgoing.pts[0].p : shot.nearest.p
  const speed = outgoing ? Math.round(outgoing.pts[0].v.length() * 3.6) : 0
  const height = distance(c.y)
  const clearance = outgoing?.cross?.clearance
  const gap = shot?.nearest.c.gap ?? 0
  const lead = shot?.analysis.lead ?? 0
  const late = lead < 0
  const risk = shot?.analysis.risky
  const quality = serve ? 1 : (shot?.hit?.quality ?? 0)
  const cut = shot?.hit?.cut ?? 0
  const zone = serve ? '正手发球' : late ? '肩后 ' + cm(lead) + ' cm' : '肩前 ' + cm(lead) + ' cm'
  const contact = zone + '   /   高 ' + height
  const point = legal ? Math.round(55 + quality * 30 + (!risk ? 10 : 0) + (!late ? 5 : 0)) : 0
  let title
  if (!hit) title = '挥空'
  else if (legal) title = serve ? '发球入区' : quality > 0.82 ? '甜区命中' : '回球入界'
  else if (outgoing.net || !outgoing.over) title = outgoing.net ? '下网' : '未过网'
  else title = outgoing.in ? '发球违例' : '出界'
  const actual = { title, value: hit ? speed + ' km/h' : gapText(gap) }
  return {
    actual,
    contact,
    point,
    speed,
    legal,
    hit,
    quality,
    height,
    lead,
    gap,
    clearance,
    cut,
    risk,
  }
}
