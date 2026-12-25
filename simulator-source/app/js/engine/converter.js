/* ===================== Half-bridge simulation engine =====================
   Taken unchanged from version 1. The one addition is P.vsd, the forward drop of the MOSFET body diodes, used while
   leakage or magnetizing current returns to the bus (modes 5 and 8). With P.vsd = 0 the results are identical. */
const CH=['vo','iL','ip','im','vp','vx','vds1','vds2','iq1','iq2','id1','id2','vrect','vL','ic','ir','vd1','vd2','vg1','vg2','l_d1','l_d2','l_com','l_dcm','vbs','vm'];
const MAXPTS=600000;
function makeBuf(cap){const B={n:0,cap,t:new Float64Array(cap),md:new Uint8Array(cap)};for(const c of CH)B[c]=new Float32Array(cap);return B;}
function grow(B){const nc=Math.ceil(B.cap*1.5)+64;const t=new Float64Array(nc);t.set(B.t);B.t=t;for(const c of CH){const a=new Float32Array(nc);a.set(B[c]);B[c]=a;}const m=new Uint8Array(nc);m.set(B.md);B.md=m;B.cap=nc;}
function lb(t,n,x){let a=0,b=n;while(a<b){const m=(a+b)>>1;if(t[m]<x)a=m+1;else b=m;}return a;}
function softD(P,t){const b=P.tss>0?P.D*Math.min(1,t/P.tss):P.D;return P.dDsw?Math.min(0.499,Math.max(0,b+P.dDsw*(P.D>0?b/P.D:0))):b;}
function makeSim(P,kind){return kind==='avg'?makeAvgSim(P):makeSwitchSim(P);}

/* Modes (md): 0 interval I (Q1 on), 1 interval II (freewheel), 2 interval III (Q2 on), 3 interval IV (freewheel),
   4 turn-on commutation through Lk, 5 leakage reset through the opposite body diode, 6 DCM (iL = 0), 7 averaged */
