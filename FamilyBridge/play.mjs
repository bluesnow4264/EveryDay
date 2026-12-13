import {Buffer} from 'node:buffer'
import {createHash,createSign} from 'node:crypto'
export const packageName='app.everyday.familybridge'
export const sku='familybridge_plus'
export const accountId=uid=>createHash('sha256').update('familybridge/play/'+uid).digest('hex')
const fail=(status,message)=>{throw Object.assign(Error(message),{status})}
export function entitlement(data,account,now=Date.now()){
 if(!account||data.externalAccountIdentifiers?.obfuscatedExternalAccountId!==account)
  fail(403,'Use the EveryDay account that purchased Plus.')
 const items=data.lineItems.filter(i=>i.productId===sku&&['monthly','yearly'].includes(i.offerDetails?.basePlanId))
 if(!items.length)fail(403,'Unrecognized plan.')
 const end=Math.max(...items.map(i=>Date.parse(i.expiryTime)))
 if(!Number.isFinite(end))fail(503,'Cannot verify expiry.')
 return {active:end>now&&['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED'].includes(data.subscriptionState),end}
}
export function publisher(json,send=fetch){
 if(!json)return null
 const {client_email,private_key}=JSON.parse(json)
 let bearer,until=0
 async function get(token,account){
  if(!bearer||Date.now()>=until){
   const now=Math.floor(Date.now()/1000),url='https://oauth2.googleapis.com/token'
   const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url')
   const body=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:client_email,scope:'https://www.googleapis.com/auth/androidpublisher',aud:url,iat:now,exp:now+3600})
   const sig=createSign('RSA-SHA256').update(body).sign(private_key,'base64url')
   const res=await send(url,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:body+'.'+sig}),signal:AbortSignal.timeout(7000)})
   if(!res.ok)fail(503,'Google Play verification unavailable.')
   bearer=(await res.json()).access_token
   until=Date.now()+3300000
  }
  const r=await send('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+packageName+'/purchases/subscriptionsv2/tokens/'+encodeURIComponent(token),{headers:{Authorization:'Bearer '+bearer},redirect:'error',signal:AbortSignal.timeout(7000)})
  if(r.status===410)return {active:false,end:0}
  if(!r.ok)fail(503,'Google Play verification unavailable.')
  return entitlement(await r.json(),account)
 }
 return {get}
}
