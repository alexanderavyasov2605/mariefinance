export const minuteOf=t=>typeof t==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)?Number(t.slice(0,2))*60+Number(t.slice(3)):null;
export const asTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export const span=r=>r.kind==='visit'&&r.status!=='cancelled'&&minuteOf(r.time)!==null?[minuteOf(r.time),minuteOf(r.time)+(r.duration??60)]:null;
export function overlap(entry,records){
 const t=span(entry);
 return t?records.find(r=>{const s=span(r);return r.id!==entry.id&&r.date===entry.date&&s&&t[0]<s[1]&&s[0]<t[1];}):null;
}
export function monthGrid(m){
 const [year,month]=m.split('-').map(Number), first=new Date(Date.UTC(year,month-1,1));
 const padding=(first.getUTCDay()+6)%7, length=new Date(Date.UTC(year,month,0)).getUTCDate();
 return [...Array(padding).fill(null),...Array.from({length},(_,i)=>m+'-'+String(i+1).padStart(2,'0'))];
}
export function shiftMonth(m,delta){
 const [year,month]=m.split('-').map(Number);
 return new Date(Date.UTC(year,month-1+delta,1)).toISOString().slice(0,7);
}
export function dayLayout(visits){
 const timed=visits.flatMap(r=>{const s=span(r);return s?[{visit:r,start:s[0],end:s[1]}]:[];}).sort((a,b)=>a.start-b.start||a.end-b.end);
 const first=Math.min(8*60,...timed.map(r=>Math.floor(r.start/60)*60));
 const last=Math.max(20*60,...timed.map(r=>Math.ceil(r.end/60)*60));
 const slots=Array.from({length:(last-first)/30},(_,i)=>{
   const start=first+i*30;
   return {start,taken:timed.some(t=>t.start<=start&&t.end>start)};
 });
 // Assign lanes for older data, even if visits overlapped before scheduling checks.
 let pending=[],ends=[];
 function finish(){for(const r of pending)r.lanes=ends.length;pending=[];ends=[];}
 for(const r of timed){
   if(ends.length&&ends.every(x=>x<=r.start))finish();
   let lane=ends.findIndex(x=>x<=r.start);
   if(lane===-1)lane=ends.length;
   r.lane=lane;ends[lane]=r.end;pending.push(r);
 }
 finish();
 return {first,last,timed,slots,other:visits.filter(r=>r.kind==='visit'&&!span(r))};
}