function makeSwitchSim(P){
  const T=1/P.fs,cycles=Math.max(1,Math.round(P.dur*P.fs)),maxC=Math.floor(MAXPTS/52);
  if(cycles>maxC)return{error:`${cycles.toLocaleString()} switching periods is more than this simulator stores (${maxC.toLocaleString()}). Shorten the stop time or lower the switching frequency.`};
  const S=Math.max(40,Math.min(P.ppp,Math.floor(MAXPTS/cycles)-14));
  const vin=P.vin,h2=vin/2,vsd=P.vsd||0,n=P.n,Lm=P.Lm,Lk=P.Lk,L=P.L,C=P.C,R=P.R,esr=P.esr,dcr=P.dcr,vf=P.vf,rds=P.rdsHot,vgs=P.vgs;
  const kR=R/(R+esr),tauC=(R+esr)*C,hasLk=Lk>1e-12;
  const D0=Math.max(1e-4,softD(P,0.5*T));
  const st={t:0,iL:0,vC:0,im:-h2*D0*T/(2*Lm),ip:0,g:0,half:0,vm:0,vb:0,ib:0,en:true,arm:true,ta:0};
  /* P.gd: a real driver with a bootstrap supply for the high side (null = ideal gates). vm is the shift of midpoint A away from
     Vin/2 (finite CB1, CB2), vb the bootstrap voltage VB-HB, en whether the high side is allowed to switch. */
  const dr=P.gd||null,vccOk=!dr||dr.vcc>=dr.uvcOn,gs=dr?{first:NaN,miss:0,drop:0,lastMiss:-1,imPk:0,vmMin:0,vmMax:0,vccOk}:null;
  const IMX=1e-4*h2*T/Lm,Lj=L+n*n*Lm;   // smallest current worth resolving; inductance seen when iL and im decay together
  if(dr){st.vb=dr.vb0;st.arm=st.en=st.vb>=dr.uvbOn;if(!st.en||!vccOk)st.im=0;gs.imPk=Math.abs(st.im);}
  const B=makeBuf(cycles*(S+24)+16),cyc=new Int32Array(cycles+1);
  let k=0;
  const voOf=()=>(st.vC+esr*st.iL)*kR;
  const commut=()=>hasLk&&st.g!==0&&st.g*((st.g*n*st.iL+st.im)-st.ip)>1e-9;
  function vxPow(vo){
    const g=st.g,E=g*h2-st.vm-st.ip*rds;
    let vx=(E+(hasLk?Lk*g*n*(vf+vo+st.iL*dcr)/L:0))/(1+(hasLk?Lk*n*n/L+Lk/Lm:0));
    if(st.iL<=1e-12&&(n*g*vx-vf-vo)<=0)vx=E/(1+(hasLk?Lk/Lm:0));
    return vx;
  }
  /* 0 normal freewheel, 8 excess magnetizing current in a body diode, 9 iL and im decaying together */
  function mag(){
    const im=Math.abs(st.im),x=im-n*st.iL;if(im<=IMX||x<-IMX)return 0;
    if(x<=IMX&&st.iL>1e-12&&n*Lm*(vf+voOf()+st.iL*dcr)/Lj<=h2+vsd+Math.sign(st.im)*st.vm)return 9;
    return x>IMX||st.iL>1e-12?8:0;
  }
  function mode(){
    if(st.g!==0){if(commut())return 4;return st.g>0?0:2;}
    if(hasLk&&Math.abs(st.ip)>1e-9)return 5;
    const q=dr?mag():0;if(q)return q;
    if(st.iL<=1e-12)return 6;
    return st.half?3:1;
  }
  function rec(){
    if(B.n>=B.cap)grow(B);
    const vo=voOf(),g=st.g,md=mode(),cond=st.iL>1e-12;
    let vx=0,vBA=0,vrect;
    if(md===0||md===2){vx=vxPow(vo);vBA=g*h2-st.vm-st.ip*rds;const vr=n*g*vx-vf;vrect=(cond||vr>vo)?vr:vo;}
    else if(md===4){vBA=g*h2-st.vm-st.ip*rds;vrect=cond?-vf:vo;}
    else if(md===5){vBA=-Math.sign(st.ip)*(h2+vsd)-st.vm;vrect=cond?-vf:vo;}
    else if(md===8||md===9){const sg=Math.sign(st.im);vx=md===8?-sg*(h2+vsd)-st.vm:-sg*n*Lm*(vf+vo+st.iL*dcr)/Lj;vBA=vx;const vr=n*Math.abs(vx)-vf;vrect=(cond||vr>vo)?vr:vo;}
    else vrect=cond?-vf:vo;
    const ipx=md===8?st.im-Math.sign(st.im)*n*st.iL:st.ip;
    let id1=0,id2=0;
    if(cond){const dl=(ipx-st.im)/n;id1=Math.max(0,Math.min(st.iL,(st.iL+dl)/2));id2=st.iL-id1;}
    const vB=h2+st.vm+vBA,j=B.n++,rs=md===5||md===8;
    B.t[j]=st.t;B.vo[j]=vo;B.iL[j]=st.iL;B.ip[j]=ipx;B.im[j]=st.im;B.vp[j]=vBA;B.vx[j]=vx;
    B.vds1[j]=vin-vB;B.vds2[j]=vB;
    B.iq1[j]=(g===1||(rs&&ipx<0))?ipx:0;
    B.iq2[j]=(g===-1||(rs&&ipx>0))?-ipx:0;
    B.id1[j]=id1;B.id2[j]=id2;B.vrect[j]=vrect;
    B.vL[j]=(cond||vrect>vo)?vrect-vo-st.iL*dcr:0;
    B.ic[j]=(st.iL*R-st.vC)/(R+esr);B.ir[j]=vo/R;
    B.vd1[j]=n*vx-vrect;B.vd2[j]=-n*vx-vrect;
    B.vg1[j]=g===1?(dr?st.vb:vgs):0;B.vg2[j]=g===-1?vgs:0;if(dr){B.vbs[j]=st.vb;B.vm[j]=st.vm;}
    const thr=1e-3*Math.max(0.05,st.iL);
    B.l_d1[j]=id1>thr?1:0;B.l_d2[j]=id2>thr?1:0;B.l_com[j]=(md===4||md===5)?1:0;B.l_dcm[j]=md===6?1:0;
    B.md[j]=md;
  }
  function adv(dt){
    let rem=dt,gd=0;
    while(rem>1e-16){
      gd++;
      const g=st.g,vo=voOf(),ip0=st.ip;
      let dL=0,dim=0,dip=0,h=rem,ev=0,alg=false,ret=0,mg=0;const r0=dr?Math.max(0,Math.abs(st.im)-n*st.iL):0;
      const fw=()=>st.iL>1e-12?(-vf-vo-st.iL*dcr)/L:0;
      if(g!==0){
        if(commut()){
          dip=(g*h2-st.vm-st.ip*rds)/Lk;dL=fw();
          const rate=g*dip-n*dL;
          if(rate>0){const te=g*((g*n*st.iL+st.im)-st.ip)/rate;if(te<h){h=te;ev=1;}}
        }else{
          alg=true;const vx=vxPow(vo);
          dL=(n*g*vx-vf-vo-st.iL*dcr)/L;if(st.iL<=1e-12&&dL<0)dL=0;
          dim=vx/Lm;
        }
      }else if(hasLk&&Math.abs(st.ip)>1e-9){
        const sg=Math.sign(st.ip),vr=h2+vsd+sg*st.vm;dip=-sg*vr/Lk;dL=fw();
        const te=Math.abs(st.ip)/(vr/Lk);if(te<h){h=te;ev=2;}
      }else if(dr&&(mg=mag())){
        const sg=Math.sign(st.im),x=Math.max(0,Math.abs(st.im)-n*st.iL),dv=vf+vo+st.iL*dcr;st.ip=0;
        if(mg===9){dL=-dv/Lj;const te=st.iL/(-dL);if(te<h){h=te;ev=3;}}
        else{const va=Math.max(0,h2+vsd+sg*st.vm);ret=sg;dL=(n*va-dv)/L;if(st.iL<=1e-12&&dL<0)dL=0;
          dim=-sg*va/Lm;const rate=va/Lm+n*dL;if(rate>0){const te=x/rate;if(te<h){h=te;ev=4;}}}
      }else{
        st.ip=0;dL=fw();
        if(dL<0){const te=st.iL/(-dL);if(te<h){h=te;ev=3;}if(dr&&Math.abs(st.im)>IMX){const t8=(st.iL-Math.abs(st.im)/n)/(-dL);if(t8>0&&t8<h){h=t8;ev=4;}}}
      }
      if(gd>24){h=rem;ev=0;}
      const iL0=st.iL;
      st.iL+=dL*h;if(st.iL<0)st.iL=0;
      st.im+=dim*h;if(mg===9)st.im=Math.sign(st.im)*n*st.iL;
      if(alg)st.ip=g*n*st.iL+st.im;else if(dip)st.ip+=dip*h;
      const tg=0.5*(iL0+st.iL)*R;st.vC=tg+(st.vC-tg)*Math.exp(-h/tauC);
      st.t+=h;rem-=h;if(dr)drive(h,ret?ret*r0:ip0,ret?ret*Math.max(0,Math.abs(st.im)-n*st.iL):st.ip,ret);
      if(ev===1){st.ip=g*n*st.iL+st.im;rec();}
      else if(ev===2){st.ip=0;rec();}
      else if(ev===3){st.iL=0;rec();}
      else if(ev===4)rec();
    }
  }
  /* Driver supply over one step: midpoint A follows the primary current; CBOOT charges from VCC through RBOOT and the bootstrap
     diode (drop vfb at 20 mA) while the switch node is low, and feeds the high-side quiescent current; then the lockout and the
     start-up timer decide whether the high side may switch. */
  function drive(h,ip0,ip1,ret){   // ret: +1 the excess magnetizing current returns through Q2's body diode, -1 through Q1's
    st.vm+=0.5*(ip0+ip1)*h/dr.cb2;
    const vB=ret?(ret>0?-vsd:vin+vsd):st.g===-1?-st.ip*rds:st.g===1?vin-st.ip*rds:hasLk&&ip0>1e-9?0:h2+st.vm,va=dr.vcc-vB-st.vb,Rk=dr.rb+0.024+h/dr.cboot;
    let i=0;if(va>0.15){i=Math.max(1e-7,(va-dr.vfb)/Rk);for(let q=0;q<6;q++){const d=(i*Rk+dr.vfb+0.0444*Math.log(i/0.02)-va)/(Rk+0.0444/i);i=i-d>0?i-d:i/10;}}
    st.ib=i;st.vb=Math.max(0,st.vb+h*(i-(st.vb>0.5?dr.iqb:0))/dr.cboot);
    if(st.arm){if(st.vb<dr.uvbOff)st.arm=st.en=false;else if(!st.en&&st.t-st.ta>=dr.tst)st.en=true;}
    else if(st.vb>=dr.uvbOn){st.arm=true;st.ta=st.t;}
    const a=Math.abs(st.im);if(a>gs.imPk)gs.imPk=a;if(st.vm<gs.vmMin)gs.vmMin=st.vm;if(st.vm>gs.vmMax)gs.vmMax=st.vm;
  }
  function turnOn(hf){
    if(dr&&!(vccOk&&(hf||st.en))){st.g=0;if(!hasLk)st.ip=0;return false;}
    st.g=hf?-1:1;if(!hasLk)st.ip=st.g*n*st.iL+st.im;
    if(dr&&!hf){st.vb*=dr.cboot/(dr.cboot+dr.cg);if(!(gs.first>=0))gs.first=st.t;}
    return true;
  }
  function cycle(){
    const t0=k*T;
    cyc[k]=B.n;
    for(let hf=0;hf<2;hf++){   // each half-cycle takes its own duty from the ramp, so the flux stays centred during soft start
      const D=Math.min(0.499,Math.max(1e-4,softD(P,t0+(hf+0.5)*T/2))),tOn=D*T,tFw=(0.5-D)*T,nOn=Math.max(3,Math.round(S*D)),nFw=Math.max(3,Math.round(S*(0.5-D)));
      st.half=hf;let went=turnOn(hf);rec();
      for(let j=0;j<nOn;j++){adv(tOn/nOn);
        if(dr&&!hf&&vccOk&&st.en!==(st.g===1)&&j<nOn-1){if(st.en)went=turnOn(0);else{st.g=0;if(!hasLk)st.ip=0;gs.drop++;}}   // starts or drops out inside the pulse
        rec();}
      if(dr&&!hf&&!went){gs.miss++;gs.lastMiss=k;}
      st.t=t0+hf*T/2+tOn;B.t[B.n-1]=st.t;
      st.g=0;if(!hasLk)st.ip=0;rec();
      for(let j=0;j<nFw;j++){adv(tFw/nFw);rec();}
      st.t=t0+(hf+1)*T/2;B.t[B.n-1]=st.t;
    }
    k++;
  }
  const sim={kind:'sw',P,B,cyc,cycles,T,S,gs,done:false,estimate:cycles*(S+8),
    step(budget){const goal=B.n+budget;while(k<cycles&&B.n<goal)cycle();if(k>=cycles){cyc[cycles]=B.n-1;sim.done=true;}return sim.done;},
    runAll(){while(k<cycles)cycle();cyc[cycles]=B.n-1;sim.done=true;},
    progress(){return k/cycles;},tNow(){return st.t;}};
  return sim;
}

