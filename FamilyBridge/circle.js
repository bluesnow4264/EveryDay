function teamwork(state,me,{i,date,action,text,to}){
 const task=state.tasks[i]
 if(!Number.isInteger(i)||!task||date!==task.date&&!task.repeat)throw Error('Choose a valid task.')
 const override=task.instances?.[date]
 if(override===null)throw Error('This date was skipped.')
 const owner=override?.owner??task.owner,done=override?.done??task.done
 const thread=(task.threads??={})[date]??={comments:[]}
 let label
 if(action==='comment'){
  if(typeof text!=='string'||!text.trim()||text.length>1800)throw Error('Enter a comment of up to 1800 characters.')
  thread.comments.push({from:me,text:text.trim(),at:Date.now()})
  label='commented on'
 }else{
  if(done)throw Error('This task is already complete.')
  const pending=thread.request
  if(action==='request'){
   if(owner!==me||!Number.isInteger(to)||to===me||!state.people[to]||state.retired?.includes(to))throw Error('Choose another current member.')
   thread.request={from:me,to}
   label='requested a handoff for'
  }else{
   if(!pending||pending.from!==owner||!(action==='withdraw'&&owner===me||['accept','decline'].includes(action)&&pending.to===me))throw Error('This request is no longer available.')
   if(action==='accept'){
    if(task.repeat)((task.instances??={})[date]??={done:false}).owner=me
    else task.owner=me
   }
   delete thread.request
   label={accept:'accepted',decline:'declined',withdraw:'withdrew'}[action]+' a handoff for'
  }
 }
 recordEvent(state,me,label,override?.title||task.title,date)
}
function recordEvent(state,by,label,title,date){
 state.activity=[{by,label,title,date,at:Date.now()},...(state.activity||[])].slice(0,150)
}
import {accountId} from './play.mjs'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {isDeepStrictEqual as same} from 'node:util'

function check(ok,message='Invalid data.',status=400){
  if(!ok) throw Object.assign(Error(message),{status})
}
function string(x,max=50,optional=false){
  check(typeof x==='string' && x.length<=max && (optional || x.trim().length))
  return x.trim()
}
function validDate(x){
  check(typeof x==='string' && /^\d{4}-\d\d-\d\d$/.test(x) && x>='1900-01-01' &&
    Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x)
  return x
}
function tasks(input,count,before,me){
  const previous=new Map(before.filter(t=>t.threadId).map(t=>[t.threadId,t]))
  const records=new Set()
  const key=(t,date,c)=>JSON.stringify([t.title,date,c.by,c.at,c.note])
  for(const task of before){
    if(task.completion)records.add(key(task,task.date,task.completion))
    for(const [date,v] of Object.entries(task.instances||{}))if(v?.completion)records.add(key(v,date,v.completion))
  }
  check(Array.isArray(input))
  const fields=(t,date)=>{
    check(t && Number.isInteger(t.owner) && t.owner>=-1 && t.owner<count && typeof t.done==='boolean')
    const out={owner:t.owner,done:t.done}
    if(t.title!==undefined)out.title=string(t.title,100)
    if(t.notes!==undefined)out.notes=string(t.notes,1800,true)
    if(t.time!==undefined){
      check(typeof t.time==='string' && /^(?:([01]\d|2[0-3]):[0-5]\d)?$/.test(t.time))
      out.time=t.time
    }
    if(t.cat!==undefined){
      check(Number.isInteger(t.cat)&&t.cat>=0&&t.cat<6)
      out.cat=t.cat
    }
    if(t.completion!==undefined){
      const c=t.completion
      check(t.done&&c&&typeof c==='object'&&out.title&&!t.repeat)
      const note=string(c.note,1800,true)
      if(c.by===undefined&&c.at===undefined)out.completion={note,by:me,at:new Date().toISOString()}
      else{
        check(records.delete(key(t,date,c)))
        out.completion={note,by:c.by,at:c.at}
      }
    }
    return out
  }
  return input.map(t=>{
    let out=fields(t,t.date)
    if(t.sourceThread){
      const old=previous.get(t.sourceThread)
      check(old?.instances?.[t.date]?.done&&t.done&&old.threads[t.date]&&!t.threadId)
      out.threadId=randomUUID()
      out.threads={[t.date]:old.threads[t.date]}
    }
    if(t.threadId){
      const old=previous.get(t.threadId)
      check(old)
      previous.delete(t.threadId)
      out.threadId=t.threadId
      out.threads=!old.repeat&&!t.repeat&&old.date!==t.date?{[t.date]:old.threads[old.date]||{comments:[]}}:old.threads
    }
    check(out.title && out.cat!==undefined && out.time!==undefined && out.notes!==undefined)
    out.date=validDate(t.date)
    out.repeat=t.repeat??0
    check(Number.isInteger(out.repeat)&&out.repeat>=0&&out.repeat<=4)
    if(t.instances){
      out.instances={}
      for(const [date,v] of Object.entries(t.instances))out.instances[validDate(date)]=v===null?null:fields(v,date)
    }
    return out
  })
}
// Reconstruct each update from the stored author and prior conversation.
function posts(input,previous,me){
  check(Array.isArray(input))
  const existing=new Map(previous.map(p=>[p.id,p]))
  const result=input.map(p=>{
    check(p && Array.isArray(p.likes)&&Array.isArray(p.replies))
    check(typeof p==='object'&&p!==null)
    if(!p.id){
      check(p.from===me && !p.likes.length && !p.replies.length)
      return {id:randomUUID(),from:me,text:string(p.text,1800),at:Date.now(),likes:[],replies:[]}
    }
    const old=existing.get(p.id)
    check(old && old.from===p.from && (old.from===me||old.text===p.text))
    existing.delete(p.id)
    const others=a=>a.filter(i=>i!==me)
    check(same(others(p.likes),others(old.likes)))
    check(same(p.replies.slice(0,old.replies.length),old.replies))
    const added=p.replies.slice(old.replies.length).map(r=>{
      check(r?.from===me)
      return {from:me,text:string(r.text,1800)}
    })
    return {...old,text:string(p.text,1800),likes:[...others(old.likes),...(p.likes.includes(me)?[me]:[])],
      replies:[...old.replies,...added]}
  })
  check([...existing.values()].every(p=>p.from===me),'Only the author can delete an update.',403)
  return result
}

