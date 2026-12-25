/* Nets, branch currents and trace expressions such as V(b,a)*I(Lk). Taken from version 1. */
import{lb}from'../engine/converter.js';

/* Every wire of the schematic belongs to one net and carries one branch current. */
export const NETS={vin:['Positive bus rail','p'],a:['Midpoint A of CB1 and CB2','p'],b:['Switch node B','p'],p1:['Transformer primary, after LK','p'],g1:['Gate of Q1, measured to PGND','p'],vb:['Bootstrap supply of the high-side driver (V_B pin), measured to PGND; V(vb,b) is the bootstrap voltage','p'],g2:['Gate of Q2','p'],pgnd:['Primary ground, the 0 V reference','p'],
  s1:['Secondary top, anode of D1','s'],s2:['Secondary bottom, anode of D2','s'],rect:['Rectifier output, input of L1','s'],out:['Converter output','s'],sgnd:['Secondary ground (centre tap), the 0 V reference','s']};
export const BRANCH={vin:['Vin','Source current, averaged over each switching period'],cb1:['Cb1','Bus capacitor CB1, positive when charging'],cb2:['Cb2','Bus capacitor CB2, positive when charging'],q1:['Q1','Q1 drain current'],q2:['Q2','Q2 drain current (negative = body diode)'],
  lk:['Lk','Transformer primary current, B to A'],lm:['Lm','Magnetizing current'],t1:['T1','Load current reflected to the primary winding'],d1:['D1','Rectifier diode D1'],d2:['D2','Rectifier diode D2'],l1:['L1','Output inductor'],c1:['C1','Output capacitor, positive when charging'],r1:['R1','Load current']};