/* Full-order averaged model, valid in CCM and DCM (DCM-only derivations, sections 2-4 and 8).
   Per full Ts the inductor sees Vg - vo for 2D, -vo for 2D2 and 0 for 2D3. D2 follows from <iL> = Ipk(D + D2)
   with Ipk = (Vg - vo)D/(L fs), clamped to 0.5 - D (CCM, where this reduces to eq. 7.7.1). iL cannot go negative. */
function avgDeriv(P,t,iL,vo){
  const D=softD(P,t),Vg=P.n*P.vin/2,Ipk=(Vg-vo)*D/(P.L*P.fs);
  let D2=Ipk>1e-12?Math.min(0.5-D,Math.max(0,iL/Ipk-D)):(iL>0?0.5-D:0);
  let dI=(2*D*(Vg-vo)-2*D2*vo)/P.L;if(iL<=0&&dI<0)dI=0;
  return[dI,(iL-vo/P.R)/P.C,D2];
}
/* One step of the averaged model. In DCM the current equation is stiff (time constant L*Ipk/(2vo), well under a
   switching period), so iL is advanced implicitly there; vo uses the exact R-C update for the step-average current. */
function avgStep(P,t,st,h){
  const D=softD(P,t+h/2),Vg=P.n*P.vin/2,vo=st.vo,Ipk=(Vg-vo)*D/(P.L*P.fs),i0=st.iL;let iL;
  if(Ipk>1e-12){
    const iLd=(i0+h*2*D*Vg/P.L)/(1+h*2*vo/(P.L*Ipk)),D2d=iLd/Ipk-D;
    if(D2d<0.5-D)iL=D2d>=0?iLd:i0+h*2*D*(Vg-vo)/P.L;     // DCM (or no freewheel yet)
    else iL=i0+h*(2*D*Vg-vo)/P.L;                          // CCM: eq. 7.7.1
  }else iL=i0>0?i0+h*(2*D*Vg-vo)/P.L:0;
  st.iL=Math.max(0,iL);
  const tg=0.5*(i0+st.iL)*P.R;st.vo=tg+(vo-tg)*Math.exp(-h/(P.R*P.C));
}
function avgModelCurve(P,tEnd,M){
  const wn=1/Math.sqrt(P.L*P.C),rc=1/(P.R*P.C),N=Math.max(8000,Math.min(250000,Math.ceil(tEnd*Math.max(wn,rc,P.fs/20)*40))),h=tEnd/N,every=Math.max(1,Math.floor(N/M));
  const t=[],y=[],st={iL:0,vo:0};
  for(let k=0;k<=N;k++){const tt=k*h;if(k%every===0||k===N){t.push(tt);y.push(st.vo);}if(k<N)avgStep(P,tt,st,h);}
  return{t:Float64Array.from(t),y:Float32Array.from(y),n:t.length};
}
function makeAvgSim(P){
  const wn=1/Math.sqrt(P.L*P.C),rc=1/(P.R*P.C);
  let N=Math.ceil(P.dur*Math.max(wn,rc,P.fs/20)*40);N=Math.max(8000,Math.min(400000,N));
  const h=P.dur/N,B=makeBuf(N+2);
  let iL=0,vo=0,t=0,k=0;
  const f=(tt,i,v)=>avgDeriv(P,tt,i,v);
  function rec(){if(B.n>=B.cap)grow(B);const j=B.n++,D=softD(P,t),Vg=P.n*P.vin/2,D2=avgDeriv(P,t,iL,vo)[2],vr=2*D*Vg;B.t[j]=t;B.vo[j]=vo;B.iL[j]=iL;B.ic[j]=iL-vo/P.R;B.ir[j]=vo/P.R;B.vrect[j]=vr;B.vL[j]=2*D*(Vg-vo)-2*D2*vo;B.iq1[j]=P.n*D*iL;B.vg1[j]=D*P.vgs;B.vg2[j]=D*P.vgs;B.md[j]=D2<0.5-D-1e-9?6:7;}
  const ST={iL:0,vo:0};
  function rk(){ST.iL=iL;ST.vo=vo;avgStep(P,t,ST,h);iL=ST.iL;vo=ST.vo;t=(k+1)*h;}
  rec();
  const sim={kind:'avg',P,B,N,T:1/P.fs,done:false,estimate:N+1,
    step(b){const g=Math.min(N,k+b);while(k<g){rk();k++;rec();}if(k>=N)sim.done=true;return sim.done;},
    runAll(){sim.step(N);},progress(){return k/N;},tNow(){return t;}};
  return sim;
}

