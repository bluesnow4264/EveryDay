import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {handleRequest} from '../api.mjs'
const source=readFileSync(new URL('../public/client.js',import.meta.url),'utf8')

async function browser(){
 const form={querySelector(){return null},querySelectorAll(){return []},lastElementChild:{}}
 const dialog={showModal(){this.open=true},close(){this.open=false}}
 const nodes={form,dialog}
 const auth={getSession:async()=>({data:{session:null}}),onAuthStateChange(fn){auth.event=fn}}
 const scope={
   authClient:{auth},localStorage:{getItem(k){return this[k]},removeItem(k){delete this[k]}},
   location:{origin:'https://example.org',hash:'',replace(){}},history:{replaceState(){}},
   FormData:class extends Map{constructor(){super(Object.entries(scope.fields))}},
   document:{querySelector:k=>nodes[k]??={innerHTML:'',append(){}},createElement:()=>({})},
   window:{scrollTo(){}},structuredClone,clearTimeout(){},setTimeout(){}
 }
 const run=code=>runInNewContext(code,scope)
 await run(source)
 const submit=async(fields={})=>{
  scope.fields=fields
  await form.onsubmit({preventDefault(){}})
 }
 return {scope,nodes,run,submit,auth}
}
const task={title:'Bring tea',date:'2026-01-31',time:'12:00',owner:'-1',cat:'4',text:'mint',repeat:'3'}
test('monthly series, volunteer, per-date changes, skip, completion history and stop',async()=>{
 const {run,submit}=await browser()
 run('showSample();go(1);edit()')
 await submit(task)
 assert.equal(run('s.tasks.length'),7)
 run("claim(6,'2026-02-28')")
 assert.equal(run("atDate(s.tasks[6],'2026-02-28').owner"),0)
 run("oneDate(6,'2026-02-28')")
 await submit({owner:'1',time:'11:00',text:'ginger'})
 assert.equal(run("atDate(s.tasks[6],'2026-02-28').notes"),'ginger')
 run("switchTo(1);sendTeam(6,'2026-02-28','confirm');switchTo(0)")
 run("toggle(6,'2026-02-28')")
 assert.equal(run("atDate(s.tasks[6],'2026-02-28').done"),false)
 await submit({text:'Delivered tea'})
 run("skipDate(6,'2026-03-31')")
 await submit()
 assert.equal(run("atDate(s.tasks[6],'2026-03-31')"),null)
 run('stopSeries(6)')
 await submit()
 assert.equal(run('s.tasks[6].done'),true)
 assert.equal(run('s.tasks[6].completion.note'),'Delivered tea')
 assert.equal(run('s.tasks[6].date'),'2026-02-28')
 assert.equal(run('s.tasks[6].owner'),1)
})
test('search, today, overdue, next week and daily progress',async()=>{
 const {run,nodes}=await browser()
 run("showSample();s.tasks[0].date=day(-1);go(0)")
 assert.match(nodes['#main'].innerHTML,/1 overdue/)
 run("dueNow('late');searchTasks('Daniel')")
 assert.match(nodes['#results'].innerHTML,/physical therapy/)
 run("dueNow('today');searchTasks('grocer')")
 assert.match(nodes['#results'].innerHTML,/groceries/)
 assert.doesNotMatch(nodes['#results'].innerHTML,/therapy/)
 run("s.tasks[0].repeat=1;dueNow('week');searchTasks('therapy')")
 assert.match(nodes['#results'].innerHTML,/7 tasks/)
 run("go(2);shiftDate(7)")
 assert.equal(run('selected===day(7)'),true)
})
test('status update, like, reply, task conversion, edit, delete and reset',async()=>{
 const {run,submit,nodes}=await browser()
 run("showSample();go(3);compose()")
 await submit({text:'Pick up <tea>'})
 assert.match(nodes['#main'].innerHTML,/&#60;tea&#62;/)
 run('heart(0);reply(0)')
 await submit({text:'I can help'})
 assert.equal(run('s.posts[0].likes[0]'),0)
 assert.equal(run('s.posts[0].replies[0].text'),'I can help')
 run('edit(-1,0)')
 assert.match(nodes.form.innerHTML,/Pick up &#60;tea&#62;/)
 await submit({...task,repeat:'0'})
 run('compose(0)')
 await submit({text:'Updated'})
 assert.equal(run('s.posts[0].text'),'Updated')
 run("removeItem('posts',0)")
 await submit()
 run("removeItem('tasks',6)")
 await submit()
 assert.equal(run('s.tasks.length'),6)
 run("switchTo(1);resetSample()")
 await submit()
 assert.equal(run('me'),0)
})
test('account recovery requests and validates a new password without trimming',async()=>{
 const {run,auth,submit,nodes}=await browser()
 let sent,updated
 auth.resetPasswordForEmail=async email=>{sent=email;return {}}
 auth.updateUser=async data=>{updated=data;return {}}
 run('requestReset()')
 await submit({email:' a@example.org '})
 assert.equal(sent,'a@example.org')
 auth.event('PASSWORD_RECOVERY',{user:{id:'test'}})
 await submit({password:' example ',confirm:'example'})
 assert.equal(updated,undefined)
 assert.match(nodes['#error'].textContent,/do not match/)
 await submit({password:' example ',confirm:' example '})
 assert.equal(updated.password,' example ')
})
test('network failures and concurrent writes keep the editor open',async()=>{
 const {run,nodes,submit,scope,auth}=await browser()
 auth.getSession=async()=>({data:{session:{user:{id:'a'}}}})
 run("identity='a';openCircle({state:{...sample(),version:5},me:0});edit()")
 scope.fetch=async()=>{throw Error('Offline')}
 await submit(task)
 assert.ok(nodes.dialog.open)
 assert.equal(nodes['#error'].textContent,'Offline')
 scope.fetch=async()=>({ok:false,status:409,json:async()=>({error:'Stale'})})
 await submit(task)
 assert.ok(nodes.dialog.open)
 assert.match(nodes['#error'].textContent,/Copy any edits/)
 assert.equal(run('s.tasks.length'),6)
})
test('API preflight, login required, invalid payload, size cap, duplicate membership and expired links',async()=>{
 const api=(method,body,uid,code)=>handleRequest(new Request('https://example.org/',{method,body}),async()=>uid,async()=>{throw {code}})
 for(const [method,body,uid,code,status] of [
  ['OPTIONS',null,null,null,204],['GET',null,null,null,404],['POST','{}',null,null,401],
  ['POST','bad','a',null,400],['POST','x'.repeat(1000001),'a',null,413],
  ['POST','{}','a','23505',409],['POST','{}','a','FB001',410]
 ])assert.equal((await api(method,body,uid,code)).status,status)
})

test('practice circle, adding a second person, member switching and saved sample',async()=>{
 const {run,submit}=await browser()
 run('showSample();practiceCircle()')
 await submit({care:'Parent',name:'Robin'})
 run('practiceMember()')
 await submit({name:'Alex'})
 run('switchTo(1);showSample()')
 assert.equal(run('s.people[me]'),'Alex')
 assert.equal(run('s.practice'),true)
 assert.equal(run('s.tasks.length'),0)
})
test('two browsers: create, invite, join, assign, sync, reply and revoke access via the API',async t=>{
 const {PGlite}=await import('@electric-sql/pglite')
 const {execute}=await import('../circle.js')
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role;')
 for(const file of ['202612120001_familybridge','202612130001_familybridge_access','202612130002_familybridge_plus','202612130003_familybridge_trial','202612130004_familybridge_play','202612130005_familybridge_circles','202612130006_familybridge_capacity']){
  await db.exec(readFileSync(new URL('../supabase/migrations/'+file+'.sql',import.meta.url),'utf8'))
 }
 const a=await browser(),b=await browser()
 for(const client of [a,b]){
  const id=crypto.randomUUID()
  await db.query('insert into auth.users values($1)',[id])
  client.scope.identityId=id
  client.run('identity=identityId')
  client.auth.getSession=async()=>({data:{session:{user:{id},access_token:'test-'+id}}})
  client.scope.fetch=(path,opts)=>handleRequest(new Request('https://example.org'+path,opts),
   async token=>token==='test-'+id?id:null,
   (uid,data)=>db.transaction(tx=>execute(tx,uid,data,{canCreate:async()=>false,configured:true,activeCustomer:async id=>id==="cus_Test"})))
 }
 await db.exec('set role familybridge_server')
 await b.run("api('create',{name:'Blair',care:'Test',plus:true})").then(()=>assert.fail(),e=>assert.equal(e.status,403))
 b.run('setup()')
 assert.equal(b.nodes['#title'].textContent,'FamilyBridge Plus')
 await a.run("api('membership').then(m=>membership=m)")
 a.run('setup(null,true)')
 await a.submit({name:'Alex',care:'Parent',mark:'♡',category:'Family care'})
 assert.equal(a.run('trial.days'),14)
 await assert.rejects(a.run("api('create',{name:'Alex',care:'Extra'})"),e=>e.status===403)
 await assert.rejects(a.run("api('startTrial',{name:'Alex',care:'Dad'})"),e=>e.status===403)
 const invite=await a.run("api('invite')")
 b.scope.code=invite.code
 b.run('setup(code)')
 await b.submit({name:'Blair'})
 assert.equal(b.run('s.care'),'♡ Parent')
 assert.equal(b.run("taskTitles('appointment')[0]"),'Drive to an appointment')
 assert.equal(b.run('s.tasks.length'),0)
 await a.run('sync()')
 assert.equal(a.run('s.people[1]'),'Blair')
 a.run('go(1);edit()')
 await a.submit({...task,owner:'1',repeat:'0'})
 await b.run('sync()')
 assert.equal(b.run('s.tasks[0].owner===me'),true)
 assert.equal(b.run('s.tasks[0].pending'),true)
 await assert.rejects(a.run("api('team',{i:0,date:s.tasks[0].date,version:s.version,action:'confirm'})"),/invited member/)
 await assert.rejects(b.run("api('save',{version:s.version,state:{...s,tasks:[{...s.tasks[0],pending:false,done:true}]}})"),/Confirm/)
 await b.run("sendTeam(0,s.tasks[0].date,'confirm')")
 assert.equal(b.run('!!s.tasks[0].pending'),false)
 b.run('compose()')
 await b.submit({text:'On it'})
 await a.run('sync()')
 a.run('reply(0)')
 await a.submit({text:'Thanks'})
 await b.run('sync()')
 assert.equal(b.run('s.posts[0].replies[0].text'),'Thanks')
 for(const days of [3,1,0]){
  await db.exec("reset role;update familybridge.trials set ends_at=now()+interval '"+days+" days';set role familybridge_server")
  await a.run('sync()')
  assert.equal(a.run('trial.days'),days)
  assert.match(a.nodes['#main'].innerHTML,days===3?/Plus ends in 3 days/:days===1?/Last day of Plus/:/Plus access has ended/)
 }
 await b.run('sync()')
 assert.equal(b.run('limited()'),true)
 await assert.rejects(a.run("api('invite')"),e=>e.status===403)
 for(const client of [a,b]){
  await assert.rejects(client.run("api('save',{version:s.version,state:{...s,tasks:[...s.tasks,s.tasks[0]]}})"),e=>e.status===403)
 }
 await b.run("api('save',{version:s.version,state:{...s,tasks:[{...s.tasks[0],done:true}]}})")
 await a.run('sync()')
 assert.equal(a.run('s.tasks[0].done'),true)
 await db.exec("reset role;insert into familybridge.billing_customers select user_id,'cus_Test' from familybridge.trials;set role familybridge_server")
 await b.run('sync()')
 assert.equal(b.run('limited()'),false)
 await a.run('sync()')
 assert.equal(a.run('limited()'),false)
 await a.run("api('invite')")
 await a.run("api('save',{version:s.version,state:{...s,tasks:[{...s.tasks[0],done:false}]}})")
 await a.run('sync()')
 a.run('manageAccess(1)')
 await a.submit()
 assert.equal(a.run('s.tasks[0].owner'),-1)
 assert.equal((await b.run("api('read')")).state,null)
 const create=()=>db.transaction(tx=>execute(tx,a.scope.identityId,{op:'create',name:'Alex',care:'Extra'},
  {canCreate:async()=>true,activeCustomer:async()=>true}))
 assert.equal((await create()).trial,null)
 assert.equal((await create()).circles.length,3)
 await assert.rejects(create(),/three circles/)
})


test('explicit completion, cancel, optional note, searchable history and reopen',async()=>{
 const {run,submit,nodes}=await browser()
 run('showSample();go(1);edit()')
 await submit({...task,repeat:'0'})
 run('toggle(6)')
 assert.match(nodes.form.innerHTML,/Confirm completion/)
 assert.match(nodes.form.innerHTML,/Cancel/)
 run('dlg.close()')
 assert.equal(run('s.tasks[6].done'),false)
 run('toggle(6)')
 await submit({text:'  Delivered <tea>  '})
 run('go(1,3);searchTasks("delivered")')
 assert.match(nodes['#results'].innerHTML,/Bring tea/)
 run('completedTask(6)')
 assert.match(nodes.form.innerHTML,/Delivered &#60;tea&#62;/)
 assert.match(nodes.form.innerHTML,/mint/)
 assert.equal(run('s.tasks[6].done'),true)
 run('toggle(6)')
 await submit()
 assert.equal(run('s.tasks[6].completion'),undefined)
 run('toggle(6)')
 await submit({text:''})
 assert.equal(run('s.tasks[6].completion.note'),'')
})

test('handoff, discussion, activity and house ads',async()=>{
 const {run,submit,nodes}=await browser()
 run('showSample();s.tasks[0].owner=0;discussion(0,s.tasks[0].date)')
 assert.match(nodes.form.innerHTML,/Request handoff/)
 await submit({text:'I can bring tea'})
 run('requestHelp(0,s.tasks[0].date)')
 await submit({to:'1'})
 assert.equal(run('s.tasks[0].owner'),0)
 run('switchTo(1);discussion(0,s.tasks[0].date)')
 assert.match(nodes.form.innerHTML,/I can bring tea/)
 assert.match(nodes.form.innerHTML,/Accept handoff/)
 await run("sendTeam(0,s.tasks[0].date,'accept')")
 assert.equal(run('s.tasks[0].owner'),1)
 run('activityLog()')
 assert.match(nodes.form.innerHTML,/accepted/)
 run('demo=false;accountPaid=false;page=0')
 assert.match(run('houseAd()'),/Advertisement/)
 run('accountPaid=true')
 assert.equal(run('houseAd()'),'')
})
test('local reminder windows exclude completed tasks and sensitive text',async()=>{
 const {run}=await browser()
 const alerts=run("makeAlerts([{slot:0,tasks:sample().tasks}],{lead:15,late:15,organizer:60},date(day()).setHours(8))")
 assert.equal(alerts.length,6)
 assert.ok(!JSON.stringify(alerts).includes('Mom'))
 assert.ok(alerts.some(([,label])=>label==='Upcoming task'))
})

test('assignment decisions and releases preserve the task and its notes',async()=>{
 const {run,submit,nodes}=await browser()
 run('showSample();go(1);edit()')
 await submit({...task,owner:'1',repeat:'0'})
 assert.equal(run('s.tasks[6].pending'),true)
 run('switchTo(1)')
 assert.match(nodes['#main'].innerHTML,/Decline/)
 run("sendTeam(6,s.tasks[6].date,'deny')")
 assert.equal(run('s.tasks[6].owner'),-1)
 for(const actor of [0,1]){
  run('switchTo(0);edit(6)')
  await submit({...task,owner:'1',repeat:'0'})
  run("switchTo(1);sendTeam(6,s.tasks[6].date,'confirm')")
  assert.equal(run('!!s.tasks[6].pending'),false)
  run("switchTo("+actor+");sendTeam(6,s.tasks[6].date,'release')")
  assert.equal(run('s.tasks[6].owner'),-1)
  assert.equal(run('s.tasks[6].notes'),'mint')
 }
})
