(function(root){
  'use strict';
  const norm=p=>String(p).replace(/\D/g,'').replace(/^380(?=\d{9}$)/,'0');
  const dial=p=>/^\d{3,6}$/.test(p)?p:/^0\d{9}$/.test(p)?'+38'+p:'+'+p;
  const fmt=p=>/^0\d{9}$/.test(p)?'+380 '+p.slice(1,3)+' '+p.slice(3,6)+' '+p.slice(6,8)+' '+p.slice(8):
    /^373\d{8}$/.test(p)?'+373 '+p.slice(3,5)+' '+p.slice(5,8)+' '+p.slice(8):dial(p);
  // Only a stable catalogue key. This key never grants access.
  function code(s){let v=2166136261;for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),16777619);return (v>>>0).toString(36)}
  const service=(title,parent='')=>'services-masters:'+code(parent+'|'+title);
  const key=(folder,phones,title)=>'card-'+code([folder,phones.map(norm).join(','),title.trim()].join('|'));
  const health=id=>'health-care:'+id;
  const isHealth=r=>r.folder.startsWith('health-care:');
  function patchHealth(records,changes){
    const edits=new Map(changes.filter(r=>r.old&&isHealth(r.old)).map(r=>[r.id,r.item]));
    const list=records.filter(r=>!edits.has('health-'+r.id));
    for(const {id,item,old} of changes)if(item&&isHealth(item)){
      const base=old&&records.find(r=>'health-'+r.id===id);
      if(old&&!base)continue;
      const row={...base,id:base?base.id:id,category:base?base.category:item.folder.split(':')[1],
        name:item.name,note:item.note,city:item.city,phones:item.phones,managed:true};
      if(base?.name!==item.name||base?.note!==item.note){
        row.categoryDetails=undefined;
        if(base?.name!==item.name)row.specialties=undefined;
      }
      if(base&&base.phones.join(',')!==item.phones.join(',')){row.phoneLabel='';row.phoneNotes={}}
      list.push(row);
    }
    return list;
  }
  function patchExtra(records,changes){
    const omitted=new Set(),add=[];
    for(const {id,item,old} of [...changes,...(changes[0]?.linked||[])]){
      if(old)old.keys.forEach(k=>omitted.add(k));
      if(item&&!isHealth(item))for(const phone of item.phones){
        const route='/'+item.folder.split(':')[0]+'/';
        add.push({id:id+'-'+phone,name:item.name,phones:[phone],href:'tel:'+dial(phone),route,city:item.city,
          category:item.category||'',note:item.note,specialties:item.note});
      }
    }
    return !changes.length?records:records.filter(r=>!r.phones?.some(p=>omitted.has(code(norm(p))))).concat(add);
  }
  const api={norm,dial,fmt,service,key,health,patchHealth,patchExtra,code};
  if(typeof module!=='undefined')module.exports=api;
  else root.IzModel=api;
})(globalThis);