/* Transient metrics from the simulated output */
function computeMetrics(sim,band){
  const B=sim.B,P=sim.P,n=B.n,t=B.t,vo=B.vo,tEnd=t[n-1],sw=sim.kind==='sw';
  let at,av,na;
  if(sw){na=sim.cycles;at=new Float64Array(na);av=new Float64Array(na);const cy=sim.cyc;
    for(let k=0;k<na;k++){const a=cy[k],b=Math.min(n-1,cy[k+1]);let s=0;for(let i=a;i<b;i++)s+=(vo[i]+vo[i+1])*(t[i+1]-t[i]);const d=t[b]-t[a];av[k]=d>0?0.5*s/d:vo[a];at[k]=0.5*(t[a]+t[b]);}}
  else{na=n;at=t;av=vo;}
  const win=sw?Math.max(5*sim.T,0.05*tEnd):0.05*tEnd;
  const i0=Math.max(0,Math.min(n-2,lb(t,n,tEnd-win)));
  const st={};
  for(const c of CH){const y=B[c];let mx=-Infinity,mn=Infinity,s=0,s2=0;
    for(let i=i0;i<n;i++){const v=y[i];if(v>mx)mx=v;if(v<mn)mn=v;if(i<n-1){const dt=t[i+1]-t[i],w=y[i+1];s+=(v+w)*0.5*dt;s2+=(v*v+w*w)*0.5*dt;}}
    const d=t[n-1]-t[i0]||1;st[c]={max:mx,min:mn,avg:s/d,rms:Math.sqrt(Math.max(0,s2/d))};}
  const vss=st.vo.avg;
  let rip=NaN,dil=NaN;
  if(sw){const j=lb(t,n,tEnd-5*sim.T);let mx=-Infinity,mn=Infinity,lx=-Infinity,ln=Infinity;for(let i=j;i<n;i++){if(vo[i]>mx)mx=vo[i];if(vo[i]<mn)mn=vo[i];const l=B.iL[i];if(l>lx)lx=l;if(l<ln)ln=l;}rip=mx-mn;dil=lx-ln;}
  let pk=-Infinity,pki=0;for(let i=0;i<n;i++)if(vo[i]>pk){pk=vo[i];pki=i;}
  let ilpk=0;for(let i=0;i<n;i++)if(B.iL[i]>ilpk)ilpk=B.iL[i];
  const lo=vss*(1-band),hi=vss*(1+band);
  const cross=lvl=>{for(let k=0;k<na;k++)if(av[k]>=lvl){if(k===0)return at[0];const f=(lvl-av[k-1])/(av[k]-av[k-1]);return at[k-1]+f*(at[k]-at[k-1]);}return NaN;};
  const t10=cross(0.1*vss),t90=cross(0.9*vss);
  let last=-1;for(let k=0;k<na;k++)if(av[k]<lo||av[k]>hi)last=k;
  let ts=NaN,tsV=NaN;
  if(last<0){ts=at[0];tsV=av[0];}
  else if(last<na-1){const a=av[last],b=av[last+1],edge=a>hi?hi:lo,f=b!==a?(edge-a)/(b-a):0;ts=at[last]+Math.max(0,Math.min(1,f))*(at[last+1]-at[last]);tsV=edge;}
  let vdsAll=-Infinity;for(let i=0;i<n;i++){const v=Math.max(B.vds1[i],B.vds2[i]);if(v>vdsAll)vdsAll=v;}
  let dcm=false;if(sw)for(let i=i0;i<n;i++)if(B.md[i]===6){dcm=true;break;}
  const io=vss/P.R,pout=st.vo.rms*st.vo.rms/P.R,pin=P.vin/2*(st.iq1.avg+st.iq2.avg),eff=sw&&pin>0?Math.min(1,pout/pin):NaN;
  const vdrev=-Math.min(st.vd1.min,st.vd2.min);
  return{vss,pk,pki,tpk:t[pki],osV:pk-vss,osP:(pk-vss)/vss*100,rip,dil,ilpk,t10,t90,tr:t90-t10,ts,tsV,lo,hi,band,io,pout,pin,eff,dcm,st,tEnd,vdsAll,vdrev,
    settledOk:Number.isFinite(ts)&&ts<0.85*tEnd,valid:vss>1e-6};
}

