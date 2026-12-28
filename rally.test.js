import test from 'node:test'
import assert from 'node:assert/strict'
import {simulate,decision,netX,netHeight,dt} from './src/sim.js'
import {planReply,replies,opponentPose,serverStart} from './src/rally.js'
import {service,setup,receiveService} from './src/serve.js'

const shot=(feed,x,jump=Infinity)=>simulate({feed,x,jump,high:1})
const apex=r=>Math.max(...r.frames.slice(r.near).map(f=>f.b.y))
test('late contact gives a higher but shorter flight with identical feed and timing',()=>{
 const late=shot(0,.1,.28),front=shot(0,.6,.28)
 assert.ok(late.hit && front.hit && apex(late)>apex(front)+1)
 assert.ok(late.frames.at(-1).b.x>front.frames.at(-1).b.x+2)
})
test('excess reach tips the torso, net intercepts low returns and no reply is generated',()=>{
 const normal=shot(1,0,.28),low=shot(1,.4,.28),risk=shot(1,.6,.28)
 assert.ok(normal.cleared && !normal.frames[normal.near].risk)
 assert.ok(low.hit && low.netIndex>low.near && low.frames[low.netIndex].b.y<netHeight+.026)
 assert.ok(low.frames[low.near].lean>normal.frames[normal.near].lean)
 assert.ok(risk.frames[risk.near].risk && !risk.cleared)
 assert.equal(planReply(low,5),null)
})
test('both right-handed servers make mirrored contact, posture changes outgoing velocity',()=>{
 const results=[]
 for(let i=0;i<3;i++){
   const params=setup(i),blue=service(params),red=service(params,true)
   const f=blue.frames[blue.near],g=red.frames[red.near]
   assert.ok(blue.cleared && red.cleared)
   assert.ok(Math.abs(f.b.x+g.b.x-2*netX)<1e-6)
   assert.ok(Math.abs(f.b.u+g.b.u)<1e-6)
   assert.ok(Math.hypot(f.b.x-f.bat.x,f.b.y-f.bat.y)<.026)
   for(const key of ['draw','hand','open']){
     const change=service({...params,[key]:params[key]-.08},true)
     assert.ok(Math.abs(g.b.u-change.frames[change.near].b.u)>.001)
   }
   const received=receiveService(red)
   assert.ok(received.path.at(-1).x>netX)
   assert.ok(simulate({feed:received,x:0,jump:Infinity,high:1}).frames.every(f=>Number.isFinite(f.bat.x)))
   results.push(blue)
 }
 assert.ok(apex(results[0])>apex(results[1])+1)
 assert.ok(results[1].cross<results[2].cross)
 assert.ok(results[2].frames.at(-1).b.x>results[0].frames.at(-1).b.x+1)
 assert.ok(!service({draw:1.05,hand:.92,open:.52}).cleared)
})
test('all five replies start at reachable contact, clear the tape and can be returned',()=>{
 const trial=shot(0,.6),base=serverStart(trial.frames[0].b)
 const found=new Map()
 for(let i=0;i<40;i++){
   let calls=0
   const r=planReply(trial,base,()=>++calls>15?i/40:.5)
   found.set(r.type,r)
 }
 assert.equal(found.size,replies.length)
 for(const r of found.values()){
   const at=trial.frames[r.at].b,red=opponentPose(base,r,1,0)
   assert.ok(Math.hypot(at.x+red.bat.x,at.y-red.bat.y)<.001)
   assert.ok(r.path.find(b=>b.x>=netX).y>netHeight)
   assert.ok(Math.abs(base-r.stance)<2.45*(r.at-trial.near)*dt)
   const response=shot(r,...({'放网':[-1],'高远':[.4,.28],'平高':[0,.28],'被动挑球':[.3,.28],'推球':[-.5]})[r.type])
   assert.equal(response.frames[decision].b.x,r.path.at(-1).x)
   assert.ok(response.cleared,r.type)
 }
 assert.equal(planReply(trial,20),null)
})
test('six consecutive returns reuse real contact positions across the rally',()=>{
 let seed=123,trial=service(setup(2)),base=5.15
 const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
 for(const [x,jump] of [[-.2,.28],[-.8,Infinity],[.4,.15],[.5,.28],[.2,.15],[0,.15]]){
   const feed=planReply(trial,base,random)
   assert.ok(feed)
   const previous=trial.frames[feed.at].b
   trial=shot(feed,x,jump)
   assert.equal(previous.x,trial.frames[0].b.x)
   assert.equal(previous.y,trial.frames[0].b.y)
   assert.ok(trial.cleared)
   base=feed.stance
 }
})
