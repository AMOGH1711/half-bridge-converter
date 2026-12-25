/* Taken unchanged from version 1; the datasheet reading, the checks for missing data and the body-diode, thermal and
   loss options are in device.js. */
/* ===================== MOSFET datasheet model (behavioural, after Appendix A of the gate-charge PDF) =====================
   Device data are kept in datasheet units with a source tag per value. fit() turns them into a SI model:
   CGS constant; CGD(vdg) = C0 for vdg <= 0, C0/(1+vdg/Vk)^2 above (or a digitized Crss curve);
   CDS(v) = C1/(1+v/V1)^m + C2 (or a digitized Coss - Crss curve); channel ich = Isat(vgs) tanh(vds/(Rch Isat)),
   Isat = K (s ln(1+exp((vgs-Vt)/s)))^2. transient() solves a clamped-inductive switching cell implicitly. */
const MOSM=(()=>{
const SRC={ds:'Datasheet',curve:'Curve data',dist:'Distributor listing',web:'Web search',est:'Estimated',asm:'Assumption',user:'User entry',fit:'Model fit'};
/* key: [label, unit, group, SI scale] */
const SPEC={
 vds:['Drain-source breakdown V<sub>(BR)DSS</sub>','V','rat',1],vgsMax:['Gate-source voltage, max','V','rat',1],
 idC25:['Continuous drain current, T<sub>C</sub> = 25 °C','A','rat',1],idC100:['Continuous drain current, T<sub>C</sub> = 100 °C','A','rat',1],
 idPulse:['Pulsed drain current','A','rat',1],tjMax:['Junction temperature, max','°C','rat',1],rthjc:['Thermal resistance R<sub>θJC</sub>','K/W','rat',1],
 vth:['Gate threshold V<sub>GS(th)</sub>, typ','V','sta',1],vthMin:['Gate threshold, min','V','sta',1],vthMax:['Gate threshold, max','V','sta',1],
 ith:['Threshold test current','µA','sta',1e-6],rdsTyp:['R<sub>DS(on)</sub> typ, 25 °C','mΩ','sta',1e-3],rdsMax:['R<sub>DS(on)</sub> max, 25 °C','mΩ','sta',1e-3],
 rdsHot:['R<sub>DS(on)</sub> typ at 150 °C','mΩ','sta',1e-3],gfs:['Transconductance g<sub>fs</sub>','S','sta',1],gfsId:['g<sub>fs</sub> test current','A','sta',1],
 rg:['Internal gate resistance R<sub>G,int</sub>','Ω','sta',1],
 capV:['Capacitance test V<sub>DS</sub>','V','cap',1],ciss:['Input capacitance C<sub>iss</sub>','pF','cap',1e-12],coss:['Output capacitance C<sub>oss</sub>','pF','cap',1e-12],
 crss:['Reverse transfer capacitance C<sub>rss</sub>','pF','cap',1e-12],qoss:['Output charge Q<sub>oss</sub>','nC','cap',1e-9],qossV:['Q<sub>oss</sub> test voltage','V','cap',1],
 coTr:['Time-related C<sub>o(tr)</sub> / C<sub>oss,eq</sub>','pF','cap',1e-12],coEr:['Energy-related C<sub>o(er)</sub>','pF','cap',1e-12],coV:['C<sub>o(tr)</sub>, C<sub>o(er)</sub> range 0 to','V','cap',1],
 eoss:['Output energy E<sub>oss</sub>','µJ','cap',1e-6],eossV:['E<sub>oss</sub> test voltage','V','cap',1],
 qVdd:['Gate-charge test V<sub>DD</sub>','V','gq',1],qId:['Gate-charge test I<sub>D</sub>','A','gq',1],qVgs:['Gate-charge test V<sub>GS</sub> end','V','gq',1],
 qg:['Total gate charge Q<sub>G</sub>','nC','gq',1e-9],qgs:['Gate-source charge Q<sub>GS</sub>','nC','gq',1e-9],qgd:['Gate-drain charge Q<sub>GD</sub>','nC','gq',1e-9],
 qsw:['Switching charge Q<sub>sw</sub>','nC','gq',1e-9],qgth:['Charge to threshold Q<sub>G(th)</sub>','nC','gq',1e-9],vpl:['Gate plateau voltage V<sub>pl</sub>','V','gq',1],
 tdon:['Turn-on delay t<sub>d(on)</sub>','ns','sw',1e-9],tr:['Rise time t<sub>r</sub>','ns','sw',1e-9],tdoff:['Turn-off delay t<sub>d(off)</sub>','ns','sw',1e-9],tf:['Fall time t<sub>f</sub>','ns','sw',1e-9],
 vsd:['Body diode V<sub>SD</sub>','V','bd',1],trr:['Body diode t<sub>rr</sub>','ns','bd',1e-9],qrr:['Body diode Q<sub>rr</sub>','nC','bd',1e-9],
};
const GROUPS=[['rat','Ratings and thermal'],['sta','Static'],['cap','Capacitances and output charge'],['gq','Gate charge'],['sw','Switching times (datasheet test circuit)'],['bd','Body diode']];
const v=(d,k)=>{const e=d.p&&d.p[k];return e&&Number.isFinite(e.v)?e.v:undefined;};
const si=(d,k)=>{const x=v(d,k);return x===undefined?undefined:x*SPEC[k][3];};

/* ---------- capacitance models ---------- */
function cgdA(C0,Vk){return{kind:'a',C0,Vk,c:x=>x<=0?C0:C0/((1+x/Vk)**2),q:x=>x<=0?C0*x:C0*x/(1+x/Vk)};}
function cdsA(C1,V1,C2,m){return m===1?{kind:'a',C1,V1,C2,m,c:x=>x<=0?C1+C2:C1/(1+x/V1)+C2,q:x=>x<=0?(C1+C2)*x:C1*V1*Math.log1p(x/V1)+C2*x}
  :{kind:'a',C1,V1,C2,m,c:x=>x<=0?C1+C2:C1/((1+x/V1)**2)+C2,q:x=>x<=0?(C1+C2)*x:C1*x/(1+x/V1)+C2*x};}
/* Tabulated from digitized points [[V, F], ...] (log-log interpolation), integrated on a dense grid. accC is used for x < 0. */
function capTab(pts,accC,Vtop){
  const P=pts.filter(p=>p[0]>0&&p[1]>0).sort((a,b)=>a[0]-b[0]);if(P.length<2)return null;
  const Ci=x=>{if(x<=P[0][0])return P[0][1];const n=P.length;if(x>=P[n-1][0])return P[n-1][1]*Math.sqrt(P[n-1][0]/x);
    let i=1;while(P[i][0]<x)i++;const a=P[i-1],b=P[i],f=Math.log(x/a[0])/Math.log(b[0]/a[0]);return Math.exp(Math.log(a[1])+f*Math.log(b[1]/a[1]));};
  const N=800,T=Math.max(Vtop,P[P.length-1][0])*1.6,g=new Float64Array(N+1),cg=new Float64Array(N+1),qg=new Float64Array(N+1);
  for(let j=0;j<=N;j++){g[j]=T*(j/N)**2;cg[j]=Ci(g[j]);if(j)qg[j]=qg[j-1]+0.5*(cg[j]+cg[j-1])*(g[j]-g[j-1]);}
  const c0=accC??cg[0];
  const loc=x=>{const u=Math.sqrt(x/T)*N;const j=Math.min(N-1,Math.floor(u));return[j,u-j];};
  return{kind:'t',pts:P,c:x=>{if(x<=0)return c0;if(x>=T)return cg[N];const[j,f]=loc(x);return cg[j]+f*(cg[j+1]-cg[j]);},
    q:x=>{if(x<=0)return c0*x;if(x>=T)return qg[N]+cg[N]*(x-T);const[j]=loc(x);const xa=g[j];return qg[j]+0.5*(cg[j]+Ci(x))*(x-xa);}};
}
const energy=(cm,V)=>{let e=0;const N=400;for(let j=0;j<N;j++){const a=V*j/N,b=V*(j+1)/N;e+=0.5*(a*cm.c(a)+b*cm.c(b))*(b-a);}return e;};
function bisect(f,a,b,n=80){let fa=f(a),fb=f(b);if(!(fa*fb<=0))return NaN;for(let i=0;i<n;i++){const m=0.5*(a+b),fm=f(m);if(fa*fm<=0){b=m;fb=fm;}else{a=m;fa=fm;}}return 0.5*(a+b);}
const logBisect=(f,a,b)=>{const r=bisect(u=>f(Math.exp(u)),Math.log(a),Math.log(b));return Number.isFinite(r)?Math.exp(r):NaN;};
const sp=x=>x>30?x:x<-30?Math.exp(x):Math.log1p(Math.exp(x));

/* ---------- fit ---------- */
function fit(d,opt={}){
  const rep=[],notes=[],tech=d.tech||'lv';
  const add=(k,label,target,got,unit,how)=>rep.push({k,label,target,got,unit,how});
  const capV=v(d,'capV')??(v(d,'vds')?Math.min(100,0.5*v(d,'vds')):100);
  const qVdd=v(d,'qVdd')??Math.min(capV*1.25,0.8*(v(d,'vds')||capV)),qId=v(d,'qId')??((v(d,'idC25')||20)/2),qVgs=v(d,'qVgs')??10;
  if(v(d,'qVdd')===undefined)notes.push(`Gate-charge test V<sub>DD</sub> not given; ${qVdd} V assumed.`);
  if(v(d,'qId')===undefined)notes.push(`Gate-charge test I<sub>D</sub> not given; ${qId.toPrecision(3)} A assumed.`);
  const QGD=si(d,'qgd'),QG=si(d,'qg'),QGS=si(d,'qgs');
  const Rch=si(d,'rdsTyp')??(si(d,'rdsMax')?si(d,'rdsMax')/1.2:0.05),thrQ=Math.max(1,2*qId*Rch);
  let Ciss=si(d,'ciss'),Crss=si(d,'crss'),Coss=si(d,'coss');
  let Vpl=v(d,'vpl'),vplSrc='ds';
  if(Vpl===undefined&&QGS&&Ciss){Vpl=QGS/Ciss;vplSrc='est';notes.push(`Plateau voltage not listed; estimated as Q<sub>GS</sub>/C<sub>iss</sub> = ${Vpl.toFixed(2)} V.`);}
  if(Vpl===undefined){Vpl=(v(d,'vth')||3)+1.2;vplSrc='asm';notes.push(`Plateau voltage assumed V<sub>GS(th)</sub> + 1.2 V = ${Vpl.toFixed(2)} V.`);}
  const curves=d.curves||{};
  /* CGD */
  let cgd,cgdHow,cgdSolve=null;
  const ptsF=(arr)=>arr&&arr.length>=3?arr.map(p=>[p[0],p[1]*1e-12]):null;
  const crssPts=ptsF(curves.crss);
  if(crssPts){
    let acc=crssPts[0][1];
    if(QG&&Ciss)acc=Math.max(acc,(QG-(QGS||0)-(QGD||0))/Math.max(1,qVgs-Vpl)-(Ciss-(Crss||crssPts[0][1])));
    cgd=capTab(crssPts,acc,Math.max(qVdd,capV));cgdHow='curve';
  }else if(QGD&&(Crss||(QG&&Ciss&&QGS))){
    const Vq=qVdd-Vpl,ends=Math.max(0.2,Vpl-thrQ);
    if(Crss){
      cgdSolve=T=>{const f=Vk=>{const C0=Crss*(1+capV/Vk)**2;return C0*Vq/(1+Vq/Vk)+C0*ends-T;};let Vk=logBisect(f,0.02,1e5);if(!Number.isFinite(Vk))return null;return cgdA(Crss*(1+capV/Vk)**2,Vk);};
      cgdHow='Crss + QGD';
    }else{
      const C0=Math.max(0.03*Ciss,(QG-QGS-QGD)/Math.max(1,qVgs-Vpl)-Ciss*0.97);
      cgdSolve=T=>{let c0=C0,Qh=T-c0*ends;if(Qh<=0.05*T){c0=0.6*T/ends;Qh=T-c0*ends;}const Vk=c0*Vq>Qh?Vq/(c0*Vq/Qh-1):Vq;return cgdA(c0,Vk);};
      cgdHow='QGD + QG (Crss not listed)';notes.push('C<sub>rss</sub> not listed: the accumulation value of C<sub>GD</sub> is estimated from Q<sub>G</sub> above the plateau, and its voltage dependence from Q<sub>GD</sub>.');
    }
    cgd=cgdSolve(QGD);
    if(!cgd){cgd=cgdA(Crss*121,10);cgdSolve=null;cgdHow='assumed shape';notes.push('C<sub>rss</sub> and Q<sub>GD</sub> could not both be met; V<sub>k</sub> = 10 V assumed.');}
  }else{
    const C0=Crss?Crss*121:(Ciss?0.1*Ciss:500e-12);cgd=cgdA(C0,10);cgdHow='assumed shape';notes.push('Not enough data for C<sub>GD</sub>: shape assumed (V<sub>k</sub> = 10 V).');
  }
  const crssM=cgd.c(capV);
  if(!Ciss&&QGS)Ciss=QGS/Vpl;
  const CGS=Math.max(1e-12,(Ciss||1e-9)-crssM);
  /* CDS */
  const cossPts=ptsF(curves.coss);
  let cds,cdsHow;
  const QossT=si(d,'qoss')??(si(d,'coTr')!==undefined?si(d,'coTr')*(v(d,'coV')||capV):undefined);
  const QossV=si(d,'qoss')!==undefined?(v(d,'qossV')||capV):(v(d,'coV')||capV);
  const EossT=si(d,'eoss')??(si(d,'coEr')!==undefined?0.5*si(d,'coEr')*(v(d,'coV')||capV)**2:undefined);
  const EossV=si(d,'eoss')!==undefined?(v(d,'eossV')||capV):(v(d,'coV')||capV);
  if(cossPts){
    const pts=cossPts.map(([x,c])=>[x,Math.max(c*0.02,c-cgd.c(x))]);cds=capTab(pts,null,Math.max(qVdd,capV,QossV||0));cdsHow='curve';
  }else{
    const Cds=Math.max(1e-13,(Coss||(Ciss||1e-9)*0.06)-crssM);
    const qT=QossT!==undefined?QossT-cgd.q(QossV):undefined,eT=EossT!==undefined?EossT-energy(cgd,EossV):undefined;
    if(qT>0&&eT>0){
      const sol=V1=>{const u=capV/V1,a1=1/((1+u)**2),uq=QossV/V1,b1=QossV/(1+uq);// [a1 1; b1 QossV] [C1 C2] = [Cds qT]
        const det=a1*QossV-b1;const C1=(Cds*QossV-qT)/det,C2=(a1*qT-b1*Cds)/det;return{C1,C2};};
      const err=V1=>{const{C1,C2}=sol(V1);if(!(C1>0&&C2>=0))return NaN;return energy(cdsA(C1,V1,C2,2),EossV)-eT;};
      let best=null;let prev=null;for(let i=0;i<=120;i++){const V1=0.02*Math.pow(2e4,i/120),e=err(V1);if(Number.isFinite(e)){if(prev&&prev.e*e<=0){const r=bisect(err,prev.V1,V1);if(Number.isFinite(r)){best=r;break;}}prev={V1,e};}}
      if(best){const{C1,C2}=sol(best);cds=cdsA(C1,best,C2,2);cdsHow='Coss + Qoss + Eoss';}
    }
    if(!cds&&qT>0){
      const f=V1=>Cds*(1+capV/V1)*V1*Math.log1p(QossV/V1)-qT;const V1=logBisect(f,1e-3,1e6);
      if(Number.isFinite(V1)){cds=cdsA(Cds*(1+capV/V1),V1,0,1);cdsHow='Coss + Qoss';}
    }
    if(!cds&&qT>0){
      const f=V1=>Cds*(1+capV/V1)**2*QossV/(1+QossV/V1)-qT;const V1=logBisect(f,1e-4,1e6);
      if(Number.isFinite(V1)){cds=cdsA(Cds*(1+capV/V1)**2,V1,0,2);cdsHow='Coss + Qoss (steep profile)';}
    }
    if(!cds&&eT>0){
      const f=V1=>energy(cdsA(Cds*(1+capV/V1),V1,0,1),EossV)-eT;const V1=logBisect(f,1e-3,1e6);
      if(Number.isFinite(V1)){cds=cdsA(Cds*(1+capV/V1),V1,0,1);cdsHow='Coss + Eoss';}
    }
    if(!cds){const k={lv:4.5,sj:12,sic:2.2,gan:1.5}[tech]||4.5,qA=k*Cds*capV;
      const f=V1=>Cds*(1+capV/V1)*V1*Math.log1p(capV/V1)-qA;const V1=logBisect(f,1e-3,1e6)||capV/10;
      cds=cdsA(Cds*(1+capV/V1),V1,0,1);cdsHow='assumed Qoss';notes.push(`No Q<sub>oss</sub>, E<sub>oss</sub> or curve: Q<sub>oss</sub>(${capV} V) assumed ${k} × C<sub>oss</sub>V for ${tech==='sj'?'superjunction':tech==='sic'?'SiC':'trench'} parts.`);}
  }
  /* channel */
  const Vth=v(d,'vth')??((v(d,'vthMin')!==undefined&&v(d,'vthMax')!==undefined)?0.5*(v(d,'vthMin')+v(d,'vthMax')):undefined);
  const Ith=si(d,'ith')??250e-6,gfs=v(d,'gfs'),gId=v(d,'gfsId');
  let K,Vt,s=0.13,chHow;
  if(gfs&&gId){K=gfs*gfs/(4*gId);Vt=Vpl-Math.sqrt(qId/K);chHow='gfs + Vpl + VGS(th)';
    if(Vth!==undefined){const r=bisect(ss=>ss*sp((Vth-Vt)/ss)-Math.sqrt(Ith/K),0.005,1.5);if(Number.isFinite(r))s=r;else notes.push('Sub-threshold slope could not be fitted; s = 0.13 V assumed.');}
  }else if(Vth!==undefined&&Vpl>Vth){
    const ratio=Math.sqrt(qId/Ith),g=vt=>sp((Vpl-vt)/s)/sp((Vth-vt)/s)-ratio;
    Vt=bisect(g,Vth-3,Vpl-0.02);if(!Number.isFinite(Vt))Vt=Vth+0.4;K=qId/((s*sp((Vpl-Vt)/s))**2);chHow='Vpl + VGS(th), s assumed';
    notes.push('g<sub>fs</sub> not listed: the transfer curve passes through V<sub>GS(th)</sub> and the plateau point with an assumed sub-threshold slope.');
  }else{Vt=Vpl-1;K=qId;chHow='assumed';notes.push('Transfer curve assumed (1 V overdrive at the test current).');}
  const RGi=v(d,'rg')??1.5;if(v(d,'rg')===undefined)notes.push('R<sub>G,int</sub> not listed; 1.5 Ω assumed.');
  const mp={cgd,cds,CGS,K,Vt,s,Rch,RGi,Vpl,capV,qVdd,qId,qVgs,tech,how:{cgd:cgdHow,cds:cdsHow,ch:chHow},vplSrc};
  /* report: small-signal points */
  if(Ciss)add('ciss','C<sub>iss</sub> at '+capV+' V',si(d,'ciss'),CGS+cgd.c(capV),'F');
  if(Crss!==undefined)add('crss','C<sub>rss</sub> at '+capV+' V',Crss,cgd.c(capV),'F');else add('crss','C<sub>rss</sub> at '+capV+' V (not listed)',undefined,cgd.c(capV),'F');
  if(Coss)add('coss','C<sub>oss</sub> at '+capV+' V',Coss,cds.c(capV)+cgd.c(capV),'F');
  if(QossT!==undefined)add('qoss','Q<sub>oss</sub> at '+QossV+' V',QossT,cds.q(QossV)+cgd.q(QossV),'C');
  if(EossT!==undefined)add('eoss','E<sub>oss</sub> at '+EossV+' V',EossT,energy(cds,EossV)+energy(cgd,EossV),'J');
  if(gfs&&gId){const x=(qId===gId?Vpl:Vt+Math.sqrt(gId/K));add('gfs','g<sub>fs</sub> at '+gId+' A',gfs,2*Math.sqrt(K*gId),'S');}
  mp.report=rep;mp.notes=notes;
  /* refine Vk against the simulated gate-charge test, so the extracted QGD matches the datasheet */
  if(!opt.noRefine&&QGD&&cgdSolve){
    let T=QGD;
    for(let it=0;it<4;it++){
      const g=gateCharge(mp,{vdd:qVdd,id:qId,vgsEnd:qVgs});if(!g||!(g.QGD>0))break;
      const r=QGD/g.QGD;if(Math.abs(r-1)<0.005)break;
      T*=r;const c=cgdSolve(T);if(!c)break;mp.cgd=c;mp.CGS=Math.max(1e-12,(Ciss||1e-9)-c.c(capV));
    }
    rep.forEach(r=>{if(r.k==='crss')r.got=mp.cgd.c(capV);if(r.k==='ciss')r.got=mp.CGS+mp.cgd.c(capV);});
  }
  const g=gateCharge(mp,{vdd:qVdd,id:qId,vgsEnd:qVgs});mp.gq=g;
  if(g&&Vth!==undefined){g.Qgth=qgAt(g,Vth);g.Qsw=g.qEnd-g.Qgth;}
  if(g){
    if(QGS)add('qgs','Q<sub>GS</sub> (gate-charge test)',QGS,g.QGS,'C');
    if(QGD)add('qgd','Q<sub>GD</sub>',QGD,g.QGD,'C');
    if(si(d,'qsw'))add('qsw','Q<sub>sw</sub>',si(d,'qsw'),g.Qsw,'C');
    if(g.Qgth!==undefined)add('qgth','Q<sub>G(th)</sub>',si(d,'qgth')??(si(d,'qgs')&&si(d,'qgd')&&si(d,'qsw')?si(d,'qgs')+si(d,'qgd')-si(d,'qsw'):undefined),g.Qgth,'C');
    if(QG)add('qg','Q<sub>G</sub> to '+qVgs+' V',QG,g.QG,'C');
    add('vpl','Plateau voltage',vplSrc==='ds'?v(d,'vpl'):undefined,g.Vpl,'V');
  }
  return mp;
}

/* ---------- switching-cell transient (implicit, adaptive) ----------
   x = [vG', vD', vS', vSW, iLp, iLs]. Rail Vsw -> Lp (|| Rdp) -> D'; MOSFET D'-S'; S' -> Ls -> SW; clamp diode GND->SW
   with capacitance Cj; current sink IL out of SW; driver referenced to SW drives G' through Rg (or a constant current). */
function dio(x,V0,Rd,a){const z=(x-V0)/a;const e=z>30?1:z<-30?Math.exp(z):1/(1+Math.exp(-z));return[(a/Rd)*sp(z),e/Rd];}
function chan(mp,vgs,vds){
  const s=mp.s,z=(vgs-mp.Vt)/s,spz=sp(z),dsp=z>30?1:z<-30?Math.exp(z):1/(1+Math.exp(-z));
  const u=s*spz,Is=mp.K*u*u+1e-9,dIs=2*mp.K*u*dsp,R=mp.Rch,a=vds/(R*Is),th=Math.tanh(a),se=1-th*th;
  return[Is*th,(th-a*se)*dIs,se/R];
}
function solve6(J,F){const n=6,A=J.map((r,i)=>[...r,-F[i]]);
  for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;if(p!==c){const t=A[c];A[c]=A[p];A[p]=t;}
    const d=A[c][c];if(!d)return null;for(let r=c+1;r<n;r++){const f=A[r][c]/d;if(!f)continue;for(let k=c;k<=n;k++)A[r][k]-=f*A[c][k];}}
  const x=new Array(n);for(let r=n-1;r>=0;r--){let s=A[r][n];for(let k=r+1;k<n;k++)s-=A[r][k]*x[k];x[r]=s/A[r][r];}return x;}
function transient(mp,c){
  /* c: {kind:'on'|'off'|'gq', V, IL, vdrv, Rsrc, Rsnk, Lp, Ls, Rdp, Cj, Cn, Ig (gq), vgsEnd (gq), tMax} */
  const V=c.V,IL=c.IL,vdrv=c.vdrv,on=c.kind!=='off',gq=c.kind==='gq';
  const Rg=(on?c.Rsrc:c.Rsnk)+mp.RGi,Lp=Math.max(0.05e-9,c.Lp),Ls=Math.max(0.02e-9,c.Ls),Rdp=c.Rdp||10,Cj=c.Cj??150e-12,Cn=c.Cn??20e-12,CGS=mp.CGS;
  const fwV0=0.7,fwR=Math.max(2e-3,0.25/Math.max(1,IL)),fwA=0.03,bdV0=0.7,bdR=5e-3,bdA=0.03,t0=2e-9,tr=1e-9;
  const drive=t=>gq?0:(on?vdrv*Math.min(1,Math.max(0,(t-t0)/tr)):vdrv*(1-Math.min(1,Math.max(0,(t-t0)/tr))));
  let x;
  if(on){let vf=bisect(u=>dio(u,fwV0,fwR,fwA)[0]-IL,-1,50);if(!Number.isFinite(vf))vf=0.9;x=[-vf,V,-vf,-vf,0,0];}
  else{const vds=bisect(u=>chan(mp,vdrv,u)[0]-IL,0,V);const vs=V-(Number.isFinite(vds)?vds:IL*mp.Rch);x=[vs+vdrv,V,vs,vs,IL,IL];}
  const Q=s=>{const vgs=s[0]-s[2],vdg=s[1]-s[0],vds=s[1]-s[2];return[CGS*vgs,mp.cgd.q(vdg),mp.cds.q(vds),Cn*s[1],Cj*s[3]];};
  let q0=Q(x),t=0,dt=20e-12;
  const tMax=c.tMax||(gq?Math.max(2e-6,4*(c.qmax||150e-9)/c.Ig):1.2e-6);
  const out={t:[],vgs:[],vds:[],ich:[],id:[],ig:[],vsw:[],ifw:[]};
  const rec=(s,ig)=>{const vgs=s[0]-s[2],vds=s[1]-s[2];out.t.push(t);out.vgs.push(vgs);out.vds.push(vds);out.ich.push(chan(mp,vgs,vds)[0]);out.id.push(s[4]+(V-s[1])/Rdp);out.ig.push(ig);out.vsw.push(s[3]);out.ifw.push(dio(-s[3],fwV0,fwR,fwA)[0]);};
  rec(x,0);
  const dVlim=0.004*V+0.03,dIlim=0.01*Math.max(IL,0.5)+0.01;
  let steps=0,done=false,doneAt=Infinity;
  while(t<tMax&&steps<60000){
    steps++;
    if(t<t0+tr+0.2e-9&&t+dt>t0-0.05e-9)dt=Math.min(dt,0.1e-9);
    const tn=t+dt,Vd=drive(tn),xo=x;let xn=x.slice(),ok=false,ig=0;
    for(let it=0;it<30;it++){
      const vgs=xn[0]-xn[2],vdg=xn[1]-xn[0],vds=xn[1]-xn[2];
      const qn=Q(xn),cgd=mp.cgd.c(vdg),cds=mp.cds.c(vds),[ich,gm,gds]=chan(mp,vgs,vds);
      const[ibd,gbd]=dio(-vds,bdV0,bdR,bdA),[ifw,gfw]=dio(-xn[3],fwV0,fwR,fwA);
      ig=gq?c.Ig:(xn[3]+Vd-xn[0])/Rg;const gG=gq?0:1/Rg;
      const dq=qn.map((a,i)=>(a-q0[i])/dt);
      const F=[ig-(dq[0]-dq[1]),
        xn[4]+(V-xn[1])/Rdp-ich-dq[2]-dq[1]-dq[3]+ibd,
        ich+dq[2]+dq[0]-xn[5]-ibd,
        xn[5]+ifw-IL-ig-dq[4],
        Lp*(xn[4]-xo[4])/dt-(V-xn[1]),
        Ls*(xn[5]-xo[5])/dt-(xn[2]-xn[3])];
      const J=[[-gG-(CGS+cgd)/dt,cgd/dt,CGS/dt,gG,0,0],
        [-gm+cgd/dt,-1/Rdp-gds-cds/dt-cgd/dt-Cn/dt-gbd,gm+gds+cds/dt+gbd,0,1,0],
        [gm+CGS/dt,gds+cds/dt+gbd,-gm-gds-cds/dt-CGS/dt-gbd,0,0,-1],
        [gG,0,0,-gfw-gG-Cj/dt,0,1],
        [0,1,0,0,Lp/dt,0],
        [0,0,-1,1,0,Ls/dt]];
      const d=solve6(J,F);if(!d)break;
      let sc=1;const vm=Math.max(Math.abs(d[0]),Math.abs(d[1]),Math.abs(d[2]),Math.abs(d[3])),lim=0.25*V+5;if(vm>lim)sc=lim/vm;
      for(let i=0;i<6;i++)xn[i]+=sc*d[i];
      const dv=Math.max(Math.abs(d[0]),Math.abs(d[1]),Math.abs(d[2]),Math.abs(d[3])),di=Math.max(Math.abs(d[4]),Math.abs(d[5]));
      if(sc===1&&dv<1e-7*(1+V)&&di<1e-7*(1+IL)){ok=true;break;}
    }
    if(!ok){dt*=0.25;if(dt<1e-15)break;continue;}
    const r=Math.max(Math.abs((xn[1]-xn[2])-(xo[1]-xo[2]))/dVlim,Math.abs((xn[0]-xn[2])-(xo[0]-xo[2]))/0.05,Math.abs(xn[4]-xo[4])/dIlim,Math.abs(xn[5]-xo[5])/dIlim,Math.abs(xn[3]-xo[3])/dVlim);
    if(r>2&&dt>2e-13){dt*=0.5;continue;}
    x=xn;q0=Q(x);t=tn;rec(x,ig);
    dt=Math.min(gq?2e-9:1e-9,dt*Math.min(2,Math.max(0.5,0.8/Math.max(r,1e-3))));
    /* stop rules */
    const vgs=x[0]-x[2];
    if(!done){
      if(gq&&vgs>=c.vgsEnd){done=true;doneAt=t;}
      else if(!gq&&on&&vgs>=0.9*vdrv&&(x[1]-x[2])<Math.max(1,0.02*V,2*IL*mp.Rch)&&out.id[out.id.length-1]>=0.98*IL){done=true;doneAt=t+10e-9;}
      else if(!gq&&!on&&vgs<=0.1*vdrv&&Math.abs(out.ich[out.ich.length-1])<0.01*IL&&((x[1]-x[2])>=V||out.ifw[out.ifw.length-1]>=0.9*IL)){done=true;doneAt=t+10e-9;}
    }
    if(done&&t>=doneAt)break;
  }
  out.n=out.t.length;out.steps=steps;out.V=V;out.IL=IL;out.vdrv=vdrv;out.t0=t0;out.kind=c.kind;out.ok=done;
  return out;
}
const firstT=(o,pred,from=0)=>{for(let i=from;i<o.n;i++)if(pred(i))return i;return -1;};
function interp(o,i,key,level){if(i<=0)return o.t[Math.max(0,i)];const a=o[key][i-1],b=o[key][i];if(b===a)return o.t[i];const f=Math.min(1,Math.max(0,(level-a)/(b-a)));return o.t[i-1]+f*(o.t[i]-o.t[i-1]);}
function integ(o,a,b){let e=0;for(let i=1;i<o.n;i++){const ta=o.t[i-1],tb=o.t[i];if(tb<=a||ta>=b)continue;const pa=o.vds[i-1]*o.ich[i-1],pb=o.vds[i]*o.ich[i];e+=0.5*(pa+pb)*(Math.min(tb,b)-Math.max(ta,a));}return e;}
function analyseOn(o,mp){
  const V=o.V,IL=o.IL,thr=Math.max(1,0.01*V,2*IL*mp.Rch),t0=o.t0;
  const i1=firstT(o,i=>o.ich[i]>=0.01*IL),i2=firstT(o,i=>o.ich[i]>=IL),iv0=firstT(o,i=>o.vds[i]<=0.98*V),i3=firstT(o,i=>o.vds[i]<=thr),i4=firstT(o,i=>o.vgs[i]>=0.9*o.vdrv);
  const T=(i,k,l)=>i<0?NaN:interp(o,i,k,l);
  const t1=T(i1,'ich',0.01*IL),t2=T(i2,'ich',IL),tv0=T(iv0,'vds',0.98*V),t3=T(i3,'vds',thr),t4=T(i4,'vgs',0.9*o.vdrv);
  const i50=firstT(o,i=>o.vds[i]<=0.5*V),t50=T(i50,'vds',0.5*V);
  let pk=0,ipk=0,igpk=0,dvdt=0,didt=0;for(let i=1;i<o.n;i++){pk=Math.max(pk,o.vds[i]*o.ich[i]);ipk=Math.max(ipk,o.id[i]);igpk=Math.max(igpk,o.ig[i]);const dtt=o.t[i]-o.t[i-1];if(dtt>0){dvdt=Math.max(dvdt,-(o.vds[i]-o.vds[i-1])/dtt);didt=Math.max(didt,(o.id[i]-o.id[i-1])/dtt);}}
  const tEnd=Math.max(t3||0,t2||0);const E=integ(o,Number.isFinite(t1)?t1:t0,Number.isFinite(tEnd)&&tEnd>0?tEnd+0.5e-9:o.t[o.n-1]);
  const tvf=Number.isFinite(t2)&&t2<t3?t3-t2:t3-tv0;
  return{t0,t1,t2,t3,t4,tv0,t50,tdon:t1-t0,tri:t2-t1,tvf,E,pk,ipk,igpk,dvdt,didt,lagEdge:t50-t0};
}
function analyseOff(o,mp){
  const V=o.V,IL=o.IL,thr=Math.max(1,0.01*V,2*IL*mp.Rch),t5=o.t0;
  const i6=firstT(o,i=>o.vds[i]>=thr),i7=firstT(o,i=>o.vds[i]>=V),i8=firstT(o,i=>o.ich[i]<=0.01*IL,Math.max(0,i6)),i9=firstT(o,i=>o.vgs[i]<=0.1*o.vdrv);
  const T=(i,k,l)=>i<0?NaN:interp(o,i,k,l);
  const t6=T(i6,'vds',thr),t7=T(i7,'vds',V),t8=T(i8,'ich',0.01*IL),t9=T(i9,'vgs',0.1*o.vdrv);
  const i50=firstT(o,i=>o.vds[i]>=0.5*V),t50=T(i50,'vds',0.5*V);
  let vpk=0,igpk=0,dvdt=0,didt=0;for(let i=1;i<o.n;i++){vpk=Math.max(vpk,o.vds[i]);igpk=Math.max(igpk,-o.ig[i]);const dtt=o.t[i]-o.t[i-1];if(dtt>0){dvdt=Math.max(dvdt,(o.vds[i]-o.vds[i-1])/dtt);didt=Math.max(didt,-(o.id[i]-o.id[i-1])/dtt);}}
  const tEnd=Math.max(Number.isFinite(t8)?t8:0,Number.isFinite(t7)?t7:0)+5e-9;
  const E=integ(o,Number.isFinite(t6)?t6:t5,tEnd);
  return{t5,t6,t7,t8,t9,t50,tdoff:t6-t5,tvr:t7-t6,tfi:Math.max(0,t8-t7),iFellEarly:t8<t7,E,vpk,igpk,dvdt,didt,lagEdge:t50-t5};
}
/* gate-charge test: constant gate current into a clamped inductive load */
function gateCharge(mp,{vdd,id,vgsEnd=10,Ig=0.1}){
  const o=transient(mp,{kind:'gq',V:vdd,IL:id,Ig,vgsEnd,Lp:0.5e-9,Ls:0.05e-9,Rdp:10,Cj:50e-12,Cn:5e-12,qmax:300e-9,Rsrc:1,Rsnk:1,vdrv:vgsEnd});
  if(!o.ok)return null;
  const q=o.t.map(t=>t*Ig),n=o.n;
  const T=(pred)=>{for(let i=0;i<n;i++)if(pred(i))return i;return -1;};
  const at=(i,key,l)=>{if(i<=0)return q[Math.max(0,i)];const a=o[key][i-1],b=o[key][i];return b===a?q[i]:q[i-1]+(l-a)/(b-a)*(q[i]-q[i-1]);};
  const thrV=mp.vthRef??null;
  const iS=T(i=>o.vds[i]<=0.99*vdd),thrE=Math.max(1,2*id*mp.Rch),iE=T(i=>o.vds[i]<=thrE),iG=T(i=>o.vgs[i]>=vgsEnd);
  const QGS=at(iS,'vds',0.99*vdd),QGDend=at(iE,'vds',thrE),QG=at(iG,'vgs',vgsEnd);
  const im=T(i=>q[i]>=0.5*(QGS+QGDend)),Vpl=im>=0?o.vgs[im]:NaN;
  return{q,vgs:o.vgs,vds:o.vds,QGS,QGD:QGDend-QGS,QG,Vpl,qEnd:QGDend,n};
}
function qgAt(g,vth){if(!g)return NaN;for(let i=1;i<g.n;i++)if(g.vgs[i]>=vth){const a=g.vgs[i-1],b=g.vgs[i];return g.q[i-1]+(vth-a)/(b-a)*(g.q[i]-g.q[i-1]);}return NaN;}
/* Closed-form estimates, eqs. 14-16 of the PDF, with the model's Ciss(on) and the QGD over the actual swing */
function closedForm(d,mp,c){
  const Ciss=si(d,'ciss')??(mp.CGS+mp.cgd.c(mp.capV)),Con=mp.CGS+mp.cgd.c(-1),Vth=v(d,'vth')??(mp.Vt+0.1);
  const Rs=c.Rsrc+mp.RGi,Rk=c.Rsnk+mp.RGi,Vd=c.vdrv,Vplon=mp.Vt+Math.sqrt(Math.max(1e-6,c.Ion)/mp.K),Vploff=mp.Vt+Math.sqrt(Math.max(1e-6,c.Ioff)/mp.K);
  const qgdOn=mp.cgd.q(c.Von-Vplon)-mp.cgd.q(-(Vplon-1)),qgdOff=mp.cgd.q(c.Voff-Vploff)-mp.cgd.q(-(Vploff-1));
  const tdon=Rs*Ciss*Math.log(Vd/(Vd-Vth)),tri=Rs*Ciss*Math.log((Vd-Vth)/Math.max(0.05,Vd-Vplon)),tvf=qgdOn*Rs/Math.max(0.05,Vd-Vplon);
  const tdoff=Rk*Con*Math.log(Vd/Vploff),tvr=qgdOff*Rk/Vploff,tfi=Rk*Ciss*Math.log(Math.max(1.0001,Vploff/Vth));
  const Eon=0.5*c.Von*c.Ion*(tri+tvf),Eoff=0.5*c.Voff*c.Ioff*(tvr+tfi),Eoss=energy(mp.cds,c.Von)+energy(mp.cgd,c.Von);
  return{tdon,tri,tvf,tdoff,tvr,tfi,Eon,Eoff,Eoss,qgdOn,qgdOff,Vplon,Vploff};
}
const qossAt=(mp,V)=>mp.cds.q(V)+mp.cgd.q(V);
function curvesOf(mp,Vmax){const out={v:[],ciss:[],coss:[],crss:[]};for(let i=0;i<=120;i++){const x=0.1*Math.pow(Vmax/0.1,i/120);out.v.push(x);const cg=mp.cgd.c(x);out.crss.push(cg);out.ciss.push(mp.CGS+cg);out.coss.push(mp.cds.c(x)+cg);}return out;}
function edgeT(o,lv,rise){for(let i=1;i<o.n;i++){const a=o.vds[i-1],b=o.vds[i];if(rise?(a<lv&&b>=lv):(a>lv&&b<=lv))return o.t[i-1]+(lv-a)/(b-a)*(o.t[i]-o.t[i-1])-o.t0;}return NaN;}
/* Converter operating point -> both transitions of one switch. Half-bridge mapping (PDF section 11): each transition is a
   clamped inductive cell with the swing as its rail. Turn-on sees Lk + layout loop; turn-off clamps through the opposite
   body diode at Vin when Lk > 0 (the leakage current keeps flowing), otherwise at the rectifier clamp (Vin/2). */
function evaluate(mp,d,op){
  const base={vdrv:op.vdrv,Rsrc:op.Rsrc,Rsnk:op.Rsnk,Ls:op.Ls,Rdp:op.Rdp,Cn:20e-12};
  const Ion=Math.max(op.Ion,0.02*Math.max(op.Ioff,0.1)),Ioff=Math.max(op.Ioff,0.05);
  const qO=V0=>V=>qossAt(mp,V);
  const cjOn=Math.max(5e-12,(qossAt(mp,op.Vin)-qossAt(mp,op.Von))/Math.max(1,op.Vin-op.Von)),cjOff=op.Lk>0?Math.max(5e-12,qossAt(mp,op.Vin)/op.Vin):Math.max(5e-12,(qossAt(mp,op.Vin)-qossAt(mp,op.Vin-op.Voff))/Math.max(1,op.Voff));
  const onW=transient(mp,{...base,kind:'on',V:op.Von,IL:Ion,Lp:op.Lloop+op.Lk,Cj:cjOn+op.Cext,tMax:Math.max(1.2e-6,8*(op.Lloop+op.Lk)*Ion/Math.max(1,op.Von)+600e-9)});
  const offW=transient(mp,{...base,kind:'off',V:op.Voff,IL:Ioff,Lp:op.Lloop,Cj:cjOff+op.Cext});
  const on=analyseOn(onW,mp),off=analyseOff(offW,mp);
  const cf=closedForm(d,mp,{Rsrc:op.Rsrc,Rsnk:op.Rsnk,vdrv:op.vdrv,Ion,Ioff,Von:op.Von,Voff:op.Voff});
  const gq=gateCharge(mp,{vdd:op.Von,id:Ion,vgsEnd:op.vdrv});
  const QGd=gq?gq.QG:NaN;
  const Esw=on.E+off.E,Psw=Esw*op.fs,Pg=QGd*op.vdrv*op.fs;
  return{on,off,onW,offW,cf,gq,QGd,Esw,Psw,Pg,Ion,Ioff,IonRaw:op.Ion,cjOn,cjOff,zcs:op.Ion<0.05*op.Ioff,
    dD:(edgeT(offW,0.5*op.Von,true)-edgeT(onW,0.5*op.Von,false))*op.fs, shoot:(0.5-op.D)/op.fs+on.t1-on.t0-(off.t8-off.t5)};
}
return{SRC,SPEC,GROUPS,v,si,fit,transient,analyseOn,analyseOff,gateCharge,qgAt,closedForm,energy,qossAt,curvesOf,chan,evaluate};
})();
export{MOSM};
