const $=s=>document.querySelector(s),dlg=$('dialog'),form=$('form'),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const icons={Home:'M3 10L12 3L21 10V21H15V14H9V21H3Z',Tasks:'M9 5H4V21H20V5H15M9 3H15V7H9ZM8 14L11 17L16 11',Calendar:'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M8 15H9M15 15H16',Updates:'M4 4H20Q22 4 22 7V16Q22 18 20 18H9L3 22V6Q3 4 4 4ZM8 9H17M8 13H14',Family:'M16 21V19Q16 15 9 15T2 19V21M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7M17 4Q23 7 17 11M19 15Q23 16 22 21',Ride:'M3 17V11L6 5H18L21 11V17H3ZM3 11H21M6 14H8M16 14H18M5 18V20M19 18V20',Shopping:'M4 8H20L21 21H3ZM8 11V7A4 4 0 0 1 16 7V11',Visit:'M12 21C-8 8 7 -2 12 7C17 -2 32 8 12 21Z',Call:'M4 3H8L10 8L7 11Q9 16 14 17L17 14L22 16V20Q21 24 12 20Q2 15 2 5Z',Meal:'M4 3V9Q4 12 7 12T10 9V3M7 3V21M19 21V3Q13 5 15 14H19',plus:'M12 4V20M4 12H20',check:'M4 12L10 18L20 6',down:'M6 9L12 15L18 9',left:'M15 5L8 12L15 19',right:'M9 5L16 12L9 19',edit:'M5 16L17 4L21 8L9 20H5ZM14 7L18 11'}
const icon=(n,w=20)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[n]}"/></svg>`
const nav=['Home','Tasks','Calendar','Updates','Family'],cats=['Ride','Shopping','Visit','Call','Meal','Tasks'],colors=['#e7efff;color:#386ada','#ddf5ec;color:#217861','#ffebee;color:#bf5169','#ece7ff;color:#7052ba','#fff0db;color:#b36020','#e3f1f9;color:#287295']
const day=(n=0,start=new Date())=>{let d=new Date(start);d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')},date=s=>new Date(s+'T12:00:00'),fmt=(s,o={month:'short',day:'numeric'})=>date(s).toLocaleDateString('en-US',o),when=s=>s===day()?'Today':s===day(1)?'Tomorrow':fmt(s),clock=t=>t?new Date('2000-01-01T'+t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'Any time'
const sample=()=>({care:'Mom',people:['Sarah','Daniel','Emily','James'],tasks:[['Drive Mom to physical therapy','10:00',0,1,0,'Pick her up 20 minutes early.'],['Pick up groceries','14:00',1,-1,0,'Milk, bananas, oatmeal and tea.'],['Evening check-in','18:30',3,0,0,'Ask how her afternoon went.'],['Bring dinner over','17:30',4,-1,1,'Something easy to reheat.'],['Visit Mom in the garden','11:00',2,2,1,''],['Take out recycling','08:00',5,3,0,'',true]].map(([title,time,cat,owner,n,notes,done=false])=>({title,time,cat,owner,date:day(n),notes,done})),posts:[{from:2,at:Date.now()-1200000,text:'Mom and I took a little walk this morning. She made it all the way to the rose garden! 🌷',likes:[1,3],replies:[{from:1,text:'She loves those roses!'}]},{from:1,at:Date.now()-7200000,text:'I’ve got the ride to physical therapy covered. I’ll pick Mom up at 9:40.',likes:[2],replies:[]}]})
const store=localStorage,inviteKey='familybridge-invite'
if(/^#invite=[a-f0-9]{64}$/.test(location.hash)){
 store.setItem(inviteKey,location.hash.slice(8))
 history.replaceState(null,'','/')
}
let demo=false,me=0,s=null,page=0,filter=0,selected=day(),timer,busy=false,seen=day(),identity
function notify(msg){clearTimeout(timer);$('#toast').hidden=false;$('#toast').textContent=msg;timer=setTimeout(()=>$('#toast').hidden=true,3400)}
async function api(op,data={}){
 const {data:{session}}=await authClient.auth.getSession()
 if(!session||session.user.id!==identity){location.replace('/');throw Error('Session changed.')}
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({op,...data})})
 const a=await r.json()
 if(!r.ok)throw Error(a.error||'Please try again.')
 return a
}
function warn(e){if(dlg.open)$('#error').textContent=e.message;else notify(e.message)}
async function change(fn,msg){
 if(busy)return;busy=true;let next=structuredClone(s)
 try{fn(next);if(demo){store.fbSample=JSON.stringify(next);s=next}else s=(await api('save',{state:next,version:s.version})).state
 dlg.close();render();if(msg)notify(msg)
 }catch(e){if(!demo){dlg.close();await sync()}warn(e)}finally{busy=false}
}
async function sync(){if(demo||!s)return;try{let a=await api('read');if(!a.state)return location.reload();if(a.state.version>s.version&&!dlg.open&&!demo){s=a.state;me=a.me;render()}}catch(e){warn(e)}}
function go(n,f=0){page=n;filter=f;selected=day();dlg.close();render();window.scrollTo(0,0)}
const btn=(content,action,cl='',label='')=>`<button type="button" class="${cl}" onclick="${action}" ${label?'aria-label="'+esc(label)+'"':''}>${content}</button>`
const memberName=i=>esc(s.people[i]),who=i=>i===me?'You':memberName(i)
function face(i,w=36){
 let j=i%4,bg=['#f4d4ba','#bdd9f3','#ffe5a9','#bbdfd3'][j],hair=['#593629','#2f2b32','#894d2b','#453934'][j],skin=['#ffcfaa','#c98861','#ffcfad','#edb58d'][j]
 return `<svg class="avatar" width="${w}" height="${w}" viewBox="0 0 50 50" aria-hidden="true"><rect width="50" height="50" fill="${bg}"/><ellipse cx="25" cy="22" rx="15" ry="18" fill="${hair}"/>${j%2?'':'<rect x="9" y="21" width="32" height="24" rx="8" fill="'+hair+'"/>'}<ellipse cx="25" cy="51" rx="21" ry="14" fill="${['#4870a6','#27586e','#b15d50','#587964'][j]}"/><path fill="${skin}" d="M20 31H30V40Q25 45 20 40"/><ellipse fill="${skin}" cx="25" cy="23" rx="12" ry="14"/><path fill="${hair}" d="M12 22Q8 4 25 6Q40 4 38 22Q31 18 29 12Q23 19 12 22"/><g fill="#422c28"><circle cx="20" cy="23" r="1.2"/><circle cx="30" cy="23" r="1.2"/></g><path d="M22 29Q25 32 28 29" fill="none" stroke="#993f35" stroke-width="1.4" stroke-linecap="round"/></svg>`
}
function task(t){
 const i=t.index??s.tasks.indexOf(t),own=t.owner,d=t.done
 const args=t.slot?i+',&quot;'+t.slot+'&quot;':String(i),details=t.slot?'oneDate('+args+')':'edit('+i+')'
 return `<div class="item">${btn(d?icon('check',16):'','toggle('+args+')','check '+(d?'done':''),(d?'Reopen ':'Complete ')+t.title)}<span class="tile" style="background:${colors[t.cat]}">${icon(cats[t.cat],22)}</span>${btn('<span class="'+(d?'strike':'')+'">'+esc(t.title)+'</span><small class="'+(!d&&t.date<day()?'today':'')+'">'+when(t.date)+' · '+clock(t.time)+(t.repeat?' · ↻ '+repeats[t.repeat]:'')+'</small>',details,'task grow')}${own<0?btn('I can help','claim('+args+')','claim'):btn(face(own,29)+'<span>'+who(own)+'</span>',details,'person','Assigned to '+s.people[own])}</div>`
}

