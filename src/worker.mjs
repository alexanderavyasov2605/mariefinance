import {telegramLaunch} from '../lib/marie-access.mjs';
import {readRecord,readRecords,writeRecord} from '../lib/marie-ledger.mjs';
import {calendarVisit,clean} from '../public/marie/finance.mjs';
const reply=(s,data)=>Response.json(data,{status:s,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
async function handle(req,env){
 const {DB,MARIE_BOT_ID,MARIE_ALLOWED_IDS}=env;
 if(!DB)return reply(503,{error:'Хранилище пока недоступно. Попробуй ещё раз.'});
 const raw=req.headers.get('x-telegram-init-data');
 const who='studio';
 if(!raw)return reply(401,{code:'telegram_only',telegramReady:true,error:'Открой кабинет из меню бота MARIÉ в Telegram.'});
 try{
   const {status,...denial}=await telegramLaunch(raw,MARIE_BOT_ID,MARIE_ALLOWED_IDS);
   if(status!==200)return reply(status,denial);
  if(req.method==='GET'){
   const after=new URL(req.url).searchParams.get('after')||'';
   if(after&&!/^[a-f0-9-]{36}$/.test(after))return reply(400,{error:'Некорректный запрос.'});
   return reply(200,await readRecords(DB,who,after));
  }
  const body=await req.text();
  if(body.length>4096)return reply(413,{error:'Запись слишком длинная.'});
  let data;try{data=JSON.parse(body)}catch{return reply(400,{error:'Проверь введённые данные.'})}
  if(req.method==='DELETE'){
    if(typeof data?.id!=='string'||!/^[a-f0-9-]{36}$/.test(data.id))return reply(400,{error:'Запись не найдена.'});
    await DB.prepare('DELETE FROM marie_ledger WHERE owner = ? AND id = ?').bind(who,data.id).run();
    return reply(200,{ok:true});
  }
  if(req.method==='PATCH'){
    if(typeof data?.id!=='string'||!/^[a-f0-9-]{36}$/.test(data.id)||typeof data.create!=='boolean')
      return reply(400,{error:'Проверь параметры записи.'});
    const previous=await readRecord(DB,who,data.id);
    if(!data.create&&!previous)return reply(404,{error:'Эту запись уже удалили. Обнови календарь.'});
    if(data.create&&previous)return reply(409,{error:'Запись уже существует. Обнови календарь.'});
    const record=calendarVisit(data,previous?.item);
    if(!record)return reply(400,{error:'Укажи клиента, услугу и время. Визит не должен переходить на следующий день.'});
    if(!await writeRecord(DB,who,record,previous?.updated??null))
      return reply(409,{error:'Время занято или запись изменилась. Обнови календарь и попробуй снова.'});
    return reply(200,{item:record});
  }
  const record=clean(data);
  if(!record)return reply(400,{error:'Проверь даты, способ оплаты и суммы.'});
  if(!await writeRecord(DB,who,record))return reply(409,{error:'Это время пересекается с другой записью. Открой календарь и выбери свободный интервал.'});
  return reply(200,{item:record});
 }catch{return reply(503,{error:'Не удалось связаться с хранилищем. Попробуй ещё раз.'});}
}

export default {
 async fetch(request,env){
   const url=new URL(request.url);
   if(url.pathname==='/api/records'){
     if(!['GET','PUT','PATCH','DELETE'].includes(request.method)){
       return new Response('Method not allowed',{status:405,headers:{'Allow':'GET, PUT, PATCH, DELETE','Cache-Control':'no-store'}});
     }
     return handle(request,env);
   }
   if(url.pathname.startsWith('/api/'))return new Response('Not found',{status:404});
   if(url.pathname==='/'){url.pathname='/mini.html';return Response.redirect(url,302);}
   return env.ASSETS.fetch(request);
 }
};
