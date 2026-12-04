import {minuteOf} from './calendar.mjs';
export const services=['Маникюр + покрытие','Маникюр без покрытия','Укрепление','Наращивание','Педикюр','Снятие','Дизайн / ремонт','Другая услуга'];
export const expenses=['Материалы','Аренда','Инструменты','Стерилизация','Реклама','Обучение','Налоги и комиссии','Прочее'];
export const methods=['Наличные','Карта / перевод','Другое'];
export const whole=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
export const isoDate=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function clean(o){
 const text=(s,max)=>typeof s==='string'&&s.trim().length<=max?s.trim():null;
 const note=text(o?.note,240);
 if(!o||typeof o.id!=='string'||!/^[a-f0-9-]{36}$/.test(o.id)||note===null)return null;
 const {id,kind,category,date,method}=o;
 if(kind==='expense'){
   if(!expenses.includes(category)||!isoDate(date)||!methods.includes(method)||!whole(o.amount)||o.amount===0)return null;
   return {id,kind,category,date,method,amount:o.amount,note};
 }
 if(kind!=='visit'||!services.includes(category)||!isoDate(date)||!whole(o.amount))return null;
 const client=text(o.client,70),status=o.status;
 if(client===null||!['planned','done','cancelled'].includes(status))return null;
 const time=o.time||null,duration=time?(o.duration??60):null, start=minuteOf(time);
 if(time!==null&&(start===null||!Number.isInteger(duration)||duration<15||duration>480||start+duration>1440))return null;
 const result={id,kind,category,date,amount:o.amount,client,status,note,time,duration};
 for(const k of ['deposit','paid','refund']){
   const p=o[k];
   if(!p){result[k]=null;continue;}
   if(!whole(p.amount)||!p.amount||!isoDate(p.date)||!methods.includes(p.method))return null;
   result[k]={amount:p.amount,date:p.date,method:p.method};
 }
 const d=result.deposit?.amount??0,p=result.paid?.amount??0,r=result.refund?.amount??0;
 if(d+p>o.amount||r>d+p||(result.deposit&&result.paid&&result.deposit.date>result.paid.date)||
  (result.refund&&((result.deposit&&result.refund.date<result.deposit.date)||(result.paid&&result.refund.date<result.paid.date))))return null;
 return result;
}
// Calendar never edits the financial fields on an existing visit.
export function calendarVisit(data,existing=null){
 if(!data||typeof data.client!=='string'||!data.client.trim()||!data.time||!Number.isInteger(data.duration))return null;
 if(existing&&(existing.id!==data.id||existing.kind!=='visit'))return null;
 const financial=existing?{amount:existing.amount,note:existing.note,deposit:existing.deposit,paid:existing.paid,refund:existing.refund}:{amount:0,note:'',deposit:null,paid:null,refund:null};
 return clean({...financial,id:data.id,kind:'visit',client:data.client,category:data.category,date:data.date,time:data.time,duration:data.duration,status:data.status});
}
export const dateToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const flowFor=r=>r.kind==='expense'?[{date:r.date,value:-r.amount,type:'Расход',method:r.method}]:
 [['deposit','Предоплата',1],['paid','Доплата',1],['refund','Возврат',-1]].flatMap(([k,type,sign])=>r[k]?[{date:r[k].date,value:sign*r[k].amount,type,method:r[k].method}]:[]);
export const balance=r=>r.kind==='visit'&&r.status!=='cancelled'?r.amount-(r.deposit?.amount??0)-(r.paid?.amount??0)+(r.refund?.amount??0):0;
export const relevant=(r,m)=>r.date.startsWith(m)||flowFor(r).some(f=>f.date.startsWith(m));
export function totals(rows,month){
 const days=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate();
 const chart=Array.from({length:days},()=>({income:0,expense:0,refunds:0}));
 let income=0,expense=0,refunds=0,deposits=0,earned=0,visits=0,unpaid=0;
 const groups=new Map(),serviceGroups=new Map(),channelGroups=new Map();
 const add=(m,k,v)=>m.set(k,(m.get(k)||0)+v);
 for(const r of rows){
   if(r.kind==='visit'&&r.date.startsWith(month)&&r.status==='done'){
     earned+=r.amount;visits++;unpaid+=balance(r);if(r.amount)add(serviceGroups,r.category,r.amount);
   }
   for(const f of flowFor(r)){
     if(!f.date.startsWith(month))continue;
     const day=chart[Number(f.date.slice(-2))-1]; if(!day)continue;
     add(channelGroups,f.method,f.value);
     if(f.type==='Расход'){expense-=f.value;day.expense-=f.value;add(groups,r.category,-f.value);}
     else if(f.type==='Возврат'){refunds-=f.value;day.refunds-=f.value;}
     else{income+=f.value;day.income+=f.value;if(f.type==='Предоплата')deposits+=f.value;}
   }
 }
 const sort=m=>[...m].sort((a,b)=>b[1]-a[1]);
 return {income,expense,refunds,deposits,earned,visits,unpaid,net:income-expense-refunds,chart,groups:sort(groups),services:sort(serviceGroups),channels:sort(channelGroups)};
}
export function csv(rows,month){
 const out=[['Дата','Вид','Категория','Оплата','Сумма (UZS)']];
 for(const r of rows)for(const f of flowFor(r))if(f.date.startsWith(month))out.push([f.date,f.type,r.category,f.method,f.value]);
 const head=out.shift();out.sort((a,b)=>a[0].localeCompare(b[0]));out.unshift(head);
 return '\uFEFF'+out.map(fields=>fields.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(';')).join('\r\n');
}
