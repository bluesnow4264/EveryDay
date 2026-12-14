let reminderGeneration=0,reminderTimer
const prefKey=()=> 'fb-reminders-'+identity
function prefs(){
 try{return JSON.parse(store.getItem(prefKey())||'null')||{lead:0,late:0,organizer:0}}catch{return {lead:0,late:0,organizer:0}}
}
function reminderSettings(){
 const p=prefs()
 modal('Task reminders','<p>On this device, for timed tasks across your circles. Times are local. Alerts can be delayed. '+(androidPlay?'Open the app regularly to refresh the next seven days.':'Keep this page open for alerts.')+'</p>'+
 choose('Before my tasks','lead',[[0,'Off'],[15,'15 minutes'],[60,'1 hour'],[1440,'1 day']],p.lead)+
 choose('If my task is overdue','late',[[0,'Off'],[15,'15 minutes later'],[60,'1 hour later']],p.late)+
 choose('As organizer, alert me about other overdue tasks','organizer',[[0,'Off'],[60,'1 hour later'],[1440,'1 day later']],p.organizer)+
 '<small>No names or task details appear in alerts.</small>','Save reminders',async v=>{
   if(demo&&!offlinePreview)throw Error('Sign in to schedule reminders for real tasks.')
   const value={lead:+v.lead,late:+v.late,organizer:+v.organizer}
   if(value.lead||value.late||value.organizer){
    if(androidPlay)FamilyPlay.enableAlerts()
    else if(!window.Notification||await Notification.requestPermission()!=='granted')throw Error('Allow notifications in browser settings first.')
   }
   store.setItem(prefKey(),JSON.stringify(value))
   dlg.close();notify('Reminder preferences saved')
   refreshAlerts()
 })
}
function makeAlerts(circles,p,now=Date.now()){
 const alerts=new Map()
 for(const c of circles){
  const start=day(-1,new Date(now))
  const tasks=[...project(c.tasks,1,start,start),...project(c.tasks,1,day(6,new Date(now)),day(6,new Date(now)))]
  for(const t of tasks){
   if(!t.time||t.done||t.pending)continue
   const dueAt=new Date(t.date+'T'+t.time).getTime()
   const mine=t.owner===c.slot
   for(const delta of mine?[-p.lead,p.late]:c.slot===0?[p.organizer]:[]){
    const at=dueAt+delta*60000
    if(delta&&at>now&&at<=now+7*86400000)alerts.set(at,delta<0?'Upcoming task':'Overdue task')
   }
  }
 }
 return [...alerts].sort((a,b)=>a[0]-b[0]).slice(0,100)
}
function clearAlerts(){
 reminderGeneration++;if(reminderTimer)clearTimeout(reminderTimer)
 if(androidPlay&&FamilyPlay.scheduleAlerts)FamilyPlay.scheduleAlerts('[]')
}
async function refreshAlerts(){
 if(!offlinePreview&&(demo||!identity)||offlinePreview&&!store.getItem)return
 const p=prefs()
 if(!p.lead&&!p.late&&!p.organizer)return clearAlerts()
 const gen=++reminderGeneration
 try{
  const {circles}=demo?{circles:sampleAgenda()}:await api('agenda')
  if(gen!==reminderGeneration)return
  const alerts=makeAlerts(circles,p)
  if(androidPlay)return FamilyPlay.scheduleAlerts(JSON.stringify(alerts))
  clearTimeout(reminderTimer)
  const next=()=>{
   const row=alerts.shift()
   if(row)reminderTimer=setTimeout(()=>{
    if(Notification.permission==='granted')new Notification('EveryDay Circles',{body:row[1]+'. Open your schedule to check.'})
    next()
   },Math.max(0,row[0]-Date.now()))
  }
  next()
 }catch{notify('Could not refresh reminders. Check your connection.')}
}
let accountPaid=null,hiddenPromo=false
function houseAd(){
 if(page!==0||hiddenPromo||(!demo&&accountPaid!==false))return ''
 return '<section style="background:#eef5ff"><div class="row"><small>Advertisement &middot; EveryDay</small>'+btn('Dismiss','hiddenPromo=true;render()','quiet')+'</div><h3>Ready to organize your own group?</h3><p>With FamilyBridge Plus, one organizer can create up to three circles of 15 people each. Invited members join free.</p>'+btn('Learn more','aboutPlus()','soft')+'</section>'
}
function aboutPlus(){
 modal('FamilyBridge Plus','<p>Organize up to three circles of 15 people each, share a calendar and coordinate handoffs. Only the paying organizer has an ad-free account. Joining a circle stays free.</p>'+(demo?'':me===0?btn('View plans','showPlus()','primary'):btn('My circles','circlesMenu()','soft')))
}
async function updatePromo(){
 const origin=activeCircle
 if(me===0&&!trial){accountPaid=true;return}
 if(me!==0&&!directory.some(c=>c.slot===0)){accountPaid=false;return}
 try{const status=await api('membership');if(origin===activeCircle&&!status.unavailable){accountPaid=status.plus;render()}}catch{}
}
function assignmentStatus(item,old,me){
 const prior=old?.owner??-1
 if(item.owner!==prior&&!item.done&&me!==0&&!(prior===-1&&item.owner===me)&&!(prior===me&&item.owner===-1))
  throw Error('Only the organizer can assign another member.')
 const pending=item.owner===prior?old?.pending:!item.done&&item.owner>0&&item.owner!==me
 if(pending&&item.done)throw Error('Confirm the assignment before completing it.')
 if(old?.pending&&item.done)throw Error('Resolve the assignment before completing it.')
 if(pending)item.pending=true
 else delete item.pending
}
function respondAssignment(state,me,{i,date,action,series}){
 const task=state.tasks[i]
 const item=series||!task.repeat?task:task.instances?.[date]??task
 if(!item||item.done||item.owner<0||(!series&&task.instances?.[date]===null))throw Error('Assignment unavailable.')
 if(item.pending&&task.repeat&&item===task&&!series)throw Error('Respond to the series first.')
 if(action==='confirm'||action==='deny'){
  if(!item.pending||item.owner!==me)throw Error('Only the invited member can respond.')
 }else if(action!=='release'||(me!==0&&(item.pending||item.owner!==me)))throw Error('Only the organizer or confirmed member can release this task.')
 const target=task.repeat&&!series?((task.instances??={})[date]??={owner:item.owner,done:false}):task
 const label=action==='confirm'?'confirmed':action==='deny'?'declined and reopened':item.pending?'withdrew the invitation for':'released and reopened'
 if(action!=='confirm')target.owner=-1
 delete target.pending
 for(const [d,h] of Object.entries(task.threads||{})){
  if(series?task.instances?.[d]===undefined:d===date)delete h.request
 }
 recordEvent(state,me,label+(series?' the series for':''),task.title,date)
}
function teamwork(state,me,{i,date,action,text,to,series}){
 const task=state.tasks[i]
 if(!Number.isInteger(i)||!task||date!==task.date&&!task.repeat)throw Error('Choose a valid task.')
 if(['confirm','deny','release'].includes(action))return respondAssignment(state,me,{i,date,action,series})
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
  if((override||task).pending)throw Error('Confirm the assignment first.')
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
const androidPlay=typeof FamilyPlay!=='undefined'
const siteOrigin=()=>androidPlay?'https://familybridge.bluesnow4264.workers.dev':location.origin
let googlePlan=false
const permissionCheck='<label style="display:flex;gap:10px;align-items:center"><input style="width:auto" type="checkbox" required>I have permission to share the information I enter with this circle.</label>'
const sharingNotice='<p>Everyone in the circle, including new members, can see names, tasks, notes and update history. Only share information you have permission to share. Use a nickname and leave out medical records, insurance numbers and other sensitive details.</p>'
function privacyDetails(){
 modal('FamilyBridge Privacy Policy',"<p>EveryDayMax operates FamilyBridge. Email boxu00@gmail.com for help or privacy requests.</p>\n<h2>What we use</h2><p>EveryDay uses Supabase for shared sign-in. We use your email, account identifier and login session to provide access. FamilyBridge stores circle membership, invitation records, names, schedules, notes, completed tasks, updates and replies in Supabase. Care details may reveal health information. Use nicknames, avoid sensitive details and get permission before sharing information about someone else.</p>\n<h2>Who can see it</h2><p>All current members, including new invitees, can see the circle’s history. Anyone who receives a valid invitation link can redeem it. Removing access cannot recall copies already made. Cloudflare serves the website. Hosting providers can process IP addresses and technical logs to deliver and secure the service. Your device stores session information, pending invitations and sample data.</p>\n<h2>Payments</h2><p>Stripe handles web payments. Google Play handles purchases in supported Android releases. We use account references, trial dates, subscription status and purchase identifiers to verify access. Google Play purchases use a pseudonymous account identifier and a purchase token. Payment providers process payment details under their own policies.</p>\n<h2>Retention and choices</h2><p>Circle history remains available when a trial ends or a member leaves. Removing a member is different from deleting their information. Contact us to request access, correction or deletion. Billing and security records may need to be retained for legal obligations, disputes or fraud prevention. Backups may persist until they rotate.</p>"+btn('Request account deletion','deleteInfo()','full soft spaced'))
}
function deleteInfo(){
 modal('Request account deletion',"<p>To request deletion of your FamilyBridge account and associated data, email <b>boxu00@gmail.com</b> at EveryDayMax from your registered address. Use the subject “Delete FamilyBridge account”. Do not include medical details, passwords, payment numbers or invitation links.</p>\n<p>Specify whether you want to delete only FamilyBridge data or the shared EveryDay login as well. Deleting the shared login can affect other EveryDay apps. We will verify your identity and review your profile, membership, submitted content and billing links. If you organize a circle, tell us so we can discuss how deletion affects members.</p>\n<p>Copies held by others cannot be recalled. Some transaction and security records may need to be retained for legal, fraud or dispute purposes. Ask us about the retention period that applies to your request.</p>\n<p>Cancel recurring billing separately through the original provider. Uninstalling the app does not cancel a subscription.</p>"+btn('Draft deletion email','draftDeletion()','full primary spaced'))
}
function draftDeletion(){
 if(androidPlay)return FamilyPlay.deletion()
 location.href='mailto:boxu00@gmail.com?subject=Delete%20FamilyBridge%20account'
}
const termsBody="<p>Effective December 13, 2026</p>\n<p>These terms govern your use of the FamilyBridge website and app operated by EveryDayMax. By using FamilyBridge you agree to these terms. If you disagree, please do not use the service.</p>\n<h2>Care and emergencies</h2>\n<p><strong>If someone may be in danger, call local emergency services immediately.</strong> Nobody at EveryDayMax monitors your circle for emergencies. FamilyBridge is a coordination tool, not a medical device. It does not provide medical advice, diagnosis, treatment or professional care. Consult a qualified healthcare professional about health decisions.</p>\n<p>Reminders, invitations and updates can be late, missing or wrong. A checkmark does not prove a task was performed. Confirm important responsibilities directly with the person involved. Keep a separate schedule and a backup plan for time-sensitive care, especially medication and appointments.</p>\n<h2>Accounts and privacy</h2>\n<p>Protect your shared EveryDay login and report unauthorized access promptly. Only invite people you trust. Anyone with a valid invitation link may redeem it. All members, including new members, can see circle history. Others may keep copies after you leave or remove them. Read the Privacy Policy under Privacy, safety and billing before sharing.</p>\n<p>Get permission before sharing information about another person. Use nicknames and omit sensitive identifiers, medical records and payment details. You retain your rights to your content and allow EveryDayMax to store, process and display it to provide the service. Do not misuse access, impersonate others, post unlawful content or interfere with the service.</p>\n<h2>Trials and subscriptions</h2>\n<p>Invited members join free. An eligible organizer can start a 14-day trial when creating a circle. No card is required and the trial ends without a charge. Without Plus, you can still view the circle and finish existing tasks after the trial, but new planning is restricted.</p>\n<p>One Plus subscription covers up to three circles. A free trial covers one circle. Each circle includes up to 15 members, counting the organizer. Pending invitations do not reserve places. The organizer pays. Web plans through Stripe cost US$4.99 per month or US$49.99 per year, plus applicable taxes. For supported Android purchases, Google Play displays local prices. Check the amount and interval before confirming. Payment starts immediately, even during a trial, and renews automatically each month or year until canceled.</p>\n<p>Cancel before renewal through Manage billing in your circle settings for web purchases or through Google Play Subscriptions for Play purchases. Access continues through the paid period. Uninstalling the app or requesting account deletion does not cancel billing. Cancellation does not automatically refund payments. For refunds contact us for web purchases or use Google Play for Play purchases. Applicable consumer rights remain in effect.</p>\n<h2>Service availability and liability</h2>\n<p>Availability depends on devices, networks and third-party services. We cannot guarantee uninterrupted access, accurate member entries, delivery of notifications or preservation of data. Keep your own copies of important information.</p>\n<p>To the extent permitted by law, the service is provided as is and as available, without implied warranties of merchantability or fitness for a particular purpose. To that same extent, EveryDayMax excludes liability for indirect or consequential losses arising from outages, missed alerts, lost data or reliance on member content. These limits do not apply to gross negligence, intentional misconduct or any liability or rights that the law does not allow us to exclude or limit.</p>\n<h2>Ending use and changes</h2>\n<p>You may stop using FamilyBridge at any time. Contact us for account deletion. We may restrict access for abuse, security threats or violations of these terms. We will post updated terms with a new effective date and provide notice of material changes as required by law.</p>\n<p>Questions, privacy requests or billing help? Email EveryDayMax at <strong>boxu00@gmail.com</strong>. Do not include private care details.</p>"
const careWarning='<p><strong>Reminders can fail.</strong> Confirm critical tasks directly. For emergencies, call local emergency services.</p>'
const termsPanel='<details style="margin:12px 0;text-align:left"><summary style="cursor:pointer;font-weight:700;color:#09665c">Terms of Use and liability limits</summary>'+termsBody+'</details>'
const termsLink=()=>btn('Terms of Use','showTerms()','quiet')
function showTerms(){modal('Terms of Use',termsBody)}
function safetyNotice(){
 modal('Privacy, safety and billing',termsPanel+btn('Privacy policy','privacyDetails()','soft')+btn('Request account deletion','deleteInfo()','soft')+'<p>EveryDay Circles helps groups coordinate shared tasks. It is not a medical device and does not diagnose, treat, cure or prevent disease. Ask a qualified healthcare professional for medical advice. Reminders can fail or arrive late. Never rely on this app for emergencies. Call local emergency services if someone is in danger.</p>'+sharingNotice+'<p>EveryDay uses Supabase for sign-in and circle storage. FamilyBridge stores membership and billing references to check Plus access. Circle members can copy information. Removing a member cannot erase copies or their previous contributions.</p><p>One organizer pays for up to three circles of 15 people each. Joining is free. The optional 14-day trial ends without a charge. Buying Plus starts paid service immediately. Cancel through the original billing provider to stop renewal. Cancellation does not automatically issue a refund. Applicable consumer rights remain in effect.</p>')
}
const infoLink=()=>termsLink()+btn('Privacy, safety and billing','safetyNotice()','quiet')
async function verifyPlay(token){
 try{
  const result=await api('playVerify',{token})
  if(result.verified)FamilyPlay.acknowledge(token)
 }catch(e){warn(e)}
}
async function startPlay(interval){
 try{const {account}=await api('playStart');FamilyPlay.buy(interval,account)}catch(e){warn(e)}
}
const restorePlay=()=>androidPlay?btn('Restore purchases','FamilyPlay.restore()','soft'):''
const $=s=>document.querySelector(s),dlg=$('dialog'),form=$('form'),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const icons={Home:'M3 10L12 3L21 10V21H15V14H9V21H3Z',Tasks:'M9 5H4V21H20V5H15M9 3H15V7H9ZM8 14L11 17L16 11',Calendar:'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M8 15H9M15 15H16',Updates:'M4 4H20Q22 4 22 7V16Q22 18 20 18H9L3 22V6Q3 4 4 4ZM8 9H17M8 13H14',Family:'M16 21V19Q16 15 9 15T2 19V21M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7M17 4Q23 7 17 11M19 15Q23 16 22 21',Ride:'M3 17V11L6 5H18L21 11V17H3ZM3 11H21M6 14H8M16 14H18M5 18V20M19 18V20',Shopping:'M4 8H20L21 21H3ZM8 11V7A4 4 0 0 1 16 7V11',Visit:'M12 21C-8 8 7 -2 12 7C17 -2 32 8 12 21Z',Call:'M4 3H8L10 8L7 11Q9 16 14 17L17 14L22 16V20Q21 24 12 20Q2 15 2 5Z',Meal:'M4 3V9Q4 12 7 12T10 9V3M7 3V21M19 21V3Q13 5 15 14H19',plus:'M12 4V20M4 12H20',check:'M4 12L10 18L20 6',down:'M6 9L12 15L18 9',left:'M15 5L8 12L15 19',right:'M9 5L16 12L9 19',edit:'M5 16L17 4L21 8L9 20H5ZM14 7L18 11'}
const icon=(n,w=20)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[n]}"/></svg>`
const nav=['Home','Tasks','Calendar','Updates','Family'],cats=['Ride','Shopping','Visit','Call','Meal','Tasks'],colors=['#e7efff;color:#386ada','#ddf5ec;color:#217861','#ffebee;color:#bf5169','#ece7ff;color:#7052ba','#fff0db;color:#b36020','#e3f1f9;color:#287295']
const day=(n=0,start=new Date())=>{let d=new Date(start);d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')},date=s=>new Date(s+'T12:00:00'),fmt=(s,o={month:'short',day:'numeric'})=>date(s).toLocaleDateString('en-US',o),when=s=>s===day()?'Today':s===day(1)?'Tomorrow':fmt(s),clock=t=>t?new Date('2000-01-01T'+t).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'Any time'
const sample=()=>({care:'Mom',people:['Sarah','Daniel','Emily','James'],tasks:[['Drive Mom to physical therapy','10:00',0,1,0,'Pick her up 20 minutes early.'],['Pick up groceries','14:00',1,-1,0,'Milk, bananas, oatmeal and tea.'],['Evening check-in','18:30',3,0,0,'Ask how her afternoon went.'],['Bring dinner over','17:30',4,-1,1,'Something easy to reheat.'],['Visit Mom in the garden','11:00',2,2,1,''],['Take out recycling','08:00',5,3,0,'',true]].map(([title,time,cat,owner,n,notes,done=false])=>({title,time,cat,owner,date:day(n),notes,done})),posts:[{from:2,at:Date.now()-1200000,text:'Mom and I took a little walk this morning. She made it all the way to the rose garden! 🌷',likes:[1,3],replies:[{from:1,text:'She loves those roses!'}]},{from:1,at:Date.now()-7200000,text:'I’ve got the ride to physical therapy covered. I’ll pick Mom up at 9:40.',likes:[2],replies:[]}]})
const store=(()=>{try{return localStorage}catch{return {getItem(k){return this[k]},setItem(k,v){this[k]=v},removeItem(k){delete this[k]},temporary:true}}})(),inviteKey='familybridge-invite'
const offlinePreview=typeof FAMILYBRIDGE_OFFLINE_PREVIEW!=='undefined'&&FAMILYBRIDGE_OFFLINE_PREVIEW===true
if(/^#invite=[a-f0-9]{64}$/.test(location.hash)){
 store.setItem(inviteKey,location.hash.slice(8))
 history.replaceState(null,'','/')
}
let demo=false,me=0,s=null,page=0,filter=0,selected=day(),timer,busy=false,seen=day(),identity
function notify(msg){clearTimeout(timer);$('#toast').hidden=false;$('#toast').textContent=msg;timer=setTimeout(()=>$('#toast').hidden=true,3400)}
let sampleSlot=0
const sampleKey=()=>sampleSlot?'fbSecondSample':'fbSample'
let activeCircle='',directory=[],switching=false
function circleTools(){
 return '<section style="padding:12px 16px;margin-bottom:12px"><div class="line" style="flex-wrap:wrap">'+
 ((!demo||offlinePreview)?btn(esc(s.care)+' &middot; Circles','circlesMenu()','soft'):'')+
 btn('Activity','activityLog()','quiet')+btn('Reminders','reminderSettings()','quiet')+
 (directory.length>1&&(!demo||offlinePreview)?btn('All circles calendar','agendaView(0)','soft'):'')+'</div></section>'
}
async function organizeCircle(){
 try{
  membership=await api('membership')
  if(membership.unavailable)throw Error('Unable to verify your plan. Please try again.')
  if(membership.plus)return setup()
  if(membership.eligible)return setup(null,true)
  if(!directory.some(c=>c.slot===0))return notify('Select a circle you organize to upgrade.')
  showPlus()
 }catch(e){warn(e)}
}
function circlesMenu(){
 const count=directory.filter(c=>c.slot===0).length
 modal('My circles',directory.map((v,i)=>btn(esc(v.care)+(v.slot===0?' &middot; Organizer':'')+(activeCircle===v.id?' &middot; Current':''),'selectCircle('+i+')','full soft spaced')).join('')+
 (demo?'<p>These two sample circles stay on this device.</p>':btn('Join another circle','joinExistingCircle()','primary full spaced')+
 '<p>You organize '+count+' of 3 circles allowed with Plus. Each holds 15 people including you. The free trial covers one circle.</p>'+
 (count<3?btn('Start another circle','organizeCircle()','soft full'):'')))
}
async function selectCircle(index){
 if(demo&&offlinePreview){sampleSlot=index;showSample();return}
 if(switching||busy)return
 switching=true
 try{
  const result=await api('read',{circle:directory[index].id})
  if(!result.state)throw Error('Circle unavailable. Refresh and try again.')
  openCircle(result)
 }catch(e){warn(e)}finally{switching=false}
}
async function agendaView(offset=0){
 try{
  const {circles}=demo?{circles:sampleAgenda()}:await api('agenda')
  const start=day(offset),last=day(offset+6)
  const rows=circles.flatMap(c=>project(c.tasks,1,start,start).filter(t=>t.date>=start&&t.date<=last).map(t=>({...t,care:c.care,mine:t.owner===c.slot}))).sort(sortTasks)
  modal('All circles calendar','<p>Only you see this combined schedule.</p><div class="row">'+btn('Previous','agendaView('+(offset-7)+')','soft')+'<b>'+fmt(start)+' &ndash; '+fmt(last)+'</b>'+btn('Next','agendaView('+(offset+7)+')','soft')+'</div>'+
   (rows.map(t=>'<div class="item"><div><small>'+fmt(t.date)+' &middot; '+clock(t.time)+' &middot; '+esc(t.care)+'</small><br><b>'+esc(t.title)+'</b>'+(t.done?' &middot; Completed':t.pending?' &middot; Pending':t.mine?' &middot; Mine':'')+'</div></div>').join('')||'<p>No tasks this week.</p>'))
 }catch(e){warn(e)}
}
function activityLog(){
 modal('Task activity',(s.activity||[]).map(e=>'<div class="item"><div>'+who(e.by)+' '+esc(e.label)+' <b>'+esc(e.title)+'</b> ('+fmt(e.date)+')<br><small>'+esc(new Date(e.at).toLocaleString())+'</small></div></div>').join('')||'<p>New task changes will appear here.</p>')
}
function discussionLink(i,d){
 const t=s.tasks[i],v=t.threads?.[d||t.date]
 return btn((v?.request?'Handoff pending':'Comments')+(v?.comments.length?' ('+v.comments.length+')':'')+' &middot; Task discussion','discussion('+i+',&quot;'+(d||t.date)+'&quot;)','soft full spaced')
}
function discussion(i,d){
 const t=s.tasks[i].repeat?atDate(s.tasks[i],d):s.tasks[i],thread=t.threads?.[d],r=thread?.request
 const args=i+',&quot;'+d+'&quot;'
 let actions=''
 if(!limited()&&!t.done&&!t.pending){
  if(r){
   actions='<p>'+who(r.from)+' asked '+who(r.to)+' to take over.</p>'
   for(const action of r.from===me?['withdraw']:r.to===me?['accept','decline']:[])
    actions+=btn(action[0].toUpperCase()+action.slice(1)+' handoff','sendTeam('+args+',&quot;'+action+'&quot;)','soft spaced')
  }else if(t.owner===me&&currentMembers().length>1)actions=btn('Request handoff','requestHelp('+args+')','full soft')
 }
 const comments=(thread?.comments||[]).map(c=>'<p style="overflow-wrap:anywhere;white-space:pre-wrap"><b>'+who(c.from)+'</b> &middot; '+esc(new Date(c.at).toLocaleString())+'<br>'+esc(c.text)+'</p>').join('')
 modal('Task discussion',taskSummary(t)+actions+(comments||'<p>No comments yet.</p>')+(limited()?'':area('Comment for the circle')),limited()?null:'Post comment',v=>sendTeam(i,d,'comment',v))
}
function requestHelp(i,d){
 modal('Request handoff','<p>You remain responsible until someone accepts.</p>'+choose('Ask a member','to',currentMembers().filter(([n])=>n!==me),-1),'Send request',v=>sendTeam(i,d,'request',{to:+v.to}))
}
async function sendTeam(i,date,action,values={}){
 const data={i,date,action,...values}
 if(demo)return change(a=>teamwork(a,me,data),'Task updated')
 if(busy)return
 busy=true
 try{
  const result=await api('team',{...data,version:s.version})
  s=result.state;dlg.close();render();refreshAlerts();notify('Task updated')
 }catch(e){warn(e)}finally{busy=false}
}
function assignmentButtons(i,d,series=false){
 const task=s.tasks[i],v=series?task:task.instances?.[d]||task
 if(v.done||v.owner<0)return ''
 const args=i+',&quot;'+d+'&quot;,'
 const button=(title,action)=>btn(title,'sendTeam('+args+'&quot;'+action+'&quot;,{series:'+series+'})','soft spaced')
 const status=v.pending?'Pending confirmation':'Confirmed'
 let controls=''
 if(!limited()){
  if(v.pending&&v.owner===me)controls=button('Confirm','confirm')+button('Decline','deny')
  else if(me===0||v.owner===me)controls=button(v.pending?'Withdraw assignment':me===0?'Revoke and reopen':'Release and reopen','release')
 }
 return '<div class="spaced"><b>'+status+'</b> &middot; '+who(v.owner)+(series?' · Entire series':'')+'<div class="line" style="flex-wrap:wrap">'+controls+'</div></div>'
}
function assignmentInbox(){
 return s.tasks.flatMap((task,i)=>[task,...Object.values(task.instances||{})].map((v,n)=>{
  if(!v?.pending||v.owner!==me)return ''
  const d=n?Object.keys(task.instances)[n-1]:task.date
  return '<section class="spaced"><strong>'+esc(task.title)+'</strong> · '+fmt(d)+' · '+clock(v.time??task.time)+
   (task.repeat&&!n?' · '+repeats[task.repeat]:'')+'<p style="overflow-wrap:anywhere">'+esc(v.notes??task.notes)+'</p>'+assignmentButtons(i,d,!!task.repeat&&!n)+'</section>'
 })).join('')
}
function pendingRequests(){
 return s.tasks.flatMap((t,i)=>Object.entries(t.threads||{}).filter(([,h])=>h.request?.to===me).map(([d])=>btn('Handoff request &middot; '+esc(t.title)+' &middot; '+fmt(d),'discussion('+i+',&quot;'+d+'&quot;)','full soft spaced'))).join('')
}
async function api(op,data={}){
 const {data:{session}}=await authClient.auth.getSession()
 if(!session||session.user.id!==identity){location.replace('/');throw Error('Session changed.')}
 const edge=typeof FAMILYBRIDGE_EDGE==='undefined'?null:FAMILYBRIDGE_EDGE
 const headers={'Content-Type':'application/json',Authorization:'Bearer '+session.access_token}
 if(edge)headers.apikey=edge.publishableKey
 const r=await fetch(edge?.url??'/api',{method:'POST',headers,body:JSON.stringify({op,...(activeCircle?{circle:activeCircle}:{}),...data}),...(typeof AbortSignal!=='undefined'?{signal:AbortSignal.timeout(16000)}:{})})
 const a=await r.json()
 if(!r.ok){
  if(r.status===401)throw Error('Your session could not be verified. Sign out and try again.')
  if(r.status===410)store.removeItem(inviteKey)
  throw Object.assign(Error(a.error||'Please try again.'),{status:r.status})
 }
 return a
}
function warn(e){if(dlg.open)$('#error').textContent=e.message;else notify(e.message)}
async function change(fn,msg){
 if(busy||switching)return;busy=true;let next=structuredClone(s)
 try{fn(next);if(demo){
  if(JSON.stringify(next.tasks)!==JSON.stringify(s.tasks)&&JSON.stringify(next.activity)===JSON.stringify(s.activity)){
   const i=next.tasks.findIndex((v,k)=>JSON.stringify(v)!==JSON.stringify(s.tasks[k]))
   const v=next.tasks[i]||s.tasks.at(-1)
   if(v)recordEvent(next,me,next.tasks.length<s.tasks.length?'removed':!s.tasks[i]?'added':v.done?'completed':s.tasks[i].done?'reopened':'edited',v.title,v.date)
  }
  store[sampleKey()]=JSON.stringify(next);s=next}else s=(await api('save',{state:next,version:s.version})).state
 dlg.close();render();refreshAlerts();if(msg)notify(msg)
 }catch(e){
  if(e.status===409&&dlg.open){
   $('#error').textContent='Your circle changed. Copy any edits you want to keep, then refresh and try again.'
   const refresh=document.createElement('button')
   refresh.type='button'
   refresh.textContent='Refresh circle'
   refresh.onclick=()=>{dlg.close();sync()}
   $('#error').append(refresh)
  }else{
   if(!demo&&!dlg.open){busy=false;await sync()}
   warn(e)
  }
 }finally{busy=false}
}
async function sync(){
 if(demo||!s||switching)return
 try{
  const origin=activeCircle
  const a=await api('read',{version:s.version})
  if(origin!==activeCircle||switching)return
  if(a.circles)directory=a.circles
  syncStatus()
  if('google' in a)googlePlan=a.google
  if('trial' in a&&JSON.stringify(a.trial)!==JSON.stringify(trial)){
   trial=a.trial
   updatePromo()
   if(a.unchanged)render()
  }
  if(a.unchanged)return
  if(!a.state){clearAlerts();return location.reload()}
  if(a.state.version>s.version&&!dlg.open&&!demo&&!busy){
   const input=document.activeElement,searching=input?.type==='search'
   const caret=searching?input.selectionStart:0
   s=a.state;me=a.me;render();refreshAlerts()
   if(searching){const field=$('.tools input');field?.focus();field?.setSelectionRange(caret,caret)}
  }
 }catch(e){syncStatus('Could not sync. Showing the last saved schedule. Retrying automatically.')}
}
function startPolling(){
 const activeInterval=15000,idleInterval=60000
 let lastActivity=Date.now(),lastPoll=lastActivity,polling=false
 const markActivity=()=>{lastActivity=Date.now()}
 for(const event of ['pointerdown','keydown','scroll'])document.addEventListener(event,markActivity,true)

 async function poll(){
  if(!s||busy||dlg.open||document.hidden)return
  if(seen!==day()){seen=day();render();refreshAlerts()}
  if(demo||polling)return
  const now=Date.now()
  if(now-lastActivity>=idleInterval&&now-lastPoll<idleInterval)return
  lastPoll=now
  polling=true
  try{await sync()}finally{polling=false}
 }
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return
  markActivity()
  if(Date.now()-lastPoll>=activeInterval)void poll()
 })
 setInterval(poll,activeInterval)
}
function go(n,f=0){searchTerm='';due='all';page=n;filter=f;selected=day();dlg.close();render();window.scrollTo(0,0)}
const btn=(content,action,cl='',label='')=>`<button type="button" class="${cl}" onclick="${action}" ${label?'aria-label="'+esc(label)+'"':''}>${content}</button>`
const memberName=i=>esc(s.people[i]),who=i=>i===me?'You':memberName(i)
function face(i,w=36){
 let j=i%4,bg=['#f4d4ba','#bdd9f3','#ffe5a9','#bbdfd3'][j],hair=['#593629','#2f2b32','#894d2b','#453934'][j],skin=['#ffcfaa','#c98861','#ffcfad','#edb58d'][j]
 return `<svg class="avatar" width="${w}" height="${w}" viewBox="0 0 50 50" aria-hidden="true"><rect width="50" height="50" fill="${bg}"/><ellipse cx="25" cy="22" rx="15" ry="18" fill="${hair}"/>${j%2?'':'<rect x="9" y="21" width="32" height="24" rx="8" fill="'+hair+'"/>'}<ellipse cx="25" cy="51" rx="21" ry="14" fill="${['#4870a6','#27586e','#b15d50','#587964'][j]}"/><path fill="${skin}" d="M20 31H30V40Q25 45 20 40"/><ellipse fill="${skin}" cx="25" cy="23" rx="12" ry="14"/><path fill="${hair}" d="M12 22Q8 4 25 6Q40 4 38 22Q31 18 29 12Q23 19 12 22"/><g fill="#422c28"><circle cx="20" cy="23" r="1.2"/><circle cx="30" cy="23" r="1.2"/></g><path d="M22 29Q25 32 28 29" fill="none" stroke="#993f35" stroke-width="1.4" stroke-linecap="round"/></svg>`
}
function task(t){
 const i=t.index??s.tasks.indexOf(t),own=t.owner,d=t.done
 const args=t.slot?i+',&quot;'+t.slot+'&quot;':String(i),details=d?'completedTask('+args+')':t.slot?'oneDate('+args+')':'edit('+i+')'
 return `<div class="item">${t.pending?'<small>Pending</small>':btn(d?icon('check',16):'',d?details:'toggle('+args+')','check '+(d?'done':''),(d?'View completed task ':'Complete ')+t.title)}<span class="tile" style="background:${colors[t.cat]}">${icon(cats[t.cat],22)}</span>${btn('<span class="'+(d?'strike':'')+'">'+esc(t.title)+'</span><small class="'+(!d&&t.date<day()?'today':'')+'">'+when(t.date)+' · '+clock(t.time)+(t.repeat?' · ↻ '+repeats[t.repeat]:'')+'</small>'+(d&&t.completion?'<small>Completed by '+who(t.completion.by)+(t.completion.note?' &middot; View note':'')+'</small>':''),details,'task grow')}${own<0?limited()?'':btn('I can help','claim('+args+')','claim'):btn(face(own,29)+'<span>'+who(own)+'</span>',details,'person','Assigned to '+s.people[own])}</div>`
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
 return {...t,date:d,done:false,...x,pending:(x||t).pending}
}
function project(tasks,view,focus,now){
 const rows=[]
 tasks.forEach((t,index)=>{
  if(!t.repeat){rows.push(t);return}
  if(![1,2,3,4].includes(t.repeat)||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||!Number.isFinite(+date(t.date)))return
  const dates=new Set()
  const add=d=>{if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&atDate(t,d))dates.add(d)}
  if(view===1||view===2||view===4){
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
function taskSummary(t){
 return '<h3 style="overflow-wrap:anywhere">'+esc(t.title)+'</h3><p>'+fmt(t.date,{month:'short',day:'numeric',year:'numeric'})+' &middot; '+clock(t.time)+(t.owner>=0?' &middot; Assigned to '+who(t.owner):'')+'</p>'+
  (t.notes?'<p style="white-space:pre-wrap;overflow-wrap:anywhere"><b>Task notes</b><br>'+esc(t.notes)+'</p>':'')
}
function completedTask(i,d){
 const t=d?atDate(s.tasks[i],d):s.tasks[i],c=t.completion
 const summary=c?'<p>Completed by '+who(c.by)+' &middot; '+esc(new Date(c.at).toLocaleString())+'</p>':'<p>Completed</p>'
 const args=d?i+',&quot;'+d+'&quot;':String(i)
 modal('Completed task',taskSummary(t)+discussionLink(i,d)+summary+'<p style="white-space:pre-wrap;overflow-wrap:anywhere"><b>Completion notes</b><br>'+esc(c?.note||'No completion notes')+'</p>'+
  (limited()?'':btn('Reopen task','toggle('+args+')','soft full spaced'))+btn('Close details','dlg.close()','quiet full'))
}
function toggle(i,d){
 const t=d?atDate(s.tasks[i],d):s.tasks[i]
 if(t.pending)return d?oneDate(i,d):edit(i)
 if(t.done&&limited())return notify('Completed tasks cannot be reopened while planning is paused.')
 const body=t.done?'<p>Reopening removes this completion and its notes.</p>':
   area('Completion notes (optional)','',false)+'<small>Visible to everyone in this circle. Leave out sensitive details.</small>'
 modal(t.done?'Reopen task?':'Complete task?',taskSummary(t)+body+btn('Cancel','dlg.close()','quiet full spaced'),t.done?'Reopen task':'Confirm completion',({text})=>change(a=>{
  const item=instance(a.tasks[i],d)
  if(t.done){
   item.done=false
   delete item.completion
   if(a.retired?.includes(item.owner))item.owner=-1
  }else{
   item.done=true
   if(d)Object.assign(item,{title:t.title,cat:t.cat,time:t.time,notes:t.notes})
   if(item.owner<0)item.owner=me
   item.completion={note:text||''}
   if(demo)Object.assign(item.completion,{by:me,at:new Date().toISOString()})
  }
 },t.done?'Task reopened':'Task completed'))
}
function claim(i,d){change(a=>{instance(a.tasks[i],d).owner=me;if(filter===2)filter=1},'Added to your tasks')}
function retainHistory(a,t){
 for(const [d,v] of Object.entries(t.instances||{})){
  if(v?.done){const {instances,repeat,threadId,threads,...snapshot}=atDate(t,d);if(threads?.[d]){snapshot.threads={[d]:threads[d]};if(threadId)snapshot.sourceThread=threadId}a.tasks.push(snapshot)}
 }
}
function stopSeries(i){
 modal('Stop repeating?', '<p class="spaced">All open occurrences will be removed. Completed tasks stay in your history.</p>', 'Stop repeating',()=>change(a=>{retainHistory(a,a.tasks[i]);a.tasks.splice(i,1)},'Repeats stopped'))
}
function viewOnly(t){modal(t.title,'<p>'+esc(t.notes||'No notes')+'</p><p>Planning is paused. Use the check mark to finish an open task.</p>')}
function oneDate(i,d){
 if(limited())return discussion(i,d)
 const t=atDate(s.tasks[i],d)
 modal(t.title,assignmentButtons(i,d,!!t.pending&&!s.tasks[i].instances?.[d])+discussionLink(i,d)+'<p class="quiet spaced">'+fmt(d,{weekday:'long',month:'long',day:'numeric',year:'numeric'})+' · '+repeats[t.repeat]+'</p>'+
 choose('Who can help?','owner',[[-1,'Open to anyone'],...currentMembers().filter(([j])=>me===0||j===me||j===t.owner).map(([j,v])=>[j,j===me?v+' (you)':v])],t.owner)+
 field('Time (optional)','time',t.time,'time','')+area('Notes (optional)',t.notes,false)+
 btn('Edit entire series','edit('+i+')','full soft')+
 btn('Skip this date','skipDate('+i+',&quot;'+d+'&quot;)','full danger'),
 'Save this date only',v=>change(a=>{const item=Object.assign(instance(a.tasks[i],d),{owner:+v.owner,time:v.time,notes:v.text});assignmentStatus(item,t,me)},'Occurrence updated'))
}
function skipDate(i,d){
 modal('Skip this date?', '<p class="spaced">Only the occurrence on '+fmt(d)+' will be removed.</p>', 'Skip this date',()=>change(a=>{const t=a.tasks[i];t.instances??={};t.instances[d]=null},'Date skipped'))
}
function saveTask(a,i,d){
 const old=a.tasks[i],repeat=+d.repeat||0
 const item={title:d.title,date:d.date,time:d.time,owner:+d.owner,cat:+d.cat,notes:d.text,repeat,done:repeat?false:old?.done||false}
 if(old?.threadId||old?.threads)Object.assign(item,{threadId:old.threadId,threads:old.threads})
 if(old?.repeat){
  if(old.date===d.date&&old.repeat===repeat)item.instances=old.instances||{}
  else{retainHistory(a,old);delete item.threadId;delete item.threads}
 }
 if(repeat&&old?.done)item.instances={[d.date]:{done:true,owner:item.owner}}
 assignmentStatus(item,old,me)
 a.tasks[i<0?a.tasks.length:i]=item
}
const list=(arr,empty='No tasks here yet.')=>arr.map(task).join('')||'<div class="empty">'+empty+'</div>'
function tabs(){return '<div class="line tabs">'+['Open','Mine','Needs help','Completed'].map((x,n)=>btn(x,n===3?'go(1,3)':'filter='+n+';render()',filter===n?'on':'')).join('')+'</div>'}
function post(p,i){
 let mins=Math.floor((Date.now()-p.at)/60000),ago=mins<1?'Just now':mins<60?mins+' min ago':mins<1440?Math.floor(mins/60)+' hr ago':fmt(day(0,p.at)),liked=p.likes.includes(me)
 return `<article class="post"><div class="line">${face(p.from,40)}<div class="grow"><strong>${who(p.from)}</strong><br><time>${ago}</time></div>${!limited()&&p.from===me?btn(icon('edit',17),'compose('+i+')','','Edit update'):''}</div><p>${esc(p.text)}</p><div class="row">${limited()?'':btn(icon('Visit',17)+' '+(p.likes.length||'Like'),'heart('+i+')',liked?'liked':'','Like update')}${limited()?'':btn(icon('Updates',16)+' Reply','reply('+i+')')}${limited()?'':btn(icon('plus',16)+' Task','edit(-1,'+i+')','','Make a task from this update')}</div>${p.replies.map(r=>'<div class="reply"><b>'+who(r.from)+'</b> '+esc(r.text)+'</div>').join('')}</article>`
}
function heart(i){change(a=>{let p=a.posts[i];p.likes=p.likes.includes(me)?p.likes.filter(x=>x!==me):[...p.likes,me]})}
function render(){
 const tasks=project(s.tasks,page,selected,day()).sort(sortTasks),open=tasks.filter(t=>!t.done),help=open.filter(t=>t.owner<0),today=open.filter(t=>t.date===day()),filtered=tasks.filter(inTab)
 $('nav').innerHTML=nav.map((x,i)=>btn(icon(x)+(x==='Family'?'Members':x),'go('+i+')',i===page?'on':'')).join('')
 $('#profile').innerHTML=btn(face(me,38)+icon('down',16),'profile()','','Profile and circle settings')
 let add=btn(icon('plus')+'Add task','edit()','primary'),share=btn(icon('Updates')+'Share update','compose()','primary'),care=esc(s.care)
 if(limited())add=share=''
 const updates='<section><div class="row" style="margin-bottom:15px"><h2>Updates</h2>'+ (page?share:btn('View all','go(3)','text'))+'</div>'+(s.posts.slice(0,page?undefined:2).map(post).join('')||'<div class="empty">Share a note about your latest visit.</div>')+'</section>'
 const family='<section><div class="row"><h2>Circle</h2>'+btn('Manage','go(4)','text')+'</div><div class="line spaced"><div class="stack">'+currentMembers().slice(0,5).map(([i])=>face(i,39)).join('')+'</div><small style="margin-left:7px">'+currentMembers().length+' of 15 members · '+care+'</small></div></section>'
 let html=''
 if(!page)html=`<div class="hero">${$('#land').innerHTML}<div class="eyebrow">${fmt(day(),{weekday:'long',month:'long',day:'numeric'})}</div><h1>Hi, ${esc(s.people[me].split(' ')[0])}!</h1><p>${today.length?today.length+' '+(today.length===1?'task':'tasks')+' for '+care+' today':'No open tasks for '+care+' today'}${help.length?' · '+help.length+' need'+(help.length===1?'s':'')+' a volunteer':''}</p><div class="line">${add}${limited()?'':btn(icon('Updates')+'Share update','compose()')}</div></div>
 ${overview(tasks)}<div class="grid"><div><section><div class="row"><h2>Upcoming tasks</h2>${btn('View all','go(1,filter)','text')}</div>${tabs()}${list(filtered.slice(0,5),'Nothing pending in this view.')}</section>${family}</div><div>${updates}</div></div>`
 if(page===1)html='<div class="row spaced"><h1>Tasks</h1>'+add+'</div><section>'+tabs()+filters(filtered)+'</section>'
 if(page===2){
 const start=day(-date(selected).getDay(),date(selected))
 html='<div class="row spaced"><h1>Calendar</h1>'+add+'</div><section><div class="row">'+btn(icon('left'),'shiftDate(-7)','','Previous week')+'<b>'+fmt(selected,{month:'long',year:'numeric'})+'</b>'+btn(icon('right'),'shiftDate(7)','','Next week')+'</div><div class="days">'+Array.from({length:7},(_,i)=>{let d=day(i,date(start));return btn(fmt(d,{weekday:'short'})+'<b>'+date(d).getDate()+'</b><span class="dot" style="opacity:'+Number(tasks.some(t=>t.date===d))+'"></span>',"selected='"+d+"';render()",selected===d?'on':'')}).join('')+'</div><div class="row spaced"><h3>'+fmt(selected,{weekday:'long',month:'short',day:'numeric'})+'</h3>'+'<div class="line"><input type="date" aria-label="Jump to date" style="width:150px;margin:0;padding:6px" value="'+selected+'" min="1900-01-01" max="9999-12-31" onchange="if(this.value && this.validity.valid){selected=this.value;render()}">'+btn('Today','go(2)','soft')+'</div>'+'</div>'+list(tasks.filter(t=>t.date===selected),'No plans for this day.')+'</section>'
 }
 if(page===3)html='<div style="height:26px"></div>'+updates
 if(page===4){
  const circleAction=demo&&!s.practice&&!offlinePreview
   ?btn('Start your own circle','createCircle()','full soft spaced')
   :btn('Circle settings','profile()','full soft spaced')
  html='<h1 class="spaced">'+care+'</h1><section><div class="row"><h2>Members</h2><small>'+currentMembers().length+'/15</small>'+(demo?btn('Switch view','profile()','soft'):me===0&&!limited()&&currentMembers().length<15?btn('Invite member','inviteMember()','primary'):'')+'</div><p class="quiet spaced">'+(demo?(s.practice?'Practice circle · Saved in this browser only.':'Sample family · Switch members to try a handoff.'):'Only members of this circle can see the schedule and updates.')+'</p>'+currentMembers().map(([i])=>'<div class="item">'+face(i,44)+'<div class="grow"><b>'+memberName(i)+(i===me?' (you)':'')+'</b><br><small>'+open.filter(t=>t.owner===i).length+' open tasks</small></div>'+(!demo&&me===0&&i>0?btn('Remove','manageAccess('+i+')','danger','Remove '+s.people[i]):'')+(demo&&i!==me?btn('View as','switchTo('+i+')','soft'):'')+'</div>').join('')+circleAction+(!demo&&me===0?btn('Cancel unused invitations','manageAccess()','full quiet'):'')+'</section>'+familyReport(tasks)
 }
 $('#main').innerHTML=circleTools()+assignmentInbox()+pendingRequests()+trialBanner()+(page?'<div class="page">'+html+'</div>':html)+houseAd()+'<footer>'+btn(demo?(s.practice?'Practice circle · Switch member':'Sample family · Switch member or start fresh'):'Circle settings','profile()','quiet')+'</footer>'
}
function familyReport(tasks){let arr=tasks.filter(t=>t.date>=day()&&t.date<=day(6));return '<section><h2>Next 7 days</h2><p class="quiet spaced">'+arr.filter(t=>t.done).length+' completed · '+arr.filter(t=>!t.done&&t.owner<0).length+' need help</p>'+list(arr)+'</section>'}
function shiftDate(n){selected=day(n,date(selected));render()}
function modal(title,html,submit,action){
 $('#title').textContent=title;$('#error').textContent='';form.innerHTML=html+(submit?'<button class="primary full">'+submit+'</button>':'')
 form.onsubmit=async e=>{
  e.preventDefault()
  if(!action)return
  const submitButton=form.lastElementChild||form.querySelector('button:last-child')
  if(submitButton.disabled)return
  submitButton.disabled=true
  try{
   const required=[...form.querySelectorAll('[required]')]
   if(required.some(field=>!(field.type==='password'?field.value:field.value.trim())))throw Error('Please fill in all required fields.')
   const data=Object.fromEntries([...new FormData(form)].map(([name,value])=>[name,['password','confirm'].includes(name)?value:value.trim()]))
   await action(data)
  }catch(error){warn(error)}finally{submitButton.disabled=false}
 }
 if(!dlg.open)dlg.showModal();form.querySelector('input,textarea')?.focus()
}
const field=(l,k,v='',type='text',extra='required maxlength="50"')=>`<label>${l}<input name="${k}" type="${type}" value="${esc(v)}" ${extra}></label>`
const area=(l,v='',req=true)=>`<label>${l}<textarea name="text" maxlength="1800" ${req?'required':''}>${esc(v)}</textarea></label>`
const choose=(l,k,opts,n)=>'<label>'+l+'<select name="'+k+'">'+opts.map(([i,v])=>'<option value="'+i+'" '+(i===n?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'

function taskTitles(query=''){
 const normalize=v=>v.trim().replace(/\s+/g,' ').toLowerCase()
 const q=normalize(query),seen=new Set(),titles=[]
 for(const t of s.tasks.slice().reverse().concat(ideas().map(title=>({title})))){
  const key=normalize(t.title)
  if(key&&!seen.has(key)&&key.includes(q)){seen.add(key);titles.push(t.title.trim())}
 }
 return titles
}
function titleRows(q){
 return taskTitles(q).map(title=>'<button type="button" onclick="pickTitle(this)">'+esc(title)+'</button>').join('')||'<small>No matching tasks. You can use this new title.</small>'
}
function taskPicker(){
 const has=s.tasks.length>0||ideas().length>0
 return '<div id="reuse">'+field('What needs doing?','title','','text','required maxlength="100" autocomplete="off" placeholder="'+(has?'Choose below or type a new task':'Type a new task')+'" oninput="filterTitles(this)" onkeydown="titleKey(event)"')+(has?'<button type="button" id="historyToggle" aria-expanded="true" aria-controls="pastTitles" onclick="showTitles(!this.nextElementSibling.hidden)">'+icon('down',16)+''+(ideas().length?'Task ideas and previous titles':'Reuse a task title')+'</button><div id="pastTitles" role="group" aria-label="Task suggestions">'+titleRows('')+'</div>':'')+'</div>'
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
 if(limited())return i<0?notify('Planning is paused.'):discussion(i,s.tasks[i].date)
 const t=s.tasks[i]||{date:page===2?selected:day(),owner:-1,cat:5,notes:s.posts[p]?.text||''}
 modal(i<0?'Add task':t.repeat?'Edit series':'Task details',(i>=0?assignmentButtons(i,t.date,!!t.repeat):'')+(i>=0&&!t.repeat?discussionLink(i):'')+(i<0?taskPicker():field('What needs doing?','title',t.title,'text','required maxlength="100" placeholder="e.g. Pick up groceries"'))+'<div class="line">'+field(t.repeat?'Starts on':'Date','date',t.date,'date','required min="1900-01-01" max="9999-12-31"')+field('Time (optional)','time',t.time,'time','')+'</div>'+choose('Repeat','repeat',repeats.map((r,j)=>[j,r]),t.repeat||0)+(t.repeat?'<p class="quiet">Changing the start date or frequency resets open dates and keeps completed history.</p>':'')+choose('Who can help?','owner',[[-1,'Open to anyone'],...currentMembers().filter(([j])=>me===0||j===me||j===t.owner).map(([j,v])=>[j,j===me?v+' (you)':v])],t.owner)+(me===0?'<small>Assigning another member asks them to confirm. Declined tasks reopen for anyone.</small>':'')+choose('Category','cat',cats.map((v,j)=>[j,j===5?'Other':v]),t.cat)+area('Notes (optional)',t.notes,false)+(t.repeat?btn('Stop repeating','stopSeries('+i+')','danger full'):i>=0?btn('Delete task','removeItem("tasks",'+i+')'.replaceAll('"',"'"),'danger full'):''),
 i<0?'Add task':'Save changes',d=>change(a=>{saveTask(a,i,d);if(page===1){filter=0;searchTerm='';due='all'};if(page===2)selected=d.date},i<0?'Task added':'Task updated'))
}
function removeItem(k,i){modal('Delete this '+(k==='tasks'?'task':'update')+'?','<p class="spaced">This removes it for the whole circle.</p>','Delete',()=>change(a=>a[k].splice(i,1),'Removed'))}
function compose(i=-1){if(limited())return notify('Planning is paused.');modal(i<0?'Share update':'Edit update',area('What would you like the family to know?',s.posts[i]?.text)+(i>=0?btn('Delete update',"removeItem('posts',"+i+")",'full danger'):''),i<0?'Share with circle':'Save changes',d=>change(a=>{if(i<0)a.posts.unshift({from:me,text:d.text,at:Date.now(),likes:[],replies:[]});else a.posts[i].text=d.text},'Update saved'))}
function reply(i){modal('Reply to '+s.people[s.posts[i].from],area('Your reply'),'Reply',d=>change(a=>a.posts[i].replies.push({from:me,text:d.text}),'Reply added'))}
function switchTo(i){me=i;store.fbWho=i;go(0);if(offlinePreview)refreshAlerts()}
async function manageBilling(){
 if(googlePlan||(!s&&membership.google)){
  if(androidPlay)return FamilyPlay.manage()
  return location.assign('https://play.google.com/store/account/subscriptions?sku=familybridge_plus&package=app.everyday.familybridge')
 }
 if(androidPlay)return modal('Manage billing','<p>Manage this subscription with the provider where you purchased it.</p>')
 try{
  const {url}=await api('portal')
  if(!url?.startsWith('https://billing.stripe.com/'))throw Error('Billing unavailable.')
  location.assign(url)
 }catch(e){warn(e)}
}
function profile(){
 if(demo)return modal(s.practice?'Practice circle':'Sample family',infoLink()+s.people.map((_,i)=>btn(face(i)+memberName(i),'switchTo('+i+')','full soft')).join('')+(s.practice?btn('Add a practice member','practiceMember()','primary full spaced'):btn('Create a practice circle','practiceCircle()','primary full spaced'))+btn('Exit sample','location.reload()','full soft')+btn('Reset sample data','resetSample()','full quiet'))
 modal('Your circle',btn('My circles','circlesMenu()','soft full')+infoLink()+restorePlay()+'<p>Signed in as '+memberName(me)+'</p>'+(me===0&&!limited()&&currentMembers().length<15?btn('Invite member','inviteMember()','primary full spaced'):'')+(me===0&&(!trial||trial.linked)?btn('Manage billing','manageBilling()','full soft spaced'):'')+btn('Sign out','logout()','full soft spaced'))
}
function resetSample(){modal('Reset the sample family?','<p>This will clear sample changes on this device.</p>','Reset sample',()=>{store.removeItem(sampleKey());store.removeItem('fbWho');showSample()})}
function showSample(){if(store.temporary)syncStatus('Device storage unavailable. Changes will last only until you close this page.');demo=true;s=validSample();if(offlinePreview){directory=sampleAgenda().map((v,i)=>({care:v.care,id:String(i),slot:0}));activeCircle=String(sampleSlot)}switchTo(s.people[Number(store.fbWho)]?Number(store.fbWho):0)}
function createCircle(){if(demo)location.reload();else setup()}
const templates=[
 ['Custom','◎',[]],
 ['Family care','♡',['Drive to an appointment','Set a medication reminder','Plan a visit']],
 ['Couples','☀',['Plan meals','Pay bills','Shop for groceries']],
 ['Roommates','⌂',['Clean the kitchen','Take out recycling','Restock supplies']],
 ['Co-parenting','★',['Pick up from school','Pack sports gear','Confirm the weekend schedule']],
 ['Pet care','🐾',['Feed the cat','Walk the dog','Book a vet visit']],
 ['Friends','✈',['Book a trip','Plan a party','Reserve a table']],
 ['Small teams','💼',['Assign project work','Check a deadline','Cover a shift']],
 ['Volunteers','🌱',['Collect donations','Staff the welcome desk','Set up an event']],
 ['Home projects','🔧',['Compare renovation quotes','Book movers','Schedule maintenance']]
]
function examples(){
 return '<section class="examples"><h2>What could you do together?</h2><p>Create a private circle for each group. Assign tasks, set reminders and share updates. If plans change, ask another member to take over.</p><div class="uses">'+templates.slice(1).map(([label,mark,tasks])=>'<div><strong><span aria-hidden="true">'+mark+'</span> '+label+'</strong><p>'+tasks.join(' · ')+'</p></div>').join('')+'</div></section>'
}
function circleFields(){
 return '<label>Circle template<select name="category" onchange="chooseTemplate(this)">'+templates.map(([label])=>'<option>'+label+'</option>').join('')+'</select></label><p class="quiet" id="suggestions">Start with a blank circle or choose a template for task ideas.</p><label>Circle icon<select name="mark">'+templates.map(([label,mark])=>'<option value="'+mark+'">'+mark+' '+label+'</option>').join('')+'</select></label>'+field('Circle name','care','','text','required maxlength="46" placeholder="e.g. Maple Street or Weekend crew"')
}
function chooseTemplate(input){
 const [,mark,tasks]=templates[input.selectedIndex]
 input.form.elements.mark.value=mark
 $('#suggestions').textContent=tasks.length?'Task ideas · '+tasks.join(' · '):'Start with a blank circle.'
}
function circleLabel(d){return [d.mark,d.care].filter(Boolean).join(' ')}
function ideas(){return templates.find(([label])=>label===s.category)?.[2]||[]}
function practiceCircle(){
 if(!demo)return
 modal('Create a practice circle','<p>This replaces sample changes on this device. Use fictional names.</p>'+field('Your first name','name')+circleFields(),'Create practice circle',d=>{
  const next={category:d.category,care:circleLabel(d),people:[d.name],tasks:[],posts:[],practice:true}
  store[sampleKey()]=JSON.stringify(next)
  s=next
  if(offlinePreview)directory[sampleSlot].care=next.care
  switchTo(0)
 })
}
function practiceMember(){
 if(!demo||!s.practice)return
 if(currentMembers().length>=15)return notify('This circle already has 15 members.')
 modal('Add a practice member',field('First name','name'),'Add member',d=>change(a=>a.people.push(d.name),'Practice member added'))
}
async function logout(){
 clearAlerts()
 store.removeItem(inviteKey)
 const {error}=await authClient.auth.signOut({scope:'local'})
 if(error)warn(error);else location.replace('/')
}
function landing(title,copy,actions,showExamples=false){
 $('#main').innerHTML='<div class="hero welcome">'+$('#land').innerHTML+'<div class="eyebrow">EVERYDAY CIRCLES</div><h1>'+title+'</h1><p style="max-width:360px">'+copy+'</p><div class="line" style="flex-wrap:wrap">'+actions+infoLink()+'</div><small>By continuing, you agree to the Terms of Use.</small></div>'+(showExamples?examples():'')
}
const googleButton=()=>btn('Continue with Google','continueWithGoogle(this)','full soft spaced')
let exchangingGoogle=false
async function finishGoogle(){
 if(!androidPlay||typeof FamilyPlay.takeGoogleCode!=='function')return
 const code=FamilyPlay.takeGoogleCode()
 if(!code||identity)return
 try{
  if(code==='!')throw Error()
  exchangingGoogle=true
  const {error}=await authClient.auth.exchangeCodeForSession(code)
  if(error)throw error
  location.reload()
 }catch{exchangingGoogle=false;notify('Google sign-in did not finish. Please try again.')}
}
function emailAuth(register=false){
 const email=field('Email address','email','','email','required maxlength="254" autocomplete="email"')
 const password=field('Password','password','','password',
  register?'required autocomplete="new-password"':'required autocomplete="current-password"')
 const link=register||androidPlay?'':btn('Forgot password?','requestReset()','text')+btn('Email me a sign-in link','signinWithLink()','text')
 modal(register?'Create an EveryDay account':'Log in to EveryDay',(register?sharingNotice:'')+termsPanel+googleButton()+'<p style="text-align:center">or use email</p>'+email+password+link,register?'Create account':'Log in',async credentials=>{
  const {data,error}=register
   ?await authClient.auth.signUp({...credentials,options:{emailRedirectTo:siteOrigin()+'/'}})
   :await authClient.auth.signInWithPassword(credentials)
  if(error)throw error
  dlg.close()
  if(!data.session){
   landing('Check your email','Confirm your email, then return and log in.',btn('Back to log in','emailAuth()'))
  }
 })
}
async function continueWithGoogle(button){
 button.disabled=true
 try{
  const {url,publishableKey}=FAMILYBRIDGE_AUTH
  const response=await fetch(url+'/auth/v1/settings',{headers:{apikey:publishableKey},signal:AbortSignal.timeout(8000)})
  if(!response.ok)throw Error('Could not check Google sign-in. Please try again.')
  const settings=await response.json()
  if(!settings.external?.google)throw Error('Google sign-in is unavailable. You can log in with email.')
  const options=androidPlay?{redirectTo:'app.everyday.familybridge://auth/callback',skipBrowserRedirect:true}:{redirectTo:siteOrigin()+'/'}
  const {data,error}=await authClient.auth.signInWithOAuth({provider:'google',options})
  if(error)throw error
  if(androidPlay)FamilyPlay.openGoogle(data.url)
 }catch(error){warn(error)}finally{button.disabled=false}
}
function signinWithLink(){
 modal('Sign in to EveryDay','<p>We’ll email you a link to sign in or create an account. Open it in this browser.</p>'+field('Email address','email','','email','required maxlength="254" autocomplete="email"'),'Email me a link',async d=>{
  const {error}=await authClient.auth.signInWithOtp({email:d.email,options:{emailRedirectTo:siteOrigin()+'/'}})
  if(error)throw error
  dlg.close()
  landing('Check your email','Open the sign-in link in this browser to continue.',btn('Try again','signinWithLink()')+btn('Back to log in','emailAuth()','soft'))
 })
}
function joinExistingCircle(){
 const saved=store.getItem(inviteKey)
 if(saved)return setup(saved)
 modal('Join an existing circle','<p>Ask the organizer for an invitation link or code.</p>'+
  field('Invitation link or code','invite','','text','required maxlength="2048" autocomplete="off" autocapitalize="none" spellcheck="false"'),
  'Review invitation',({invite})=>{
   const code=/^[a-f0-9]{64}$/i.test(invite)
    ?invite
    :/^https?:\/\/[^#]+#invite=([a-f0-9]{64})$/i.exec(invite)?.[1]
   if(!code)throw Error('Enter a FamilyBridge invitation link or code.')
   store.setItem(inviteKey,code.toLowerCase())
   setup(code.toLowerCase())
  })
}
let trial=null
function limited(){return !demo&&trial?.days===0}
function trialBanner(){
 if(demo||!trial||me!==0&&trial.days)return ''
 const {days,end,unavailable}=trial
 const heading=unavailable?'Unable to verify Plus':!days?'Plus access has ended':days===1?'Last day of Plus':days<=3?'Plus ends in '+days+' days':'Plus trial &middot; '+days+' days left'
 const note=days?'Ends '+new Date(end).toLocaleString()+'. No automatic charge.':'You can view the circle and finish existing tasks. '+(me===0?'Upgrade to resume planning.':'Your organizer can upgrade to resume planning.')
 return '<section role="status"><strong>'+heading+'</strong><p>'+esc(note)+'</p>'+(me===0?btn('View Plus plans','showPlus()','soft'):'')+'</section>'
}
let membership={plus:false,checkout:false}
function showPlus(){
 if(androidPlay)return modal('FamilyBridge Plus','<p>Up to three circles, each with 15 people including you. Invited members join free. Google Play shows the price in your currency before you confirm. Payment starts immediately and renews every month or year until canceled in Google Play. After cancellation you keep access until the paid period ends. Cancellation does not automatically issue a refund.</p>'+termsPanel+btn('Review monthly plan', "startPlay('monthly')",'primary full spaced')+btn('Review annual plan',"startPlay('yearly')",'soft full spaced')+restorePlay())
 const prices='<p>Organize up to three circles with 15 people each, including you. Invited members can join and participate for free.</p>'
 const buttons=(me===0&&trial?trial.checkout:membership.checkout)?
  btn('Monthly · $4.99 USD',"checkout('monthly',this)",'primary full spaced')+
  btn('Yearly · $49.99 USD',"checkout('yearly',this)",'soft full spaced'):
  '<p>Checkout is currently unavailable. You can still join with an invitation.</p>'
 modal('FamilyBridge Plus',prices+((me===0&&trial?trial:membership).live?'<p>Payment starts immediately. Your plan renews automatically until canceled. Cancel in Circle settings before renewal. Access continues through the paid period. Cancellation does not automatically refund a payment.</p>':(me===0&&trial?trial:membership).checkout?'<p>Test mode - No real payments</p>':'')+termsPanel+buttons+((me===0&&trial?trial:membership).linked?btn('Manage billing','manageBilling()','full soft spaced'):'')+btn('Refresh membership','location.reload()','full quiet'))
}
async function checkout(interval,button){
 button.disabled=true
 try{
  const {url}=await api('checkout',{interval,live:(me===0&&trial?trial:membership).live===true})
  if(!url?.startsWith('https://checkout.stripe.com/'))throw Error('Checkout unavailable.')
  location.assign(url)
 }catch(e){warn(e)}finally{button.disabled=false}
}
function setup(code,start=false){
 if(!code&&!membership.plus&&!(start&&membership.eligible))return showPlus()
 modal(code?'Confirm invitation':start?'Try Plus for 14 days':'Create circle', careWarning+termsPanel+sharingNotice+permissionCheck+(start?'<p>Create one circle with up to 15 people including you. No card required and no automatic charge. After 14 days, upgrade to keep planning. You can still view your circle and finish tasks.</p>':'')+(code?'<p>Accept only if you know the organizer. Members can see your name and contributions.</p>':'')+field('Your first name','name')+(code?'':circleFields()),code?'Accept invitation':start?'Start trial and create circle':'Create circle',async d=>{
  let result
  if(!code)d.care=circleLabel(d)
  try{result=await api(code?'join':start?'startTrial':'create',{...d,code})}catch(e){
   if(e.status!==410)throw e
   store.removeItem(inviteKey)
   joinExistingCircle()
   throw Error('That invitation expired or was used. Enter a new link.')
  }
  store.removeItem(inviteKey)
  openCircle(result)
  if(code)notify('You joined the circle.')
 })
}
function openCircle(a){accountPaid=null;activeCircle=a.circle||'';directory=a.circles||[];googlePlan=!!a.google;trial=a.trial??null;syncStatus();s=a.state;me=a.me;demo=false;updatePromo();go(0);refreshAlerts()}
async function inviteMember(){try{let {code}=await api('invite');modal('Invite a member','<p class="spaced">Invitations do not reserve places. Up to 15 people can belong to this circle, including you. Anyone with this link can join and see existing notes. Share this single-use link privately with someone you trust. It expires in 24 hours and grants access to the entire circle.</p>'+field('Invitation','link',siteOrigin()+'/#invite='+code,'text','readonly onclick="this.select()"'),'Copy link',async d=>{await navigator.clipboard.writeText(d.link);dlg.close();notify('Link copied')})}catch(e){warn(e)}}
async function init(){
 if(offlinePreview)return landing('Get things done together.','Explore EveryDay Circles with a sample family. Changes stay on this device.',btn('Try a sample family','showSample()','primary'),true)
 try{
  const callbackError=/(?:[?#&])error(?:_code)?=/.test((location.search||'')+(location.hash||''))
  let recovering=false,ready=false
  authClient.auth.onAuthStateChange((event,next)=>{
   if(event==='PASSWORD_RECOVERY'){
    recovering=true
    identity=next?.user.id
    resetPassword()
   }else if(ready&&!exchangingGoogle&&event!=='INITIAL_SESSION'&&next?.user.id!==identity)location.replace('/')
  })
  const {data:{session},error}=await authClient.auth.getSession()
  if(error)throw error
  history.replaceState(null,'','/')
  identity=session?.user.id
  ready=true
  if(recovering)return
  if(callbackError&&!identity)notify('Sign-in canceled or link expired. Try again.')

  const invite=store.getItem(inviteKey)
  if(!identity)clearAlerts()
  if(!identity)return landing(invite?'You’re invited':'Get things done together.',invite?'Sign in to join your circle.':'Share responsibilities and stay connected with family, friends, roommates and teams.',
   btn('Log in with email','emailAuth()','primary')+btn('Register with email','emailAuth(true)')+
   googleButton()+btn('Try a sample family','showSample()','soft'),!invite)
  const result=await api('read')
  if(recovering)return
  if(result.state){
   openCircle(result)
   if(invite)joinExistingCircle()
  }else{
   membership={plus:false,checkout:false}
   if(!invite){
    try{membership=await api('membership')}catch{membership.unavailable=true}
   }
   if(recovering)return
   landing(invite?'You have an invitation':'Get started',invite?'Review your invitation to join your circle.':membership.plus?'FamilyBridge Plus · Create up to three circles or join with an invitation.':membership.eligible?'Join for free or start a 14-day Plus trial to create one circle. No card required.':'Join a circle for free with an invitation. Only Plus organizers can create a circle.',
    restorePlay()+(membership.linked&&!invite?btn('Manage billing','manageBilling()','soft'):'')+(membership.eligible&&!invite?btn('Start 14-day free trial','setup(null,true)','primary'):'')+(invite?'':membership.plus?btn('Create a circle','setup()','primary'):btn('Explore Plus','showPlus()','soft'))+
    btn(invite?'Review invitation':'Join an existing circle','joinExistingCircle()',invite?'primary':'soft')+
    btn('Sign out','logout()','soft')+(invite?btn('Dismiss invitation',"store.removeItem(inviteKey);location.reload()",'soft'):''))
  }
  if(androidPlay)FamilyPlay.resumeOrders()
  startPolling()
 }catch(e){landing('Unable to connect',esc(e.message),btn('Retry','location.reload()')+btn('Sign out','logout()','soft'))}
}
function currentMembers(){
 return s.people.map((label,i)=>[i,label]).filter(([i])=>!s.retired?.includes(i))
}
function manageAccess(slot=null){
 const removing=slot!==null
 modal(removing?'Remove '+s.people[slot]+'?':'Cancel outstanding invitations?',
  '<p>'+(removing?'This person will lose access to this circle. Open tasks assigned to them will need a volunteer. Past updates and completed work stay in the history. All unused invitations will expire.':'Anyone who hasn’t joined will need a new invitation. Current members keep access.')+'</p>',
  removing?'Remove member':'Cancel invitations',async()=>{
    const a=await api(removing?'remove':'revoke',{slot,version:s.version})
    openCircle(a)
    go(4)
    notify(removing?'Member removed. Open assignments released.':'Unused invitations canceled.')
  })
}
function requestReset(){
 modal('Reset your password','<p>We’ll send instructions for your EveryDay account. Open the link in this browser.</p>'+field('Email address','email','','email','required maxlength="254" autocomplete="email"'),'Send reset link',async({email})=>{
  const {error}=await authClient.auth.resetPasswordForEmail(email,{redirectTo:siteOrigin()+'/'})
  if(error)throw error
  dlg.close()
  landing('Check your email','If your account supports email recovery, open the reset link here in this browser.',btn('Back to log in','emailAuth()'))
 })
}
function resetPassword(){
 landing('Choose a new password','This password is shared across your EveryDay apps.',btn('Set password','resetPassword()')+btn('Sign out','logout()','soft'))
 modal('New EveryDay password',field('New password','password','','password','required minlength="8" autocomplete="new-password"')+field('Repeat password','confirm','','password','required minlength="8" autocomplete="new-password"'),'Save password',async d=>{
  if(d.password!==d.confirm)throw Error('The passwords do not match.')
  const {error}=await authClient.auth.updateUser({password:d.password})
  if(error)throw error
  dlg.close()
  location.replace('/')
 })
}
let searchTerm='',due='all'
function matchTasks(rows){
 const q=searchTerm.trim().toLowerCase()
 return rows.filter(t=>(due==='all'||(due==='late'?t.date<day()&&!t.done:due==='today'?t.date===day():t.date>=day()&&t.date<=day(6)))&&
  [t.title,t.notes,t.completion?.note,t.completion?s.people[t.completion.by]:'',t.owner<0?'unassigned':s.people[t.owner],cats[t.cat]].some(value=>String(value||'').toLowerCase().includes(q)))
}
function taskResults(rows){
 const result=matchTasks(rows)
 if(filter===3)result.sort((a,b)=>(b.completion?.at||b.date).localeCompare(a.completion?.at||a.date))
 return (filter===3?'<h2>Completed tasks</h2>':'')+'<small aria-live="polite">'+result.length+' '+(result.length===1?'task':'tasks')+'</small>'+list(result,'No tasks match these filters.')
}
function searchTasks(value){
 searchTerm=value
 const rows=project(s.tasks,1,selected,day()).sort(sortTasks).filter(inTab)
 $('#results').innerHTML=taskResults(rows)
}
const sortTasks=(a,b)=>(a.date+(a.time||'24')).localeCompare(b.date+(b.time||'24'))
const inTab=t=>[!t.done,!t.done&&t.owner===me,!t.done&&t.owner<0,t.done][filter]
function filters(rows){
 return '<div class="tools"><input type="search" placeholder="Search tasks, notes or people" aria-label="Search tasks" value="'+esc(searchTerm)+'" oninput="searchTasks(this.value)"><select aria-label="Due date" onchange="due=this.value;searchTasks(searchTerm)">'+
 [['all','All dates'],['late','Overdue'],['today','Today'],['week','Next 7 days']].map(([id,label])=>'<option value="'+id+'" '+(id===due?'selected':'')+'>'+label+'</option>').join('')+'</select></div><div id="results">'+taskResults(rows)+'</div>'
}
function dueNow(range){
 go(1)
 due=range
 render()
}
function overview(tasks){
 const today=tasks.filter(t=>t.date===day())
 const late=tasks.filter(t=>!t.done&&t.date<day()).length
 const done=today.filter(t=>t.done).length
 return '<section class="overview" aria-label="Today’s progress"><div><b>'+done+' of '+today.length+' done today</b><progress aria-label="Today’s completed tasks" value="'+done+'" max="'+(today.length||1)+'"></progress></div>'+
 btn('Completed tasks','go(1,3)','soft')+btn('Today','dueNow(\'today\')','soft')+(late?btn(late+' overdue','dueNow(\'late\')','danger'):'')+btn('Needs help · '+tasks.filter(t=>t.owner<0&&!t.done).length,'go(1,2)','soft')+'</section>'
}
function syncStatus(message=''){
 const status=$('#syncStatus')
 if(status){status.hidden=!message;status.textContent=message}
}
function sampleAgenda(){
 return [0,1].map(index=>({...validSample(index),slot:me}))
}
function validSample(index=sampleSlot){
 try{
  const data=JSON.parse(store[index?'fbSecondSample':'fbSample']||'null')
  if(data?.people?.length&&Array.isArray(data.tasks)&&Array.isArray(data.posts))return data
 }catch{}
 if(index)return {care:'Dad',people:['Sarah','Daniel','Emily','James'],tasks:[{title:'Pick up library books',date:day(),time:'13:00',owner:0,cat:4,notes:'',done:false},{title:'Call the plumber',date:day(1),time:'09:00',owner:1,cat:3,notes:'',done:false}],posts:[]}
 return sample()
}

init().then(finishGoogle)
