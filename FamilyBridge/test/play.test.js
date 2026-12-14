import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {readFileSync,readdirSync} from 'node:fs'
import {execute} from '../circle.js'
import {entitlement,accountId,sku} from '../play.mjs'

const owner=crypto.randomUUID(),member=crypto.randomUUID()
const order={externalAccountIdentifiers:{obfuscatedExternalAccountId:accountId(owner)},lineItems:[{productId:sku,offerDetails:{basePlanId:'monthly'},expiryTime:new Date(Date.now()+86400000).toISOString()}]}
test('Play verifies account, plan, expiry, grace period and cancellation',()=>{
 const active=(state,now)=>entitlement({...order,subscriptionState:'SUBSCRIPTION_STATE_'+state},accountId(owner),now).active
 for(const state of ['ACTIVE','CANCELED','IN_GRACE_PERIOD'])assert.ok(active(state))
 for(const state of ['PAUSED','EXPIRED','ON_HOLD','PENDING'])assert.ok(!active(state))
 assert.ok(!active('CANCELED',Date.now()+2*86400000))
 assert.throws(()=>entitlement(order,accountId(member)),/account/)
 assert.throws(()=>entitlement({...order,lineItems:[]},accountId(owner)),/plan/)
})
test('Play purchase enables web creation and invited members, blocks duplicate Stripe checkout and expires',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role;')
 const dir=new URL('../supabase/migrations/',import.meta.url)
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync(new URL(f,dir),'utf8'))
 await db.query('insert into auth.users values($1),($2)',[owner,member])
 await db.exec('set role familybridge_server')
 let active=true,stripe=true
 const play={get:async(token,id)=>entitlement({...order,subscriptionState:'SUBSCRIPTION_STATE_'+(active?'ACTIVE':'EXPIRED')},id)}
 const billing={configured:true,activeCustomer:async()=>false,canCreate:async()=>stripe}
 const call=(uid,op,data={})=>db.transaction(tx=>execute(tx,uid,{op,...data},billing,play))
 await assert.rejects(call(owner,'playStart'),/web/)
 stripe=false
 assert.equal((await call(owner,'playStart')).account,accountId(owner))
 await assert.rejects(call(owner,'checkout'),/30 minutes/)
 await assert.rejects(call(member,'playVerify',{token:'test'}),/account/)
 await call(owner,'playVerify',{token:'test'})
 assert.equal((await call(owner,'membership')).google,true)
 await assert.rejects(call(owner,'checkout'),/Google Play/)
 const created=await call(owner,'create',{name:'Organizer',care:'Test'})
 assert.equal(created.trial,null)
 const joined=await call(member,'join',{name:'Member',...await call(owner,'invite')})
 assert.equal(joined.trial,null)
 await assert.rejects(call(member,'playStart'),/organizers/)
 const another=()=>call(owner,'create',{name:'Organizer',care:'Another'})
 const second=await another(), third=await another()
 await assert.rejects(another(),/three circles/)
 const circle=second.circle
 const link=()=>call(owner,'invite',{circle})
 const accept=(id,invite)=>call(id,'join',{name:'Guest',...invite})
 const ids=Array.from({length:15},()=>crypto.randomUUID())
 await db.exec('reset role')
 for(const id of ids)await db.query('insert into auth.users values($1)',[id])
 await db.exec('set role familybridge_server')
 for(const id of ids.slice(0,13))await accept(id,await link())
 const first=await link(),pending=await link()
 const full=await accept(ids[13],first)
 assert.equal(full.state.people.length,15)
 await assert.rejects(accept(ids[14],pending),/15 members/)
 await assert.rejects(link(),/15 members/)
 await call(owner,'remove',{circle,slot:1,version:full.state.version})
 const replaced=await accept(ids[14],await link())
 assert.equal(replaced.me,15)
 assert.equal(replaced.state.retired.length,1)
 assert.equal((await call(owner,'read',{circle:created.circle})).state.people.length,2)
 active=false
 await db.exec("reset role;update familybridge.play_orders set verified=now()-interval '10 minutes';set role familybridge_server")
 assert.equal((await call(member,'read')).trial.days,0)
 await assert.rejects(call(owner,'invite',{circle:third.circle}),/ended/)
})
