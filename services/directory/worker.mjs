import catalog from './catalog.mjs';

const ORIGIN = 'https://vanku0613-cpu.github.io';
const BOT = 8993553585;
const OWNER = 8122796514;
const PUBLIC = 'e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d';
const encoder = new TextEncoder();
const labels = new Map(catalog.folders.map(f=>[f.id,f]));
const originals = new Map(catalog.records.map(c=>[c.id,c]));
// Match offline search entries without publishing removed phone numbers or names in the updates feed.
function marker(s){let v=2166136261;for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),16777619);return (v>>>0).toString(36)}
const calendar = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'});
function day(time) {
  const parts = Object.fromEntries(calendar.formatToParts(time).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
export function week(now) {
  const midnight = Date.parse(day(now)+'T00:00:00Z');
  return Array.from({length:7},(_,i)=>new Date(midnight+(i-6)*86400000).toISOString().slice(0,10));
}
const headers = {
  'Access-Control-Allow-Origin':ORIGIN, 'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Max-Age':'600',
  'Cache-Control':'no-store, private', 'Content-Type':'application/json; charset=utf-8',
  'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer'
};
const reply = (obj,status=200)=>new Response(JSON.stringify(obj),{status,headers});
const fail = (msg,status=400)=>reply({error:msg},status);
const clean = s=>typeof s==='string' ? s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim() : '';
let publicKey;
async function productionKey(){
  publicKey ||= crypto.subtle.importKey('raw',Uint8Array.from(PUBLIC.match(/../g),h=>parseInt(h,16)),{name:'Ed25519'},false,['verify']);
  return publicKey;
}
// Only the deployed entry point chooses the production verification key.
export async function verified(raw,now,key) {
  if(typeof raw!=='string'||!raw||raw.length>8192)return null;
  try{
    const fields=new URLSearchParams(raw);
    const params = [...fields.keys()];
    if(new Set(params).size!==params.length || params.some(x=>!/^[a-zA-Z0-9_]+$/.test(x)))return null;
    const sig=fields.get('signature')||'';
    const date=fields.get('auth_date');
    if(!/^\d{10}$/.test(date)||!/^[\w-]{86}(?:==)?$/.test(sig))return null;
    const age=now-Number(date)*1000;
    if(age < -60000 || age > 3600000)return null;
    fields.delete('signature');fields.delete('hash');fields.sort();
    const lines=[...fields].map(([k,v])=>k+'='+v);
    const content=BOT+':WebAppData\n'+lines.join('\n');
    const bytes=Uint8Array.from(atob(sig.slice(0,86).replace(/-/g,'+').replace(/_/g,'/')+'=='),c=>c.charCodeAt(0));
    if(!await crypto.subtle.verify('Ed25519',key,bytes,encoder.encode(content)))return null;
    const user=JSON.parse(fields.get('user'));
    if(!Number.isSafeInteger(user?.id)||user.id<=0||user.is_bot)return null;
    return {id:user.id,name:clean([clean(user.first_name),clean(user.last_name)].join(' ')).slice(0,96)||'Пользователь Telegram',
      username:/^[a-zA-Z0-9_]{1,32}$/.test(user.username||'')?user.username:''};
  }catch{return null}
}
export function normalize(s){
  const n=String(s).replace(/[\s()\-]/g,'');
  if(/^\+?380\d{9}$/.test(n))return n.slice(-10);
  if(/^\+?[1-9]\d{7,14}$/.test(n))return n.replace(/^\+/,'');
  return /^0\d{9}$|^\d{3,6}$/.test(n)?n:null;
}
export function validate(input,base) {
  const folder=labels.get(input?.folder);
  if(!folder || (base && base.folder!==folder.id))return null;
  const name=clean(input.name),city=clean(input.city)||'Измаил',note=clean(input.note);
  if(!name||name.length>140||city.length>100||note.length>800)return null;
  if(!Array.isArray(input.phones)||!input.phones.length||input.phones.length>16)return null;
  const phones=input.phones.map(normalize);
  if(phones.some(p=>!p)||new Set(phones).size!==phones.length)return null;
  if(folder.cities && !folder.cities.includes(city) && city!==base?.city)return null;
  return {folder:folder.id,name,city,note,phones};
}
const routes=['/data','/visit','/panel','/save','/delete','/stats'];
export async function dispatch(request,env,key){
  const {pathname:path}=new URL(request.url);
  if(!routes.includes(path))return fail('not_found',404);
  if(request.headers.get('origin') && request.headers.get('origin')!==ORIGIN)return fail('forbidden',403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if((path==='/data'?'GET':'POST')!==request.method)return fail('method',405);
  let data={},user=null;
  if(path!=='/data'){
    if(!/^application\/json\b/i.test(request.headers.get('content-type')||''))return fail('format',415);
    if(Number(request.headers.get('content-length'))>20000)return fail('large',413);
    try{
      const raw=await request.text();
      if(raw.length>16000)return fail('large',413);
      data=JSON.parse(raw);
    }catch{return fail('format')}
    user=await verified(data?.auth,Date.now(),key);
    if(!user)return fail('unauthorized',401);
    if(path!=='/visit' && user.id!==OWNER)return fail('forbidden',403);
    if(path==='/visit'&&(!/^[a-f0-9-]{36}$/.test(data.sid)||!['open','pulse','hide'].includes(data.event)))return fail('invalid_visit');
  }
  const directory=env.BOOK.get(env.BOOK.idFromName('izmail-directory-v1'));
  // Do not pass the launch proof, the public request headers or arbitrary user fields into storage.
  return directory.fetch('https://internal'+path,{method:'POST',body:JSON.stringify({user,id:data.id,version:data.version,item:data.item,event:data.event,sid:data.sid})});
}
export default {
  async fetch(request,env){
    try{return await dispatch(request,env,await productionKey())}catch{return fail('temporarily_unavailable',503)}
  }
};
export class Directory {
  constructor(ctx){
    this.store=ctx.storage;
    this.sql=this.store.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS changes (id TEXT PRIMARY KEY, version INTEGER, value TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS visits (uid INTEGER, sid TEXT, name TEXT, username TEXT, started INTEGER, last INTEGER, hidden INTEGER, day TEXT, PRIMARY KEY(uid,sid))');
    this.sql.exec('CREATE INDEX IF NOT EXISTS visit_day ON visits(day)');
  }
  rows(query,...args){return this.sql.exec(query,...args).toArray()}
  snapshot(){
    const changes=this.rows('SELECT id,version,value FROM changes ORDER BY version').map(row=>{
      const original=originals.get(row.id),item=row.value?JSON.parse(row.value):null;
      if(item)item.category=labels.get(item.folder)?.name;
      return {id:row.id,item,...(original?{old:{folder:original.folder,keys:original.phones.map(marker)}}:{})};
    });
    // A number can legitimately belong to several listings, such as two different routes.
    const changed=new Set(changes.map(c=>c.id)),touched=new Set(changes.flatMap(c=>c.old?.keys||[]));
    if(touched.size){
      const linked=catalog.records.filter(c=>!changed.has(c.id)&&!c.folder.startsWith('health-care:')&&c.phones.some(p=>touched.has(marker(p))));
      if(linked.length)changes[0].linked=linked.map(c=>({id:c.id,item:{...c,phones:c.phones.filter(p=>touched.has(marker(p))),category:labels.get(c.folder)?.name}}));
    }
    const version=this.rows('SELECT COALESCE(MAX(version),0) AS v FROM changes')[0].v;
    return {changes,version};
  }
  change({id,version,item},remove){
    return this.store.transactionSync(()=>{
      const before=this.snapshot();
      if(version!==before.version)return fail('conflict',409);
      const original=originals.get(id);
      const active=new Map(originals);
      for(const row of before.changes)if(row.item)active.set(row.id,row.item);else active.delete(row.id);
      if(!id&&!remove)id='added-'+crypto.randomUUID();
      else if(!active.has(id))return fail('not_found',404);
      const next=remove?null:validate(item,original||active.get(id));
      if(!remove&&!next)return fail('invalid_contact');
      if(next)for(const [other,record] of active){
        if(other!==id && record.folder===next.folder && record.name.toLowerCase()===next.name.toLowerCase() &&
          record.city===next.city && record.phones.some(p=>next.phones.includes(p)))return fail('duplicate',409);
      }
      this.sql.exec('INSERT OR REPLACE INTO changes (id,version,value) VALUES (?,?,?)',id,version+1,next?JSON.stringify(next):null);
      return reply(this.snapshot());
    });
  }
  async alarm(){
    this.sql.exec('DELETE FROM visits WHERE day < ?',week(Date.now())[0]);
    if(this.rows('SELECT 1 FROM visits LIMIT 1').length)await this.store.setAlarm(Date.now()+3600000);
  }
  async visit({user,sid,event},now){
    const owner=user.id===OWNER;
    if(event==='hide'){
      this.sql.exec('UPDATE visits SET last=?,hidden=? WHERE uid=? AND sid=? AND hidden IS NULL',now,now,user.id,sid);
    }else{
      const today=day(now);
      this.sql.exec('INSERT INTO visits(uid,sid,name,username,started,last,hidden,day) VALUES (?,?,?,?,?,?,NULL,?) ON CONFLICT(uid,sid) DO UPDATE SET last=excluded.last, hidden=NULL,name=excluded.name, username=excluded.username',
        user.id,sid,user.name,user.username,now,now,today);
      if(!await this.store.getAlarm())await this.store.setAlarm(now+3600000);
    }
    return reply({owner});
  }
  stats(now){
    const days=week(now),first=days[0],since=now-95000;
    const counts=this.rows('SELECT day, count(*) AS views, count(DISTINCT uid) AS users FROM visits WHERE day>=? GROUP BY day', first);
    const totals=this.rows('SELECT count(*) AS views, count(DISTINCT uid) AS users, count(DISTINCT CASE WHEN hidden IS NULL AND last>? THEN uid END) AS online FROM visits WHERE day>=?',since,first)[0];
    const recent=this.rows('SELECT name,username,started,last,hidden FROM visits WHERE day>=? ORDER BY last DESC LIMIT 80',first);
    return reply({...totals,days:days.map(d=>counts.find(r=>r.day===d)||{day:d,users:0,views:0}),recent,now});
  }
  async fetch(req){
    const path=new URL(req.url).pathname;
    const data=await req.json();
    if(path==='/data')return reply(this.snapshot());
    if(path==='/visit'&&data.user?.id)return this.visit(data,Date.now());
    if(data.user?.id!==OWNER)return fail('forbidden',403);
    if(path==='/panel')return reply({...catalog,...this.snapshot()});
    if(path==='/stats')return this.stats(Date.now());
    if(path==='/save'||path==='/delete')return this.change(data,path==='/delete');
    return fail('not_found',404);
  }
}
