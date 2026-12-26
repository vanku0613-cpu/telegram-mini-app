import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Directory,dispatch,week,validate,verified } from '../services/directory/worker.mjs';
import catalog from '../services/directory/catalog.mjs';
import model from '../directory-model.js';

export const keys=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
export async function proof(id=8122796514,bot=8993553585,age=0) {
  const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)-age),query_id:'local-test',
    user:JSON.stringify({id,first_name:'Проверка',username:'Vanku13'})});
  p.sort();
  const sig=await crypto.subtle.sign('Ed25519',keys.privateKey,new TextEncoder().encode(bot+':WebAppData\n'+[...p].map(([k,v])=>k+'='+v).join('\n')));
  p.set('signature',Buffer.from(sig).toString('base64url'));p.set('hash','test');return p.toString()
}
export function fixture(){
  const db=new DatabaseSync(':memory:');let alarm;
  const store={sql:{exec(q,...a){const rows=db.prepare(q).all(...a);return {toArray:()=>rows}}},getAlarm:()=>alarm,setAlarm:t=>{alarm=t},transactionSync:fn=>fn()};
  const dir=new Directory({storage:store});
  const env={BOOK:{get:()=>({fetch:(url,opt)=>dir.fetch(new Request(url,opt))}),idFromName:x=>x}};
  const call=(path,body)=>dispatch(new Request('https://local'+path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{}),env,keys.publicKey);
  return {dir,db,call,env};
}
test('checks Telegram signature, exact bot, time and numeric user, even with matching username',async()=>{
  const {call,env}=fixture();
  const auth=await proof(),other=await proof(200),wrong=await proof(8122796514,123),expired=await proof(8122796514,8993553585,4000);
  for(const path of ['/panel','/save','/delete','/stats']){
    assert.equal((await call(path,{auth:other,id:8122796514,owner:true})).status,403);
    for(const raw of [auth+'&user=x',wrong,expired,other.replace('200%2C','8122796514%2C'),'',undefined])assert.equal((await call(path,{auth:raw})).status,401);
  }
  assert.equal((await call('/panel',{auth})).status,200);
  const prod=(await import('../services/directory/worker.mjs')).default;
  assert.equal((await prod.fetch(new Request('https://local/panel',{method:'POST',body:JSON.stringify({auth}),headers:{'Content-Type':'application/json'}}),env)).status,401);
});
test('all folders, multiple phones, edits and deletion, no private information in public results',async()=>{
  const {call}=fixture(),auth=await proof();
  const input={name:'Контакт',city:'Измаил',phones:['+380 (50) 001-11-22','+373 79 000 000']};
  for(const {id:folder} of catalog.folders)assert.ok(validate({...input,folder}));
  for(const phones of [[],['javascript:alert(1)'],['+'],['+380990000000','0990000000']])assert.equal(validate({...input,phones,folder:catalog.folders[0].id}),null);
  const item={...input,folder:'health-care:20125'};
  let response=await call('/save',{auth,version:0,item});
  assert.equal(response.status,200);
  const initial=await response.json(),id=initial.changes[0].id;
  assert.deepEqual(model.patchHealth([],initial.changes)[0].phones,['0500011122','37379000000']);
  assert.equal((await call('/save',{auth,version:0,item})).status,409);
  assert.equal((await call('/save',{auth,version:1,item})).status,409);
  assert.equal((await call('/save',{auth,version:1,id,item:{...item,name:'Имя 2',phones:['101']}})).status,200);
  assert.equal((await call('/delete',{auth,id,version:2})).status,200);
  const old=catalog.records.find(r=>r.folder==='health-care:20125');
  assert.equal((await call('/delete',{auth,id:old.id,version:3})).status,200);
  const json=await (await call('/data')).json();
  assert.equal(json.version,4);assert.equal(JSON.stringify(json).includes('Имя 2'),false);
  assert.equal(model.patchHealth([{id:old.id.slice(7)}],json.changes).length,0);
  assert.equal(json.recent,undefined);assert.equal(json.records,undefined);
  assert.equal(json.changes[1].old.phones,undefined);
  assert.equal(json.changes[1].old.name,undefined);
  const staticRow=catalog.records.find(r=>r.folder==='communal-services:gas');
  const update={...staticRow,name:'Проверка',phones:['0503332222']};
  const edited=await (await call('/save',{auth,id:staticRow.id,item:update,version:4})).json();
  const rows=model.patchExtra([staticRow],edited.changes);
  assert.equal(rows.some(r=>r.name===staticRow.name&&r.id===staticRow.id),false);
  assert.equal(rows.find(r=>r.name==='Проверка').href,'tel:+380503332222');
});
test('Kyiv calendar, authenticated open, duplicate heartbeat, hide, expiry, no personal data in /data',async()=>{
  const {call,dir,db}=fixture(),auth=await proof(),other=await proof(91);
  const sid=crypto.randomUUID();
  assert.deepEqual(week(Date.parse('2026-03-29T21:02:00Z')).slice(-2),['2026-03-29','2026-03-30']);
  for(const event of ['open','pulse','hide'])assert.equal((await (await call('/visit',{auth:other,sid,event,owner:true})).json()).owner,false);
  const stats=async()=>await (await call('/stats',{auth})).json();
  const s=await stats();assert.equal(s.users,1);assert.equal(s.views,1);assert.equal(s.online,0);assert.ok(s.recent[0].hidden);
  await call('/visit',{auth:other,sid:crypto.randomUUID(),event:'open'});
  const second=await stats();assert.equal(second.users,1);assert.equal(second.views,2);assert.equal(second.online,1);
  assert.doesNotMatch(await (await call('/data')).text(),/Проверка|Vanku13/);
  db.exec("UPDATE visits SET day='2000-01-01'");await dir.alarm();assert.equal((await stats()).views,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM visits').get().n,0);
});
