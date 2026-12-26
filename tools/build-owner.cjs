// Offline build only. The worker imports this catalogue, the public page requests only corrections.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{chromium}=require('playwright');
const M=require('../directory-model.js');
process.chdir(path.resolve(__dirname,'..'));
const read=p=>fs.readFileSync(p,'utf8'),folders=[],records=[];
function folder(id,group,name,cities){
  if(folders.some(f=>f.id===id))throw Error('Repeated folder '+id);
  folders.push({id,group,name,...(cities?{cities}:{})});return id;
}
function card(f,name,phones,note='',city='Измаил',id,links=[]){
  phones=phones.map(M.norm);
  const k=id||M.key(f,phones,name);
  if(records.some(r=>r.id===k))throw Error('Repeated card '+f+' '+k);
  records.push({id:k,folder:f,name,phones,note,city,...(links.length?{links}:{})});
}
async function run(){
  const h=JSON.parse(read('health-care/data.json')),p=JSON.parse(read('health-care/pharmacies.json'));
  const categories=[...h.categories,...p.categories].filter(c=>!c.children&&!['96319','96323'].includes(c.id));
  for(const c of categories)folder(M.health(c.id),{doctors:'Врачи и здоровье',pharmacies:'Аптеки',education:'Образование',beauty:'Красота и уход',care:'Помощь и уход'}[c.branch]||'Здоровье',c.id==='20125'?'Ветеринары':c.name,c.branch==='doctors'?[...h.cityOrder,'Украина']:undefined);
  for(const r of [...h.records,...p.records]){
    const ids=[...new Set([...(r.categories||[]),r.category].map(id=>id==='96319'?(/Поликлиника/.test(r.name)?'96228':'96229'):id).filter(id=>categories.some(c=>c.id===id)))].map(M.health);
    if(!ids.length)throw Error('Unknown health category '+r.category);
    card(ids[0],r.name,r.phones,r.note||'',r.city,'health-'+r.id,ids.slice(1));
  }
  const source=read('services-masters/index.html');
  const {services,masters}=vm.runInNewContext(source.slice(source.indexOf('const contacts='),source.indexOf('const drawings='))+';({services,masters})',{}, {timeout:500});
  function people(section,parent=''){
    const f=folder(M.service(section.title,parent),parent?'Мастера':'Услуги',parent?parent+' / '+section.title:section.title);
    for(const person of section.people)card(f,person.name||'Контакт услуги',person.phones,person.note||section.desc||'');
  }
  services.forEach(s=>people(s));masters.forEach(s=>s.sub.forEach(a=>people(a,s.title)));
  const routes={'izmail-transfer':'Индивидуальный трансфер',moldova:'Молдова',romania:'Румыния',bulgaria:'Болгария',parcels:'Передача посылок'};
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();
    await page.route('**/*',r=>r.abort());
    for(const [slug,group] of Object.entries({'communal-services':'Коммунальные службы',transport:'Транспорт',recreation:'Отдых и жильё','products-food':'Продукты питания',zags:'ЗАГС'})){
      const html=read(slug+'/index.html');
      const result=await page.evaluate(html=>{
        const doc=new DOMParser().parseFromString(html,'text/html');
        return Array.from(doc.querySelectorAll('section.service,section.panel:not(#individual),section.trip-detail')).map(s=>({
          id:s.id||s.dataset.tripDetail||'main',title:s.querySelector('h2')?.textContent.trim()||s.getAttribute('aria-label'),
          rows:[...s.querySelectorAll('article.contact')].map(a=>({name:a.querySelector('h3')?.textContent.trim()||'Контакт',
            phones:[...a.querySelectorAll('a[href^="tel:"]')].map(t=>t.getAttribute('href')),
            note:a.querySelector('.contact-note,p')?.textContent.trim()||''}))
        }));
      },html);
      const seen=result.flatMap(x=>x.rows.flatMap(r=>r.phones)).length;
      console.log(slug,result.length,seen,'of',html.match(/href="tel:/g)?.length);
      for(const section of result){
        const f=folder(slug+':'+section.id,group,routes[section.id]||section.title||group);
        for(const row of section.rows)if(row.phones.length)card(f,row.name,row.phones,row.note);
      }
    }
  }finally{await browser.close()}
  const ferry=folder('bessarabia-online:border','Транспорт','Паромы и границы');
  for(const r of JSON.parse(read('bessarabia-online/data.json')).sections.border.cards)if(r.phones?.length)card(ferry,r.title,r.phones);
  const emergency=folder('ukrytia:emergency','Укрытия','Экстренные и дежурные службы');
  const numbers={112:'Единая экстренная помощь',101:'Спасатели и пожарные',103:'Скорая помощь',102:'Полиция',104:'Аварийная газовая','0484122242':'Дежурный горсовета','0484165577':'Дежурный горсовета'};
  for(const n of new Set([...read('ukrytia/index.html').matchAll(/href="tel:([^"]+)"/g)].map(m=>M.norm(m[1]))))card(emergency,numbers[n]||'Дежурная служба',[n]);
  console.log('folders',folders.length,'records',records.length,'max',...['phones','name','note','city'].map(k=>Math.max(...records.map(r=>r[k].length))));
  fs.writeFileSync('services/directory/catalog.mjs','export default '+JSON.stringify({folders,records})+';\n');
}
run().catch(e=>{console.error(e.message.slice(0,410));process.exitCode=1});
