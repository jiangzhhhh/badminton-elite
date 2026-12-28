import { diff } from './math.js'
import { LOAD, FLOAT } from './movement.js'

const cm = (x) => Math.round(Math.abs(x) * 100)
const gapText = (n) => (cm(n) < 1 ? '不足 1 cm' : cm(n) + ' cm')
const distance = (m) => Math.abs(m).toFixed(2) + ' m'

// Every observation below comes from the trace. In particular, a rim strike
// remains a collision and may still clear the net or win the rally.
export function assess(round) {
  const { shot, serve, outgoing, entry } = round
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
  const landing = outgoing?.land.p
  const point = legal ? Math.round(55 + quality * 30 + (!risk ? 10 : 0) + (!late ? 5 : 0)) : 0
  const forecast = { title: '', text: '', value: '', tone: 'warm' }
  const actual = { title: '', text: '', value: '', tone: 'warm' }
  if (!hit) {
    const delta = diff(shot.expected.p, shot.poseAt(shot.when).bat.p)
    const early = shot.takeoff + LOAD + FLOAT * 0.5 < shot.when - 0.118
    let text
    const gapToGoal = shot.goal.x - shot.poseAt(shot.when).pelvis.x
    if (
      shot.plan.jump &&
      Math.abs(gapToGoal) > 0.24 &&
      Math.abs(delta.x) > 0.2 &&
      Math.sign(gapToGoal) === Math.sign(delta.x)
    ) {
      text = '腾空后无法再蹬地，试着晚点起跳'
    } else if (delta.y < -0.47 && !shot.plan.jump) {
      text = entry.feed.low ? '拖低「球拍」，在身前向上挑球' : '下拖「球拍」，在身前拦截来球'
    } else if (Math.abs(delta.x) > 0.27 && Math.abs(delta.x) > 0.59 * Math.abs(delta.y)) {
      text = delta.x < 0 ? '拖动「站位」后撤，让球落在肩前' : '拖动「站位」向球网上步'
    } else if (Math.abs(delta.z) > 0.135 && Math.abs(delta.z) > Math.abs(delta.y)) {
      text = '横向偏离，切到后场视角调整站位'
    } else if (delta.y < -0.16) {
      text = shot.plan.jump
        ? '试试不跳，留出击球空间'
        : delta.y < -0.52
          ? '放低拍头，用低手向上迎球'
          : '压低重心，或把拍头下调一点'
    } else if (delta.y > 0.12) {
      text = early
        ? '起跳偏早，试着晚一点蹬地'
        : shot.plan.jump && shot.takeoff + LOAD + FLOAT * 0.5 > shot.when + 0.118
          ? '起跳偏晚，试着早点蹬地'
          : shot.plan.jump
            ? '抬高拍头，比较起跳时机'
            : '球高于拍头，试着抬拍或起跳'
    } else if (shot.nearest.p.y > shot.nearest.c.p.y + 0.03) {
      text = '球从拍框上方经过，稍微抬拍'
    } else if (shot.nearest.p.y < shot.nearest.c.p.y - 0.03) {
      text = '球从拍框下方经过，稍微降拍'
    } else {
      text = '拍面擦过来球，微调站位或出手时机'
    }
    forecast.title = '预计挥空'
    forecast.value = gapText(gap)
    forecast.text = text
    actual.title = '挥空'
    actual.value = gapText(gap)
    actual.text = text
  } else {
    forecast.tone = risk || late || (!serve && quality < 0.33) ? 'warm' : 'good'
    forecast.title = serve
      ? '距球网'
      : late
        ? '击球偏后'
        : risk
          ? '重心前移'
          : cut > 0.54
            ? '切击来球'
            : quality > 0.82
              ? '甜区触球'
              : quality > 0.33
                ? '可以触球'
                : '拍框边缘'
    forecast.value = serve ? (outgoing.net ? '触网' : distance(landing.x)) : ''
    forecast.text = serve
      ? outgoing.net
        ? '打开拍面，比较过网高度'
        : serve.legal
          ? '落点在对角发球区内'
          : '调整引拍，瞄准对角发球区'
      : contact
    if (serviceFault) forecast.tone = 'warm'
    actual.value = speed + ' km/h'
    if (legal) {
      actual.title = serve ? '发球入区' : quality > 0.82 ? '甜区命中' : '回球入界'
      actual.text =
        cut > 0.54
          ? '切向摩擦较多，减小挥拍偏角再比一次'
          : late
            ? '触球偏后，试试提前后撤'
            : risk
              ? '重心过于靠前，比较下一步的支撑'
              : '过网 ' + cm(clearance) + ' cm   /   距底线 ' + distance(6.7 - Math.abs(landing.x))
      actual.tone = 'good'
    } else if (outgoing.net || !outgoing.over) {
      actual.title = outgoing.net ? '下网' : '未过网'
      actual.text = serve
        ? '抬高拍面，增加出球仰角'
        : lead > 0.43
          ? '击球点偏前，试着向前多走一步'
          : quality < 0.35
            ? '碰到拍框边缘，试着对准拍心'
            : '试着稍微打开拍面，增加出球仰角'
    } else if (!outgoing.in) {
      actual.title = '出界'
      actual.text =
        Math.abs(landing.z) > 2.61
          ? '从边线飞出，调整迎球方向'
          : '越过底线 ' + distance(Math.abs(landing.x) - 6.7) + '，试着减小发力'
    } else if (serviceFault) {
      actual.title = '发球违例'
      actual.text =
        c.y >= 1.15
          ? '触球过高，降低放球高度'
          : Math.abs(landing.x) < 1.98
            ? '未过前发球线，增加引拍幅度'
            : '落点没有进入对角发球区'
    }
  }
  return {
    forecast,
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
