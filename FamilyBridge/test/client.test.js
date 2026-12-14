import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

test('sign-in, sample navigation, reusable titles and recurrence',async()=>{
 const elements={}
 const context=vm.createContext({
  document:{querySelector:k=>elements[k]??={innerHTML:'',close(){}}},
  location:{hash:''},history:{replaceState(){}},localStorage:{getItem(){}},
  window:{scrollTo(){}},authClient:{auth:{async getSession(){return {data:{session:null}}},onAuthStateChange(){}}}
 })
 const run=src=>vm.runInContext(src,context)
 await run(readFileSync(new URL('../public/client.js',import.meta.url),'utf8'))
 assert.match(elements['#main'].innerHTML,/>Log in with email</)
 assert.match(elements['#main'].innerHTML,/>Register with email</)
 assert.match(elements['#main'].innerHTML,/Continue with Google/)
 assert.match(elements['#main'].innerHTML,/Terms of Use/)
 const pageHtml=readFileSync(new URL('../public/terms.html',import.meta.url),'utf8')
 assert.equal(run('termsBody'),pageHtml.split('<article>')[1].split('</article>')[0])
 assert.match(run('termsPanel'),/gross negligence/)
 assert.match(elements['#main'].innerHTML,/What could you do together/)
 assert.equal(run("templates.slice(1).filter(([label,,tasks])=>examples().includes(label)&&tasks.length===3).length"),9)
 run('showSample()')
 for(let page=0;page<5;page++)run('go('+page+')')
 assert.equal(run("taskTitles('grocer')[0]"),'Pick up groceries')
 for(const [repeat,expected] of [[1,'2024-02-01'],[2,'2024-02-07'],[3,'2024-02-29'],[4,'2025-01-31']]){
  assert.equal(run("occurrence('2024-01-31',"+repeat+",1)"),expected)
 }
})

test('Android preview opens the sample family without an auth client', async () => {
 const elements = {}
 const context = vm.createContext({
  document: {querySelector: key => elements[key] ??= {innerHTML: '', close() {}}},
  location: {hash: ''},
  localStorage: {},
  window: {scrollTo() {}}
 })
 vm.runInContext(readFileSync(new URL('../android-preview/preview-config.js', import.meta.url), 'utf8'), context)
 await vm.runInContext(readFileSync(new URL('../public/client.js', import.meta.url), 'utf8'), context)
 assert.match(elements['#main'].innerHTML, /Try a sample family/)
 assert.doesNotMatch(elements['#main'].innerHTML, /Continue with Google|Register with email|Log in with email/)
 vm.runInContext('showSample(); go(4)', context)
 assert.match(elements['#main'].innerHTML, /Members/)
 assert.doesNotMatch(elements['#main'].innerHTML, /Start your own circle/)
 elements.dialog.showModal=()=>{}
 elements.form.querySelector=()=>null
 await vm.runInContext('agendaView()',context)
 assert.match(elements.form.innerHTML,/library books/)
 assert.match(elements.form.innerHTML,/groceries/)
 await vm.runInContext('selectCircle(1)',context)
 assert.match(elements['#main'].innerHTML,/library books/)
 assert.doesNotMatch(elements['#main'].innerHTML,/groceries/)
})

