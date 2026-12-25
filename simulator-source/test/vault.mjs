/* The storage of the web page against a stand-in database, with several devices */
const mk=()=>{const docs=new Map(),snap=(p)=>({id:p.split('/').pop(),exists:docs.has(p),data:()=>docs.get(p),metadata:{fromCache:false}});const doc=(p)=>({set:async(b)=>{docs.set(p,JSON.parse(JSON.stringify(b)));},delete:async()=>{docs.delete(p);},onSnapshot:(n)=>{setTimeout(()=>n(snap(p)),5);return()=>{};}});
return{docs,db:{doc,collection:(c)=>({doc:(id)=>doc(c+'/'+id),onSnapshot:(n)=>{setTimeout(()=>n({docs:[...docs.keys()].filter(k=>k.startsWith(c+'/')).map(snap),metadata:{fromCache:false}}),5);return()=>{};}})}};};
const R=mk(),use=async(n)=>n==='db'?R.db:{id:async()=>'u1'};
globalThis.localStorage={getItem:()=>null,setItem(){throw 1}};
const load=(q)=>import('../app/js/core/vault.js?'+q),wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const A=await load('a'),B=await load('b');let ok=true;const t=(n,c,x)=>{if(!c)ok=false;console.log(c?'ok  ':'FAIL',n,c?'':JSON.stringify(x));};
await A.open();await B.open();
A.put('devices','d1',{id:'d1',curves:{coss:[[1,2],[3,4]]}});await A.connect(use,{before(){},change(){}});await wait(400);while(A.pending())await wait(50);
t('device written',R.docs.size===1,[...R.docs.keys()]);
let ch=null;await B.connect(use,{before(){},change:(c)=>{ch=[...c];}});t('second device gets it',ch.includes('devices')&&B.get('devices','d1').v.curves.coss[1][1]===4,ch);
B.put('devices','d1',{id:'d1',n:2});B.put('projects','p x/ü',{name:'x',doc:{}});await wait(400);while(B.pending())await wait(50);
const C=await load('c');await C.open();C.put('devices','d1',{id:'d1',old:1});C.get('devices','d1').t=5;C.get('devices','d1').s=0;await C.connect(use,{before(){},change(){}});t('newer version wins over an older local one',C.get('devices','d1').v.n===2,C.get('devices','d1'));t('odd ids survive',!!C.get('projects','p x/ü'),C.list('projects'));
C.remove('devices','d1');await wait(400);while(C.pending())await wait(50);const D=await load('d');await D.open();D.put('devices','d1',{id:'d1'});D.get('devices','d1').t=7;D.get('devices','d1').s=1;D.put('devices','d9',{id:'d9'});D.get('devices','d9').s=1;await D.connect(use,{before(){},change(){}});
t('a deletion reaches the other device',!D.get('devices','d1'),D.get('devices','d1'));t('something only missing there is kept and sent again',!!D.get('devices','d9'));await wait(400);while(D.pending())await wait(50);t('…sent',R.docs.has('data/users/u1/lists/devices/d9'),[...R.docs.keys()]);
const had=new Set(['d9']);D.put('devices','zz',{id:'zz'});const ids=D.replace('devices',[{id:'n1'}],had);t('saving deletes only what the program knew',!D.get('devices','d9')&&!!D.get('devices','zz')&&!!D.get('devices','n1')&&ids.has('n1'));
D.put('session','last',{v:2});await wait(100);t('the session waits',D.pending()>0);D.hurry();await wait(100);while(D.pending())await wait(20);t('session written at once when the page is hidden',R.docs.has('data/users/u1/session'),[...R.docs.keys()]);
D.put('projects','big',{doc:'x'.repeat(3e5)});await wait(500);t('too large stays here',!!D.get('projects','big')&&![...R.docs.keys()].some(k=>k.endsWith('/big')));
console.log(ok?'storage: all ok':'storage: FAILED');process.exit(ok?0:1);
