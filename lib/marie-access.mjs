import {identify} from '../public/marie/auth.mjs';
export async function telegramLaunch(raw,botId,allowed,verify=identify){
 if(!botId)return {status:503,error:'Бот MARIÉ ещё не подключён.'};
 const id=await verify(raw,botId);
 if(!id)return {status:401,error:'Закрой приложение и открой его заново из меню бота.'};
 if(!(allowed||'').split(',').map(v=>v.trim()).includes(id)){
   return {status:403,code:'telegram_pending',telegramId:id,error:'Доступ пока не выдан. Отправь свой ID владельцу MARIÉ, чтобы он добавил тебя.'};
 }
 return {status:200};
}