test('email login and registration preserve passwords and Google uses the app callback', async () => {
 const submit = {}
 const elements = {
  dialog: {open: false, showModal() { this.open = true }, close() { this.open = false }},
  form: {
   querySelector: selector => selector === 'button:last-child' ? submit : null,
   querySelectorAll: () => []
  }
 }
 const calls = []
 let googleEnabled = false
 const redirect = 'https://family.example/'
 const context = vm.createContext({
  document: {querySelector: key => elements[key] ??= {innerHTML: ''}},
  location: {hash: '', origin: 'https://family.example'},
  history: {replaceState() {}},
  localStorage: {getItem() {}},
  AbortSignal,
  setTimeout() {},
  clearTimeout() {},
  FormData: class extends Map {
   constructor() { super([['email', ' person@example.com '], ['password', ' a password ']]) }
  },
  FAMILYBRIDGE_AUTH: {url: 'https://auth.example', publishableKey: 'test-public-key'},
  async fetch(url) {
   assert.equal(url, 'https://auth.example/auth/v1/settings')
   return {ok: true, async json() { return {external: {google: googleEnabled}} }}
  },
  authClient: {auth: {
   async getSession() { return {data: {session: null}} },
   onAuthStateChange() {},
   async signInWithPassword(credentials) {
    calls.push(['login', credentials.email, credentials.password])
    return {data: {session: {}}}
   },
   async signUp(credentials) {
    calls.push(['register', credentials.email, credentials.password, credentials.options.emailRedirectTo])
    return {data: {session: null}}
   },
   async signInWithOAuth(credentials) {
    calls.push(['oauth', credentials.provider, credentials.options.redirectTo])
    return {error: null}
   }
  }}
 })
 const run = source => vm.runInContext(source, context)
 await run(readFileSync(new URL('../public/client.js', import.meta.url), 'utf8'))
 run('emailAuth()')
 assert.match(elements.form.innerHTML,/Continue with Google/)
 assert.match(elements.form.innerHTML, /autocomplete="current-password"/)
 await elements.form.onsubmit({preventDefault() {}})
 run('emailAuth(true)')
 assert.match(elements.form.innerHTML,/Continue with Google/)
 assert.match(elements.form.innerHTML, /autocomplete="new-password"/)
 await elements.form.onsubmit({preventDefault() {}})
 assert.match(elements['#main'].innerHTML, /Check your email/)

 await run('continueWithGoogle({})')
 assert.match(elements['#toast'].textContent, /Google sign-in is unavailable/)
 googleEnabled = true
 await run('continueWithGoogle({})')
 assert.deepEqual(calls, [
  ['login', 'person@example.com', ' a password '],
  ['register', 'person@example.com', ' a password ', redirect],
  ['oauth', 'google', redirect]
 ])
 let opened, exchanged, reloaded=false
 context.FamilyPlay={openGoogle(url){opened=url},takeGoogleCode(){return 'test-code'}}
 context.location.reload=()=>{reloaded=true}
 context.authClient.auth.signInWithOAuth=async({options})=>{
  assert.equal(options.redirectTo,'app.everyday.familybridge://auth/callback')
  assert.equal(options.skipBrowserRedirect,true)
  return {data:{url:'https://auth.example/auth/v1/authorize'}}
 }
 context.authClient.auth.exchangeCodeForSession=async code=>{exchanged=code;return {error:null}}
 const mobile=vm.createContext({...context})
 await vm.runInContext(readFileSync(new URL('../public/client.js',import.meta.url),'utf8'),mobile)
 assert.match(elements['#main'].innerHTML,/Continue with Google/)
 await vm.runInContext('continueWithGoogle({})',mobile)
 assert.equal(opened,'https://auth.example/auth/v1/authorize')
 assert.equal(exchanged,'test-code')
 assert.equal(reloaded,true)
})

test('sync backs off while idle and sends the latest circle version', async () => {
 const elements = {}
 const listeners = {}
 const requests = []
 let clock = Date.now()
 let session = null
 let tick
 const document = {
  hidden: false,
  querySelector: key => elements[key] ??= {innerHTML: '', close() {}},
  addEventListener: (event, callback) => { listeners[event] = callback }
 }
 const context = vm.createContext({
  document,
  Date: class extends Date { static now() { return clock } },
  location: {hash: '', reload() { assert.fail('The circle should stay open') }},
  history: {replaceState() {}},
  localStorage: {getItem() {}},
  window: {scrollTo() {}},
  authClient: {auth: {async getSession() { return {data: {session}} }, onAuthStateChange() {}}},
  setInterval(callback, interval) {
   assert.equal(interval, 15000)
   tick = callback
  },
  async fetch(path, options) {
   requests.push(JSON.parse(options.body))
   return {ok: true, async json() { return {unchanged: true} }}
  }
 })
 const run = source => vm.runInContext(source, context)
 await run(readFileSync(new URL('../public/client.js', import.meta.url), 'utf8'))
 session = {user: {id: 'alex'}, access_token: 'test-token'}
 run('identity = "alex"; openCircle({state: {...sample(), version: 5}, me: 0}); startPolling()')

 for (let step = 0; step < 8; step++) {
  clock += 15000
  await tick()
 }
 assert.equal(requests.length, 4)
 assert.deepEqual(requests[0], {op: 'read', version: 5})
 assert.equal(run('s.version'), 5)

 document.hidden = true
 clock += 15000
 await tick()
 assert.equal(requests.length, 4)
 document.hidden = false
 listeners.pointerdown()
 clock += 15000
 await tick()
 assert.equal(requests.length, 5)
})

