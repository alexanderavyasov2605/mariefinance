import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
const env={DB:{prepare(){throw Error('must not read storage without a verified Telegram account');}},MARIE_BOT_ID:'9237695629',ASSETS:{fetch:async()=>new Response('asset')}};
const base='https://studio.example';
test('standalone entry redirects to the app without presenting ChatGPT auth',async()=>{
 const response=await worker.fetch(new Request(base),env);
 assert.equal(response.headers.get('location'),base+'/mini.html');
 assert.equal(await (await worker.fetch(new Request(base+'/mini.html'),env)).text(),'asset');
});
test('unauthenticated reads and writes fail closed',async()=>{
 for(const method of ['GET','PUT','PATCH','DELETE']){
   const request=new Request(base+'/api/records',{method});
   const response=await worker.fetch(request,env);
   assert.equal(response.status,401);
   const result=await response.json();
   assert.equal(result.code,'telegram_only');
   assert.equal(result.items,undefined);
   assert.match(response.headers.get('cache-control'),/no-store/);
 }
 assert.equal((await worker.fetch(new Request(base+'/api/records',{headers:{'x-telegram-init-data':'user=untrusted'}}),env)).status,401);
});
test('the portable front end references only elements present in its HTML',async()=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('../public/mini.html',import.meta.url),'utf8');
 const app=readFileSync(new URL('../public/marie/app.mjs',import.meta.url),'utf8');
 const ids=new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]));
 for(const k of ['deposit','paid','refund'])for(const suffix of ['Amt','Date','Method','Section'])ids.add(k+suffix);
 for(const [,id] of app.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.has(id),id+' is missing');
 assert.doesNotMatch(html,/signin-with-chatgpt|Вход владельца/);
});
