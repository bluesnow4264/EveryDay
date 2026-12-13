import test from 'node:test'
import assert from 'node:assert/strict'
import {sandboxBilling,prices,product} from '../billing.mjs'
const customer='cus_Test'
const db={query:async sql=>({rows:sql.startsWith('select customer_id')?[{customer_id:customer}]:[]})}
const sub={customer,status:'active',livemode:false,items:{data:[{price:{product,id:prices.monthly}}]}}
function fake(data){
 return sandboxBilling('rk_test_fixture',async url=>{
  assert.equal(new URL(url).searchParams.get('customer'),customer)
  return Response.json({data})
 })
}
test('only approved active FamilyBridge subscriptions unlock creation',async()=>{
 for(const id of Object.values(prices)){
  assert.equal(await fake([{...sub,items:{data:[{price:{product,id}}]}}]).canCreate(db,'user'),true)
 }
 for(const s of [{...sub,customer:'cus_other'},{...sub,livemode:true},{...sub,status:'canceled'},
  {...sub,status:'past_due'},{...sub,items:{data:[{price:{product,id:'other'}}]}},
  {...sub,items:{data:[{price:{product:'other',id:prices.monthly}}]}}]){
   assert.equal(await fake([s]).canCreate(db,'user'),false)
 }
 assert.equal(await fake([]).canCreate(db,'user'),false)
 assert.equal(await fake([sub]).canCreate({query:async()=>({rows:[]})},'unlinked'),false)
})
test('checkout accepts only sandbox keys and exact server-defined intervals',async()=>{
 for(const key of [undefined,'sk_live_fixture','pk_test_fixture']){
  assert.equal(sandboxBilling(key).configured,false)
 }
 await assert.rejects(fake([]).checkout(db,'user','invalid'),e=>e.status===400)
 await assert.rejects(fake([sub]).checkout(db,'user','monthly'),e=>e.status===409)
 for(const interval of ['monthly','yearly']){
  let request
  const gateway=sandboxBilling('rk_test_fixture',async(url,opts)=>{
   if(opts.method==='GET')return Response.json({data:[]})
   request=opts.body
   return Response.json({livemode:false,url:'https://checkout.stripe.com/c/pay/test'})
  })
  const result=await gateway.checkout(db,'user',interval)
  assert.ok(result.url.startsWith('https://checkout.stripe.com/'))
  assert.equal(request.get('line_items[0][price]'),prices[interval])
  assert.equal(request.get('customer'),customer)
  assert.equal(request.get('mode'),'subscription')
 }
})
test('regular onboarding offers free invitation entry and no creation button',async()=>{
 const {readFileSync}=await import('node:fs')
 const {runInNewContext}=await import('node:vm')
 const nodes={}
 for(const plus of [false,true]){
  const scope={location:{hash:''},history:{replaceState(){}},localStorage:{getItem(){}},document:{querySelector:k=>nodes[k]??={},addEventListener(){}},setInterval(){},
    authClient:{auth:{onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'test'}}}}}}},
    fetch:async (url,{body})=>Response.json(JSON.parse(body).op==='membership'?{plus,eligible:!plus,checkout:true}:{state:null})}
  await runInNewContext(readFileSync(new URL('../public/client.js',import.meta.url),'utf8'),scope)
  assert.equal(nodes['#main'].innerHTML.includes('Start 14-day free trial'),!plus)
  assert.match(nodes['#main'].innerHTML,/Join an existing circle/)
  assert.equal(nodes['#main'].innerHTML.includes('>Create a circle<'),plus)
  assert.equal(nodes['#main'].innerHTML.includes('>Explore Plus<'),!plus)
 }
})