test('an invite is retained through sign-in and only redeemed after confirmation', async () => {
 const code = 'a'.repeat(64)
 const entries = new Map()
 const requests = []
 let session = null
 let formData = [['name', 'Sam']]
 const elements = {
  dialog: {open: false, showModal() { this.open = true }, close() { this.open = false }},
  form: {querySelector: selector => selector === 'button:last-child' ? {} : null, querySelectorAll: () => []}
 }
 const context = vm.createContext({
  document: {
   querySelector: key => elements[key] ??= {innerHTML: ''},
   addEventListener() {}
  },
  location: {hash: '#invite=' + code},
  history: {replaceState() {}},
  localStorage: {
   getItem: key => entries.get(key),
   setItem: (key, value) => entries.set(key, value),
   removeItem: key => entries.delete(key)
  },
  window: {scrollTo() {}},
  setTimeout() {},
  clearTimeout() {},
  setInterval() {},
  FormData: class extends Map { constructor() { super(formData) } },
  authClient: {auth: {
   async getSession() { return {data: {session}} },
   onAuthStateChange() {}
  }},
  async fetch(_url, {body}) {
   const payload = JSON.parse(body)
   requests.push(payload)
   return {ok: true, async json() {
    return payload.op === 'read' ? {state: null} : {
     state: {care: 'Mom', people: ['Alex', 'Sam'], tasks: [], posts: [], version: 2},
     me: 1
    }
   }}
  }
 })
 const run = source => vm.runInContext(source, context)
 await run(readFileSync(new URL('../public/client.js', import.meta.url), 'utf8'))
 assert.match(elements['#main'].innerHTML, /You’re invited/)
 assert.equal(entries.get('familybridge-invite'), code)
 assert.deepEqual(requests, [])

 session = {user: {id: 'sam'}, access_token: 'test-token'}
 await run('init()')
 assert.match(elements['#main'].innerHTML, /Review invitation/)
 assert.doesNotMatch(elements['#main'].innerHTML, /Create a circle/)
 run('joinExistingCircle()')
 assert.equal(elements['#title'].textContent, 'Confirm invitation')
 assert.deepEqual(requests, [{op: 'read'}])
 await elements.form.onsubmit({preventDefault() {}})
 assert.deepEqual(requests.at(-1), {op: 'join', code, name: 'Sam'})
 assert.equal(entries.has('familybridge-invite'), false)
 assert.equal(elements['#toast'].textContent, 'You joined the circle.')

 await run('init()')
 assert.match(elements['#main'].innerHTML, /Join an existing circle/)
 run('joinExistingCircle()')
 formData = [['invite', 'invalid']]
 await elements.form.onsubmit({preventDefault() {}})
 assert.match(elements['#error'].textContent, /Enter a FamilyBridge invitation/)
 const beforeReview = requests.length
 formData = [['invite', 'https://family.example/#invite=' + code.toUpperCase()]]
 await elements.form.onsubmit({preventDefault() {}})
 assert.equal(elements['#title'].textContent, 'Confirm invitation')
 assert.equal(entries.get('familybridge-invite'), code)
 assert.equal(requests.length, beforeReview)
})
