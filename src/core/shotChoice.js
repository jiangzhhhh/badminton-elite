import { smooth } from './math.js'
import { CORK, netHeight } from './flight.js'

// All distances are in the receiver's right-handed frame. Evaluate the
// stroke and its footwork together, before rating the interception.
export function chooseStroke(depth, height, lane, lateral, spare, closing = 0, lateralReach = 0) {
  const net = depth < 1.6
  // Distance to the left of the head after moving into position.
  // A right-hander can still cover a small deficit by side bending.
  const outside = Math.max(0, -lateral - lateralReach)
  const rear = depth > 3.3 && height >= 1.88 && lateral < -0.72 &&
    outside > 0.36 && spare < 0.48
  const wrap = !net && !rear && height >= 1.88
    ? smooth(-lateral, 0.18, 0.86) * (1 - smooth(spare, 0.36, 0.51)) : 0
  // When arriving late, require more space above the tape to finish
  // the downward punch before the shuttle drops below the racket.
  const highNet = net && height > netHeight(lane) + CORK + 0.16 + 0.16 * depth
    + 0.25 * (1 - smooth(spare, 0.08, 0.42))
  const style = rear ? 'backhandOverhead' : net ? 'net'
    : height >= 1.88 ? 'overhead' : height < 1.28 ? 'low' : 'flat'
  // A fast shot inside the racket shoulder leaves no backswing room.
  // Cover the sternum with the thumb side and step outside its line.
  const jammed = !net && height < 1.72 && closing > 7.5 && Math.abs(lateral) < 0.23
  const backhand = rear || jammed || (style !== 'overhead' && lateral < -0.32)
  // The racket shoulder advances as the chest turns. Leave the cork on
  // the selected side of the hips, even if there is time to run past it.
  const space = (1 - smooth(depth, 1.1, 1.6)) * smooth(height, 0.78, 1.34) *
    (1 - smooth(height, 1.78, 2.1))
  return {
    style, backhand, wrap, highNet,
    pressure: 1 - smooth(spare, 0.08, 0.42),
    forward: rear ? 0.27 : highNet ? 0.83 : 0.55 + 0.4 * space,
    across: rear ? -0.77 : jammed ? -0.23 : backhand ? -0.44 : 0.24 - 0.42 * wrap,
  }
}
