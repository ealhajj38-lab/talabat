'use strict';
const $=id=>document.getElementById(id);
const cfg=window.APP_CONFIG;
const db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_KEY);
let person={name:'',id:null},orders=[],movements=[],toastTimer;
const money=n=>Number(n||0).toLocaleString('ar-SA',{minimumFractionDigits:2,maximumFractionDigits:2})+' ر.س';
function toast(msg){$('toast').textContent=msg;$('toast').classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.add('hidden'),3500)}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function localPerson(){try{return JSON.parse(localStorage.getItem('talabat_person')||'null')}catch{return null}}
async function enter(){
 const name=$('userName').value.trim();if(name.length<2)return toast('اكتب اسمًا من حرفين على الأقل');
 person={name,id:crypto.randomUUID()};localStorage.setItem('talabat_person',JSON.stringify(person));
 $('loginView').classList.add('hidden');$('appView').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('currentName').textContent=name;
 await refresh();
}
function logout(){localStorage.removeItem('talabat_person');location.reload()}
async function refresh(){await Promise.all([loadOrders(),loadMovements()]);render()}
async function loadOrders(){
 const {data,error}=await db.from('orders').select('*').order('created_at',{ascending:false});
 if(error){toast('تعذر تحميل الطلبات: '+error.message);return}
 orders=data||[];
}
async function loadMovements(){
 const {data,error}=await db.from('shared_movements').select('*').order('created_at',{ascending:false});
 if(error){toast('تعذر تحميل الأرصدة: '+error.message);return}
 movements=data||[];
}
function orderCard(o,mode){
 const claimed=!!o.claimed_by;let actions='';
 if(mode==='available'&&!claimed)actions=`<div class="card-actions"><button class="primary" data-claim="${o.id}">استلام الطلب</button></div>`;
 if(mode==='pending'&&o.claimed_by===person.id&&o.status!=='completed')actions=`<div class="card-actions"><button class="primary" data-complete="${o.id}">تم التنفيذ / إكمال</button></div>`;
 const state=o.status==='completed'?'مكتمل':claimed?`تم استلامه من ${escapeHtml(o.claimed_name||'موظف')}`:'متاح للجميع';
 return `<article class="card"><h3>${escapeHtml(o.customer_name)}</h3><span class="status">${state}</span><p>${escapeHtml(o.details)}</p><p><b>العنوان:</b> ${escapeHtml(o.address)}</p><p><b>المبلغ:</b> ${money(o.amount)}</p>${o.phone?`<p><b>التواصل:</b> ${escapeHtml(o.phone)}</p>`:''}<p class="meta">أضيف بواسطة ${escapeHtml(o.created_by_name||'—')} · ${new Date(o.created_at).toLocaleString('ar-SA')}</p>${o.invoice_url?`<a href="${escapeHtml(o.invoice_url)}" target="_blank" rel="noopener"><img class="invoice" src="${escapeHtml(o.invoice_url)}" alt="صورة الطلب أو الفاتورة"></a>`:''}${actions}</article>`;
}
function render(){
 $('availableList').innerHTML=orders.filter(o=>o.status!=='completed').map(o=>orderCard(o,'available')).join('')||'<p class="muted">لا توجد طلبات حاليًا.</p>';
 $('pendingList').innerHTML=orders.filter(o=>o.claimed_by===person.id&&o.status!=='completed').map(o=>orderCard(o,'pending')).join('')||'<p class="muted">لا توجد طلبات قيد الانتظار لديك.</p>';
 $('completedList').innerHTML=orders.filter(o=>o.status==='completed').map(o=>orderCard(o,'completed')).join('')||'<p class="muted">لا توجد طلبات مكتملة.</p>';
 const ins=movements.filter(m=>m.kind==='in').reduce((a,m)=>a+Number(m.amount),0),outs=movements.filter(m=>m.kind==='out').reduce((a,m)=>a+Number(m.amount),0);
 $('balanceSummary').innerHTML=`<div class="balance-box in">إجمالي المستلم<strong>${money(ins)}</strong></div><div class="balance-box out">إجمالي المصروف<strong>${money(outs)}</strong></div><div class="balance-box">الرصيد الحالي<strong>${money(ins-outs)}</strong></div>`;
 $('movementList').innerHTML=movements.map(m=>`<article class="card"><h3>${m.kind==='in'?'مبلغ مستلم':'مبلغ مصروف'} · ${money(m.amount)}</h3><p>${escapeHtml(m.note)}</p><p class="meta">سجّلها ${escapeHtml(m.created_by_name)} · ${new Date(m.created_at).toLocaleString('ar-SA')}</p></article>`).join('')||'<p class="muted">لا توجد حركات مالية.</p>';
}
async function addOrder(e){
 e.preventDefault();const f=e.currentTarget,fd=new FormData(f),file=fd.get('invoice');let url=null;
 if(file&&file.size){
  if(file.size>5*1024*1024)return toast('حجم الصورة يجب ألا يتجاوز 5 ميجابايت');
  const ext=(file.name.split('.').pop()||'jpg').toLowerCase(),path=`${person.id}/${Date.now()}.${ext}`;
  const up=await db.storage.from(cfg.STORAGE_BUCKET).upload(path,file,{upsert:false,contentType:file.type});
  if(up.error)return toast('فشل رفع الصورة: '+up.error.message);
  const pub=db.storage.from(cfg.STORAGE_BUCKET).getPublicUrl(path);url=pub.data.publicUrl;
 }
 const row={customer_name:fd.get('customer').trim(),phone:fd.get('phone').trim(),details:fd.get('details').trim(),address:fd.get('address').trim(),amount:Number(fd.get('amount')),invoice_url:url,status:'available',claimed_by:null,claimed_name:null,created_by_id:person.id,created_by_name:person.name};
 const {error}=await db.from('orders').insert(row);if(error)return toast('فشل حفظ الطلب: '+error.message);
 f.reset();$('orderDialog').close();toast('تمت إضافة الطلب');await refresh();
}
async function claim(id){
 const o=orders.find(x=>x.id===id);if(!o||o.claimed_by)return toast('استلم موظف آخر هذا الطلب بالفعل');
 const {data,error}=await db.from('orders').update({claimed_by:person.id,claimed_name:person.name,status:'pending'}).eq('id',id).is('claimed_by',null).select().maybeSingle();
 if(error)return toast('تعذر استلام الطلب: '+error.message);if(!data)return toast('سبق أن استلمه شخص آخر، حدّث الصفحة');
 await db.from('order_audit_logs').insert({action:'claim_order',entity_type:'order',entity_id:id,actor_name:person.name,actor_id:person.id,details:'استلام الطلب'});
 toast('تم استلام الطلب');await refresh();
}
async function complete(id){
 const {error}=await db.from('orders').update({status:'completed',completed_by_id:person.id,completed_by_name:person.name,completed_at:new Date().toISOString()}).eq('id',id).eq('claimed_by',person.id);
 if(error)return toast('تعذر إكمال الطلب: '+error.message);
 await db.from('order_audit_logs').insert({action:'complete_order',entity_type:'order',entity_id:id,actor_name:person.name,actor_id:person.id,details:'إكمال الطلب'});
 toast('تم نقل الطلب إلى مكتمل');await refresh();
}
async function addMovement(e){
 e.preventDefault();const fd=new FormData(e.currentTarget),amount=Number(fd.get('amount'));
 if(!amount||amount<=0)return toast('أدخل مبلغًا صحيحًا');
 const {error}=await db.from('shared_movements').insert({kind:fd.get('kind'),amount,note:fd.get('note').trim(),created_by_id:person.id,created_by_name:person.name});
 if(error)return toast('فشل حفظ الحركة: '+error.message);
 e.currentTarget.reset();$('movementDialog').close();toast('تم تسجيل الحركة');await refresh();
}
function showTab(name){
 document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));
 document.querySelectorAll('.tab-panel').forEach(p=>p.classList.add('hidden'));$(name+'Tab').classList.remove('hidden');
}
document.addEventListener('click',e=>{
 const claimBtn=e.target.closest('[data-claim]'),completeBtn=e.target.closest('[data-complete]'),tab=e.target.closest('[data-tab]');
 if(claimBtn)claim(claimBtn.dataset.claim);if(completeBtn)complete(completeBtn.dataset.complete);if(tab)showTab(tab.dataset.tab);
 if(e.target.closest('.closeDialog'))e.target.closest('dialog').close();
});
$('loginBtn').addEventListener('click',enter);$('userName').addEventListener('keydown',e=>{if(e.key==='Enter')enter()});
$('logoutBtn').addEventListener('click',logout);$('refreshBtn').addEventListener('click',refresh);
$('newOrderBtn').addEventListener('click',()=>$('orderDialog').showModal());$('movementBtn').addEventListener('click',()=>$('movementDialog').showModal());
$('orderForm').addEventListener('submit',addOrder);$('movementForm').addEventListener('submit',addMovement);
const saved=localPerson();if(saved&&saved.name){person=saved;$('userName').value=saved.name;$('loginView').classList.add('hidden');$('appView').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('currentName').textContent=person.name;refresh()}
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
