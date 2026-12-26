(()=>{
'use strict';
const make=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n};
const btn=(s,fn,cls='')=>{const n=make('button',cls,s);n.type='button';n.onclick=fn;return n};
const format=(ms,type='time')=>new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Kyiv',...(type==='time'?{hour:'2-digit',minute:'2-digit'}:type==='day'?{weekday:'short'}:{day:'numeric',month:'short'})}).format(new Date(ms));
const errors={forbidden:'Этот раздел доступен только владельцу.',unauthorized:'Вход устарел. Закройте и заново откройте приложение через Telegram.',duplicate:'Такой контакт с этим номером уже есть в категории.',invalid_contact:'Проверьте имя, город и номера. Укажите каждый номер отдельно.',conflict:'Список изменился. Откройте свежую версию перед сохранением.',not_found:'Эту запись уже удалили.'};
window.IzPanel=async(request,publish)=>{
  if(document.getElementById('iz-panel'))return;
  const dialog=make('dialog');dialog.id='iz-panel';dialog.setAttribute('aria-label','Управление справочником');
  const bar=make('div','iz-bar'),identity=make('div'),heading=make('h1','','Управление');
  identity.append(make('small','iz-tag','СПРАВОЧНИК ИЗМАИЛ'),heading);
  const close=btn('×',()=>{if(!dirty||confirm('Закрыть без сохранения?'))dialog.close()},'iz-close');
  close.setAttribute('aria-label','Закрыть');
  bar.append(identity,close);
  const nav=make('div','iz-tabs'),body=make('section','iz-body'),notice=make('div','iz-flash');
  notice.setAttribute('role','status');dialog.append(bar,nav,notice,body);
  document.body.append(dialog);
  const flash=(text='',bad=false)=>{notice.textContent=text;notice.classList.toggle('bad',bad)};
  let data,folderId='',query='',dirty=false,pending=false,tab='contacts',serial=0,scroll=0;
  const selectContacts=btn('Контакты',()=>switchTo('contacts'));
  const selectStats=btn('Посещения',()=>switchTo('stats'));
  nav.append(selectContacts,selectStats);
  function selectTab(t){
    tab=t;flash();dirty=false;body.replaceChildren();body.scrollTop=0;
    selectContacts.setAttribute('aria-pressed',String(t==='contacts'));selectStats.setAttribute('aria-pressed',String(t==='stats'));
    nav.hidden=t==='edit';heading.textContent='Управление';serial++;
  }
  dialog.addEventListener('close',()=>{serial++;dialog.remove()});
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!pending)(tab==='edit'?back():close.click())});
  dialog.showModal();
  function problem(error){
    flash(errors[error.message]||'Нет ответа от сервера. Проверьте соединение и повторите.',true);
  }
  async function switchTo(t){
    selectTab(t);
    const current=serial;
    body.append(make('div','iz-muted','Загружаем…'));
    try{
      const result=await request(t==='contacts'?'/panel':'/stats',{});
      if(current!==serial)return;
      body.replaceChildren();
      if(t==='stats')stats(result);
      else{data=result;publish(result);list()}
    }catch(e){
      if(current!==serial)return;
      problem(e);body.replaceChildren(btn('Обновить',()=>switchTo(t),'iz-secondary'));
    }
  }
  const records=()=>{
    const rows=new Map(data.records.map(r=>[r.id,r]));
    for(const {id,item} of data.changes){
      if(!item)rows.delete(id);else rows.set(id,{...rows.get(id),...item,id});
    }
    return [...rows.values()];
  };
  const category=id=>data.folders.find(f=>f.id===id);
  function choose(items,selected,label){
    const el=make('select');el.setAttribute('aria-label',label);
    for(const [v,text] of items)el.add(new Option(text,v));
    el.value=selected;return el;
  }
  function folders(all,selected){
    const placeholder=all?'Все категории':'Найти категорию';
    const label=make('span','',category(selected)?.name||placeholder);
    const el=btn('',openPicker,'iz-folder');
    el.value=selected;el.setAttribute('aria-haspopup','dialog');
    el.append(label,make('span','iz-glass'));
    function openPicker(){
      const picker=make('dialog','iz-picker'),head=make('div','iz-bar');
      picker.setAttribute('aria-label','Выбор категории');
      const dismiss=btn('×',()=>picker.close(),'iz-close');
      dismiss.setAttribute('aria-label','Закрыть выбор категорий');
      head.append(make('h2','','Выберите категорию'),dismiss);
      const input=make('input'),results=make('div','iz-matches'),status=make('small','iz-count');
      input.type='search';input.autocomplete='off';input.autofocus=true;input.spellcheck=false;
      input.enterKeyHint='search';input.placeholder='Например, МРТ';input.setAttribute('aria-label','Поиск категории');
      status.setAttribute('role','status');
      picker.append(head,input,status,results);dialog.append(picker);
      const normalize=s=>s.toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\./g,'').trim();
      const entries=data.folders.map(f=>({...f,key:normalize(f.name),section:normalize(f.group)}));
      function select(f){
        picker.close();
        if(el.value===f.id)return;
        el.value=f.id;label.textContent=f.name;
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
      }
      function render(){
        const term=normalize(input.value).replace(/^mrt$/,'мрт');
        const terms=term.split(/\s+/);
        const rank=f=>f.key===term?0:f.key.startsWith(term)?1:f.key.includes(term)?2:3;
        const found=entries.filter(f=>terms.every(t=>f.key.includes(t)||f.section.includes(t)));
        if(term)found.sort((a,b)=>rank(a)-rank(b));
        status.textContent=found.length?'Категорий · '+found.length:'Ничего не найдено. Попробуйте другое название.';
        if(all&&!term)found.unshift({id:'',name:placeholder});
        const rows=found.map(f=>{
          const row=btn('',()=>select(f),'iz-match'),text=make('span');
          text.append(make('b','',f.name));if(f.group)text.append(make('small','',f.group));
          row.append(text);
          if(f.id===el.value){row.setAttribute('aria-current','true');row.append(make('span','iz-online','✓'))}
          return row;
        });
        results.replaceChildren(...rows);results.scrollTop=0;
      }
      input.oninput=render;
      picker.onkeydown=e=>{
        if(e.isComposing)return;
        if(e.key==='Enter'&&e.target===input){
          e.preventDefault();
          if(input.value.trim())results.firstElementChild?.click();
        }else if((e.key==='ArrowDown'||e.key==='ArrowUp')&&(e.target===input||results.contains(e.target))){
          e.preventDefault();
          if(e.key==='ArrowDown')(e.target===input?results.firstElementChild:e.target.nextElementSibling)?.focus();
          else if(e.target!==input)(e.target.previousElementSibling||input).focus();
        }
      };
      const viewport=window.visualViewport;
      function fit(){
        picker.style.setProperty('--visible',Math.round(viewport?.height||window.innerHeight)+'px');
        picker.style.setProperty('--offset',Math.round(viewport?.offsetTop||0)+'px');
      }
      const closePicker=()=>picker.close();
      viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);
      dialog.addEventListener('close',closePicker,{once:true});
      picker.onclose=()=>{
        viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit);
        dialog.removeEventListener('close',closePicker);
        picker.remove();
      };
      picker.oncancel=e=>{e.preventDefault();e.stopPropagation();picker.close()};
      render();fit();picker.showModal();input.focus();
    }
    return el;
  }
  function list(message=''){
    selectTab('contacts');flash(message);
    const all=records(),filter=folders(true,folderId),top=make('div','iz-tools'),add=btn('＋ Добавить контакт',()=>edit(null),'iz-primary');
    const search=make('input');search.type='search';search.placeholder='Имя, номер или категория';search.value=query;
    search.setAttribute('aria-label','Поиск контактов');
    top.append(search,filter,add);
    const hint=make('div','iz-meta'),rows=make('div','iz-list');body.append(top,hint,rows);
    let limit=35;
    const norm=v=>v.toLocaleLowerCase().replace(/ё/g,'е');
    function show(){
      const terms=norm(query.trim()).split(/\s+/);
      const found=all.slice().sort((a,b)=>Number(b.id.startsWith('added-'))-Number(a.id.startsWith('added-'))).filter(c=>{
        const keys=[c.folder,...c.links||[]];
        if(folderId&&!keys.includes(folderId))return false;
        const content=norm([c.name,c.note,c.city,...c.phones,...keys.map(id=>category(id)?.name+' '+category(id)?.group)].join(' '));
        const digits=query.replace(/\D/g,'').replace(/^380/,'0');
        return terms.every(t=>content.includes(t))||(digits.length>=3&&c.phones.some(p=>p.includes(digits)));
      });
      hint.textContent=found.length?'Контактов · '+found.length:'Здесь пока нет контактов';
      rows.replaceChildren();
      for(const r of found.slice(0,limit)){
        const b=btn('',()=>edit(r),'iz-row'),info=make('span');
        info.append(make('small','',category(r.folder).name+' · '+r.city),make('b','',r.name),make('span','iz-numbers',r.phones.map(IzModel.fmt).join('   ·   ')||'Добавить телефон'));
        b.append(info,make('span','iz-arr','›'));rows.append(b);
      }
      if(found.length>limit)rows.append(btn('Показать ещё',()=>{limit+=35;show()},'iz-secondary'));
    }
    filter.onchange=()=>{folderId=filter.value;limit=35;show()};
    search.oninput=()=>{query=search.value;limit=35;show()};
    show();body.scrollTop=scroll;
  }
  function back(){if(!pending&&(!dirty||confirm('Вернуться без сохранения?')))list()}
  function edit(row){
    scroll=body.scrollTop;selectTab('edit');
    heading.textContent=row?'Изменить контакт':'Новый контакт';
    const form=make('form','iz-form');body.append(btn('‹  К контактам',back,'iz-link'),form);
    function field(label,input){
      const wrap=make('label','iz-label');wrap.append(make('span','',label),input);form.append(wrap);return input;
    }
    const folder=field('Категория',folders(false,row?.folder||folderId));
    folder.disabled=!!row;
    if(row?.links?.length)form.append(make('small','iz-muted','Общая карточка. Изменения затронут также '+row.links.map(f=>category(f).name).join(', ')+'.'));
    const name=field('Название или имя',make('input'));name.required=true;name.maxLength=140;name.value=row?.name||'';name.placeholder='Например, семейный врач';
    let city=field('Город',make('input'));
    function mountCity(){
      const val=city.value||row?.city||'Измаил',cities=category(folder.value)?.cities;
      const next=cities?choose([...new Set([...cities,...(row?[row.city]:[])])].map(v=>[v,v]),cities.includes(val)||row?val:'Измаил','Город'):make('input');
      if(!cities){next.value=val;next.maxLength=100}
      city.replaceWith(next);city=next;
    }
    mountCity();folder.onchange=mountCity;
    const numbers=make('div','iz-phones');
    form.append(make('b','','Телефоны'),numbers);
    function line(p=''){
      const wrap=make('div','iz-phone'),inp=make('input');inp.type='tel';inp.maxLength=26;inp.placeholder='0XX XXX XX XX';inp.value=p?IzModel.dial(p):'';
      inp.setAttribute('aria-label','Номер телефона');inp.required=true;
      const minus=btn('−',()=>{if(numbers.children.length===1)inp.value='';else wrap.remove();dirty=true},'iz-close');
      minus.setAttribute('aria-label','Убрать этот номер');wrap.append(inp,minus);numbers.append(wrap);return inp;
    }
    (row?.phones.length?row.phones:['']).forEach(p=>line(p));
    form.append(btn('＋ Ещё один номер',()=>{if(numbers.children.length<16)line().focus()},'iz-link'));
    const note=field('Примечание',make('textarea'));note.maxLength=800;note.rows=3;note.value=row?.note||'';note.placeholder='Адрес, график или описание';
    const save=make('button','iz-primary',row?'Сохранить изменения':'Добавить в справочник');save.type='submit';form.append(save);
    form.oninput=()=>{dirty=true};
    form.onsubmit=e=>{e.preventDefault();commit(false)};
    let del;
    if(row){
      const confirmBox=make('div','iz-confirm');confirmBox.hidden=true;
      del=btn('Удалить контакт',()=>{confirmBox.hidden=false;del.hidden=true;confirmBox.scrollIntoView({block:'nearest'})},'iz-danger');
      confirmBox.append(make('b','','Удалить «'+row.name+'» из справочника?'),make('span','',row.phones.map(IzModel.fmt).join(', ')),
        btn('Да, удалить',()=>commit(true),'iz-danger'),btn('Отмена',()=>{confirmBox.hidden=true;del.hidden=false},'iz-secondary'));
      form.append(del,confirmBox);
    }
    async function commit(remove){
      if(pending)return;
      if(!remove&&!folder.value){flash('Выберите категорию для контакта.',true);folder.focus();return}
      const phones=Array.from(numbers.querySelectorAll('input'),el=>el.value.trim());
      if(!remove&&(!name.value.trim()||phones.some(p=>!p))){flash('Заполните название и номера телефонов.',true);return}
      pending=true;flash('Сохраняем…');form.inert=true;close.disabled=true;
      try{
        const result=await request(remove?'/delete':'/save',{id:row?.id,version:data.version,item:remove?undefined:{folder:folder.value,name:name.value,city:city.value,note:note.value,phones}});
        Object.assign(data,result);publish(result);
        if(!row||!remove&&query){folderId=folder.value;scroll=0;query=''}
        list(remove?'Контакт удалён':'Контакт сохранён');
      }catch(e){
        problem(e);
        if(e.message==='conflict'||e.message==='not_found')notice.append(btn('Обновить список',()=>switchTo('contacts'),'iz-link'));
      }finally{pending=false;close.disabled=false;form.inert=false}
    }
  }
  function stats(s){
    const range=make('div','iz-range');
    range.append(make('b','',format(s.days[0].day,'date')+' — '+format(s.days.at(-1).day,'date')),btn('Обновить',()=>switchTo('stats'),'iz-link'));
    const metrics=make('div','iz-metrics');
    for(const [value,label] of [[s.users,'Посетители'],[s.views,'Входы'],[s.online,'Сейчас']]){
      const cell=make('div');cell.append(make('strong','',String(value)),make('small','',label));metrics.append(cell);
    }
    const chart=make('div','iz-chart'),max=Math.max(...s.days.map(d=>d.views),1);
    for(const d of s.days){
      const col=make('div'),bar=make('i');bar.style.height=(d.views/max*76+2)+'px';
      col.append(make('b','',String(d.views)),bar,make('small','',format(d.day,'day')));chart.append(col);
    }
    body.append(range,metrics,make('h2','','Входы за 7 дней'),chart,make('div','iz-muted','Время Киева. Учитываются подтверждённые открытия в Telegram. Последняя активность не означает прочтение.'),make('h2','','Последние посещения'));
    if(!s.recent.length)body.append(make('div','iz-muted','За этот период ещё нет посещений.'));
    for(const r of s.recent){
      const b=make('div','iz-person'),copy=make('div'),live=!r.hidden&&s.now-r.last<95000;
      const state=live?'В приложении':r.hidden?'Скрыто в '+format(r.hidden):'Активность в '+format(r.last);
      copy.append(make('b','',r.name),make('small','',[r.username?'@'+r.username:'',format(r.started,'date')+' в '+format(r.started)].filter(Boolean).join(' · ')),make('span',live?'iz-online':'',state));
      b.append(make('span','iz-initial',Array.from(r.name)[0].toUpperCase()),copy);body.append(b);
    }
    body.append(make('p','iz-muted','До 80 последних входов. «Скрыто» означает сворачивание, переход или закрытие. При потере связи указана последняя активность.'));
  }
  await switchTo('contacts');
};
})();
