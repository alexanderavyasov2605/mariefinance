// Verification format: https://core.telegram.org/bots/webapps#validating-data-for-third-party-use
export const telegramPublic='e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d';
const hex=s=>Uint8Array.from(s.match(/../g),c=>parseInt(c,16));
export async function identify(raw,botId,now=Math.floor(Date.now()/1000),publicKey=telegramPublic){
 if(typeof raw!=='string'||!raw||raw.length>8192||!/^\d{4,16}$/.test(botId||''))return null;
 const p=new URLSearchParams(raw);
 if(new Set(p.keys()).size!==[...p.keys()].length||[...p.keys()].some(k=>!/^[a-z_]+$/.test(k)))return null;
 const date=Number(p.get('auth_date')),sig=p.get('signature');
 if(!Number.isSafeInteger(date)||now-date>43200||date-now>90||!sig||!/^[A-Za-z0-9_-]{86}(?:==)?$/.test(sig))return null;
 p.delete('hash');p.delete('signature');p.sort();
 try{
  const k=await crypto.subtle.importKey('raw',hex(publicKey),{name:'Ed25519'},false,['verify']);
  const bytes=Uint8Array.from(atob(sig.replace(/-/g,'+').replace(/_/g,'/').padEnd(88,'=')),c=>c.charCodeAt(0));
  const message=new TextEncoder().encode(botId+':WebAppData\n'+[...p].map(([a,b])=>a+'='+b).join('\n'));
  if(!await crypto.subtle.verify('Ed25519',k,bytes,message))return null;
  const user=JSON.parse(p.get('user')||'null');
  return Number.isSafeInteger(user?.id)&&user.id>0?String(user.id):null;
 }catch{return null;}
}
