import {asTime,minuteOf,monthGrid,shiftMonth,overlap,dayLayout,span} from './calendar.mjs';
import {services,expenses,methods,clean,dateToday,flowFor,balance,relevant,totals,csv,calendarVisit} from './finance.mjs';
const $=id=>document.getElementById(id);
const E=(tag,t,c)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(c)e.className=c;return e};
const nf=new Intl.NumberFormat('ru-RU'), money=x=>nf.format(x)+' сум';
const tg=window.Telegram?.WebApp, raw=tg?.initData||'';
const tzDay=dateToday(), thisMonth=tzDay.slice(0,7);
const legacyKey='marie-demo-ledger-v1';
let rows=[],online=false,selectedMonth=thisMonth,calMonth=thisMonth,day=tzDay,view='calendar',editing=null,busy=false,entryFrom='calendar';

const form=$('entryForm'), kind=$('kind'), amount=$('amount'), confirm=$('confirm'), bookingForm=$('bookingForm');
let bookId=null,bookCreate=true,returnFocus=null;
const statusText={planned:'Запланирован',done:'Выполнен',cancelled:'Отменён'};
const paymentKeys=Object.entries({deposit:'Предоплата',paid:'Доплата / полная оплата',refund:'Возврат'});
const monthName=m=>new Intl.DateTimeFormat('ru',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
const shortDate=d=>d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4);
const opt=(target,items)=>target.replaceChildren(...items.map(s=>Object.assign(E('option',s),{value:s})));
const setError=t=>{$('formMessage').textContent=t;$('formMessage').classList.toggle('error',!!t)};
const pushFlash=t=>{$('flash').textContent=t;};
async function api(method='GET',value,after=''){
 const u='/api/records'+(after?'?after='+encodeURIComponent(after):'');
 const opts={method,headers:raw?{'x-telegram-init-data':raw}:{},cache:'no-store'};
 if(value){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(value);}
 const r=await fetch(u,opts);
 const a=await r.json().catch(()=>null);
 if(!r.ok||!a)throw Object.assign(Error(a?.error||'Не удалось загрузить данные. Проверь соединение.'),{code:a?.code,telegramReady:a?.telegramReady,telegramId:a?.telegramId});
 return a;
}
function gate(s,{retry=false,login=false,telegramId=null}={}){
 $('gate').hidden=false;$('gateText').textContent=s;$('retry').hidden=!retry;
 $('openBot').hidden=!login;
 $('accessCode').hidden=!telegramId;$('telegramId').value=telegramId||'';$('copyStatus').textContent='';
 $('mode').textContent=telegramId?'Доступ ожидает':login?'Вход':'Подключение';
}
async function initialize(){
 gate('Подключаюсь к журналу…');
 try{
  let cursor='',list=[];
  do{const page=await api('GET',null,cursor);list.push(...page.items);cursor=page.next;}while(cursor);
  rows=list;enter(true);
 }catch(e){
  if(e.code==='telegram_only'&&!raw){
   if(e.telegramReady){gate('Открой кабинет из меню бота MARIÉ. Записи и финансы доступны только разрешённым аккаунтам.',{login:true});return;}
   enter(false);return;
  }
  if(e.code==='telegram_pending'&&typeof e.telegramId==='string'&&/^\d{1,16}$/.test(e.telegramId)){gate(e.message,{retry:true,telegramId:e.telegramId});return;}
  gate(e.message||'Проверь подключение к интернету.',{retry:true});
 }
}
function enter(connected){
 online=connected;$('gate').hidden=true;$('workspace').hidden=false;$('connection').hidden=connected;
 $('mode').textContent=connected?('Telegram'):'Только просмотр';
 $('month').value=selectedMonth;
 try{$('recovery').hidden=raw||!localStorage.getItem(legacyKey);}catch{}
 render();show('calendar',false);
}
function show(which,scroll=true){
 view=which;
 for(const id of ['dashboard','history','entry','calendar'])$(id).hidden=id!==which;
 document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===which)));
 if(which!=='calendar')closeBooking();
 if(which==='history')renderList();
 if(which==='calendar')renderCalendar();
 if(scroll)window.scrollTo({top:0,behavior:'auto'});
}
const fullDay=d=>new Intl.DateTimeFormat('ru',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const dayTitle=d=>new Intl.DateTimeFormat('ru',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
function renderCalendar(focusDay=false){
 const root=$('calendarGrid');root.replaceChildren();
 const active=new Set(rows.filter(r=>r.kind==='visit'&&r.status!=='cancelled').map(r=>r.date));
 const title=monthName(calMonth).replace(/ г\.$/,'');$('calendarMonth').textContent=title;
 $('prevMonth').disabled=calMonth==='2000-01';$('nextMonth').disabled=calMonth==='2099-12';
 for(const d of monthGrid(calMonth)){
   if(!d){root.append(E('span',undefined,'cal-gap'));continue;}
   const b=E('button',String(Number(d.slice(-2))),'cal-day');b.type='button';b.dataset.date=d;
   b.setAttribute('aria-label',fullDay(d)+(active.has(d)?', есть запись':''));b.setAttribute('aria-pressed',String(day===d));
   if(d===tzDay)b.setAttribute('aria-current','date');
   if(active.has(d))b.classList.add('has-visit');
   b.onclick=()=>{selectDay(d,{mobileJump:true});};
   b.onkeydown=e=>{
    if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();const offset={ArrowRight:1,ArrowLeft:-1,ArrowUp:-7,ArrowDown:7}[e.key];
    const target=new Date(Date.parse(d)+offset*86400000).toISOString().slice(0,10);
    if(target>='2000-01-01'&&target<='2099-12-31')selectDay(target,{keyboard:true});
   };
   root.append(b);
 }
 if(focusDay)root.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 renderDay();
}
function selectDay(date,{keyboard=false,mobileJump=false}={}){
 if(busy)return;
 closeBooking();day=date;calMonth=day.slice(0,7);renderCalendar(keyboard||!mobileJump);
 if(mobileJump&&window.matchMedia('(max-width: 650px)').matches){
   $('agendaTitle').focus({preventScroll:true});$('dayPanel').scrollIntoView({block:'start',behavior:'auto'});
 }else if(mobileJump){$('calendarGrid').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});}
}
function moveCalendar(delta){
 const m=shiftMonth(calMonth,delta);if(m<'2000-01'||m>'2099-12')return;
 selectDay(m===thisMonth?tzDay:m+'-01');
}
function shiftDay(by){
 const date=new Date(Date.parse(day)+by*86400000).toISOString().slice(0,10);
 if(date>='2000-01-01'&&date<='2099-12-31')selectDay(date);
}
const formatInterval=(a,b)=>asTime(a)+' – '+asTime(b);
const setPx=(e,key,time)=>e.style.setProperty(key,time+'px');
const PER_MINUTE=1.28;
function renderDay(scrollTime=null){
 const screen=$('agenda'), extra=$('outsideAgenda');
 $('agendaTitle').textContent=fullDay(day);$('prevDay').disabled=day==='2000-01-01';$('nextDay').disabled=day==='2099-12-31';
 screen.replaceChildren();extra.replaceChildren();
 const visits=rows.filter(r=>r.kind==='visit'&&r.date===day);
 const {timed,slots,first,last,other}=dayLayout(visits);
 const active=visits.filter(r=>r.status!=='cancelled').length;
 $('agendaSummary').textContent=active?'Нажми на визит, чтобы изменить его, или выбери свободное время.':'На этот день нет активных записей. Нажми на время, чтобы добавить визит.';
 const grid=E('div',undefined,'time-grid');
 setPx(grid,'--grid-size',(last-first)*PER_MINUTE);
 setPx(grid,'--slot-size',30*PER_MINUTE);
 const times=E('div',undefined,'time-slots');times.setAttribute('role','group');times.setAttribute('aria-label','Время начала визита');
 for(const slot of slots){
   const at=asTime(slot.start);
   const row=E('div',undefined,'time-row'+(slot.start%60?' half':''));
   const label=E('span',at,'time-label');label.setAttribute('aria-hidden','true');row.append(label);
   if(!slot.taken){
     const button=E('button','＋','time-slot');button.type='button';button.dataset.slot=at;button.setAttribute('aria-label','Записать на '+at);
     button.onclick=()=>openBooking(null,at,button);row.append(button);
   }else row.append(E('span',undefined,'time-slot busy-slot'));
   times.append(row);
 }
 grid.append(times);
 const layer=E('div',undefined,'time-events');layer.setAttribute('role','group');layer.setAttribute('aria-label','Записи на день');
 for(const {visit:r,start,end,lane,lanes} of timed){
   const b=E('button',undefined,'time-event '+r.status+(end-start<30?' short':''));
   b.type='button';b.setAttribute('aria-label',[(r.client||r.category),formatInterval(start,end),r.category,statusText[r.status]].join(', '));
   setPx(b,'--event-top',(start-first)*PER_MINUTE);setPx(b,'--event-size',(end-start)*PER_MINUTE);
   b.style.setProperty('--event-left',lane/lanes*100+'%');b.style.setProperty('--event-width',100/lanes+'%');
   const line=E('span',undefined,'time-event-line');line.append(E('b',r.client||r.category),E('span',formatInterval(start,end),'time-event-hour'));b.append(line);
   if(end-start>=30)b.append(E('small',r.category+(r.status==='done'?' · Выполнен':'')));
   b.onclick=()=>openBooking(r,null,b);layer.append(b);
 }
 grid.append(layer);screen.append(grid);
 const offset=Number.isFinite(scrollTime)?scrollTime:Math.max(first,(timed[0]?.start??9*60)-30);
 screen.scrollTop=Math.max(0,(offset-first)*PER_MINUTE);
 extra.hidden=!other.length;
 if(other.length){
   extra.append(E('h3','Без времени и отменённые'));
   for(const r of other){
     const b=E('button',undefined,'agenda-record');b.type='button';
     b.append(E('span',(r.time??'Без времени')+' · '+(r.client||r.category)),E('span',statusText[r.status],'tag '+r.status));
     b.onclick=()=>openBooking(r,null,b);extra.append(b);
   }
 }
}
function closeBooking(restoreFocus=false){
 bookingForm.hidden=true;$('bookingMessage').textContent='';
 if(restoreFocus) (returnFocus?.isConnected?returnFocus:$('book')).focus({preventScroll:true});
}
function openBooking(existing=null,startAt=null,trigger=$('book')){
 if(busy)return;
 bookId=existing?.id??crypto.randomUUID();bookCreate=!existing;returnFocus=trigger;bookingForm.reset();pushFlash('');
 $('bookingTitle').textContent=existing?'Редактировать визит':'Новая запись';
 $('bookClient').value=existing?.client??'';$('bookService').value=existing?.category??services[0];
 $('bookDate').value=existing?.date??day;$('bookTime').value=existing?.time??startAt??'';
 $('bookDuration').value=existing?.duration??60;$('bookStatus').value=existing?.status??'planned';
 $('bookingPayments').hidden=!existing;$('saveBooking').disabled=!online;$('bookingNotice').hidden=online;
 $('bookingMessage').textContent='';bookingForm.hidden=false;
 bookingForm.scrollIntoView({block:'nearest',behavior:'auto'});$('bookClient').focus({preventScroll:true});
}
bookingForm.onkeydown=e=>{if(e.key==='Escape'&&!busy){e.preventDefault();closeBooking(true);}};
bookingForm.onsubmit=async e=>{
 e.preventDefault();if(busy||!online)return;
 const values={id:bookId,create:bookCreate,client:$('bookClient').value,category:$('bookService').value,date:$('bookDate').value,time:$('bookTime').value,duration:$('bookDuration').valueAsNumber,status:$('bookStatus').value};
 const existing=rows.find(r=>r.id===bookId), candidate=calendarVisit(values,existing);
 const msg=$('bookingMessage');msg.textContent='';
 if(!candidate){msg.textContent='Проверь имя и время: визит не должен переходить на следующий день.';return;}
 const clash=overlap(candidate,rows);
 if(clash){msg.textContent='Это время пересекается с визитом на '+clash.time+'. Выбери другой интервал.';return;}
 busy=true;$('saveBooking').disabled=true;$('cancelBooking').disabled=true;
 try{
    const {item}=await api('PATCH',values);
    rows=rows.filter(r=>r.id!==item.id).concat(item);
    day=item.date;calMonth=day.slice(0,7);render();closeBooking();renderCalendar();
    if(span(item)){const first=dayLayout(rows.filter(r=>r.kind==='visit'&&r.date===day)).first;$('agenda').scrollTop=Math.max(0,(minuteOf(item.time)-first-20)*PER_MINUTE);}
    $('agendaTitle').focus({preventScroll:true});
    pushFlash('Визит сохранён в календаре.');
 }catch(err){msg.textContent=err.message;}finally{busy=false;$('saveBooking').disabled=!online;$('cancelBooking').disabled=false;}
};
function svg(parent,tag,attrs,txt){
 const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
 Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));
 if(txt!==undefined)e.textContent=txt;
 parent?.append(e);return e;
}
function graph(days){
 const box=$('chart');box.replaceChildren();$('chartCaption').textContent='Выбери день, чтобы увидеть суммы.';
 const max=Math.max(1,...days.flatMap(x=>Object.values(x)));
 if(max===1&&!days.some(x=>x.income||x.expense||x.refunds)){
  box.append(E('p','Пока нет денежных операций.', 'empty'));$('chartCaption').textContent='';return;
 }
 const width=600,H=166,left=42,base=132,step=(width-left-5)/days.length;
 const s=svg(box,'svg',{viewBox:'0 0 600 166',role:'group','aria-label':'График денег по дням'});
 for(const t of [0,.5,1]){
  const y=base-108*t;
  svg(s,'line',{x1:left,x2:width-4,y1:y,y2:y,stroke:'#d9dbcc'});
  const label=t===0?'0':new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1}).format(Math.round(max*t));
  svg(s,'text',{x:left-4,y:y+3,'font-size':12,'text-anchor':'end',fill:'#596358'},label);
 }
 days.forEach((d,i)=>{
  const x=left+step*i, realDay=i+1, has=d.income||d.expense||d.refunds;
  const txt=realDay+' число · поступления '+money(d.income)+' · расходы '+money(d.expense)+' · возвраты '+money(d.refunds);
  const group=svg(s,'g',has?{'aria-label':txt,class:'chart-bars',tabindex:0,role:'button'}:{});
  if(has){
   svg(group,'rect',{x,y:18,width:step,height:114,fill:'transparent',class:'focus-band'});
   group.onclick=()=>{$('chartCaption').textContent=txt};
   group.onfocus=group.onclick;
   group.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();group.onclick();}};
  }
  [['income','#476951'],['expense','#9c543e'],['refunds','#7770a2']].forEach(([key,color],j)=>{
   if(!d[key])return;const h=Math.max(2,108*d[key]/max);
   svg(group,'rect',{x:x+step*(.08+j*.28),y:base-h,width:step*.24,height:h,rx:1.2,fill:color,'pointer-events':'none'});
  });
  if([1,5,10,15,20,25,days.length].includes(realDay))
   svg(s,'text',{x:x+step*.5,y:150,'font-size':13,'text-anchor':'middle',fill:'#596358'},realDay);
 });
}
function bars(target,data,none){
 const box=$(target);box.replaceChildren();
 if(!data.length){box.append(E('p',none,'empty'));return;}
 const max=Math.max(1,...data.map(row=>Math.abs(row[1])));
 for(const [label,value] of data){
  const r=E('div',undefined,'bar-row'), track=E('div',undefined,'track'), ink=E('i');ink.style.width=100*Math.abs(value)/max+'%';track.append(ink);
  r.append(E('span',label),E('b',money(value)),track);box.append(r);
 }
}
function render(){
 const t=totals(rows,selectedMonth),hasCash=rows.some(r=>flowFor(r).some(f=>f.date.startsWith(selectedMonth))), hasStats=hasCash||t.visits>0;
 $('net').textContent=hasCash?money(t.net):'—';$('financeEmpty').hidden=hasStats;$('chartPanels').hidden=!hasStats;
 $('metrics').replaceChildren();
 for(const [title,val] of (hasStats?[['Поступления',money(t.income)],['Расходы',money(t.expense)],['Предоплаты в поступлениях',money(t.deposits)],['Возвраты',money(t.refunds)],['Выполнено визитов',nf.format(t.visits)],['Долг по визитам месяца',money(t.unpaid)]]:[])){
   const e=E('article');e.append(E('span',title),E('b',val));$('metrics').append(e);
 }
 graph(t.chart);bars('expenseBars',t.groups,'Расходов пока нет.');bars('serviceBars',t.services,'Нет выполненных визитов.');
 bars('channelBars',t.channels,'Нет оплат.');$('export').disabled=!rows.some(r=>flowFor(r).some(f=>f.date.startsWith(selectedMonth)));
 if(view==='history')renderList();
}
function renderList(){
 const type=$('filter').value, q=$('search').value.trim().toLocaleLowerCase('ru');
 $('historyPeriod').textContent=type==='unpaid'?'Все даты':'Период: '+monthName(selectedMonth);
 const data=rows.filter(r=>(type==='unpaid'?r.kind==='visit'&&r.status==='done'&&balance(r)>0:relevant(r,selectedMonth)&&(type==='all'||r.kind===type))&&
  (!q||[r.category,r.client||'',r.note].join(' ').toLocaleLowerCase('ru').includes(q))).sort((a,b)=>b.date.localeCompare(a.date));
 const box=$('historyList');box.replaceChildren();
 if(!data.length){box.append(E('p','Нет записей по этому фильтру.', 'panel empty'));return;}
 for(const r of data){
  const b=E('button',undefined,'record '+r.kind);b.type='button';
  const a=E('span'), label=(r.kind==='visit'&&r.client)?r.category+' · '+r.client:r.category;
  let sub=shortDate(r.date)+' · '+(r.kind==='expense'?r.method:statusText[r.status]);
  if(r.kind==='visit'&&balance(r)>0)sub+=' · к оплате '+money(balance(r));
  a.append(E('span',label),E('small',sub));b.append(a,E('strong',r.kind==='expense'?'−'+money(r.amount):r.amount?money(r.amount):'Без цены'));
  b.onclick=()=>{pushFlash('');openEntry(r)};box.append(b);
 }
}
function formType(){
 const visit=kind.value==='visit';
 for(const field of [...$('visitFields').querySelectorAll('input,select'),...$('paymentFields').querySelectorAll('input,select')])field.disabled=!visit;
 $('expenseMethod').disabled=visit;
 $('visitFields').hidden=!visit;$('paymentFields').hidden=!visit;$('expenseFields').hidden=visit;
 $('dateLabel').firstElementChild.textContent=visit?'Дата визита':'Дата расхода';
 $('amountLabel').firstElementChild.textContent=visit?'Цена услуги, сум':'Сумма расхода, сум';
 opt($('category'),visit?services:expenses);requirements();remaining();
}
function makePayments(){
 opt($('expenseMethod'),methods);
 for(const [k,title] of paymentKeys){
  const d=E('details');d.id=k+'Section';
  const g=E('div',undefined,'payment-grid');
  const label=(t,field)=>{const e=E('label',t);e.append(field);g.append(e);};
  const n=Object.assign(E('input'),{id:k+'Amt',type:'number',min:0,max:1000000000,step:1,inputMode:'numeric',placeholder:'0'});
  const dt=Object.assign(E('input'),{id:k+'Date',type:'date',min:'2000-01-01',max:'2099-12-31'});
  const method=Object.assign(E('select'),{id:k+'Method'});opt(method,methods);
  label('Сумма, сум',n);label('Дата оплаты',dt);label('Способ оплаты',method);
  d.append(E('summary',title),g);$('payGrid').append(d);
 }
}
function requirements(){
 const required=kind.value==='expense'||$('visitStatus').value==='done';
 amount.required=required;amount.min=required?'1':'0';
 $('amountLabel').firstElementChild.textContent=kind.value==='expense'?'Сумма расхода, сум':required?'Цена услуги, сум':'Цена услуги, если известна';
 $('visitDuration').required=kind.value==='visit'&&!!$('visitTime').value;
}
function openEntry(r=null,{from=view,forDay=null}={}){
 entryFrom=from==='entry'?'calendar':from;

 editing=r?.id??crypto.randomUUID();form.reset();confirm.hidden=true;setError('');
 $('entryTitle').textContent=r?'Редактировать запись':forDay?'Записать клиента':'Новая запись';$('remove').hidden=!r||!online;$('formLock').hidden=online;$('save').disabled=!online;
 kind.value=r?.kind??'visit';kind.disabled=!!r;formType();
 $('category').value=r?.category??$('category').value;$('date').value=r?.date??forDay??tzDay;
 amount.value=r?.amount||'';$('note').value=r?.note??'';
 $('client').value=r?.client??'';$('visitStatus').value=r?.status??(forDay?'planned':'done');$('visitTime').value=r?.time??'';$('visitDuration').value=r?.duration??'';$('expenseMethod').value=r?.method??methods[0];
 for(const [k] of paymentKeys){
   $(k+'Amt').value=r?.[k]?.amount??'';$(k+'Date').value=r?.[k]?.date??tzDay;$(k+'Method').value=r?.[k]?.method??methods[0];
   $(k+'Section').open=false;
 }
 requirements();remaining();show('entry');
}
const inNum=id=>$(id).valueAsNumber||0;
function remaining(){
 const rem=inNum('amount')-inNum('depositAmt')-inNum('paidAmt')+inNum('refundAmt');
 $('remaining').textContent=kind.value==='visit'&&amount.value?($('visitStatus').value==='cancelled'?'Визит отменён. Полученные деньги и возвраты сохраняются в истории.':rem>=0?'К оплате: '+money(rem):'Сумма оплат выше цены услуги.'):'';
 for(const [k,title] of paymentKeys)$(k+'Section').firstElementChild.textContent=title+(inNum(k+'Amt')?' · '+money(inNum(k+'Amt')):'');
}
function getEntry(){
 const r={id:editing,kind:kind.value,category:$('category').value,date:$('date').value,amount:inNum('amount'),note:$('note').value};
 if(r.kind==='expense')r.method=$('expenseMethod').value;
 else{
  r.client=$('client').value;r.status=$('visitStatus').value;r.time=$('visitTime').value||null;r.duration=inNum('visitDuration')||null;
  for(const [k] of paymentKeys)r[k]=inNum(k+'Amt')?{amount:inNum(k+'Amt'),date:$(k+'Date').value,method:$(k+'Method').value}:null;
 }
 return clean(r);
}
function pending(on){
 busy=on;$('save').disabled=on||!online;$('confirmDelete').disabled=on;$('remove').disabled=on;
}
async function save(r){
 if(r){
   const {item}=await api('PUT',r);rows=rows.filter(x=>x.id!==item.id).concat(item);
 }else{await api('DELETE',{id:editing});rows=rows.filter(x=>x.id!==editing);}
}
makePayments();
opt($('bookService'),services);
$('prevMonth').onclick=()=>moveCalendar(-1);
$('nextMonth').onclick=()=>moveCalendar(1);
$('calToday').onclick=()=>selectDay(tzDay);
$('prevDay').onclick=()=>shiftDay(-1);$('nextDay').onclick=()=>shiftDay(1);
$('book').onclick=()=>openBooking();
$('cancelBooking').onclick=()=>{if(!busy)closeBooking(true);};
$('bookingPayments').onclick=()=>{const r=rows.find(x=>x.id===bookId);if(r&&!busy)openEntry(r,{from:'calendar'});};
document.querySelector('.brand').onclick=e=>{if(!$('workspace').hidden){e.preventDefault();if(!busy)show('calendar');}};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
 if(busy)return;pushFlash('');
 if(b.dataset.view==='entry'){if(view==='calendar')openBooking(null,null,b);else if(view!=='entry')openEntry();}
 else show(b.dataset.view);
});
$('month').onchange=e=>{if(e.target.validity.valid){selectedMonth=e.target.value;render();}};
$('filter').onchange=renderList;$('search').oninput=renderList;kind.onchange=formType;
$('paymentFields').oninput=remaining;amount.oninput=remaining;$('visitStatus').onchange=()=>{requirements();remaining();};
$('visitTime').oninput=()=>{if($('visitTime').value&&!$('visitDuration').value)$('visitDuration').value='60';requirements();};
$('fillPaid').onclick=()=>{
 const rem=inNum('amount')-inNum('depositAmt');
 if(rem<0){setError('Предоплата превышает цену услуги.');return;}
 $('paidAmt').value=rem||'';$('paidDate').value=tzDay;$('paidSection').open=true;remaining();
};
$('cancel').onclick=()=>{if(!busy)show(entryFrom);};
$('remove').onclick=()=>{confirm.hidden=false;$('cancelDelete').focus();};
$('cancelDelete').onclick=()=>{confirm.hidden=true;$('remove').focus();};
$('confirmDelete').onclick=async()=>{
 if(busy||!online)return;pending(true);
 try{await save(null);render();show(entryFrom);pushFlash('Запись удалена.');}
 catch(e){setError(e.message);}finally{pending(false);}
};
form.onsubmit=async ev=>{
 ev.preventDefault();if(busy||!online)return;const data=getEntry();
 if(!data){setError('Проверь цену, суммы и время. Оплата не может быть выше цены услуги, возврат больше полученной суммы, а визит не должен переходить на следующий день.');return;}
 const clash=overlap(data,rows);if(clash){setError('Это время пересекается с записью на '+clash.time+'. Выбери другой интервал.');return;}
 setError('');pending(true);
 try{
   await save(data);render();
   if(data.kind==='visit'&&entryFrom==='calendar'){day=data.date;calMonth=day.slice(0,7);show('calendar');}
   else{selectedMonth=data.date.slice(0,7);$('month').value=selectedMonth;render();show('history');}
   pushFlash('Запись сохранена в журнале.');
 }catch(e){setError(e.message);}finally{pending(false);}
};
function download(data,type,name){
 const url=URL.createObjectURL(new Blob([data],{type}));
 const a=E('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
$('export').onclick=()=>download(csv(rows,selectedMonth),'text/csv;charset=utf-8','MARIE-'+selectedMonth+'.csv');
$('recoverLocal').onclick=()=>{
 try{const saved=localStorage.getItem(legacyKey);if(saved)download(saved,'application/json','MARIE-старые-локальные-записи.json');}
 catch{pushFlash('Этот браузер не дал прочитать старые записи.');}
};
$('retry').onclick=initialize;
$('copyId').onclick=async()=>{
 const input=$('telegramId');if(!input.value)return;
 try{await navigator.clipboard.writeText(input.value);$('copyStatus').textContent='ID скопирован.';}
 catch{input.focus();input.select();$('copyStatus').textContent='ID выделен. Скопируй его вручную.';}
};
try{tg?.setHeaderColor('#f2eee4');tg?.setBackgroundColor('#f2eee4');tg?.ready();tg?.expand();}catch{}
initialize();