const repeats=['Does not repeat','Daily','Weekly','Monthly','Yearly']
function occurrence(start,r,n){
 if(!n)return start
 if(r<3)return day(n*(r===1?1:7),date(start))
 const d=date(start),target=d.getDate()
 d.setDate(1)
 d.setMonth(d.getMonth()+n*(r===3?1:12))
 const end=new Date(d.getFullYear(),d.getMonth()+1,0).getDate()
 d.setDate(Math.min(target,end))
 return day(0,d)
}
function firstIndex(t,from){
 const a=date(t.date),b=date(from)
 const months=(b.getFullYear()-a.getFullYear())*12+b.getMonth()-a.getMonth()
 let n=Math.max(0,t.repeat<3?Math.floor(Math.round((b-a)/86400000)/(t.repeat===1?1:7)):Math.floor(months/(t.repeat===3?1:12)))
 if(occurrence(t.date,t.repeat,n)<from)n++
 return n
}
function atDate(t,d){
 const x=t.instances?.[d]
 if(x===null)return null
 return {...t,date:d,done:false,...x}
}
function project(tasks,view,focus,now){
 const rows=[]
 tasks.forEach((t,index)=>{
  if(!t.repeat){rows.push(t);return}
  if(![1,2,3,4].includes(t.repeat)||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||!Number.isFinite(+date(t.date)))return
  const dates=new Set()
  const add=d=>{if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&atDate(t,d))dates.add(d)}
  if(view===2||view===4){
   const first=view===2?day(-date(focus).getDay(),date(focus)):now
   const last=day(6,date(first))
   for(let n=firstIndex(t,first);;n++){
    const d=occurrence(t.date,t.repeat,n)
    if(d.length!==10||d>last)break
    add(d)
   }
  }
  if(view!==2){
   for(const d of Object.keys(t.instances||{}))add(d)
   let n=firstIndex(t,now)
   for(let j=n-1;j>=0;j--){
    const d=occurrence(t.date,t.repeat,j),v=atDate(t,d)
    if(v&&!v.done){add(d);break}
   }
   for(;;n++){
    const d=occurrence(t.date,t.repeat,n)
    if(d.length!==10)break
    const v=atDate(t,d)
    if(v&&!v.done){add(d);break}
   }
  }
  for(const d of dates)rows.push({...atDate(t,d),index,slot:d})
 })
 return rows
}
function instance(t,d){
 if(!d)return t
 t.instances??={}
 return t.instances[d]??={owner:t.owner,done:false}
}
function toggle(i,d){
 const done=d?atDate(s.tasks[i],d).done:s.tasks[i].done
 change(a=>{let t=instance(a.tasks[i],d);t.done=!t.done;if(t.done&&d)Object.assign(t,{title:a.tasks[i].title,cat:a.tasks[i].cat,time:t.time??a.tasks[i].time,notes:t.notes??a.tasks[i].notes});if(t.done&&t.owner<0)t.owner=me},done?'Task reopened':'Completed · Thank you!')
}
function claim(i,d){change(a=>{instance(a.tasks[i],d).owner=me;if(filter===2)filter=1},'Added to your tasks')}
function retainHistory(a,t){
 for(const [d,v] of Object.entries(t.instances||{})){
  if(v?.done){const {instances,repeat,...snapshot}=atDate(t,d);a.tasks.push(snapshot)}
 }
}
function stopSeries(i){
 modal('Stop repeating?', '<p class="spaced">All open occurrences will be removed. Completed tasks stay in your history.</p>', 'Stop repeating',()=>change(a=>{retainHistory(a,a.tasks[i]);a.tasks.splice(i,1)},'Repeats stopped'))
}
function oneDate(i,d){
 const t=atDate(s.tasks[i],d)
 modal(t.title,'<p class="quiet spaced">'+fmt(d,{weekday:'long',month:'long',day:'numeric',year:'numeric'})+' · '+repeats[t.repeat]+'</p>'+
 choose('Who can help?','owner',[[-1,'Open to anyone'],...s.people.map((v,j)=>[j,j===me?v+' (you)':v])],t.owner)+
 field('Time (optional)','time',t.time,'time','')+area('Notes (optional)',t.notes,false)+
 btn('Edit entire series','edit('+i+')','full soft')+
 btn('Skip this date','skipDate('+i+',&quot;'+d+'&quot;)','full danger'),
 'Save this date only',v=>change(a=>Object.assign(instance(a.tasks[i],d),{owner:+v.owner,time:v.time,notes:v.text}),'Occurrence updated'))
}
function skipDate(i,d){
 modal('Skip this date?', '<p class="spaced">Only the occurrence on '+fmt(d)+' will be removed.</p>', 'Skip this date',()=>change(a=>{const t=a.tasks[i];t.instances??={};t.instances[d]=null},'Date skipped'))
}
function saveTask(a,i,d){
 const old=a.tasks[i],repeat=+d.repeat||0
 const item={title:d.title,date:d.date,time:d.time,owner:+d.owner,cat:+d.cat,notes:d.text,repeat,done:repeat?false:old?.done||false}
 if(old?.repeat){
  if(old.date===d.date&&old.repeat===repeat)item.instances=old.instances||{}
  else retainHistory(a,old)
 }
 if(repeat&&old?.done)item.instances={[d.date]:{done:true,owner:item.owner}}
 a.tasks[i<0?a.tasks.length:i]=item
}
const list=(arr,empty='No tasks here yet.')=>arr.map(task).join('')||'<div class="empty">'+empty+'</div>'
function tabs(){return '<div class="line tabs">'+['All','Mine','Needs help','Done'].map((x,n)=>btn(x,'filter='+n+';render()',filter===n?'on':'')).join('')+'</div>'}
function post(p,i){
 let mins=Math.floor((Date.now()-p.at)/60000),ago=mins<1?'Just now':mins<60?mins+' min ago':mins<1440?Math.floor(mins/60)+' hr ago':fmt(day(0,p.at)),liked=p.likes.includes(me)
 return `<article class="post"><div class="line">${face(p.from,40)}<div class="grow"><strong>${who(p.from)}</strong><br><time>${ago}</time></div>${p.from===me?btn(icon('edit',17),'compose('+i+')','','Edit update'):''}</div><p>${esc(p.text)}</p><div class="row">${btn(icon('Visit',17)+' '+(p.likes.length||'Like'),'heart('+i+')',liked?'liked':'','Like update')}${btn(icon('Updates',16)+' Reply','reply('+i+')')}${btn(icon('plus',16)+' Task','edit(-1,'+i+')','','Make a task from this update')}</div>${p.replies.map(r=>'<div class="reply"><b>'+who(r.from)+'</b> '+esc(r.text)+'</div>').join('')}</article>`
}
function heart(i){change(a=>{let p=a.posts[i];p.likes=p.likes.includes(me)?p.likes.filter(x=>x!==me):[...p.likes,me]})}
function render(){
 const tasks=project(s.tasks,page,selected,day()).sort((a,b)=>(a.date+(a.time||'24')).localeCompare(b.date+(b.time||'24'))),open=tasks.filter(t=>!t.done),help=open.filter(t=>t.owner<0),today=open.filter(t=>t.date===day()),filtered=tasks.filter(t=>[!t.done,!t.done&&t.owner===me,!t.done&&t.owner<0,t.done][filter])
 $('nav').innerHTML=nav.map((x,i)=>btn(icon(x)+x,'go('+i+')',i===page?'on':'')).join('')
 $('#profile').innerHTML=btn(face(me,38)+icon('down',16),'profile()','','Profile and family settings')
 let add=btn(icon('plus')+'Add task','edit()','primary'),share=btn(icon('Updates')+'Share update','compose()','primary'),care=esc(s.care)
 const updates='<section><div class="row" style="margin-bottom:15px"><h2>Family updates</h2>'+ (page?share:btn('View all','go(3)','text'))+'</div>'+(s.posts.slice(0,page?undefined:2).map(post).join('')||'<div class="empty">Share a note about your latest visit.</div>')+'</section>'
 const family='<section><div class="row"><h2>Care circle</h2>'+btn('Manage','go(4)','text')+'</div><div class="line spaced"><div class="stack">'+s.people.slice(0,5).map((_,i)=>face(i,39)).join('')+'</div><small style="margin-left:7px">'+s.people.length+' caring for '+care+'</small></div></section>'
 let html=''
 if(!page)html=`<div class="hero">${$('#land').innerHTML}<div class="eyebrow">${fmt(day(),{weekday:'long',month:'long',day:'numeric'})}</div><h1>Hi, ${esc(s.people[me].split(' ')[0])}!</h1><p>${today.length?today.length+' '+(today.length===1?'task':'tasks')+' for '+care+' today':'All caught up for '+care+' today'}${help.length?' · '+help.length+' need'+(help.length===1?'s':'')+' a volunteer':''}</p><div class="line">${add}${btn(icon('Updates')+'Share update','compose()')}</div></div>
 <div class="grid"><div><section><div class="row"><h2>Upcoming tasks</h2>${btn('View all','go(1,filter)','text')}</div>${tabs()}${list(filtered.slice(0,5),'Nothing pending in this view.')}</section>${family}</div><div>${updates}</div></div>`
 if(page===1)html='<div class="row spaced"><h1>Tasks</h1>'+add+'</div><section>'+tabs()+list(filtered)+'</section>'
 if(page===2){
 const start=day(-date(selected).getDay(),date(selected))
 html='<div class="row spaced"><h1>Calendar</h1>'+add+'</div><section><div class="row">'+btn(icon('left'),'shiftDate(-7)','','Previous week')+'<b>'+fmt(selected,{month:'long',year:'numeric'})+'</b>'+btn(icon('right'),'shiftDate(7)','','Next week')+'</div><div class="days">'+Array.from({length:7},(_,i)=>{let d=day(i,date(start));return btn(fmt(d,{weekday:'short'})+'<b>'+date(d).getDate()+'</b><span class="dot" style="opacity:'+Number(tasks.some(t=>t.date===d))+'"></span>',"selected='"+d+"';render()",selected===d?'on':'')}).join('')+'</div><div class="row spaced"><h3>'+fmt(selected,{weekday:'long',month:'short',day:'numeric'})+'</h3>'+'<div class="line"><input type="date" aria-label="Jump to date" style="width:150px;margin:0;padding:6px" value="'+selected+'" min="1900-01-01" max="9999-12-31" onchange="if(this.value && this.validity.valid){selected=this.value;render()}">'+btn('Today','go(2)','soft')+'</div>'+'</div>'+list(tasks.filter(t=>t.date===selected),'No plans for this day.')+'</section>'
 }
 if(page===3)html='<div style="height:26px"></div>'+updates
 if(page===4)html='<h1 class="spaced">'+care+'’s care circle</h1><section><div class="row"><h2>Family members</h2>'+(demo?btn('Switch view','profile()','soft'):me===0?btn('Invite member','inviteMember()','primary'):'')+'</div><p class="quiet spaced">'+(demo?(s.practice?'Practice circle · Saved in this browser only.':'Sample family · Switch members to try a handoff.'):'Only members of this circle can see the schedule and updates.')+'</p>'+s.people.map((_,i)=>'<div class="item">'+face(i,44)+'<div class="grow"><b>'+memberName(i)+(i===me?' (you)':'')+'</b><br><small>'+open.filter(t=>t.owner===i).length+' open tasks</small></div>'+(demo&&i!==me?btn('View as','switchTo('+i+')','soft'):'')+'</div>').join('')+btn(demo&&!s.practice?'Start your own circle':'Circle settings',demo&&!s.practice?'createCircle()':'profile()','full soft spaced')+'</section>'+familyReport(tasks)
 $('#main').innerHTML=(page?'<div class="page">'+html+'</div>':html)+'<footer>'+btn(demo?(s.practice?'Practice circle · Switch member':'Sample family · Switch member or start fresh'):'Circle settings','profile()','quiet')+'</footer>'
}
function familyReport(tasks){let arr=tasks.filter(t=>t.date>=day()&&t.date<=day(6));return '<section><h2>Next 7 days</h2><p class="quiet spaced">'+arr.filter(t=>t.done).length+' completed · '+arr.filter(t=>!t.done&&t.owner<0).length+' need help</p>'+list(arr)+'</section>'}
function shiftDate(n){selected=day(n,date(selected));render()}
function modal(title,html,submit,action){
 $('#title').textContent=title;$('#error').textContent='';form.innerHTML=html+(submit?'<button class="primary full">'+submit+'</button>':'')
 form.onsubmit=async e=>{e.preventDefault();if(!action)return;let b=form.querySelector('button:last-child');b.disabled=true;try{let data=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));if([...form.querySelectorAll('[required]')].some(f=>!f.value.trim()))throw Error('Please fill in all required fields.');await action(data)}catch(e){warn(e)}finally{b.disabled=false}}
 if(!dlg.open)dlg.showModal();form.querySelector('input,textarea')?.focus()
}
const field=(l,k,v='',type='text',extra='required maxlength="50"')=>`<label>${l}<input name="${k}" type="${type}" value="${esc(v)}" ${extra}></label>`
const area=(l,v='',req=true)=>`<label>${l}<textarea name="text" maxlength="1800" ${req?'required':''}>${esc(v)}</textarea></label>`
const choose=(l,k,opts,n)=>'<label>'+l+'<select name="'+k+'">'+opts.map(([i,v])=>'<option value="'+i+'" '+(i===n?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'

function taskTitles(query=''){
 const normalize=v=>v.trim().replace(/\s+/g,' ').toLowerCase()
 const q=normalize(query),seen=new Set(),titles=[]
 for(const t of [...s.tasks].reverse()){
  const key=normalize(t.title)
  if(key&&!seen.has(key)&&key.includes(q)){seen.add(key);titles.push(t.title.trim())}
 }
 return titles
}
function titleRows(q){
 return taskTitles(q).map(title=>'<button type="button" onclick="pickTitle(this)">'+esc(title)+'</button>').join('')||'<small>No matching tasks. You can use this new title.</small>'
}
function taskPicker(){
 const has=s.tasks.length>0
 return '<div id="reuse">'+field('What needs doing?','title','','text','required maxlength="100" autocomplete="off" placeholder="'+(has?'Choose below or type a new task':'Type a new task')+'" oninput="filterTitles(this)" onkeydown="titleKey(event)"')+(has?'<button type="button" id="historyToggle" aria-expanded="true" aria-controls="pastTitles" onclick="showTitles(!this.nextElementSibling.hidden)">'+icon('down',16)+'Reuse a task title</button><div id="pastTitles" role="group" aria-label="Existing and completed task titles">'+titleRows('')+'</div>':'')+'</div>'
}
function showTitles(hide){
 const box=$('#pastTitles')
 if(!box)return
 box.hidden=hide
 $('#historyToggle').setAttribute('aria-expanded',String(!hide))
 if(!hide)box.scrollTop=0
}
function filterTitles(input){
 const box=$('#pastTitles')
 if(!box)return
 box.innerHTML=titleRows(input.value)
 showTitles(false)
}
function pickTitle(button){
 const input=form.elements.title
 input.value=button.textContent
 $('#pastTitles').innerHTML=titleRows('')
 showTitles(true)
 input.focus()
 input.select()
}
function titleKey(e){
 if(e.key==='ArrowDown'&&$('#pastTitles')){
  e.preventDefault()
  showTitles(false)
  $('#pastTitles button')?.focus()
 }
}
function edit(i=-1,p=-1){
 const t=s.tasks[i]||{date:page===2?selected:day(),owner:-1,cat:5,notes:s.posts[p]?.text||''}
 modal(i<0?'Add task':t.repeat?'Edit series':'Task details',(i<0?taskPicker():field('What needs doing?','title',t.title,'text','required maxlength="100" placeholder="e.g. Pick up groceries"'))+'<div class="line">'+field(t.repeat?'Starts on':'Date','date',t.date,'date','required min="1900-01-01" max="9999-12-31"')+field('Time (optional)','time',t.time,'time','')+'</div>'+choose('Repeat','repeat',repeats.map((r,j)=>[j,r]),t.repeat||0)+(t.repeat?'<p class="quiet">Changing the start date or frequency resets open dates and keeps completed history.</p>':'')+choose('Who can help?','owner',[[-1,'Open to anyone'],...s.people.map((v,j)=>[j,j===me?v+' (you)':v])],t.owner)+choose('Category','cat',cats.map((v,j)=>[j,j===5?'Other':v]),t.cat)+area('Notes (optional)',t.notes,false)+(t.repeat?btn('Stop repeating','stopSeries('+i+')','danger full'):i>=0?btn('Delete task','removeItem("tasks",'+i+')'.replaceAll('"',"'"),'danger full'):''),
 i<0?'Add task':'Save changes',d=>change(a=>{saveTask(a,i,d);if(page===1)filter=0;if(page===2)selected=d.date},i<0?'Task added':'Task updated'))
}
function removeItem(k,i){modal('Delete this '+(k==='tasks'?'task':'update')+'?','<p class="spaced">This removes it for the whole circle.</p>','Delete',()=>change(a=>a[k].splice(i,1),'Removed'))}
function compose(i=-1){modal(i<0?'Share update':'Edit update',area('What would you like the family to know?',s.posts[i]?.text)+(i>=0?btn('Delete update',"removeItem('posts',"+i+")",'full danger'):''),i<0?'Share with circle':'Save changes',d=>change(a=>{if(i<0)a.posts.unshift({from:me,text:d.text,at:Date.now(),likes:[],replies:[]});else a.posts[i].text=d.text},'Update saved'))}
function reply(i){modal('Reply to '+s.people[s.posts[i].from],area('Your reply'),'Reply',d=>change(a=>a.posts[i].replies.push({from:me,text:d.text}),'Reply added'))}
function switchTo(i){me=i;store.fbWho=i;go(0)}
function profile(){
 if(demo)return modal('Sample family',s.people.map((_,i)=>btn(face(i)+memberName(i),'switchTo('+i+')','full soft')).join('')+btn('Exit sample','location.reload()','primary full spaced')+btn('Reset sample data','resetSample()','full quiet'))
 modal('Your circle','<p>Signed in as '+memberName(me)+'</p>'+(me===0?btn('Invite member','inviteMember()','primary full spaced'):'')+btn('Sign out','logout()','full soft spaced'))
}
function resetSample(){store.removeItem('fbSample');showSample()}
function showSample(){demo=true;s=JSON.parse(store.fbSample||'null')||sample();switchTo(0)}
function createCircle(){if(demo)location.reload();else setup()}
async function logout(){
 store.removeItem(inviteKey)
 const {error}=await authClient.auth.signOut({scope:'local'})
 if(error)warn(error);else location.replace('/')
}
function landing(title,copy,actions){
 $('#main').innerHTML='<div class="hero">'+$('#land').innerHTML+'<div class="eyebrow">EVERYDAY · FAMILYBRIDGE</div><h1>'+title+'</h1><p style="max-width:360px">'+copy+'</p><div class="line" style="flex-wrap:wrap">'+actions+'</div></div>'
}
function signin(){
 modal('Sign in to EveryDay','<p>We’ll email you a link to sign in or create an account. Open it in this browser.</p>'+field('Email address','email','','email','required maxlength="254" autocomplete="email"'),'Email me a link',async d=>{
  const {error}=await authClient.auth.signInWithOtp({email:d.email,options:{emailRedirectTo:location.origin+'/'}})
  if(error)throw error
  dlg.close()
  landing('Check your email','Open the sign-in link in this browser to continue.',btn('Try again','signin()'))
 })
}
function setup(){
 const code=store.getItem(inviteKey)
 modal(code?'Join care circle':'Create care circle',(code?'<p>Join only if you know the organizer. Members can see your name and contributions.</p>':'')+field('Your first name','name')+(code?'':field('Who are you supporting?','care','Mom')),code?'Join circle':'Create circle',async d=>{
  const result=await api(code?'join':'create',{...d,code})
  store.removeItem(inviteKey)
  openCircle(result)
 })
}
function openCircle(a){s=a.state;me=a.me;demo=false;go(0)}
async function inviteMember(){try{let {code}=await api('invite');modal('Invite a family member','<p class="spaced">Share this single-use link privately with someone you trust. It expires in 24 hours and grants access to the entire circle.</p>'+field('Invitation','link',location.origin+'/#invite='+code,'text','readonly onclick="this.select()"'),'Copy link',async d=>{await navigator.clipboard.writeText(d.link);dlg.close();notify('Link copied')})}catch(e){warn(e)}}
async function init(){
 try{
  const {data:{session},error}=await authClient.auth.getSession()
  if(error)throw error
  history.replaceState(null,'','/')
  identity=session?.user.id
  authClient.auth.onAuthStateChange((event,next)=>{
   if(next?.user.id!==identity)location.replace('/')
  })
  const invite=store.getItem(inviteKey)
  if(!identity)return landing(invite?'You’re invited':'Care, together.',invite?'Sign in to join your family’s care circle.':'Share tasks, plan visits and keep your family in the loop.',btn('Sign in with EveryDay','signin()')+btn('Try a sample family','showSample()','soft'))
  const result=await api('read')
  if(result.state){
   openCircle(result)
   if(invite){store.removeItem(inviteKey);notify('This account already has a care circle.')}
  }else{
   landing(invite?'Join your family':'Start a care circle','One care circle per EveryDay account.',btn(invite?'Accept invitation':'Create circle','setup()')+btn('Sign out','logout()','soft')+(invite?btn('Dismiss invitation',"store.removeItem(inviteKey);location.reload()",'soft'):''))
  }
  setInterval(()=>{if(s&&!busy&&!dlg.open&&!document.hidden){sync();if(seen!==day()){seen=day();render()}}},15000)
 }catch(e){landing('Unable to connect',esc(e.message),btn('Retry','location.reload()')+btn('Sign out','logout()','soft'))}
}
init()