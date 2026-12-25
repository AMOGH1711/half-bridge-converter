/* Closed-form steady state (CCM and DCM), duty cycle for a target voltage, and the design from specifications.
   Equations and numbers are unchanged from version 1. */
import{stepN,ssResp,respMetrics,MAXPTS}from'./converter.js';
import{si,seriesUp,E6,E12}from'../core/format.js';

/* Steady state at the present D, resistive load. Diode drop folded in as Vo' = Vo + VF (both intervals see it). */
export function hbSteady(P){
  const Vg=P.n*P.vin/2,D=Math.min(0.499,P.D+(P.dDsw||0)),K=P.L*P.fs/P.R,vf=P.vf||0;
  const b=D*D*Vg-K*vf,Vpd=(-b+Math.sqrt(b*b+4*K*D*D*Vg*Vg))/(2*K);  // PDF sec. 4 with Io=(Vo'-VF)/R
  const dcm=Vpd>2*D*Vg+1e-12;                                          // PDF sec. 3: Vo > 2D Vg  <=>  D3 > 0
  const Vp=dcm?Vpd:2*D*Vg,Vo=Vp-vf,Io=Vo/P.R;
  const o={Vg,D,dcm,Vo,Vp,Io,K};
  if(dcm){
    o.Ipk=(Vg-Vp)*D/(P.L*P.fs);o.D2=D*(Vg-Vp)/Vp;o.D3=0.5-D-o.D2;
    o.ILrms=o.Ipk*Math.sqrt(2*(D+o.D2)/3);o.ICrms=Math.sqrt(Math.max(0,o.ILrms**2-Io*Io));
    o.dVc=(D+o.D2)*(o.Ipk-Io)**2/(2*o.Ipk*P.C*P.fs);o.dVe=o.Ipk*(P.esr||0);
  }else{
    const dIL=Vp*(1-2*D)/(2*P.L*P.fs);o.Ipk=Io+dIL/2;o.D2=0.5-D;o.D3=0;o.ILrms=Math.sqrt(Io*Io+dIL*dIL/12);o.ICrms=dIL/(2*Math.sqrt(3));o.dVc=dIL/(16*P.C*P.fs);o.dVe=dIL*(P.esr||0);o.dIL=dIL;
  }
  return o;
}
/* Duty needed for a target Vo: PDF sec. 5 in DCM, eq. 7.4.3 in CCM, whichever is smaller (the smaller one is the valid mode). */
export function dutyFor(P,Vt,Dm=0.49){
  const Vg=P.n*P.vin/2,vf=P.vf||0,Vp=Vt+vf,Io=Vt/P.R;
  if(!(Vp<Vg))return{D:Dm,mode:'limit',ok:false,Vg,Vp};
  const Dc=Vp/(2*Vg),Dd=Math.sqrt(Io*P.L*P.fs*Vp/(Vg*(Vg-Vp))),dcm=Dd<Dc,D=dcm?Dd:Dc;
  return{D:Math.min(Dm,Math.max(0.002,D)),Dc,Dd,mode:dcm?'DCM':'CCM',ok:D<=Dm,Vg,Vp,Io};
}

/* ---------- design from specifications ---------- */
export function softStartSearch(wn,z,S,band){
  const f=stepN(z,wn),sigma=z<1?z*wn:wn*(z-Math.sqrt(z*z-1)),N=3000;
  const test=tss=>{const H=tss+16/sigma,r=ssResp(f,tss,H,N),m=respMetrics(r.t,r.y,band);return{tss,os:m.os,ts:m.ts};};
  const base=test(0);
  if(base.os<=S.os&&base.ts<=S.ts)return{base,pick:base,need:false};
  let best=null;const K=160;
  for(let i=1;i<=K;i++){const tss=S.ts*0.98*i/K,r=test(tss);if(r.os<=S.os&&Number.isFinite(r.ts)&&r.ts<=S.ts){best=r;break;}}
  if(!best){let lo=null;for(let i=1;i<=K;i++){const r=test(S.ts*1.5*i/K);if(r.os<=S.os){lo=r;break;}}return{base,pick:lo,need:true,fail:true};}
  return{base,pick:best,need:true};
}
export function designHB(S,vf,BAND){
  const Io=S.vo/S.R,Po=S.vo*Io;
  const n=(S.vo+vf)/(S.D*S.vin),Dmin=(S.vo+vf)/(n*S.vinmax);
  const Lmin=S.vo*(1-2*Dmin)/(2*S.fs*S.ri*Io),L=seriesUp(Lmin,E12);
  const dILmax=S.vo*(1-2*Dmin)/(2*L*S.fs),dILnom=S.vo*(1-2*S.D)/(2*L*S.fs);
  const budget=S.dvo-dILmax*S.esr;
  if(!(budget>0))return{err:`The ESR of ${si(S.esr,'Ω')} alone gives ${si(dILmax*S.esr,'V')} of ripple, more than the ${si(S.dvo,'V')} allowed. Lower the ESR below ${si(S.dvo/dILmax,'Ω')} or raise r<sub>i</sub>’s inductance.`};
  const Cmin=dILmax/(16*S.fs*budget),C=seriesUp(Cmin,E6);
  const dvo=dILmax/(16*C*S.fs)+dILmax*S.esr,esrMax=(S.dvo-dILmax/(16*C*S.fs))/dILmax;
  const Lcrit=S.R*(1-2*Dmin)/(4*S.fs);
  const wn=1/Math.sqrt(L*C),z=Math.sqrt(L/C)/(2*S.R),under=z<1;
  const Mp=under?Math.exp(-Math.PI*z/Math.sqrt(1-z*z))*100:0;
  const ss=softStartSearch(wn,z,S,BAND);
  const tss=ss.pick?ss.pick.tss:0;
  const ILpk=Io+dILmax/2,ILrms=Math.sqrt(Io*Io+dILmax*dILmax/12);
  const sigma=under?z*wn:wn*(z-Math.sqrt(z*z-1));
  const durMax=0.95*Math.floor(MAXPTS/52)/S.fs;
  const dur=Math.min(durMax,Math.max(2*S.ts,tss+10/sigma,60/S.fs));
  return{Io,Po,n,Dmin,Lmin,L,dILmax,dILnom,Cmin,C,dvo,esrMax,Lcrit,wn,z,Mp,ss,tss,ILpk,ILrms,dur,durLimited:dur<2*S.ts,
    vds:S.vinmax,vrrm:n*S.vinmax,ipk:n*ILpk,iqrms:n*Io*Math.sqrt(S.D),icrms:dILmax/(2*Math.sqrt(3))};
}
