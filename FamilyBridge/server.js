import http from 'node:http'
import {readFileSync} from 'node:fs'
import pg from 'pg'
import {verifyIdentity,url,publishableKey} from './shared/auth/everyday.mjs'
import {execute} from './circle.js'

const env=process.env
if(!/^familybridge_server(\.jsnkreisuvrieigfprnm)?$/.test(env.PGUSER||'') ||
   !env.PGPASSWORD || !env.PGHOST) throw Error('Set FamilyBridge PGUSER, PGHOST and PGPASSWORD. See README.')
const pool=new pg.Pool({database:'postgres',max:5,connectionTimeoutMillis:8000,
  ssl:{rejectUnauthorized:true,...(env.PG_CA_FILE?{ca:readFileSync(env.PG_CA_FILE,'utf8')}:{})}})
pool.on('error',()=>console.error('Database connection lost'))
const read=path=>readFileSync(new URL(path,import.meta.url))
const files=new Map([
  ['/',read('./public/index.html')],
  ['/client.js',read('./public/client.js')],
  ['/supabase.js',read('./node_modules/@supabase/supabase-js/dist/umd/supabase.js')],
  ['/config.js','const authClient=supabase.createClient('+JSON.stringify(url)+','+JSON.stringify(publishableKey)+', {auth:{storageKey:"familybridge-auth",flowType:"pkce"}})']
])
async function transact(uid,data){
  const db=await pool.connect()
  let broken=false
  try{
    await db.query('begin')
    const result=await execute(db,uid,data)
    await db.query('commit')
    return result
  }catch(err){
    try{await db.query('rollback')}catch{broken=true}
    throw err
  }finally{db.release(broken)}
}
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' "+url+"; script-src 'self'; script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  const route=req.url.split('?')[0]
  if(req.method==='GET'&&files.has(route)){
    res.setHeader('Content-Type',(route==='/'?'text/html':'text/javascript')+'; charset=utf-8')
    return res.end(files.get(route))
  }
  res.setHeader('Content-Type','application/json')
  const fail=(status,error)=>res.writeHead(status).end(JSON.stringify({error}))
  if(route!=='/api'||req.method!=='POST')return fail(404,'Not found')
  try{
    const token=/^Bearer ([^ ]+)$/.exec(req.headers.authorization||'')?.[1]
    const uid=await verifyIdentity(token)
    if(!uid)return fail(401,'Please sign in again.')
    const chunks=[]
    let size=0
    for await(const chunk of req){
      size+=chunk.length
      if(size>1000000)return fail(413,'Request too large.')
      chunks.push(chunk)
    }
    let data
    try{data=JSON.parse(Buffer.concat(chunks))}catch{return fail(400,'Invalid input.')}
    res.end(JSON.stringify(await transact(uid,data)))
  }catch(e){
    if(e.code==='23505')return fail(409,'This account already belongs to a circle.')
    if(e.code==='FB001')return fail(410,'Invitation expired or already used.')
    if(e.status>=400&&e.status<500)return fail(e.status,e.message)
    console.error('API failure',e.code||e.name)
    fail(503,'Could not reach your care circle. Please retry.')
  }
})
server.listen(Number(env.PORT||3000),env.HOST||'127.0.0.1')

export {server}
