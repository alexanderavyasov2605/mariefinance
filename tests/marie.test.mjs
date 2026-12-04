import test from 'node:test'
import assert from 'node:assert/strict'
import {createPublicKey, generateKeyPairSync, sign} from 'node:crypto'
import {calendarVisit, clean, totals, relevant, csv, balance, services, expenses, methods} from '../public/marie/finance.mjs'
import {identify} from '../public/marie/auth.mjs'
const id='12345678-1234-4123-aaaa-123456789012', payment=(date,amount)=>({date,amount,method:methods[1]})
const visit={id,kind:'visit',category:services[0],date:'2027-01-02',amount:200000,client:'',status:'done',note:'',deposit:payment('2026-12-28',50000),paid:payment('2027-01-02',150000)}
const expense={id,kind:'expense',category:expenses[0],date:'2027-01-02',method:methods[0],amount:30000,note:''}
test('deposit is counted only once, in its month; earnings follow visit date',()=>{
 const rows=[clean(visit),clean(expense)]
 assert.ok(relevant(rows[0],'2026-12'))
 assert.equal(totals(rows,'2026-12').income,50000)
 assert.equal(totals(rows,'2026-12').earned,0)
 assert.equal(totals(rows,'2027-01').income,150000)
 assert.equal(totals(rows,'2027-01').net,120000)
 assert.equal(totals(rows,'2027-01').earned,200000)
 assert.equal(balance(rows[0]),0)
 assert.match(csv(rows,'2026-12'),/Предоплата.+50000/)
 assert.doesNotMatch(csv(rows,'2026-12'),/150000/)
})
test('refund and costs do not inflate income',()=>{
 const r=clean({...visit,refund:payment('2027-01-02',20000)})
 assert.equal(totals([r,clean(expense)],'2027-01').net,100000)
 assert.equal(balance(r),20000)
 assert.equal(balance({...r,status:'cancelled'}),0)
 assert.equal(clean({...visit,refund:payment('2027-01-02',200001)}),null)
 assert.equal(clean({...visit,paid:payment('2027-01-02',200000)}),null)
 assert.equal(clean({...visit,date:'2027-02-30'}),null)
})
test('signed Telegram data rejects tampering, wrong bot, duplicates and stale launch',async()=>{
 const {privateKey}=generateKeyPairSync('ed25519'),pub=createPublicKey(privateKey).export({type:'spki',format:'der'}).subarray(-32).toString('hex')
 const now=1800000000,bot='123456789',params=new URLSearchParams({auth_date:String(now),query_id:'test',user:JSON.stringify({id:321564,name:'Demo'})})
 params.sort()
 const msg=bot+':WebAppData\n'+[...params].map(([k,v])=>k+'='+v).join('\n')
 params.set('signature',sign(null,Buffer.from(msg),privateKey).toString('base64url'))
 params.set('hash','ignored-for-third-party')
 assert.equal(await identify(params.toString(),bot,now,pub),'321564')
 assert.equal(await identify(params.toString(),bot,now+43201,pub),null)
 assert.equal(await identify(params.toString(),'123456777',now,pub),null)
 assert.equal(await identify(params.toString()+'&user=ignored',bot,now,pub),null)
 params.set('user',JSON.stringify({id:7}))
 assert.equal(await identify(params.toString(),bot,now,pub),null)
})
const {monthGrid,shiftMonth,overlap,dayLayout}=await import('../public/marie/calendar.mjs');
test('month starts Monday-first and handles year boundaries',()=>{
 assert.deepEqual(monthGrid('2026-12').slice(0,3),[null,'2026-12-01','2026-12-02']);
 assert.equal(monthGrid('2028-02').at(-1),'2028-02-29');
 assert.equal(shiftMonth('2026-12',1),'2027-01');
})
test('calendared visits can be planned without price; overlapping active visits are detected',()=>{
 const plan=clean({...visit,status:'planned',amount:0,deposit:null,paid:null,time:'10:00',duration:75});
 assert.equal(plan.time,'10:00');
 assert.equal(clean({...plan,status:'done'}).amount,0);
 assert.equal(clean({...plan,time:'23:00',duration:90}),null);
 assert.equal(overlap({...plan,id:'new',time:'11:00'},[plan]),plan);
 assert.equal(overlap({...plan,id:'new',time:'11:15'},[plan]),undefined);
 assert.equal(overlap({...plan,id:'new'},[{...plan,status:'cancelled'}]),undefined);
 assert.equal(overlap(plan,[plan]),undefined);
})
const {DatabaseSync}=await import('node:sqlite');
const {readFileSync,mkdtempSync,rmSync}=await import('node:fs');
const {join}=await import('node:path');
const {tmpdir}=await import('node:os');
const {readRecord,readRecords,writeRecord}=await import('../lib/marie-ledger.mjs');
test('backend keeps visits and expenses after reopening db and rejects overlap atomically',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'marie-ledger-'));
 const name=join(dir,'test.sqlite');
 let sql=new DatabaseSync(name);
 const api=()=>({prepare:q=>({bind:(...values)=>({
  run:()=>({meta:{changes:sql.prepare(q).run(...values).changes}}),
  first:()=>sql.prepare(q).get(...values),
  all:()=>({results:sql.prepare(q).all(...values)})
 })})});
 try{
   sql.exec(readFileSync(new URL('../migrations/0000_careful_rick_jones.sql',import.meta.url),'utf8'));
   const p=clean({...visit,status:'planned',amount:0,deposit:null,paid:null,time:'10:00',duration:75});
   const other=clean({...p,id:'22345678-1234-4123-aaaa-123456789012',time:'11:00'});
   const exp=clean({...expense,id:'32345678-1234-4123-aaaa-123456789012'});
   assert.equal(await writeRecord(api(),'studio',p),true);
   assert.equal(await writeRecord(api(),'studio',other),false);
   assert.equal(await writeRecord(api(),'studio',exp),true);
   assert.equal(await writeRecord(api(),'other',other),true);
   sql.close();sql=new DatabaseSync(name);
   const r=await readRecords(api(),'studio','');assert.deepEqual(r.items,[p,exp]);
   assert.deepEqual((await readRecords(api(),'other','')).items,[other]);
   const previous=await readRecord(api(),'studio',p.id);
   assert.equal(await writeRecord(api(),'studio',{...p,status:'cancelled'},previous.updated),true);
   assert.equal(await writeRecord(api(),'studio',other,null),true);
   assert.equal(await writeRecord(api(),'studio',other,null),false);
   assert.equal(await writeRecord(api(),'studio',p,previous.updated),false);
 }finally{sql.close();rmSync(dir,{force:true,recursive:true});}
})

