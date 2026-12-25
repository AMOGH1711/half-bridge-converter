/* The storage of the web page without a browser: records are kept in memory and the last session in localStorage */
const box=new Map();globalThis.localStorage={getItem:(k)=>box.has(k)?box.get(k):null,setItem:(k,v)=>{box.set(k,v);}};
const load=(q)=>import('../app/js/core/vault.js?'+q);let ok=true;const t=(n,c,x)=>{if(!c)ok=false;console.log(c?'ok  ':'FAIL',n,c?'':JSON.stringify(x));};
const A=await load('a');await A.open();t('says that nothing outlives the visit',A.where()==='memory',A.where());
const src={id:'d1',curves:{coss:[[1,2],[3,4]]}};A.put('devices','d1',src);src.curves.coss[1][1]=9;t('a record is a copy',A.get('devices','d1').v.curves.coss[1][1]===4,A.get('devices','d1'));
const a=A.get('devices','d1'),b=A.put('devices','d1',{id:'d1',n:2});t('a change is newer and keeps the first date',b.t>a.t&&b.t0===a.t0,[a,b]);
A.put('devices','d9',{id:'d9'});A.put('devices','zz',{id:'zz'});const ids=A.replace('devices',[{id:'n1'}],new Set(['d1','d9']));t('saving deletes only what the program knew',!A.get('devices','d1')&&!A.get('devices','d9')&&!!A.get('devices','zz')&&!!A.get('devices','n1')&&ids.has('n1'),A.list('devices'));
A.remove('devices','zz');A.remove('devices','zz');t('a deletion',A.list('devices').map((r)=>r.id).join()==='n1',A.list('devices'));
A.put('session','last',{v:2});const B=await load('b');await B.open();t('the session is there at the next start',B.get('session','last')?.v.v===2,B.get('session','last'));t('and nothing else is',B.list('devices').length===0);
box.set('hb2-session','{"kind":"session"');const C=await load('c');await C.open();t('damaged storage is ignored',C.get('session','last')===null);
console.log(ok?'storage: all ok':'storage: FAILED');process.exit(ok?0:1);
