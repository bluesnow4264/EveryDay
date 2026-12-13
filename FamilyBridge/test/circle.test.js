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
 assert.equal((await call(c,'read')).state.care,'Dad')
})
