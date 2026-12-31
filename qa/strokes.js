// Bundle this entry in both checkouts, then sample increasing ticks at 120 Hz.
import { feeds, setup } from './strokeFeeds.js'
import { V } from '../src/core/math.js'
import { matchPose, onStrings } from '../src/core/matchPose.js'
import { world } from '../src/arena/world.js'
import { corkDirection } from '../src/core/strike.js'

const arena = world()
arena.resize(560,560,1)
let scene, g, time
window.frame420 = (index, tick) => {
  if (scene !== index) {
    scene = index
    g = setup(feeds[index])
    time = -g.contactAt
  }
  while (time < tick/120 - 1e-9) {
    const dt = Math.min(1/120,tick/120-time, time < -1e-9 ? -time : Infinity)
    g.step(dt)
    time += dt
  }
  const yaw = [0.31,0.22,-0.74,0.45][index]
  const center = [V(-1.53,1,1.05),V(-2.36,1,1),V(-2.76,1,-0.42),V(-5.38,1.42,-1.72)][index]
  const camera = {eye:center.clone().add(V(-5*Math.sin(yaw),0.85,5*Math.cos(yaw))),
    yaw,down:0.168,focus:[1.64,1.4,1.83,1.43][index],hideRoof:true}
  const left=matchPose(g,0,false)
  const canvas=arena.draw({camera,left,red:matchPose(g,1,false),ball:g.ball,
    corkDirection:corkDirection(g.last?.incoming,g.ball.v,g.time,g.last?.tumble),size:1.42})
  return [canvas.toDataURL('image/jpeg',0.96).split(',')[1],g.ball.p,g.rally,onStrings(left.bat,g.ball.p)]
}
