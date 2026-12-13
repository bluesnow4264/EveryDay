// EveryDay billing. Never accept product IDs, customer IDs or amounts from the browser.
export const product='prod_VncSshddoXzhk5'
export const prices=Object.freeze({
 monthly:'price_1Um1Dp6ns6AjoXVBuQ4rwEul',
 yearly:'price_1Um1Ej6ns6AjoXVBflIuZbi4'
})
const origin='https://familybridge.bluesnow4264.workers.dev/'
function reject(message,status=503){throw Object.assign(Error(message),{status})}

export const livePrices=Object.freeze({
 monthly:'price_1Um2m86k8zloSJUUlbNkL0SN',
 yearly:'price_1Um2m76k8zloSJUUlC7YYn0t'
})
export function sandboxBilling(key,send=fetch){return gateway(key,send,false,prices)}
export function liveBilling(key,send=fetch){return gateway(key,send,true,livePrices)}
function gateway(key,send,live,prices){
 const configured=live?/^(sk|rk)_live_/.test(key||""):/^(sk|rk)_test_/.test(key||'')
 async function stripe(path,body,idempotency){
  if(!configured)reject('Plus checkout is not configured. You can still join with an invitation.')
  const headers={Authorization:'Bearer '+key}
  if(idempotency)headers['Idempotency-Key']=idempotency
  const res=await send('https://api.stripe.com/v1/'+path,{
   headers,method:body?'POST':'GET',body:body?new URLSearchParams(body):undefined,
   redirect:'error',signal:AbortSignal.timeout(7000)
  })
  if(!res.ok)reject('Could not verify billing. Please retry.')
  const data=await res.json()
  if(typeof data.livemode==='boolean'&&data.livemode!==live)reject('Billing mode mismatch.')
  return data
 }
 async function customer(db,uid,create){
  const lookup=async()=> (await db.query('select customer_id from familybridge.billing_customers where user_id=$1',[uid])).rows[0]?.customer_id
  const found=await lookup()
  if(found||!create)return found
  const record=await stripe('customers',{'metadata[familybridge_user]':uid},'familybridge-customer-'+uid)
  await db.query('insert into familybridge.billing_customers values ($1,$2) on conflict (user_id) do nothing',[uid,record.id])
  return lookup()
 }
 async function active(id){
  if(!id)return false
  const result=await stripe('subscriptions?customer='+encodeURIComponent(id)+'&status=active&limit=100')
  return result.data.some(sub=>sub.livemode===live&&sub.customer===id&&sub.status==='active'&&
   sub.items.data.some(item=>item.price.product===product&&Object.values(prices).includes(item.price.id)))
 }
 return {
  configured,live,
  async portal(db,uid){
   const id=await customer(db,uid,false)
   if(!id)reject('No billing account yet.',404)
   const session=await stripe('billing_portal/sessions',{customer:id,return_url:origin})
   if(session.livemode!==live||!session.url?.startsWith('https://billing.stripe.com/'))reject('Portal unavailable.')
   return {url:session.url}
  },
  activeCustomer:active,
  async stripePending(db,uid){
   const id=await customer(db,uid,false)
   if(!id)return false
   const sessions=await stripe('checkout/sessions?status=open&limit=1&customer='+encodeURIComponent(id))
   if(sessions.data.length)return true
   const history=await stripe('subscriptions?status=all&limit=100&customer='+encodeURIComponent(id))
   return history.data.some(s=>!['canceled','incomplete_expired'].includes(s.status)&&s.items.data.some(i=>i.price.product===product))
  },
  async canCreate(db,uid){return active(await customer(db,uid,false))},
  async checkout(db,uid,interval){
   if(typeof interval!=='string'||!Object.hasOwn(prices,interval))reject('Choose monthly or yearly.',400)
   if(!configured)reject('Plus checkout is not configured.')
   if(live){
    const price=await stripe('prices/'+prices[interval])
    if(!price.active||price.livemode!==true||price.product!==product||price.currency!=='usd'||
       price.unit_amount!==(interval==='monthly'?499:4999)||price.recurring?.interval_count!==1||
       price.recurring.interval!==(interval==='monthly'?'month':'year'))reject('Plan unavailable.')
   }
   await db.query('select pg_advisory_xact_lock(hashtext($1))',['familybridge:'+uid])
   const id=await customer(db,uid,true)
   if(await active(id))reject('Plus is already active. Refresh your membership.',409)
   if(live){
    const history=await stripe('subscriptions?customer='+encodeURIComponent(id)+'&status=all&limit=100')
    if(history.data.some(s=>!['canceled','incomplete_expired'].includes(s.status)&&s.items.data.some(i=>i.price.product===product)))
     reject('An existing subscription needs attention. Open Manage billing.',409)
   }
   const sessions=await stripe('checkout/sessions?status=open&limit=100&customer='+encodeURIComponent(id))
   const open=sessions.data.find(s=>s.metadata?.familybridge_user===uid)
   if(open&&open.metadata.interval!==interval)reject('You have another checkout open. Complete it or wait until it expires.',409)
   const session=open||await stripe('checkout/sessions',{
    mode:'subscription',customer:id,'line_items[0][price]':prices[interval],'line_items[0][quantity]':'1',
    'metadata[familybridge_user]':uid,'metadata[interval]':interval,client_reference_id:uid,
    success_url:origin,cancel_url:origin
   },'familybridge-'+uid+'-'+interval+'-'+Math.floor(Date.now()/60000))
   if(session.livemode!==live||!session.url?.startsWith('https://checkout.stripe.com/'))reject('Checkout unavailable.')
   return {url:session.url}
  }
 }
}
