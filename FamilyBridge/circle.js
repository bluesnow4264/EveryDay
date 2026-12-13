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
function tasks(input,count){
  check(Array.isArray(input))
  const fields=t=>{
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
    return out
  }
  return input.map(t=>{
    let out=fields(t)
    check(out.title && out.cat!==undefined && out.time!==undefined && out.notes!==undefined)
    out.date=validDate(t.date)
    out.repeat=t.repeat??0
    check(Number.isInteger(out.repeat)&&out.repeat>=0&&out.repeat<=4)
    if(t.instances){
      out.instances={}
      for(const [date,v] of Object.entries(t.instances))out.instances[validDate(date)]=v===null?null:fields(v)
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

export async function execute(db,uid,data,billing){
  check(uid,'Please sign in again.',401)
  check(data&&typeof data==='object')
  const query=async(sql,args=[])=> (await db.query(sql,args)).rows[0]
  await query("select set_config('familybridge.uid',$1,true)",[uid])
  if(data.op==='membership'){
    try{
      const plus=await billing?.canCreate(db,uid)===true
      const used=await query('select 1 from familybridge.trials where user_id=$1',[uid])
      return {plus,eligible:!plus&&!used,checkout:!!billing?.configured}
    }catch{return {plus:false,checkout:false,unavailable:true}}
  }
  if(data.op==='checkout'){
    check(billing?.configured,'Checkout is not configured.',503)
    const member=await query('select slot from familybridge.members where user_id=$1',[uid])
    check(!member||member.slot===0,'Only organizers can upgrade.',403)
    return billing.checkout(db,uid,data.interval)
  }
  const starting=data.op==='startTrial'
  if(data.op==='create'||starting){
    if(starting){
      check(!await query('select 1 from familybridge.trials where user_id=$1',[uid]),'Trial already used.',403)
      check(!await billing?.canCreate(db,uid),'Plus is already active.',409)
    }else
    check(await billing?.canCreate(db,uid)===true,'FamilyBridge Plus is required to create a circle. Joining is free.',403)

    const state={people:[string(data.name)],care:string(data.care),tasks:[],posts:[]}
    await query('select familybridge.create_circle($1)',[JSON.stringify(state)])
  }
  if(data.op==='join'){
    check(typeof data.code==='string'&&/^[a-f0-9]{64}$/.test(data.code))
    await query("select set_config('familybridge.invite',$1,true)",[digest(data.code)])
    await query('select familybridge.join_circle($1)',[string(data.name)])
  }
  const knownVersion=data.op==='read'&&Number.isInteger(data.version)&&data.version>=1&&data.version<=2147483647
    ?data.version:null
  const row=await query(`
    select c.id, case when c.revision = $2 then null else c.state end as state,
           c.revision, m.slot
    from familybridge.circles c join familybridge.members m on m.circle_id = c.id
    where m.user_id = $1
  `,[uid,knownVersion])
  if(!row && data.op==='read')return {state:null}
  check(row,'Join a care circle first.',403)
  const {id,state,revision,slot:me}=row
  if(starting)await query('insert into familybridge.trials(user_id,circle_id) values($1,$2)',[uid,id])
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
    access={trial:paid?null:{days:Math.max(0,trial.days),end:new Date(trial.ends_at).toISOString(),
      checkout:me===0&&!!billing?.configured,unavailable}}
  }
  if(knownVersion===revision)return {unchanged:true,...access}
  const locked=access.trial?.days===0
  const message='This trial ended. The organizer can upgrade to resume planning.'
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
  if(data.op==='save'){
    check(data.version===revision,'Your circle changed. Please retry your edit.',409)
    check(data.state && same(state.people,data.state.people) && state.care===data.state.care)
    const next=tasks(data.state.tasks,state.people.length)
    if(locked)check(same(data.state.posts,state.posts)&&completionOnly(state.tasks,next,me),message,403)
    state.tasks=next
    for(const t of state.tasks){
      for(const item of [t,...Object.values(t.instances||{})]){
        if(item&&!item.done)check(!state.retired?.includes(item.owner),'Choose a current member.')
      }
    }
    state.posts=posts(data.state.posts,state.posts,me)
    const encoded=JSON.stringify(state)
    check(Buffer.byteLength(encoded)<900000,'Circle storage limit reached.',413)
    const updated=await query('update familybridge.circles set state=$1,revision=revision+1,updated_at=now() where id=$2 and revision=$3 returning revision',[encoded,id,revision])
    check(updated,'Your circle changed. Please retry your edit.',409)
    return {state:{...state,version:updated.revision},me}
  }
  check(['read','create','startTrial','join'].includes(data.op))
  return {state:{...state,version:revision},me,...access}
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
  }
  return same(expected,next)
 })
}
