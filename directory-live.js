(()=>{
 'use strict';
 const M=window.IzModel, base='https://izmail-directory-console.vanku-06-13.workers.dev';
 const cacheKey='izmail.directory.corrections.1',sessionKey='izmail.open.1';
 const area=location.pathname.split('/').filter(Boolean).filter(p=>p!=='index.html').pop();
 const home=area==='main-v2';
 const store=(storage,key,value)=>{try{window[storage].setItem(key,JSON.stringify(value))}catch{}};
 const read=(storage,key)=>{try{return JSON.parse(window[storage].getItem(key))}catch{return null}};
 const uid=()=>crypto.randomUUID();
 const getProof=()=>new URLSearchParams(location.hash.slice(1)).get('tgWebAppData')||window.Telegram?.WebApp?.initData||'';
 const delivered=(()=>{try{const v=sessionStorage.getItem('iz-start');sessionStorage.removeItem('iz-start');return v||''}catch{return ''}})();
 const launch=getProof()||delivered;
 let visit=read('sessionStorage',sessionKey);
 if(launch && launch!==visit?.auth){
   visit={sid:uid(),auth:launch};
   store('sessionStorage',sessionKey,visit);
 }
 if(visit && !launch && Math.abs(Date.now()/1000-Number(new URLSearchParams(visit.auth).get('auth_date')))>3600){
   visit=null;try{sessionStorage.removeItem(sessionKey)}catch{}
 }
 const short=(node,text)=>{node.textContent=text;return node};
 async function request(path,body,leaving=false){
   const opts={cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000)};
   if(body)Object.assign(opts,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,auth:visit?.auth}),keepalive:leaving});
   const response=await fetch(base+path,opts);
   const json=await response.json();
   if(!response.ok)throw new Error(json.error||'retry');
   return json;
 }
 let snap=read('localStorage',cacheKey);
 if(!Array.isArray(snap?.changes)||!Number.isSafeInteger(snap?.version)||snap.changes.some(c=>c.old&&!c.old.keys))snap={changes:[],version:0};
 let active=false,refreshing=false;
 function publish(next){
   if(!Array.isArray(next?.changes)||next.version<=snap.version)return;
   // Only public corrections may go into the offline cache. The owner panel and visits never do.
   snap={version:next.version,changes:next.changes};
   store('localStorage',cacheKey,snap);
   apply();window.dispatchEvent(new Event('iz:corrections'));
 }
 async function refresh(){
   if(refreshing||document.hidden||!navigator.onLine)return;
   refreshing=true;
   try{publish(await request('/data'))}catch{}finally{refreshing=false}
 }
 function showTools(){
   if(!home||document.getElementById('iz-owner'))return;
   const button=short(document.createElement('button'),'Управление');
   button.type='button';button.id='iz-owner';button.setAttribute('aria-label','Управление справочником');
   const holder=document.querySelector('.viewer');
   if(!holder){document.addEventListener('DOMContentLoaded',showTools,{once:true});return;}
   // Keep the view counter and its layout unchanged. The entry sits above it.
   holder.append(button);
   button.onclick=async()=>{
     if(button.disabled)return;
     button.disabled=true;
     try{
       if(!window.IzPanel){
         const css=document.createElement('link');css.rel='stylesheet';css.href='../directory-panel.css?v=2';document.head.append(css);
         const script=document.createElement('script');script.src='../directory-panel.js?v=2';
         await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=reject;document.head.append(script)});
       }
       await window.IzPanel(request,publish);
     }catch{short(button,'Повторить')}finally{button.disabled=false}
   };
 }
 async function status(event){
   if(!visit)return;
   try{
     const r=await request('/visit',{sid:visit.sid,event},event==='hide');
     if(r.owner && event!=='hide')showTools();
     else if(!r.owner){document.getElementById('iz-owner')?.remove();document.getElementById('iz-panel')?.close()}
   }catch(e){
     if(e.message==='unauthorized'){document.getElementById('iz-owner')?.remove();document.getElementById('iz-panel')?.close();visit=null;try{sessionStorage.removeItem(sessionKey)}catch{}}
   }
 }
 function visible(){
   if(document.hidden||active)return;
   active=true;refresh();status('open');
 }
 function hidden(){if(active){active=false;status('hide')}}
 const node=(tag,cls,txt='')=>{const n=short(document.createElement(tag),txt);n.className=cls;return n};
 function link(p){
   const a=node('a','phone');a.href='tel:'+M.dial(p);
   a.append(node('strong','',M.fmt(p)),node('span','','Позвонить'));return a
 }
 function renderCard(block,item,old){
   let article;
   if(old){
     article=old;
     const title=article.querySelector('h3');
     if(title)short(title,item.name);
     article.querySelectorAll('details.contact-more,.contact-note').forEach(n=>n.remove());
   }else{
     article=node('article','contact'+(area==='bessarabia-online'?' card':''));
     article.append(node('h3','',item.name));
     block.append(article);
   }
   let phones=article.querySelector('.phones');
   if(!phones){phones=node('div','phones');article.append(phones)}
   if(item.note)phones.before(node('p','contact-note',item.note));
   phones.replaceChildren(...item.phones.map(link));
   return article;
 }
 function group(folder,block){
   if(!block)return;
   const edits=snap.changes.filter(c=>(c.old||c.item)?.folder===folder);
   if(!edits.length&&!block.querySelector('[data-iz-key]'))return;
   const cards=new Map();
   for(const card of block.querySelectorAll('article.contact')){
     const key=card.dataset.izKey||M.key(folder,[...card.querySelectorAll('a[href^="tel:"]')].map(a=>a.getAttribute('href')),card.querySelector('h3')?.textContent||'Контакт');
     cards.set(key,card);
   }
   // Remove dynamic cards deleted since this page was opened.
   for(const c of snap.changes)if(!c.item&&cards.has(c.id))cards.get(c.id).remove();
   for(const {item,id,old} of edits){
     const card=cards.get(id);
     if(!item||(!card&&old))continue;
     if(card?.dataset.izVersion===String(snap.version))continue;
     const next=renderCard(block,item,card);
     next.dataset.izKey=id;next.dataset.izVersion=String(snap.version);
   }
 }
 function emergency(){
   const f='ukrytia:emergency',root=document.querySelector('#emergency');
   if(!root)return;
   root.querySelectorAll('[data-iz-extra]').forEach(el=>el.remove());
   for(const c of snap.changes){
     if((c.old||c.item)?.folder!==f)continue;
     const {item,old}=c;
     const all=old?[...document.querySelectorAll('a[href^="tel:"]')].filter(a=>!a.closest('[data-iz-extra]')&&(a.dataset.izOriginal||M.code(M.norm(a.getAttribute('href'))))===old.keys[0]):[];
     for(const a of all){
       if(!item){(a.closest('.phone-action')||a).remove();continue}
       a.dataset.izOriginal=old.keys[0];a.href='tel:'+M.dial(item.phones[0]);
       if(a.querySelector('b,strong')){
         short(a.querySelector('b,strong'),M.fmt(item.phones[0]));
         if(a.querySelector('small, b + span'))short(a.querySelector('small, b + span'),item.name);
       }else short(a,M.fmt(item.phones[0]));
     }
     if(item&&(!old||item.phones.length>1||item.note||all.some(a=>a.closest('.duty')))){
       const wrap=node('div','duty-phones');wrap.dataset.izExtra='1';
       wrap.append(node('strong','',item.name),node('p','',item.note),...item.phones.slice(old?1:0).map(link));root.append(wrap);
     }
   }
 }
 function apply(){
   if(!snap.changes.length||!M)return;
   for(const el of document.querySelectorAll('[data-iz-folder]'))group(el.dataset.izFolder,el);
   if(area==='ukrytia')emergency();
   if(['transport','communal-services','products-food','recreation','zags'].includes(area)){
     for(const section of document.querySelectorAll('section.service,section.panel:not(#individual),section.trip-detail')){
       group(area+':'+(section.id||section.dataset.tripDetail||'main'),section.querySelector('.cards')||section);
     }
   }
 }
 window.IzDirectory={
   get changes(){return snap.changes},
   health:rows=>M.patchHealth(rows,snap.changes),
   extra:rows=>M.patchExtra(rows,snap.changes),
   bind(block,folder){if(block){block.dataset.izFolder=folder;group(folder,block)}}
 };
 document.addEventListener('visibilitychange',()=>document.hidden?hidden():visible());
 window.addEventListener('online',()=>{refresh();if(active)status('open')});
 window.addEventListener('pagehide',hidden);window.addEventListener('pageshow',visible);
 window.addEventListener('storage',e=>{if(e.key===cacheKey)publish(read('localStorage',cacheKey))});
 document.addEventListener('DOMContentLoaded',apply);
 if(document.readyState!=='loading')apply();
 visible();
 setInterval(()=>{if(active&&!document.hidden)status('pulse')},40000);
 setInterval(()=>{if(active)refresh()},90000);
})();
