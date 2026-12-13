import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {execute} from '../circle.js'
import {randomUUID} from 'node:crypto'

test('EveryDay identity and independent family circles',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role;')
 await db.exec(readFileSync(new URL('../supabase/migrations/202612120001_familybridge.sql',import.meta.url),'utf8'))
 await db.exec(readFileSync(new URL('../supabase/migrations/202612130001_familybridge_access.sql',import.meta.url),'utf8'))
 await db.exec(readFileSync(new URL('../supabase/migrations/202612130002_familybridge_plus.sql',import.meta.url),'utf8'))
 await db.exec(readFileSync(new URL('../supabase/migrations/202612130003_familybridge_trial.sql',import.meta.url),'utf8'))
 for(const file of ["202612130004_familybridge_play","202612130005_familybridge_circles"])await db.exec(readFileSync(new URL("../supabase/migrations/"+file+".sql",import.meta.url),"utf8"))
 const [a,b,c,d]=Array.from({length:4},()=>randomUUID())
 for(const uid of [a,b,c,d])await db.query('insert into auth.users values($1)',[uid])
 await db.exec('set role authenticated')
 await assert.rejects(db.query('select * from familybridge.circles'),/permission denied/)
 await db.exec('reset role;set role familybridge_server')
 const call=(uid,op,data={})=>db.transaction(tx=>execute(tx,uid,{op,...data},{canCreate:async()=>uid===a||uid===c}))
 await assert.rejects(call(null,'read'),/sign in/)
 await assert.rejects(call(b,'create',{name:'Blair',care:'Mom',plus:true,customer_id:'fake'}),e=>e.status===403)
 assert.equal((await call(b,'membership')).plus,false)
 assert.equal((await call(a,'membership')).plus,true)
 const original=await call(a,'create',{name:'Alex',care:'Mom'})
 assert.equal((await call(b,'read')).state,null)
 await call(c,'create',{name:'Casey',care:'Dad'})
 const {code}=await call(a,'invite')
 const joined=await call(b,'join',{code,name:'Blair'})
 assert.equal(joined.me,1)
 await assert.rejects(call(d,'join',{code,name:'Dan'}),/Invalid invitation/)
 await assert.rejects(call(b,'invite'),/organizer/)
 const save=(uid,state)=>call(uid,'save',{version:state.version,state})
 await assert.rejects(save(a,original.state),/changed/)
 const draft=joined.state
 draft.tasks.push({owner:1,title:'Visit',date:'2026-12-12',time:'12:00',cat:2,repeat:2,done:false,notes:'',instances:{'2026-12-19':null}})
 draft.posts.push({from:1,text:'On my way',likes:[],replies:[]})
 const saved=await save(b,draft)
 assert.deepEqual((await call(a,'read')).state,saved.state)
 assert.deepEqual(await call(a,'read',{version:saved.state.version}),{unchanged:true})
 assert.deepEqual((await call(a,'read',{version:joined.state.version})).state,saved.state)
 assert.deepEqual(await call(d,'read',{version:saved.state.version}),{state:null})
 assert.equal((await call(c,'read')).state.tasks.length,0)
 await assert.rejects(save(a,{...saved.state,posts:[]}),/author/)
 await assert.rejects(save(b,{...saved.state,people:['Alex']}),/Invalid/)
 saved.state.tasks[0].repeat=9
 await assert.rejects(save(b,saved.state),/Invalid/)
 await db.exec('reset role')
 const second=await callAsServer()
 async function callAsServer(){
  await db.exec('set role familybridge_server')
  const result=await call(a,'invite')
  await db.exec("reset role;update familybridge.invites set expires_at=now()-interval '1 hour';set role familybridge_server")
  return result
 }
 await assert.rejects(call(d,'join',{code:second.code,name:'Dan'}),/Invalid invitation/)

 const version=saved.state.version
 await assert.rejects(call(b,'remove',{version,slot:1}),/organizer/)
 await assert.rejects(call(a,'remove',{version,slot:0}),/Invalid/)
 await assert.rejects(call(a,'remove',{version:1,slot:1}),/Refresh/)
 const pending=await call(a,'invite')
 await call(a,'revoke',{version})
 await assert.rejects(call(d,'join',{code:pending.code,name:'Dan'}),/Invalid invitation/)
 const another=await call(a,'invite')
 const after=await call(a,'remove',{version,slot:1})
 assert.equal(after.state.tasks[0].owner,-1)
 assert.equal(after.state.posts[0].from,1)
 assert.deepEqual(after.state.retired,[1])
 assert.deepEqual(await call(b,'read'),{state:null})
 await assert.rejects(save(b,after.state),/Join/)
 await assert.rejects(call(d,'join',{code:another.code,name:'Dan'}),/Invalid invitation/)
 const member=await call(d,'join',{...await call(a,'invite'),name:'Dan'})
 assert.equal(member.me,2)
 member.state.tasks[0].owner=1
 await assert.rejects(save(a,member.state),/current member/)
 const updated=(await call(d,'read')).state
 updated.tasks.push({owner:0,title:'Groceries',date:'2026-12-12',time:'',cat:1,repeat:0,done:true,notes:'milk',completion:{note:'Delivered'}})
 const result=await save(d,updated)
 const shared=(await call(a,'read')).state.tasks.at(-1)
 assert.equal(shared.completion.by,2)
 assert.equal(shared.completion.note,'Delivered')
 assert.ok(Date.parse(shared.completion.at))
 const copy=structuredClone(result.state)
 copy.tasks.at(-1).completion.by=0
 await assert.rejects(save(d,copy),/Invalid/)
 await save(a,result.state)
 assert.equal((await call(c,'read')).state.care,'Dad')
 const first=(await call(d,'read')).circle
 const secondCircle=await call(d,'join',{...await call(c,'invite'),name:'Dan'})
 assert.equal(secondCircle.circles.length,2)
 assert.equal(secondCircle.state.care,'Dad')
 const agenda=(await call(d,'agenda')).circles
 assert.equal(agenda.length,2)
 assert.ok(!JSON.stringify(agenda).includes('Delivered'))
 await assert.rejects(call(d,'save',{state:secondCircle.state,version:secondCircle.state.version}),/Select a circle/)
 assert.equal((await call(b,'read',{circle:first})).state,null)
 const parent=(await call(d,'read',{circle:first})).state
 assert.equal(parent.care,'Mom')
 const action=(uid,version,action,args={})=>call(uid,'team',{version,circle:first,i:0,date:'2026-12-12',action,...args})
 const comment=await action(d,parent.version,'comment',{text:'Can you cover?',from:0})
 assert.equal(comment.state.tasks[0].threads['2026-12-12'].comments[0].from,2)
 const draft2=comment.state
 draft2.tasks[0].owner=2
 const changed=await save(a,draft2)
 const proposal=await action(d,changed.state.version,'request',{to:0})
 assert.equal(proposal.state.tasks[0].owner,2)
 await assert.rejects(action(d,proposal.state.version,'accept'),/no longer/)
 const accepted=await action(a,proposal.state.version,'accept')
 assert.equal(accepted.state.tasks[0].instances['2026-12-12'].owner,0)
 assert.equal(accepted.state.tasks[0].owner,2)
 assert.match(accepted.state.activity[0].label,/accepted/)
 assert.equal((await call(c,'read')).state.tasks.length,0)
})
