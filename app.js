'use strict';
const $=id=>document.getElementById(id);
const cfg=window.APP_CONFIG;
const db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_KEY);
let person={name:'',id:null},orders=[],toastTimer,pendingFilter='all',installPrompt=null;
const money=n=>Number(n||0).toLocaleString('ar-SA',{maximumFractionDigits:2});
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
async function refresh(){await loadOrders();render()}
async function loadOrders(){
 const {data,error}=await db.from('orders').select('*').order('created_at',{ascending:false});
 if(error){toast('تعذر تحميل الطلبات: '+error.message);return}
 orders=data||[];
}
function orderCard(o,mode){
 const claimed=!!o.claimed_by;let actions='';
 if(mode==='available'&&!claimed)actions=`<div class="card-actions"><button class="primary" data-claim="${o.id}">استلام الطلب</button></div>`;
 if(mode==='pending'&&o.claimed_by===person.id&&o.status!=='completed')actions=`<div class="card-actions">${o.payment_status!=='paid'?`<button class="quiet" data-pay-cash="${o.id}">تسجيل الدفع نقدًا</button><button class="quiet" data-pay-transfer="${o.id}">تسجيل الدفع تحويل</button>`:''}<button class="primary" data-complete="${o.id}">تم التنفيذ / إكمال</button></div>`;
 const state=o.status==='completed'?'مكتمل':claimed?`تم استلامه من ${escapeHtml(o.claimed_name||'موظف')}`:'متاح للجميع';
 return `<article class="card"><h3>${escapeHtml(o.customer_name)}</h3><span class="status">${state}</span><p>${escapeHtml(o.details)}</p><p><b>العنوان:</b> ${escapeHtml(o.address)}</p><p><b>المبلغ:</b> ${money(o.amount)}</p><p><b>الدفع:</b> ${o.payment_status==='paid'?(o.payment_method==='cash'?'مدفوع نقدًا':o.payment_method==='transfer'?'مدفوع تحويل':'مدفوع'):'الدفع عند الاستلام'}</p>${o.phone?`<p><b>التواصل:</b> ${escapeHtml(o.phone)}</p>`:''}<p class="meta">أضيف بواسطة ${escapeHtml(o.created_by_name||'—')} · ${new Date(o.created_at).toLocaleString('ar-SA')}</p>${o.invoice_url?`<a href="${escapeHtml(o.invoice_url)}" target="_blank" rel="noopener"><img class="invoice" src="${escapeHtml(o.invoice_url)}" alt="صورة الطلب أو الفاتورة"></a>`:''}${actions}</article>`;
}
function render(){
 $('availableList').innerHTML=orders.filter(o=>o.status!=='completed').map(o=>orderCard(o,'available')).join('')||'<p class="muted">لا توجد طلبات حاليًا.</p>';
 const pendingOrders=orders.filter(o=>o.status!=='completed'&&!!o.claimed_by&&(pendingFilter==='all'||o.claimed_by===person.id));
 $('pendingList').innerHTML=pendingOrders.map(o=>orderCard(o,'pending')).join('')|| (pendingFilter==='all'?'<p class="muted">لا توجد طلبات قيد الانتظار.</p>':'<p class="muted">لا توجد طلبات استلمتها من قبلك.</p>');
 $('pendingAllBtn').classList.toggle('active-filter',pendingFilter==='all');
 $('pendingMineBtn').classList.toggle('active-filter',pendingFilter==='mine');
 $('completedList').innerHTML=orders.filter(o=>o.status==='completed').map(o=>orderCard(o,'completed')).join('')||'<p class="muted">لا توجد طلبات مكتملة.</p>';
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
 const pay=fd.get('payment');const row={customer_name:fd.get('customer').trim(),phone:fd.get('phone').trim(),details:fd.get('details').trim(),address:fd.get('address').trim(),amount:Number(fd.get('amount')),invoice_url:url,status:'available',claimed_by:null,claimed_name:null,payment_status:pay==='paid'?'paid':'cod',payment_method:pay==='paid'?'paid':null,created_by_id:person.id,created_by_name:person.name};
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
async function markPaid(id,method){const {error}=await db.from('orders').update({payment_status:'paid',payment_method:method}).eq('id',id).eq('claimed_by',person.id);if(error)return toast('تعذر تسجيل الدفع: '+error.message);await db.from('order_audit_logs').insert({action:'mark_paid',entity_type:'order',entity_id:id,actor_name:person.name,actor_id:person.id,details:method==='cash'?'مدفوع نقدًا':'مدفوع تحويل'});toast(method==='cash'?'تم تسجيل الدفع نقدًا':'تم تسجيل الدفع تحويل');await refresh()}
async function complete(id){
 const {error}=await db.from('orders').update({status:'completed',completed_by_id:person.id,completed_by_name:person.name,completed_at:new Date().toISOString()}).eq('id',id).eq('claimed_by',person.id);
 if(error)return toast('تعذر إكمال الطلب: '+error.message);
 await db.from('order_audit_logs').insert({action:'complete_order',entity_type:'order',entity_id:id,actor_name:person.name,actor_id:person.id,details:'إكمال الطلب'});
 toast('تم نقل الطلب إلى مكتمل');await refresh();
}
function showTab(name){
 document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));
 document.querySelectorAll('.tab-panel').forEach(p=>p.classList.add('hidden'));$(name+'Tab').classList.remove('hidden');
}
document.addEventListener('click',e=>{
 const claimBtn=e.target.closest('[data-claim]'),completeBtn=e.target.closest('[data-complete]'),cashBtn=e.target.closest('[data-pay-cash]'),transferBtn=e.target.closest('[data-pay-transfer]'),tab=e.target.closest('[data-tab]');
 if(claimBtn)claim(claimBtn.dataset.claim);if(completeBtn)complete(completeBtn.dataset.complete);if(cashBtn)markPaid(cashBtn.dataset.payCash,'cash');if(transferBtn)markPaid(transferBtn.dataset.payTransfer,'transfer');if(tab)showTab(tab.dataset.tab);
 if(e.target.closest('.closeDialog'))e.target.closest('dialog').close();
 if(e.target.closest('#pendingAllBtn')){pendingFilter='all';render()}
 if(e.target.closest('#pendingMineBtn')){pendingFilter='mine';render()}
});
$('loginBtn').addEventListener('click',enter);$('userName').addEventListener('keydown',e=>{if(e.key==='Enter')enter()});
$('logoutBtn').addEventListener('click',logout);$('refreshBtn').addEventListener('click',refresh);
$('newOrderBtn').addEventListener('click',()=>$('orderDialog').showModal());
$('orderForm').addEventListener('submit',addOrder);
const saved=localPerson();if(saved&&saved.name){person=saved;$('userName').value=saved.name;$('loginView').classList.add('hidden');$('appView').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('currentName').textContent=person.name;refresh()}
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('installBtn').classList.remove('hidden')});
$('installBtn').addEventListener('click',async()=>{if(!installPrompt){toast('من قائمة المتصفح اختر إضافة إلى الشاشة الرئيسية');return}installPrompt.prompt();const result=await installPrompt.userChoice;if(result.outcome==='accepted')toast('بدأ تثبيت التطبيق');installPrompt=null;$('installBtn').classList.add('hidden')});
window.addEventListener('appinstalled',()=>{toast('تم تثبيت التطبيق');$('installBtn').classList.add('hidden');installPrompt=null});
if(window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone){$('installBtn').classList.add('hidden')}
