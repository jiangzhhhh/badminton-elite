import test from 'node:test'
import assert from 'node:assert/strict'
import {simulate,dt,decision,frontContact} from './src/sim.js'
const run=(x=0,jump=Infinity,feed=0,high=1)=>simulate({x,jump,feed,high})
test('same incoming shuttle, different contact from small steps',()=>{
 const stay=run(),move=run(.6),early=run(.6,0)
 assert.ok(stay.best>.1 && !stay.hit && move.hit && !early.hit)
 assert.deepEqual(stay.frames.slice(0,decision+1),move.frames.slice(0,decision+1))
 assert.deepEqual(move,run(.6))
})
test('a timed jump reaches a high feed that an immediate jump misses',()=>{
 assert.ok(run(0,.28,2).hit && !run(0,0,2).hit && !run(0,Infinity,2).hit)
 assert.ok(run(0,.28,1).hit)
})
test('horizontal momentum conserved in flight, including a running jump',()=>{
 for(const jump of [0,.28]){
  const air=run(.6,jump).frames.filter(f=>f.air)
  assert.ok(air.length>90)
  for(let i=2;i<air.length;i++){
   assert.ok(Math.abs(air[i].x-2*air[i-1].x+air[i-2].x)<1e-9)
   assert.ok(Math.abs((air[i].y-2*air[i-1].y+air[i-2].y)/dt**2+9.81)<1e-7)
  }
 }
})
test('bounded movement, fixed link lengths, no hits without contact',()=>{
 for(const feed of [0,1,2])for(const x of [-1,-.6,0,.6,1])for(const jump of [Infinity,0,.28])for(const high of [0,1]){
   const {frames,near,hit}=run(x,jump,feed,high)
   assert.equal(hit,frames[near].c.gap===0)
   for(const [i,f] of frames.entries()){
     if(i)assert.ok(Math.abs(f.x-frames[i-1].x)<=2.701*dt)
     for(const l of [f.arm,...f.legs])for(const j of [1,2]){
       const len=Math.hypot(l[j].x-l[j-1].x,l[j].y-l[j-1].y)
       assert.ok(Math.abs(len-(l===f.arm?.24:.344))<1e-8)
     }
   }
 }
})
import {netX} from './src/sim.js'
test('all incoming shuttles clear the net before the editing pause',()=>{
 for(const feed of [0,1,2]){
   const {frames}=run(0,Infinity,feed)
   const crossing=frames.findIndex(f=>f.b.x>=netX)
   assert.ok(crossing>0&&crossing<decision)
   assert.ok(frames[crossing-1].b.y>1.55+.06)
 }
})
test('dragging the racket alters preparation without moving the initial pose',()=>{
 const action={x:.6,feed:0,high:.6,jump:.18}
 const first=simulate({...action,tilt:-.4}),second=simulate({...action,tilt:.4})
 assert.deepEqual(first.frames[decision],second.frames[decision])
 const ready=decision+Math.round(.31/dt)
 assert.notDeepEqual(first.frames[ready].bat,second.frames[ready].bat)
 assert.equal(first.frames[ready].x,second.frames[ready].x)
 assert.notEqual(first.near,second.near)
})
import {nextFeed,stepThenJump} from './src/sim.js'
test('stance-aware jump lets both forward and backward steps develop before takeoff',()=>{
 assert.equal(stepThenJump(0),0)
 for(const x of [-1,-.6,-.25,.25,.6,1]){
   const jump=stepThenJump(x)
   const flight=run(x,jump).frames.filter(f=>f.air)
   assert.ok(Math.abs(flight[0].x-x)<.081)
   assert.ok(Math.abs(flight[53].x-x)<.1)
 }
 assert.ok(run(.6,0).frames.find(f=>f.air).x<.05)
})
test('fresh feeds sample all alternatives and avoid immediate repeats',()=>{
 for(const last of [null,0,1,2]){
   const options=new Set([0,.4,.9].map(n=>nextFeed(last,()=>n)))
   assert.deepEqual(options,new Set([0,1,2].filter(i=>i!==last)))
 }
})
test('representative overhead returns meet the shuttle in front of the hitting shoulder and clear the net',()=>{
 for(const [feed,x,jump] of [[0,.6,Infinity],[1,0,.28],[2,0,.28]]){
   const {frames,near}=run(x,jump,feed)
   const f=frames[near]
   assert.ok(frontContact(f))
   assert.ok(f.arm[0].x-f.b.x>.14)
   assert.ok(f.b.y-f.arm[0].y>.7)
   assert.ok(f.b.u<0)
   const crossing=frames.slice(near).find(pt=>pt.b.x<=netX)
   assert.ok(crossing && crossing.b.y>1.61)
 }
})
test('a late touch behind the shoulder remains a collision without positive feedback',()=>{
 const {frames,near,hit}=run(.1,.28,0)
 assert.ok(hit && frames[near].b.x>frames[near].arm[0].x)
 assert.equal(frontContact(frames[near]),false)
})
