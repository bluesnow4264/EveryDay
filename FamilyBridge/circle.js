import {createHash,randomBytes,randomUUID} from 'node:crypto'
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

export async function execute(db,uid,data){
  check(uid,'Please sign in again.',401)
  check(data&&typeof data==='object')
  const query=async(sql,args=[])=> (await db.query(sql,args)).rows[0]
  await query("select set_config('familybridge.uid',$1,true)",[uid])
  if(data.op==='create'){

    const state={people:[string(data.name)],care:string(data.care),tasks:[],posts:[]}
    await query('select familybridge.create_circle($1)',[JSON.stringify(state)])
  }
  if(data.op==='join'){
    check(typeof data.code==='string'&&/^[a-f0-9]{64}$/.test(data.code))
    await query("select set_config('familybridge.invite',$1,true)",[digest(data.code)])
    await query('select familybridge.join_circle($1)',[string(data.name)])
  }
  const row=await query('select c.id,c.state,c.revision,m.slot from familybridge.circles c join familybridge.members m on m.circle_id=c.id where m.user_id=$1',[uid])
  if(!row && data.op==='read')return {state:null}
  check(row,'Join a care circle first.',403)
  const {id,state,revision,slot:me}=row
  if(data.op==='invite'){
    check(me===0,'Only the organizer can invite members.',403)
    const code=randomBytes(32).toString('hex')
    await query('insert into familybridge.invites(digest,circle_id) values($1,$2)',[digest(code),id])
    return {code}
  }
  if(data.op==='save'){
    check(data.version===revision,'Your circle changed. Please retry your edit.',409)
    check(data.state && same(state.people,data.state.people) && state.care===data.state.care)
    state.tasks=tasks(data.state.tasks,state.people.length)
    state.posts=posts(data.state.posts,state.posts,me)
    const encoded=JSON.stringify(state)
    check(Buffer.byteLength(encoded)<900000,'Circle storage limit reached.',413)
    const updated=await query('update familybridge.circles set state=$1,revision=revision+1,updated_at=now() where id=$2 and revision=$3 returning revision',[encoded,id,revision])
    check(updated,'Your circle changed. Please retry your edit.',409)
    return {state:{...state,version:updated.revision},me}
  }
  check(['read','create','join'].includes(data.op))
  return {state:{...state,version:revision},me}
}
const digest=code=>createHash('sha256').update(code).digest('hex')



