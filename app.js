'use strict';
const $ = id => document.getElementById(id);
const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>',
  history:'<path d="M3 12a9 9 0 1 1 2 6M3 6v6h6m3-5v5l4 2"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  print:'<path d="M6 8V3h12v5M6 16H3V8h18v8h-3M6 13h12v8H6z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  alert:'<path d="M12 3 2 21h20L12 3zm0 6v5m0 3h.01"/>',
  flag:'<path d="M5 21V4c5-4 9 4 15 0v11c-6 4-10-4-15 0"/>',
  check:'<path d="m4 12 5 5L20 6"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
const area = {'':'غير محددة',er:'ER',iv:'IV',inpatient:'Inpatient',outpatient:'Outpatient',clinical:'Clinical Services',material:'Material Management',or:'OR',automation:'Automation',manufacturing:'Manufacturing & Repacking',other:'أخرى'};
const status = {open:'مفتوح',progress:'قيد المعالجة',follow:'يحتاج متابعة',postponed:'مؤجل',closed:'مغلق'};
const kind = {issue:'مشكلة',action:'إجراء',decision:'قرار يحتاج انتباهًا'};
const sourceType = {'':'غير محدد',shift:'تقرير شفت',minutes:'محضر اجتماع',actions:'قائمة إجراءات',manual:'إدخال يدوي'};
const pages = {
  dashboard:['لوحة المتابعة','هَدْل الرعاية الصيدلية','راجعي البنود المفتوحة وجهّزي ملخص الاجتماع الأسبوعي.','grid'],
  items:['سجل البنود','سجل البنود','راجعي المشكلات والإجراءات والقرارات وحدّثي حالتها.','list'],
  agenda:['أجندة الاجتماع','أجندة الاجتماع المقترحة','تُرتّب البنود حسب المواعيد والحاجة إلى قرار أو متابعة.','calendar'],
  transcribe:['تفريغ الاجتماع','تفريغ الاجتماع','استخرجي مسودات التحديثات ومحاور الأجندة من نص الاجتماع.','list'],
  history:['المصادر والتحديثات','المصادر والتحديثات','راجعي مرجع كل بند وآخر تعديل والملاحظات المسجلة.','history']
};
const columns = ['title','kind','area','status','owner','due','sourceType','source','sourceDate','details','note'];
const labels = {title:'البند',kind:'النوع',area:'المنطقة',status:'الحالة',owner:'المسؤول',due:'الموعد النهائي',sourceType:'نوع المصدر',source:'مرجع المصدر',sourceDate:'تاريخ المصدر',details:'التفاصيل',note:'الملاحظات'};
let items = [];
let ready = false;
let syncing = false;
let mutationPending = false;
let editorRevision = null;
const authorField=$('authorName');
try { authorField.value=localStorage.getItem('huddle-public-author') || ''; } catch {}
authorField.onchange=()=>{ try { localStorage.setItem('huddle-public-author',authorField.value.trim()); } catch {} };
let page = Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard';
let mode = '';
let editing = null;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function optionMarkup(values, all) {
  return (all ? '<option value="">'+all+'</option>' : '') + Object.entries(values).filter(([key]) => !all || key).map(([key,value]) => '<option value="'+escapeHtml(key)+'">'+escapeHtml(value)+'</option>').join('');
}
const form = $('itemForm');
for (const [key, values] of Object.entries({area,status,kind,sourceType})) form.elements[key].innerHTML = optionMarkup(values);
$('areaFilter').innerHTML = optionMarkup({...area, unspecified:'غير محددة'},'كل المناطق');
$('statusFilter').innerHTML = optionMarkup(status,'كل الحالات');
for (const id of ['areaFilter','statusFilter','ownerFilter','from','to']) $(id).addEventListener('change', () => { mode=''; render(); });
function clearFilters() {
  for (const id of ['areaFilter','statusFilter','ownerFilter','from','to']) $(id).value='';
  mode='';
}
$('clear').onclick = () => { clearFilters(); render(); };
function msg(value) { $('message').textContent = value; }
async function api(path, body) {
  const base='https://huddle-shared-register-gepyy.honedtang16.chatgpt.site';
  const author=authorField.value.trim();
  if (body && !author) throw new Error('name');
  const response = await fetch(base+'/api/'+path, body ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...body,author})
  } : {cache:'no-store'});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'request');
  return data;
}
function errorText(error) {
  if (error.message==='name') return 'اكتبي اسمك في سجل التحديثات قبل الحفظ.';
  if (error.message==='conflict') return 'تغيّر هذا البند أثناء التعديل. انسخي ملاحظتك وافتحي أحدث نسخة قبل الحفظ.';
  if (error.message==='duplicate') return 'يوجد بند مطابق في السجل.';
  if (error.message==='auth') return 'سجّلي الدخول بالحساب المصرح له لعرض السجل المشترك.';
  if (error.message==='invalid') return 'تحققي من بيانات البند ونص التحديث قبل الحفظ.';
  return 'تعذّر الاتصال بالسجل المشترك. حاولي تحديث السجل.';
}
function syncButtons() {
  for (const id of ['add','import']) $(id).disabled=!ready || mutationPending;
}
async function refresh() {
  if (syncing || mutationPending) return;
  syncing=true;
  $('refresh').disabled=true;
  $('syncState').textContent='جارٍ تحديث السجل المشترك…';
  try {
    const data=await api('items');
    items=data.items;
    ready=true;
    $('syncState').textContent='السجل المشترك · الإضافة متاحة بدون تسجيل دخول';
    render();
  } catch (error) {
    ready=false;
    $('syncState').textContent=errorText(error);
  } finally {
    $('refresh').disabled=false;
    syncing=false;
    syncButtons();
  }
}
$('refresh').onclick=refresh;
window.addEventListener('focus',refresh);
async function importShared(records) {
  if (!ready || mutationPending || syncing) throw new Error('request');
  let added=0;
  mutationPending=true;
  syncButtons();
  try {
    for(let index=0;index<records.length;index+=40) {
      const result=await api('import',{records:records.slice(index,index+40)});
      added+=result.added;
    }
    return added;
  } finally {
    mutationPending=false;
    await refresh();
  }
}
const dayLength = 86400000;
function today() {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();
  const part = key => parts.find(item=>item.type===key).value;
  return part('year')+'-'+part('month')+'-'+part('day');
}
function monday() {
  const day = new Date(today()+'T00:00:00Z');
  day.setUTCDate(day.getUTCDate()+((8-day.getUTCDay())%7));
  return day.toISOString().slice(0,10);
}
const calendarFormat = new Intl.DateTimeFormat('ar-SA',{calendar:'gregory',dateStyle:'medium',timeZone:'Asia/Riyadh'});
const timeFormat = new Intl.DateTimeFormat('ar-SA',{calendar:'gregory',dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Riyadh'});
const fmtDate = value => value ? calendarFormat.format(new Date(value+'T00:00:00Z')) : '—';
const fmtTime = value => value && Number.isFinite(Date.parse(value)) ? timeFormat.format(new Date(value)) : '—';
function missing(item) {
  const fields = ['area','owner','due','sourceType','source','sourceDate'];
  if (item.kind==='decision') fields.push('details');
  return fields.filter(field=>!item[field]).map(field=>labels[field]);
}
function baseItems() {
  const selectedArea = $('areaFilter').value;
  const selectedOwner = $('ownerFilter').value;
  const from = $('from').value;
  const to = $('to').value;
  return items.filter(item =>
    (!selectedArea || (item.area || 'unspecified')===selectedArea) &&
    (!$('statusFilter').value || item.status===$('statusFilter').value) &&
    (!selectedOwner || (selectedOwner==='@missing' ? !item.owner : item.owner===selectedOwner.slice(1))) &&
    (!from || item.sourceDate>=from) && (!to || (item.sourceDate && item.sourceDate<=to))
  );
}
function groups(records) {
  const active = records.filter(item=>item.status!=='closed');
  const deadline = new Date(new Date(monday()).getTime()+7*dayLength).toISOString().slice(0,10);
  return {
    open: active.filter(item=>item.kind==='issue'),
    pending: active.filter(item=>item.kind==='action'),
    decisions: active.filter(item=>item.kind==='decision'),
    deadlines: active.filter(item=>item.due && item.due<=deadline).sort((a,b)=>a.due.localeCompare(b.due)),
    gaps: active.filter(item=>missing(item).length),
    stale: active.filter(item=>Date.parse(item.updated)<Date.parse(today()+'T00:00:00+03:00')-7*dayLength),
    follow: active.filter(item=>item.status==='follow')
  };
}
function selectedItems() {
  const records = baseItems();
  if (mode) return groups(records)[mode];
  return records.slice().sort((a,b)=>b.updated.localeCompare(a.updated));
}
function navigate(next, filterMode='') {
  page=next;
  mode=filterMode;
  window.history.replaceState(null,'','#'+next);
  render();
}
function empty(title, description='', name='list') {
  return '<div class="empty"><span class="iconbox">'+icon(name)+'</span><b>'+title+'</b>'+description+'</div>';
}
function section(title, body, action='') {
  return '<section class="panel"><div class="section-head"><h2>'+title+'</h2>'+action+'</div>'+body+'</section>';
}
const groupLabels={open:'مشكلات غير محلولة',pending:'إجراءات معلقة',decisions:'قرارات تحتاج انتباهًا',deadlines:'المواعيد النهائية',gaps:'بيانات غير مكتملة',stale:'بنود دون تحديث حديث',follow:'بنود تحتاج متابعة'};
function linkItem(item) {
  return '<button class="link" data-edit="'+escapeHtml(item.id)+'">'+escapeHtml(item.title)+'</button>';
}
function latestMarkup(item) {
  const update=item.log.at(-1);
  if (!update) return '';
  const text=update.note || (update.changes || []).map(change=>labels[change.key]+': '+changeValue(change.key,change.after)).join(' · ');
  return '<small class="audit-latest">'+escapeHtml(eventName(update)+' · '+fmtTime(update.time))+'</small>'+
    (text?'<small class="notes">'+escapeHtml(text.length>280?text.slice(0,277)+'…':text)+'</small>':'');
}
function shortList(records, describe, message, limit=Infinity, showLatest=false) {
  if (!records.length) return empty(message);
  return '<ul class="rows">'+records.slice(0,limit).map(item=>'<li>'+linkItem(item)+'<small>'+escapeHtml(describe(item))+'</small>'+(showLatest?latestMarkup(item):'')+'</li>').join('')+'</ul>';
}
function metric(key,count,name,color) {
  return '<button class="panel metric" data-group="'+key+'"><span class="metric-top">'+groupLabels[key]+'<span class="iconbox '+color+'">'+icon(name)+'</span></span><strong>'+count+'</strong></button>';
}
function table(records) {
  if (!records.length) return empty('لا توجد بنود لعرضها','أضيفي بندًا، استوردي CSV، أو امسحي الفلاتر.');
  return '<div class="scroll"><table><thead><tr><th>البند</th><th>المنطقة</th><th>الحالة</th><th>المسؤول</th><th>الموعد النهائي</th><th>إجراء سريع</th></tr></thead><tbody>'+records.map(item=>
    '<tr><td>'+linkItem(item)+'<span class="sub">'+kind[item.kind]+'</span></td><td>'+escapeHtml(area[item.area])+'</td><td><span class="tag '+item.status+'">'+status[item.status]+'</span></td><td>'+escapeHtml(item.owner || 'غير معيّن')+'</td><td>'+escapeHtml(fmtDate(item.due))+'</td><td><div class="row-actions"><button class="button" data-update="'+item.id+'" data-state="follow" '+(item.status==='follow'?'disabled':'')+'>متابعة</button><button class="button" data-update="'+item.id+'" data-state="closed" '+(item.status==='closed'?'disabled':'')+'>إغلاق</button></div></td></tr>'
  ).join('')+'</tbody></table></div>';
}
const deadlineText = item => fmtDate(item.due)+(item.due<today()?' · متأخر':'')+' · '+(item.owner || 'مسؤول غير معيّن');
function dashboard(records) {
  const g = groups(records);
  const more=(key)=>'<button class="button" data-group="'+key+'">عرض الكل</button>';
  return '<div class="metrics">'+metric('open',g.open.length,'alert','rose')+metric('pending',g.pending.length,'list','blue')+metric('decisions',g.decisions.length,'flag','amber')+metric('gaps',g.gaps.length,'alert','amber')+'</div><div class="split">'+
    section('المواعيد النهائية',shortList(g.deadlines,deadlineText,'لا توجد مواعيد متأخرة أو قريبة',5),more('deadlines'))+
    section('البيانات الناقصة',shortList(g.gaps,item=>'ناقص: '+missing(item).join('، '),'لا توجد بنود مفتوحة ببيانات ناقصة',5),more('gaps'))+'</div>'+
    section('أحدث البنود',table(records.slice(0,5)),'<button class="button" data-page="items">سجل البنود</button>');
}
function agendaGroups(records) {
  const g=groups(records);
  const used=new Set();
  return [
    ['المواعيد المتأخرة والقريبة',g.deadlines,deadlineText],
    [groupLabels.decisions,g.decisions,item=>item.details || 'التفاصيل غير مدخلة'],
    [groupLabels.follow,g.follow,item=>item.owner || 'مسؤول غير معيّن'],
    [groupLabels.open,g.open,item=>item.owner || 'مسؤول غير معيّن'],
    [groupLabels.pending,g.pending,item=>item.owner || 'مسؤول غير معيّن']
  ].map(([label, entries, describe]) => [label,entries.filter(item=>{
    if (used.has(item.id)) return false;
    used.add(item.id);
    return true;
  }),describe]);
}
function agenda(records) {
  const g=groups(records);
  const topics=agendaGroups(records).filter(([,entries])=>entries.length);
  return '<div class="stack"><div class="notice">تشمل المواعيد المتأخرة والمواعيد حتى أسبوع بعد هَدْل الاثنين. يظهر كل بند مرة واحدة ضمن محاور النقاش.</div>'+
    (topics.length?topics.map(([title,entries,describe])=>section(title,shortList(entries,describe,'',Infinity,true))).join(''):section('محاور النقاش',empty('لا توجد بنود مقترحة للاجتماع','تظهر المقترحات من البنود المفتوحة ضمن الفلاتر الحالية.','calendar')))+
    section(groupLabels.gaps,shortList(g.gaps,item=>'ناقص: '+missing(item).join('، '),'لا توجد بيانات ناقصة في البنود المفتوحة'))+
    section('التحديثات المتأخرة',shortList(g.stale,item=>'آخر تحديث: '+fmtTime(item.updated),'لا توجد بنود مفتوحة مضى على تحديثها أكثر من ٧ أيام'))+'</div>';
}
function eventName(update) {
  if (update.category==='huddle') return 'Huddle Update';
  if (update.category==='legacy') return 'تحديث سابق من هذا المتصفح';
  if (update.category==='import') return 'استيراد CSV · '+update.actorName;
  return update.actorName || 'تحديث سابق';
}
const fieldLabels={kind,area,status,sourceType};
function changeValue(key,value) {
  return fieldLabels[key]?.[value] || value || '—';
}
function logMarkup(item) {
  return '<ul class="rows">'+item.log.slice().reverse().map(update=>{
    const changes=(update.changes || []).map(({key,before,after})=>escapeHtml(labels[key]+': '+changeValue(key,before)+' ⇢ '+changeValue(key,after)));
    return '<li><b>'+escapeHtml(eventName(update))+'</b><small>'+escapeHtml(fmtTime(update.time))+'</small>'+
      (update.note?'<p class="notes">'+escapeHtml(update.note)+'</p>':'')+
      (update.change?'<small>'+escapeHtml(update.change)+'</small>':'')+
      (changes.length?'<small class="notes">'+changes.join('<br>')+'</small>':'')+
      '<small>'+escapeHtml([sourceType[update.sourceType],update.source,update.sourceDate?fmtDate(update.sourceDate):''].filter(Boolean).join(' · '))+'</small></li>';
  }).join('')+'</ul>';
}
function historyView(records) {
  return section('سجل المصادر والتحديثات',records.length?'<ul class="rows">'+records.map(item=>
    '<li>'+linkItem(item)+'<small>'+escapeHtml([sourceType[item.sourceType],item.source || 'مرجع غير مدخل',fmtDate(item.sourceDate)].join(' · '))+'</small><small>آخر تحديث: '+escapeHtml(fmtTime(item.updated))+'</small><details><summary>عرض التغييرات والملاحظات ('+item.log.length+')</summary>'+logMarkup(item)+'</details></li>'
  ).join('')+'</ul>':empty('سجل المصادر فارغ','يظهر المصدر وآخر تحديث بعد حفظ أول بند.','history'));
}
function render() {
  const currentOwner=$('ownerFilter').value;
  $('ownerFilter').innerHTML=optionMarkup(Object.fromEntries([['@missing','غير معيّن'],...Array.from(new Set(items.map(item=>item.owner).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ar')).map(name=>[':'+name,name])]),'كل المسؤولين');
  if (Array.from($('ownerFilter').options).some(option=>option.value===currentOwner)) $('ownerFilter').value=currentOwner;
  $('nav').innerHTML=Object.entries(pages).map(([key,[title,,,name]])=>'<button class="nav-item" data-page="'+key+'" '+(key===page?'aria-current="page"':'')+'>'+icon(name)+title+'</button>').join('');
  const [crumb,heading,subtitle]=pages[page];
  $('breadcrumb').textContent=crumb;
  $('heading').textContent=heading;
  $('subtitle').textContent=subtitle;
  $('meeting').textContent='هَدْل الاثنين · '+fmtDate(monday())+' · ٢:٠٠ م';
  const records=selectedItems();
  const invalidRange=$('from').value && $('to').value && $('from').value>$('to').value;
  const content = page==='dashboard'?dashboard(records):page==='agenda'?agenda(records):page==='history'?historyView(records):section(mode?groupLabels[mode]:'جميع البنود',table(records),mode?'<button class="button" data-page="items">عرض جميع البنود</button>':'');
  $('filters').hidden=page==='transcribe';
  if (page==='transcribe' && $('view').querySelector('#meetingTranscript')) return;
  if (page==='transcribe') {
    $('view').innerHTML='';
    window.dispatchEvent(new Event('huddle-transcribe'));
    return;
  }
  $('view').innerHTML=(invalidRange?'<p class="notice" role="alert">اختاري تاريخ نهاية يساوي تاريخ البداية أو يليه.</p>':'')+content;

}
function openEditor(item) {
  if (!authorField.value.trim()) {
    msg('اكتبي اسمك في سجل التحديثات قبل الحفظ.');
    authorField.focus();
    return false;
  }
  if (!ready || mutationPending || syncing) { msg('انتظري تحميل السجل المشترك.'); return false; }
  editing=item?.id || null;
  editorRevision=item?.revision ?? null;
  form.reset();
  $('editorError').textContent='';
  for (const key of columns) if (key!=='note' && item) form.elements[key].value=item[key] || '';
  $('formTitle').textContent=item?'تعديل البند':'إضافة بند';
  $('editorHistory').innerHTML=item?'<details open><summary>سجل تحديثات البند ('+item.log.length+')</summary>'+logMarkup(item)+'</details>':'';
  $('editor').showModal();
  return true;
}
async function saveItem(payload) {
  if (!ready || mutationPending || syncing) throw new Error('request');
  mutationPending=true;
  syncButtons();
  try {
    const {item}=await api('items',payload);
    items=[...items.filter(row=>row.id!==item.id),item];
    render();
  } finally {
    mutationPending=false;
    syncButtons();
  }
}
form.onsubmit=async event=>{
  event.preventDefault();
  $('editorError').textContent='';
  const data=Object.fromEntries(columns.map(key=>[key,form.elements[key].value.trim()]));
  if (!data.title) { form.elements.title.focus(); return; }
  const category=form.elements.updateType.value;
  if (category==='huddle' && !data.note) {
    $('editorError').textContent='اكتبي نص تحديث الهَدْل.';
    form.elements.note.focus();
    return;
  }
  const submit=event.submitter;
  if(submit) submit.disabled=true;
  try {
    await saveItem({id:editing,revision:editorRevision,data,note:data.note,category});
    $('editor').close();
    msg('تم حفظ البند.');
  } catch(error) {
    $('editorError').textContent=errorText(error);
    if (error.message==='conflict') await refresh();
  } finally {
    if(submit) submit.disabled=false;
  }
};
async function quickUpdate(id,newStatus) {
  const previous=items.find(item=>item.id===id);
  if (!previous || previous.status===newStatus) return;
  try {
    await saveItem({id,revision:previous.revision,data:{...previous,status:newStatus}});
    msg('تم تحديث حالة البند.');
  } catch(error) {
    if (error.message==='conflict') await refresh();
    msg(errorText(error));
  }
}
document.addEventListener('click', event=>{
  const button=event.target.closest('button');
  if (!button) return;
  if (button.dataset.page) navigate(button.dataset.page);
  if (button.dataset.group) navigate('items',button.dataset.group);
  if (button.dataset.edit) openEditor(items.find(item=>item.id===button.dataset.edit));
  if (button.dataset.update) quickUpdate(button.dataset.update,button.dataset.state);
  if (button.hasAttribute('data-close')) button.closest('dialog').close();
});
$('add').onclick=()=>openEditor();
$('import').onclick=()=>{
  if (!ready || syncing) return;
  if (!authorField.value.trim()) {
    msg('اكتبي اسمك في سجل التحديثات قبل الحفظ.');
    authorField.focus();
    return;
  }
  $('importForm').reset();
  $('importError').textContent='';
  $('importer').showModal();
};
function csvCell(value) {
  let text=String(value ?? '');
  if (/^[\t\r\n]|^\s*[=+@-]/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
function download(filename,rows) {
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download=filename;
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$('template').onclick=()=>download('huddle-import-template.csv',[columns]);
function notes(item) { return item.log.filter(log=>log.note).map(log=>fmtTime(log.time)+' · '+eventName(log)+' — '+log.note).join('\n'); }
$('export').onclick=()=>{
  const records=selectedItems();
  const topics=new Map(agendaGroups(records).flatMap(([label,entries])=>entries.map(item=>[item.id,label])));
  download('huddle-'+monday()+'.csv',[
    [...columns.map(key=>labels[key]),'آخر تحديث (الرياض)','البيانات الناقصة','محور الأجندة'],
    ...records.map(item=>[item.title,kind[item.kind],area[item.area],status[item.status],item.owner,item.due,sourceType[item.sourceType],item.source,item.sourceDate,item.details,notes(item),fmtTime(item.updated),missing(item).join('، '),topics.get(item.id) || ''])
  ]);
};
$('print').onclick=()=>{
  document.querySelector('.report-only')?.remove();
  const records=selectedItems();
  const g=groups(records);
  const report=document.createElement('article');
  report.className='report-only';
  const topicList=agendaGroups(records).filter(([,entries])=>entries.length);
  report.innerHTML='<h1>ملخص هَدْل الرعاية الصيدلية</h1><p>'+escapeHtml($('meeting').textContent)+'</p><h2>أجندة الاجتماع</h2>'+
    (topicList.length?topicList.map(([label,entries,describe])=>'<h3>'+label+'</h3><ul>'+entries.map(item=>'<li>'+escapeHtml(item.title+' · '+describe(item))+'</li>').join('')+'</ul>').join(''):'<p>لا توجد بنود مقترحة.</p>')+
    '<h2>البيانات الناقصة والتحديثات المتأخرة</h2>'+
    (g.gaps.length+g.stale.length?'<ul>'+g.gaps.map(item=>'<li>'+escapeHtml(item.title+' · '+missing(item).join('، '))+'</li>').join('')+g.stale.map(item=>'<li>'+escapeHtml(item.title+' · آخر تحديث '+fmtTime(item.updated))+'</li>').join('')+'</ul>':'<p>لا توجد تنبيهات ضمن البنود المعروضة.</p>')+
    '<h2>البنود ومصادرها</h2>'+
    (records.length?'<table><thead><tr><th>البند والتفاصيل</th><th>الحالة والمنطقة</th><th>المسؤول والموعد</th><th>المصدر وآخر تحديث</th></tr></thead><tbody>'+records.map(item=>'<tr>'+[
      [item.title,kind[item.kind],item.details,notes(item)],
      [status[item.status],area[item.area]],
      [item.owner || 'غير معيّن',fmtDate(item.due)],
      [sourceType[item.sourceType],item.source,fmtDate(item.sourceDate),'آخر تحديث '+fmtTime(item.updated)]
    ].map(values=>'<td class="notes">'+values.filter(Boolean).map(escapeHtml).join('<br>')+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<p>لا توجد بنود ضمن الفلاتر الحالية.</p>');
  document.querySelector('.content').append(report);
  window.print();
};
function parseCsv(raw) {
  const input=raw.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n');
  const first=input.split('\n',1)[0];
  const separator=first.includes(';')&&!first.includes(',')?';':',';
  const rows=[];
  let row=[], value='', state='start';
  for (let i=0;i<=input.length;i++) {
    const char=i===input.length?'\n':input[i];
    if (state==='quoted') {
      if (i===input.length) throw new Error('يوجد حقل باقتباس غير مكتمل.');
      if (char==='"' && input[i+1]==='"') { value+='"'; i++; }
      else if (char==='"') state='end';
      else value+=char;
      continue;
    }
    if (char===separator || char==='\n') {
      row.push(value.trim());
      if (char==='\n') { if(row.some(Boolean)) rows.push(row); row=[]; }
      value='';
      state='start';
      continue;
    }
    if (char==='"' && state==='start') { state='quoted'; continue; }
    if (char==='"' || state==='end') throw new Error('تحققي من الفواصل وعلامات الاقتباس في CSV.');
    value+=char;
    state='plain';
  }
  return rows;
}
function readImport(raw) {
  const [header,...rows]=parseCsv(raw);
  if (!header || !rows.length) throw new Error('أضيفي صف بيانات واحدًا على الأقل بعد عناوين الأعمدة.');
  const reverse=Object.fromEntries(Object.entries(labels).map(([key,label])=>[label,key]));
  const fields=header.map(name=>columns.includes(name)?name:reverse[name]);
  const known=fields.filter(Boolean);
  if (!fields.includes('title') || !fields.includes('kind') || new Set(known).size!==known.length) throw new Error('استخدمي نموذج CSV. يلزم عمودا title وkind دون تكرار الأعمدة.');
  const maps={kind,area,status,sourceType};
  return rows.map((row,index)=>{
    const rowError=message=>new Error('صف البيانات '+(index+1)+' · '+message);
    if (row.length!==header.length) throw rowError('عدد الحقول لا يطابق الأعمدة.');
    const data=Object.fromEntries(columns.map(key=>[key,row[fields.indexOf(key)] || '']));
    if (!data.title || !data.kind) throw rowError('العنوان ونوع البند مطلوبان.');
    for (const [field,map] of Object.entries(maps)) {
      if (!data[field]) continue;
      const code=Object.entries(map).find(([key,label])=>key===data[field].toLowerCase() || label.toLowerCase()===data[field].toLowerCase());
      if (!code) throw rowError('قيمة غير معروفة في '+labels[field]+'.');
      data[field]=code[0];
    }
    for (const key of ['sourceDate','due']) {
      if (!data[key]) continue;
      const date=new Date(data[key]+'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data[key]) || !Number.isFinite(+date) || date.toISOString().slice(0,10)!==data[key]) throw rowError('اكتبي '+labels[key]+' بصيغة YYYY-MM-DD.');
    }
    data.status ||= 'open';
    return data;
  });
}
$('importForm').onsubmit=async event=>{
  event.preventDefault();
  const submit=event.submitter;
  if (submit?.disabled) return;
  if (submit) submit.disabled=true;
  $('importError').textContent='';
  try {
    const file=$('csvFile').files[0];
    const input=file?await file.text():$('csvText').value;
    const incoming=readImport(input);
    const added=await importShared(incoming);
    $('importer').close();
    if (added) { clearFilters(); navigate('items'); }
    msg('تم استيراد '+added+' بند. تم تجاوز '+(incoming.length-added)+' بند مكرر.');
  } catch(error) { $('importError').textContent=error.message; }
  finally { if (submit) submit.disabled=false; }
};
render();
syncButtons();
refresh();

const language = $('language');
language.value = document.documentElement.lang;
language.onchange = () => {
  localStorage.setItem('huddle-language',language.value);
  window.dispatchEvent(new Event('huddle-language-change'));
  location.href = (language.value==='en'?'en.html':'index.html')+location.hash;
};
if (document.documentElement.lang==='ar' && !location.pathname.endsWith('/index.html') && localStorage.getItem('huddle-language')==='en') {
  location.replace('en.html'+location.hash);
}