export async function execute(db,uid,data,billing,play){
  check(uid,'Please sign in again.',401)
  check(data&&typeof data==='object')
  const query=async(sql,args=[])=> (await db.query(sql,args)).rows[0]
  await query("select set_config('familybridge.uid',$1,true)",[uid])
  const directory=async()=> (await db.query("select c.id,c.state->>'care' as care,m.slot from familybridge.circles c join familybridge.members m on m.circle_id=c.id where m.user_id=$1 order by m.slot,c.id",[uid])).rows
  if(data.op==='circles')return {circles:await directory()}
  if(data.op==='agenda'){
    const rows=(await db.query("select c.id,c.state->>'care' as care,m.slot,c.state->'tasks' as tasks from familybridge.circles c join familybridge.members m on m.circle_id=c.id where m.user_id=$1",[uid])).rows
    return {circles:rows.map(r=>({...r,tasks:r.tasks.map(t=>{
      const summary=({title,date,time,owner,repeat,done})=>({title,date,time,owner,repeat,done})
      return {...summary(t),instances:Object.fromEntries(Object.entries(t.instances||{}).map(([d,v])=>[d,v&&summary(v)]))}
    })}))}
  }
  async function playAccess(circle=false){
    if(!play)return false
    const order=await query(circle?'select * from familybridge.play_owner()':'select * from familybridge.play_orders where user_id=$1',circle?[]:[uid])
    if(!order)return false
    if(Date.now()-Date.parse(order.verified)<300000)return Date.parse(order.expires)>Date.now()
    const result=await play.get(order.token,order.account)
    if(order.account===accountId(uid))await query('update familybridge.play_orders set expires=$1,verified=now() where user_id=$2 and token=$3',[new Date(result.active?result.end:0),uid,order.token])
    return result.active
  }
  const stripeActive=async()=>await billing?.canCreate(db,uid)===true
  if(['playStart','playVerify'].includes(data.op)){
    check(play,'Google Play is not configured yet.',503)
    await query('select pg_advisory_xact_lock(hashtext($1))',['familybridge:'+uid])
    const member=await query('select slot from familybridge.members where user_id=$1 order by slot',[uid])
    check(!member||member.slot===0,'Only organizers can upgrade.',403)
    check(!await stripeActive(),'Plus is already active on the web.',409)
    const account=accountId(uid)
    if(data.op==='playStart'){
      check(!await playAccess(),'Plus is already active.',409)
      check(!await billing?.stripePending?.(db,uid),'Finish or cancel your web checkout first.',409)
      await query("insert into familybridge.play_checkouts values($1,now()+interval '30 minutes') on conflict(user_id) do update set reserved_until=excluded.reserved_until",[uid])
      return {account}
    }
    const token=string(data.token,4096)
    const result=await play.get(token,account)
    check(result.active,'No active Google Play subscription found.',403)
    await query('insert into familybridge.play_orders(user_id,token,account,expires) values($1,$2,$3,$4) on conflict(user_id) do update set token=excluded.token,account=excluded.account,expires=excluded.expires,verified=now()',[uid,token,account,new Date(result.end)])
    await query('update familybridge.trials set paid=false,verified_at=null where user_id=$1',[uid])
    await query('delete from familybridge.play_checkouts where user_id=$1',[uid])
    return {verified:true}
  }
  if(data.op==='membership'){
    try{
      const google=await playAccess(),plus=google||await stripeActive()
      const used=await query('select 1 from familybridge.trials where user_id=$1',[uid])
      const linked=await query('select 1 from familybridge.billing_customers where user_id=$1',[uid])
      return {plus,google,linked:!!linked,live:!!billing?.live,eligible:!plus&&!used,checkout:!!billing?.configured}
    }catch{return {plus:false,checkout:false,unavailable:true}}
  }
  if(data.op==='checkout'||data.op==='portal'){
    check(billing?.configured,'Checkout is not configured.',503)
    const member=await query('select slot from familybridge.members where user_id=$1 order by slot',[uid])
    check(!member||member.slot===0,'Only organizers can upgrade.',403)
    if(data.op==='portal')return billing.portal(db,uid)
    if(play){
      await query('select pg_advisory_xact_lock(hashtext($1))',['familybridge:'+uid])
      check(!await playAccess(),'Manage your active subscription in Google Play.',409)
      check(!await query('select 1 from familybridge.play_checkouts where user_id=$1 and reserved_until>now()',[uid]),'Google Play checkout started recently. Wait 30 minutes before switching providers.',409)
    }
    check(!billing.live||data.live===true,'Reload to review current billing terms.',409)
    return billing.checkout(db,uid,data.interval)
  }
  const adding=['join','create','startTrial'].includes(data.op)
  if(adding)await query("select pg_advisory_xact_lock(hashtext($1))",['join:'+uid])
  const existing=await directory()
  const starting=data.op==='startTrial'
  if(data.op==='create'||starting){
    if(starting){
      check(!await query('select 1 from familybridge.trials where user_id=$1',[uid]),'Trial already used.',403)
      check(!await playAccess()&&!await stripeActive(),'Plus is already active.',409)
    }else
    check(await playAccess()||await stripeActive(),'FamilyBridge Plus is required to create a circle. Joining is free.',403)

    const state={people:[string(data.name)],care:string(data.care),tasks:[],posts:[]}
    await query('select familybridge.create_circle($1)',[JSON.stringify(state)])
  }
  if(data.op==='join'){
    check(typeof data.code==='string'&&/^[a-f0-9]{64}$/.test(data.code))
    await query("select set_config('familybridge.invite',$1,true)",[digest(data.code)])
    await query('select familybridge.join_circle($1)',[string(data.name)])
  }
  const circles=adding?await directory():existing
  const target=adding?circles.find(c=>!existing.some(v=>v.id===c.id)):data.circle?circles.find(c=>c.id===data.circle):circles[0]
  if(!target&&data.op==='read')return {state:null}
  check(target,'Join a care circle first.',403)
  if(!adding&&circles.length>1&&!data.circle)check(data.op==='read'&&!data.version,'Select a circle before continuing.',409)
  await query("select set_config('familybridge.circle',$1,true)",[target.id])
  const knownVersion=data.op==='read'&&Number.isInteger(data.version)&&data.version>=1&&data.version<=2147483647
    ?data.version:null
  const row=await query(`
    select c.id, case when c.revision = $2 then null else c.state end as state,
           c.revision, m.slot
    from familybridge.circles c join familybridge.members m on m.circle_id = c.id
    where m.user_id = $1 and c.id=$3
  `,[uid,knownVersion,target.id])
  if(!row && data.op==='read')return {state:null}
  check(row,'Join a care circle first.',403)
  const {id,state,revision,slot:me}=row
  if(starting)await query('insert into familybridge.trials(user_id,circle_id) values($1,$2)',[uid,id])
  // A direct purchase has no free period. Reuse the circle-level renewal check.
  if(data.op==='create'&&(billing?.activeCustomer||play)){
    await query("insert into familybridge.trials(user_id,circle_id,ends_at,paid,verified_at) values($1,$2,now(),true,now())",[uid,id])
  }
  const trial=await query("select ends_at,ceil(extract(epoch from ends_at-now())/86400)::int as days, paid,verified_at>now()-interval '5 minutes' as fresh,familybridge.trial_customer() as customer from familybridge.trials where circle_id=$1",[id])
  let access={}
  if(trial){
    let paid=trial.paid,unavailable=false
    if(trial.customer&&(!trial.fresh||(me===0&&data.op==='read'&&!knownVersion))){
      try{
        paid=await billing.activeCustomer(trial.customer)
      }catch{unavailable=true;paid=false}
      if(!unavailable)await query('update familybridge.trials set paid=$1,verified_at=now() where circle_id=$2',[paid,id])
    }
    if(play){
      try{const google=await playAccess(true);access.google=google;paid=google||(!!trial.customer&&paid)}
      catch{unavailable=true;paid=!!trial.customer&&paid}
    }
    access={...access,trial:paid?null:{days:Math.max(0,trial.days),end:new Date(trial.ends_at).toISOString(),
      linked:me===0&&!!trial.customer,live:!!billing?.live,checkout:me===0&&!!billing?.configured,unavailable}}
  }
  if(knownVersion===revision)return {unchanged:true,...access,...(data.circle?{circles}:{})}
  const locked=access.trial?.days===0
  const message='Plus access ended. The organizer can upgrade to resume planning.'
  if(locked)check(!['invite','join'].includes(data.op),message,403)
  if(data.op==='revoke'||data.op==='remove'){
    check(me===0,'Only the organizer can manage access.',403)
    check(data.version===revision,'Refresh the circle and try again.',409)
    const slot=data.op==='remove'?data.slot:null
    if(data.op==='remove'){
      check(Number.isInteger(slot)&&slot>0&&slot<state.people.length&&!state.retired?.includes(slot))
      // Never reuse the slot. Earlier comments and completed work keep their attribution.
      state.retired=[...(state.retired||[]),slot]
      for(const task of state.tasks){
        for(const th of Object.values(task.threads||{}))if([th.request?.from,th.request?.to].includes(slot))delete th.request
        if(!task.done&&task.owner===slot)task.owner=-1
        for(const date of Object.values(task.instances||{})){
          if(date&&!date.done&&date.owner===slot)date.owner=-1
        }
      }
    }
    try{
      const {count}=await query('select familybridge.restrict_access($1,$2,$3) as count',
        [revision,slot,slot===null?null:JSON.stringify(state)])
      return {count,me,state:{...state,version:revision+(slot===null?0:1)}}
    }catch(e){
      check(e.code!=='FB003','Refresh the circle and try again.',409)
      check(e.code!=='FB002','Only the organizer can manage access.',403)
      throw e
    }
  }
  if(data.op==='invite'){
    check(me===0,'Only the organizer can invite members.',403)
    const code=randomBytes(32).toString('hex')
    await query('insert into familybridge.invites(digest,circle_id) values($1,$2)',[digest(code),id])
    return {code}
  }
  if(data.op==='team'){
    check(!locked,message,403)
    check(data.version===revision,'Refresh the circle and try again.',409)
    const task=state.tasks[data.i]
    check(Number.isInteger(data.i)&&task&&(task.repeat?scheduled(task,validDate(data.date)):task.date===data.date),'Invalid task date.')
    try{teamwork(state,me,data)}catch(e){check(false,e.message)}
    task.threadId??=randomUUID()
    return persist()
  }
  if(data.op==='save'){
    check(data.version===revision,'Your circle changed. Please retry your edit.',409)
    check(data.state && same(state.people,data.state.people) && state.care===data.state.care)
    const next=tasks(data.state.tasks,state.people.length,state.tasks,me)
    if(locked)check(same(data.state.posts,state.posts)&&completionOnly(state.tasks,next,me),message,403)
    for(let i=0;i<Math.max(state.tasks.length,next.length);i++){
      const prior=state.tasks[i],item=next[i]
      if(same(prior,item))continue
      if(next.length<state.tasks.length){recordEvent(state,me,'removed',prior.title,prior.date);break}
      let label=prior?'edited':'added',date=item.date
      if(prior){
        const slot=Object.keys(item.instances||{}).find(d=>!same(prior.instances?.[d],item.instances[d]))
        const a=slot?prior.instances?.[slot]:prior,b=slot?item.instances[slot]:item
        if(slot)date=slot
        if(!b)label='skipped'
        else if(b.done&&!a?.done)label='completed'
        else if(a?.done&&!b.done)label='reopened'
        else if(b.owner!==(a?.owner??prior.owner))label='reassigned'
      }
      recordEvent(state,me,label,item.title,date)
    }
    for(const task of next)for(const [d,thread] of Object.entries(task.threads||{})){
      const v=task.instances?.[d]
      if(v===null||task.done||v?.done||thread.request?.from!==(v?.owner??task.owner))delete thread.request
    }
    state.tasks=next
    for(const t of state.tasks){
      for(const item of [t,...Object.values(t.instances||{})]){
        if(item&&!item.done)check(!state.retired?.includes(item.owner),'Choose a current member.')
      }
    }
    state.posts=posts(data.state.posts,state.posts,me)
    return persist()
  }
  async function persist(){
    const encoded=JSON.stringify(state)
    check(Buffer.byteLength(encoded)<900000,'Circle storage limit reached.',413)
    const updated=await query('update familybridge.circles set state=$1,revision=revision+1,updated_at=now() where id=$2 and revision=$3 returning revision',[encoded,id,revision])
    check(updated,'Your circle changed. Please retry your edit.',409)
    return {state:{...state,version:updated.revision},me}
  }
  check(['read','create','startTrial','join'].includes(data.op))
  return {state:{...state,version:revision},me,...access,circle:id,circles}
}
const digest=code=>createHash('sha256').update(code).digest('hex')




