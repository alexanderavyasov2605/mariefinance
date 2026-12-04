import {span} from '../public/marie/calendar.mjs';

export async function writeRecord(DB,who,record,expected=undefined){
 const window=span(record);
 const time="json_extract(payload,'$.time')";
 const start=`(CAST(substr(${time},1,2) AS INTEGER)*60+CAST(substr(${time},4,2) AS INTEGER))`;
 const guard=`NOT EXISTS (
    SELECT 1 FROM marie_ledger WHERE owner=? AND id!=? AND json_extract(payload,'$.date')=?
    AND json_extract(payload,'$.kind')='visit' AND json_extract(payload,'$.status')!='cancelled'
    AND ${time} IS NOT NULL AND ${start} < ? AND ${start}+COALESCE(json_extract(payload,'$.duration'),60) > ?
 )`;
 const extra=window?[who,record.id,record.date,window[1],window[0]]:[];
 const payload=JSON.stringify(record), updated=new Date().toISOString()+':'+crypto.randomUUID();
 if(typeof expected==='string'){
   const r=await DB.prepare('UPDATE marie_ledger SET payload=?,updated=? WHERE owner=? AND id=? AND updated=?'+(window?' AND '+guard:''))
    .bind(payload,updated,who,record.id,expected,...extra).run();
   return Boolean(r.meta.changes);
 }
 const conflict=expected===null?'DO NOTHING':'DO UPDATE SET payload=excluded.payload,updated=excluded.updated';
 const values=window?'SELECT ?,?,?,? WHERE '+guard:'VALUES (?,?,?,?)';
 const r=await DB.prepare('INSERT INTO marie_ledger (owner,id,payload,updated) '+values+' ON CONFLICT(owner,id) '+conflict)
  .bind(who,record.id,payload,updated,...extra).run();
 return Boolean(r.meta.changes);
}
export async function readRecord(DB,who,id){
 const r=await DB.prepare('SELECT payload,updated FROM marie_ledger WHERE owner=? AND id=?').bind(who,id).first();
 return r?{item:JSON.parse(r.payload),updated:r.updated}:null;
}
export async function readRecords(DB,who,after){
 const {results}=await DB.prepare('SELECT id,payload FROM marie_ledger WHERE owner = ? AND id > ? ORDER BY id LIMIT 251').bind(who,after).all();
 const rows=results.slice(0,250);
 return {items:rows.map(r=>JSON.parse(r.payload)),next:results.length>250?rows.at(-1)?.id:null};
}
