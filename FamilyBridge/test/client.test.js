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
 assert.match(elements['#main'].innerHTML,/Sign in with EveryDay/)
 run('showSample()')
 for(let page=0;page<5;page++)run('go('+page+')')
 assert.equal(run("taskTitles('grocer')[0]"),'Pick up groceries')
 for(const [repeat,expected] of [[1,'2024-02-01'],[2,'2024-02-07'],[3,'2024-02-29'],[4,'2025-01-31']]){
  assert.equal(run("occurrence('2024-01-31',"+repeat+",1)"),expected)
 }
})