test('calendar writes ignore client-supplied prices and keep actual payments when moving a visit',()=>{
 const original=clean({...visit,time:'10:00',duration:60,client:'Имя',note:'Сохранить'});
 const draft={id:original.id,client:'Имя',category:original.category,date:'2027-01-05',time:'11:30',duration:90,status:'done',amount:1,deposit:null,note:'перезаписать'};
 const moved=calendarVisit(draft,original);
 assert.deepEqual(moved.deposit,original.deposit);
 assert.deepEqual(moved.paid,original.paid);
 assert.equal(moved.amount,original.amount);
 assert.equal(moved.note,original.note);
 assert.equal(moved.time,'11:30');
 assert.equal(calendarVisit({...draft,id:'22345678-1234-4123-aaaa-123456789012'}).amount,0);
 assert.equal(calendarVisit({...draft,time:''}),null);
})
test('day view expands for early visits, separates cancelled visits and labels occupied slots',()=>{
 const a={...visit,time:'06:45',duration:60};
 const b={...a,id:'next',time:'07:00',duration:30};
 const c={...a,id:'cancelled',time:'21:00',status:'cancelled'};
 const f=dayLayout([a,b,c]);
 assert.equal(f.first,360);assert.equal(f.last,1200);
 assert.deepEqual(f.timed.map(x=>[x.start,x.lane,x.lanes]),[[405,0,2],[420,1,2]]);
 assert.equal(f.slots.find(s=>s.start===420).taken,true);
 assert.equal(f.slots.find(s=>s.start===480).taken,false);
 assert.deepEqual(f.other,[c]);
})
const {telegramLaunch}=await import('../lib/marie-access.mjs');
test('Telegram requires signature, exposes only the requesting confirmed ID, and defaults to no access',async()=>{
 const bot='9237695629', verified=async()=> '100200300', invalid=async()=>null;
 assert.equal((await telegramLaunch('fake',bot,'100200300',invalid)).status,401);
 const pending=await telegramLaunch('signed',bot,'',verified);
 assert.equal(pending.status,403);assert.equal(pending.telegramId,'100200300');
 assert.equal((await telegramLaunch('signed',bot,'100200301,100200302',verified)).status,403);
 assert.equal((await telegramLaunch('signed',bot,'100200301, 100200300',verified)).status,200);
});