/* Analytic second-order response, eq. 7.7.7 (and its critically/over-damped forms) */
function stepN(z,wn){
  if(z<1){const wd=wn*Math.sqrt(1-z*z),c=z*wn/wd;return t=>1-Math.exp(-z*wn*t)*(Math.cos(wd*t)+c*Math.sin(wd*t));}
  if(Math.abs(z-1)<1e-6)return t=>1-(1+wn*t)*Math.exp(-wn*t);
  const r=Math.sqrt(z*z-1),s1=-wn*(z-r),s2=-wn*(z+r);return t=>1+(s2*Math.exp(s1*t)-s1*Math.exp(s2*t))/(s1-s2);
}
function ssResp(f,tss,H,N){
  const t=new Float64Array(N+1),y=new Float32Array(N+1),dt=H/N;
  for(let i=0;i<=N;i++)t[i]=i*dt;
  if(!(tss>0)){for(let i=0;i<=N;i++)y[i]=f(t[i]);return{t,y};}
  const Rr=new Float64Array(N+1);let prev=f(0);
  for(let i=1;i<=N;i++){const v=f(t[i]);Rr[i]=Rr[i-1]+0.5*(prev+v)*dt;prev=v;}
  const Ri=x=>{if(x<=0)return 0;const u=x/dt,i=Math.floor(u);if(i>=N)return Rr[N]+(x-H)*1;return Rr[i]+(Rr[i+1]-Rr[i])*(u-i);};
  for(let i=0;i<=N;i++)y[i]=(Ri(t[i])-Ri(t[i]-tss))/tss;
  return{t,y};
}
function respMetrics(t,y,band){
  const N=t.length;let pk=-Infinity,tpk=0,t10=NaN,t90=NaN,last=-1;
  for(let i=0;i<N;i++){const v=y[i];if(v>pk){pk=v;tpk=t[i];}if(Number.isNaN(t10)&&v>=0.1)t10=t[i];if(Number.isNaN(t90)&&v>=0.9)t90=t[i];if(v<1-band||v>1+band)last=i;}
  const ts=last<0?0:last>=N-1?NaN:t[last+1];
  return{pk,tpk,os:Math.max(0,(pk-1)*100),tr:t90-t10,ts};
}
function analytic(P,band,tEnd){
  const Deff=Math.min(0.499,P.D+(P.dDsw||0)),Vinf=P.n*Deff*P.vin,wn=1/Math.sqrt(P.L*P.C),z=Math.sqrt(P.L/P.C)/(2*P.R),under=z<1,wd=under?wn*Math.sqrt(1-z*z):0;
  const f=stepN(z,wn),sigma=under?z*wn:wn*(z-Math.sqrt(Math.max(0,z*z-1)));
  const H=Math.max(tEnd,(P.tss||0)+14/sigma),Ns=Math.max(20000,Math.min(300000,Math.ceil(H*Math.max(wd,wn)/(2*Math.PI)*80)));
  const r=ssResp(f,P.tss||0,H,Ns),rm=respMetrics(r.t,r.y,band);
  const M=Math.max(3000,Math.min(40000,Math.ceil(tEnd*Math.max(wd,wn)/(2*Math.PI)*80)));
  const curve=avgModelCurve(P,tEnd,M);
  let ILstart=0,ILmin=Infinity;{const dt=r.t[1]-r.t[0];for(let i=1;i<=Ns;i++){const v=Vinf*r.y[i],dv=Vinf*(r.y[i]-r.y[i-1])/dt,il=P.C*dv+v/P.R;if(il>ILstart)ILstart=il;if(il<ILmin)ILmin=il;}}
  const D=Deff,dIL=Vinf*(1-2*D)/(2*P.L*P.fs),dVo=dIL/(16*P.C*P.fs),Lcrit=P.R*(1-2*D)/(4*P.fs);
  const tsEnv=under?Math.log(1/(band*Math.sqrt(1-z*z)))/(z*wn):NaN;
  return{Vinf,wn,z,wd,under,tp:under?Math.PI/wd:NaN,Mp:under&&!(P.tss>0)?Math.exp(-Math.PI*z/Math.sqrt(1-z*z))*100:rm.os,
    pkV:Vinf*rm.pk,tpk:rm.tpk,ts:rm.ts,tr:rm.tr,tsEnv,curve,dIL,dVo,Lcrit,dcmPred:P.L<Lcrit,Z0:Math.sqrt(P.L/P.C),
    icPk:under?Vinf/(wd*P.L):NaN,ILstart,ILmin,tau:2*P.R*P.C,ILpk:Vinf/P.R+dIL/2,ILrms:Math.sqrt((Vinf/P.R)**2+dIL*dIL/12)};
}
export{CH,MAXPTS,makeSim,makeSwitchSim,makeAvgSim,computeMetrics,analytic,stepN,ssResp,respMetrics,softD,lb};