function scheduled(t,d){
 if(!t.repeat||d<t.date)return false
 const start=new Date(t.date),end=new Date(d)
 if(t.repeat<3)return (end-start)%(86400000*(t.repeat===1?1:7))===0
 const month=end.getUTCMonth()
 if(t.repeat===4&&start.getUTCMonth()!==month)return false
 end.setUTCMonth(month+1,0)
 return Number(d.slice(-2))===Math.min(start.getUTCDate(),end.getUTCDate())
}
function completionOnly(before,after,me){
 if(before.length!==after.length)return false
 return before.every((old,i)=>{
  const expected=structuredClone(old),next=after[i]
  if(!old.repeat&&!old.done&&next.done){
   expected.done=true
   if(next.completion)expected.completion=next.completion
   if(old.owner<0)expected.owner=me
  }
  for(const [date,v] of Object.entries(next.instances||{})){
   const prior=old.instances?.[date]
   if(same(prior,v))continue
   if(!v?.done||prior===null||prior?.done||!scheduled(old,date))return false
   const owner=prior?.owner??old.owner
   expected.instances??={}
   expected.instances[date]={owner:owner<0?me:owner,done:true,title:old.title,cat:old.cat,
    time:prior?.time??old.time,notes:prior?.notes??old.notes}
   if(v.completion)expected.instances[date].completion=v.completion
  }
  return same(expected,next)
 })
}