export function inputCurrent(sim){
  const B=sim.B,n=B.n,T=sim.T,K=sim.done?sim.cycles:Math.floor(sim.tNow()/T+1e-6),y=new Float32Array(n);if(K<1)return y;
  const q=new Float64Array(K);for(let k=0;k<K;k++){const a=sim.cyc[k],b=k+1<K||sim.done?Math.min(n-1,sim.cyc[k+1]):n-1;let s=0;for(let i=a;i<b;i++)s+=(B.iq1[i]+B.iq1[i+1]+B.iq2[i]+B.iq2[i+1])*(B.t[i+1]-B.t[i]);q[k]=s/(4*T);}
  for(let i=0;i<n;i++){const u=B.t[i]/T-0.5,k=Math.floor(u);y[i]=k<0?q[0]*Math.max(0,B.t[i]/T*2):k>=K-1?q[K-1]:q[k]+(q[k+1]-q[k])*(u-k);}
  return y;
}
/* waveform of one net or branch; null when the running model does not have it */
export function baseSig(sim,key){
  const B=sim.B,n=B.n,av=sim.kind==='avg',vin=sim.P.vin,tr=sim.P.n,c=sim.__c||(sim.__c=new Map()),h=c.get(key);if(h&&h.n===n)return h.y;
  const mk=f=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=f(i);return a;};let y=null;
  switch(key){
    case'V:vin':y=mk(()=>vin);break;case'V:a':y=av?mk(()=>vin/2):mk(i=>vin/2+B.vm[i]);break;case'V:pgnd':case'V:sgnd':y=new Float32Array(n);break;
    case'V:out':y=B.vo;break;case'V:rect':y=B.vrect;break;case'I:l1':y=B.iL;break;case'I:c1':y=B.ic;break;case'I:r1':y=B.ir;break;
    case'I:vin':y=av?B.iq1:inputCurrent(sim);break;
    default:if(!av)switch(key){
      case'V:b':y=B.vds2;break;case'V:p1':y=mk(i=>vin/2+B.vm[i]+B.vx[i]);break;case'V:vb':if(sim.gs)y=mk(i=>B.vds2[i]+B.vbs[i]);break;case'V:g1':y=mk(i=>B.vds2[i]+B.vg1[i]);break;case'V:g2':y=B.vg2;break;
      case'V:s1':y=mk(i=>tr*B.vx[i]);break;case'V:s2':y=mk(i=>-tr*B.vx[i]);break;
      case'I:q1':y=B.iq1;break;case'I:q2':y=B.iq2;break;case'I:lk':y=B.ip;break;case'I:lm':y=B.im;break;case'I:t1':y=mk(i=>B.ip[i]-B.im[i]);break;
      case'I:d1':y=B.id1;break;case'I:d2':y=B.id2;break;
      case'I:cb1':case'I:cb2':{const I=baseSig(sim,'I:vin'),q=key==='I:cb1'?B.iq1:B.iq2;y=mk(i=>I[i]-q[i]);break;}
    }
  }
  c.set(key,{n,y});return y;
}
/* expressions: V(net), V(net,net), I(part), numbers with SPICE suffixes, + - * / ( ) and abs() */
const EXC=new Map();
export function parseEx(src){
  if(EXC.has(src))return EXC.get(src);
  let i=0;const s=src,ws=()=>{while(i<s.length&&/\s/.test(s[i]))i++;},fail=m=>{throw new Error(m);};
  const E=()=>{let a=T();for(;;){ws();const o=s[i];if(o==='+'||o==='-'){i++;a={o,a,b:T()};}else return a;}};
  const T=()=>{let a=F();for(;;){ws();const o=s[i];if(o==='*'||o==='/'){i++;a={o,a,b:F()};}else return a;}};
  const F=()=>{ws();const r=s.slice(i);if(!r)fail('the expression ends too early');
    if(r[0]==='-'){i++;return{o:'n',a:F()};}
    if(r[0]==='('){i++;const a=E();ws();if(s[i]!==')')fail('a closing bracket is missing');i++;return a;}
    let m=/^abs\(/i.exec(r);if(m){i+=4;const a=E();ws();if(s[i]!==')')fail('a closing bracket is missing');i++;return{o:'abs',a};}
    m=/^(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+)(meg|[kmunpµ])?/i.exec(r);if(m){i+=m[0].length;return{c:+m[1]*({meg:1e6,k:1e3,m:1e-3,u:1e-6,'µ':1e-6,n:1e-9,p:1e-12}[(m[2]||'').toLowerCase()]||1)};}
    m=/^([vi])\(\s*([a-z0-9_]+)\s*(?:,\s*([a-z0-9_]+)\s*)?\)/i.exec(r);if(m){i+=m[0].length;const k=m[1].toUpperCase(),x=m[2].toLowerCase(),y=m[3]&&m[3].toLowerCase();
      if(k==='I'){if(y||!BRANCH[x])fail(`there is no branch current I(${m[2]})`);return{s:'I:'+x};}
      if(!NETS[x])fail(`there is no net V(${m[2]})`);if(!y)return{s:'V:'+x};if(!NETS[y])fail(`there is no net V(${m[3]})`);
      if(NETS[x][1]!==NETS[y][1])fail('those nets are on opposite sides of the isolation, so their difference is undefined');return{o:'-',a:{s:'V:'+x},b:{s:'V:'+y}};}
    fail(`“${r.slice(0,12)}” is not understood`);};
  const a=E();ws();if(i<s.length)fail(`“${s.slice(i,i+12)}” is not understood`);EXC.set(src,a);return a;
}
export function evalEx(x,sim){
  const n=sim.B.n;if('c'in x)return{c:x.c,d:[0,0]};
  if(x.s){const y=baseSig(sim,x.s);return y?{y,d:x.s[0]==='V'?[1,0]:[0,1]}:null;}
  const a=evalEx(x.a,sim);if(!a)return null;const g=q=>q.y?i=>q.y[i]:()=>q.c;
  const out=(f,d,k)=>{if(k)return{c:f(0),d};const y=new Float32Array(n);for(let i=0;i<n;i++)y[i]=f(i);return{y,d};};const A=g(a);
  if(x.o==='n')return out(i=>-A(i),a.d,!a.y);if(x.o==='abs')return out(i=>Math.abs(A(i)),a.d,!a.y);
  const b=evalEx(x.b,sim);if(!b)return null;const Bf=g(b),k=!a.y&&!b.y;
  if(x.o==='*')return out(i=>A(i)*Bf(i),[a.d[0]+b.d[0],a.d[1]+b.d[1]],k);if(x.o==='/')return out(i=>A(i)/Bf(i),[a.d[0]-b.d[0],a.d[1]-b.d[1]],k);
  const d=!a.y&&!a.d[0]&&!a.d[1]?b.d:a.d;return x.o==='+'?out(i=>A(i)+Bf(i),d,k):out(i=>A(i)-Bf(i),d,k);
}
const UNITS={'1,0':'V','0,1':'A','1,1':'W','1,-1':'Ω','0,0':''};
export function trEval(e,sim){
  const c=sim.__x||(sim.__x=new Map()),h=c.get(e),n=sim.B.n;if(h&&h.n===n)return h;
  let r={n,y:null,u:''};try{const v=evalEx(parseEx(e),sim);if(v){r.y=v.y||new Float32Array(n).fill(v.c);r.u=UNITS[v.d.join(',')]??'';}}catch(err){r.err=err.message;}
  c.set(e,r);return r;
}
export function canonEx(e){return e.trim().replace(/([vi])\(\s*([a-z0-9_]+)\s*(?:,\s*([a-z0-9_]+)\s*)?\)/gi,(m,k,x,y)=>k.toUpperCase()==='I'?`I(${(BRANCH[x.toLowerCase()]||[x])[0]})`:`V(${x.toLowerCase()}${y?','+y.toLowerCase():''})`);}
export function statOf(s,a,b){let mx=-Infinity,mn=Infinity,q=0,q2=0,d=0;const i0=Math.max(1,lb(s.t,s.n,a)),i1=Math.min(s.n-1,lb(s.t,s.n,b));for(let i=i0;i<=i1;i++){const v=s.y[i-1],w=s.y[i],h=s.t[i]-s.t[i-1];if(w>mx)mx=w;if(w<mn)mn=w;q+=(v+w)*0.5*h;q2+=(v*v+v*w+w*w)/3*h;d+=h;}return{mx,mn,avg:d?q/d:NaN,rms:d?Math.sqrt(q2/d):NaN};}
export function valAt(s,t){const n=s.n;if(n<1)return NaN;const i=lb(s.t,n,t);if(i<=0)return s.y[0];if(i>=n)return s.y[n-1];const ta=s.t[i-1],tb=s.t[i];return tb>ta?s.y[i-1]+(s.y[i]-s.y[i-1])*(t-ta)/(tb-ta):s.y[i];}
