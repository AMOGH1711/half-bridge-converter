/* Component data. Values come from manufacturer datasheets and distributor listings; every entry links to its source. */

/* characterized MOSFETs in the version 1 format; device.js converts them to records with min/typ/max */
export const DEVLIB=(()=>{const P=(v,src='ds',cond='')=>({v,src,cond});return[
 {id:'IPP200N25N3G',pn:'IPP200N25N3 G',mfr:'Infineon',fam:'OptiMOS 3',tech:'lv',pkg:'TO-220 (same die as IPB D²PAK, IPI TO-262)',
  rev:'Datasheet Rev. 2.4, 2011-07-14',url:'https://www.infineon.com/cms/en/product/power/mosfet/n-channel/ipp200n25n3-g/',
  srcs:[{t:'Infineon datasheet Rev. 2.4 (values as tabulated in the gate-charge study, Table 1)',u:''},{t:'Datasheet copy with ratings (logosfoundation.org)',u:'https://www.logosfoundation.org/instrum_gwr/thunderwood/IPP200N25N3.pdf'}],
  p:{vds:P(250,'ds','VGS = 0, ID = 1 mA'),vgsMax:P(20),idC25:P(64),idC100:P(46),idPulse:P(256),tjMax:P(175),rthjc:P(0.5,'ds','max'),
   vth:P(3,'ds','VDS = VGS, ID = 270 µA'),vthMin:P(2),vthMax:P(4),ith:P(270),rdsTyp:P(17.5,'ds','VGS = 10 V, ID = 64 A'),rdsMax:P(20,'ds','VGS = 10 V, ID = 64 A'),
   gfs:P(122,'ds','typ, ID = 64 A'),gfsId:P(64),rg:P(2.4),
   capV:P(100,'ds','VGS = 0, f = 1 MHz'),ciss:P(5340),coss:P(297),crss:P(4),qoss:P(135,'ds','VDD = 100 V, VGS = 0'),qossV:P(100),
   qVdd:P(100),qId:P(25),qVgs:P(10),qg:P(64,'ds','typ; 86 nC max'),qgs:P(22),qgd:P(7),qsw:P(13),vpl:P(4.2),
   tdon:P(18,'ds','VDD 100 V, ID 25 A, RG 1.6 Ω, VGS 10 V'),tr:P(20),tdoff:P(45),tf:P(12),
   vsd:P(1,'ds','IF = 64 A'),trr:P(170,'ds','IF 25 A, 100 A/µs'),qrr:P(780,'ds','IF 25 A, 100 A/µs')}},
 {id:'IPP220N25NFD',pn:'IPP220N25NFD',mfr:'Infineon',fam:'OptiMOS FD (fast diode)',tech:'lv',pkg:'TO-220',
  rev:'Datasheet Rev. 2.0, 2014-02-06',url:'https://www.infineon.com/cms/en/product/power/mosfet/n-channel/ipp220n25nfd/',
  srcs:[{t:'Infineon datasheet Rev. 2.0 (copy at chipdip.ru)',u:'https://static.chipdip.ru/lib/633/DOC011633810.pdf'}],
  p:{vds:P(250),vgsMax:P(20),idC25:P(61),idC100:P(44),idPulse:P(244),tjMax:P(175),rthjc:P(0.5,'ds','max'),
   vth:P(3,'ds','ID = 270 µA'),vthMin:P(2),vthMax:P(4),ith:P(270),rdsTyp:P(19,'ds','VGS 10 V, ID 61 A'),rdsMax:P(22),gfs:P(120,'ds','ID = 61 A'),gfsId:P(61),rg:P(2.5),
   capV:P(125,'ds','VGS = 0, f = 1 MHz'),ciss:P(5320),coss:P(299),crss:P(6),qoss:P(144,'ds','VDD = 125 V'),qossV:P(125),
   qVdd:P(125),qId:P(61),qVgs:P(10),qg:P(65,'ds','typ; 86 nC max'),qgs:P(24),qgd:P(7),qsw:P(16),vpl:P(4.5),
   tdon:P(14,'ds','VDD 125 V, ID 30.5 A, RG 1.6 Ω'),tr:P(10),tdoff:P(26),tf:P(8),
   vsd:P(1),trr:P(128,'ds','IF 42.7 A, 100 A/µs'),qrr:P(623,'ds','IF 42.7 A, 100 A/µs')}},
 {id:'STP25N018M9',pn:'STP25N018M9',mfr:'STMicroelectronics',fam:'MDmesh M9 (superjunction)',tech:'sj',pkg:'TO-220',
  rev:'DS14761 Rev. 2, 15 Jan 2025',url:'https://www.st.com/en/power-transistors/stp25n018m9.html',
  srcs:[{t:'ST datasheet DS14761 Rev. 2',u:'https://st.com/resource/en/datasheet/stp25n018m9.pdf'}],
  p:{vds:P(250),vgsMax:P(30),idC25:P(56),idC100:P(54,'ds','as printed in the datasheet'),idPulse:P(375),tjMax:P(150),rthjc:P(0.39),
   vth:P(3.7,'ds','ID = 250 µA'),vthMin:P(3.2),vthMax:P(4.2),ith:P(250),rdsTyp:P(15,'ds','VGS 10 V, ID 28 A'),rdsMax:P(18),rg:P(1,'ds','f = 250 kHz, open drain'),
   capV:P(100,'ds','VGS = 0, f = 250 kHz'),ciss:P(4600),coss:P(250),coTr:P(2130,'ds','Coss eq., VDS 0 to 200 V'),coV:P(200),
   qVdd:P(100),qId:P(28),qVgs:P(10),qg:P(85),qgs:P(23),qgd:P(32),
   tdon:P(23,'ds','VDD 100 V, ID 28 A, RG 4.7 Ω, VGS 10 V'),tr:P(3.6),tdoff:P(61),tf:P(31),
   vsd:P(1.6,'ds','ISD 55 A'),trr:P(151,'ds','ISD 55 A, 100 A/µs'),qrr:P(900,'ds','ISD 55 A, 100 A/µs')}},
 {id:'IPP65R090CFD7',pn:'IPP65R090CFD7',mfr:'Infineon',fam:'CoolMOS CFD7 (superjunction)',tech:'sj',pkg:'TO-220',
  rev:'Datasheet Rev. 2.0, 2020-10-28',url:'https://www.infineon.com/cms/en/product/power/mosfet/n-channel/500v-950v/ipp65r090cfd7/',
  srcs:[{t:'Infineon datasheet Rev. 2.0',u:'https://www.infineon.com/assets/row/public/documents/24/49/infineon-ipp65r090cfd7-datasheet-en.pdf'}],
  p:{vds:P(650),vgsMax:P(20,'ds','static; ±30 V AC'),idC25:P(25),idC100:P(16),idPulse:P(107),tjMax:P(150),rthjc:P(0.98,'ds','max'),
   vth:P(4,'ds','ID = 0.63 mA'),vthMin:P(3.5),vthMax:P(4.5),ith:P(630),rdsTyp:P(68,'ds','VGS 10 V, ID 12.5 A'),rdsMax:P(90),rdsHot:P(150,'ds','Tj = 150 °C'),rg:P(5.9,'ds','f = 1 MHz'),
   capV:P(400,'ds','VGS = 0, f = 250 kHz'),ciss:P(2513),coss:P(40),coTr:P(955,'ds','VDS 0 to 400 V'),coEr:P(92,'ds','VDS 0 to 400 V'),coV:P(400),eoss:P(7.4,'ds','at 400 V'),eossV:P(400),
   qVdd:P(400),qId:P(12.5),qVgs:P(10),qg:P(53),qgs:P(14),qgd:P(17),vpl:P(5.7),
   tdon:P(25,'ds','VDD 400 V, ID 12.5 A, RG 5.3 Ω, VGS 13 V'),tr:P(11),tdoff:P(92),tf:P(5),
   vsd:P(1),trr:P(147,'ds','IF 12.5 A, 100 A/µs'),qrr:P(780,'ds','IF 12.5 A, 100 A/µs')}},
];})();

/* MOSFETs known by their summary values only (rating, on-resistance, charges) */
export const MOSFETS=[
 {pn:'BSZ097N10NS5',src:'Arrow (Infineon datasheet)',mfr:'Infineon',fam:'OptiMOS 5',tech:'lv',vds:100,rds:9.7,qg:22,qoss:30,qossV:50,pkg:'TSDSON-8 3.3×3.3',url:'https://static6.arrow.com/aropdfconversion/4434306c2a5199294826fe508829e54f3cbb973e/infineon-bsz097n10ns5-datasheet-v02_05-en.pdf'},
 {pn:'BSC070N10NS5',src:'Infineon datasheet',mfr:'Infineon',fam:'OptiMOS 5',tech:'lv',vds:100,rds:7.0,id:80,qg:30,qoss:41,qossV:50,pkg:'SuperSO8 5×6',url:'https://pdf.elecfans.com/EUPEC/BSC070N10NS5.html'},
 {pn:'BSC110N15NS5SC',src:'Infineon',mfr:'Infineon',fam:'OptiMOS 5',tech:'lv',vds:150,rds:11,id:77,qg:28,qoss:78,qossV:75,pkg:'WSON-8, dual-side cooled',url:'https://www.infineon.com/assets/row/public/documents/24/49/infineon-bsc110n15ns5sc-datasheet-en.pdf'},
 {pn:'BSC093N15NS5',src:'LCSC (Infineon datasheet)',mfr:'Infineon',fam:'OptiMOS 5',tech:'lv',vds:150,rds:9.3,id:87,qg:33,qoss:91,qossV:75,qrr:58,pkg:'SuperSO8 5×6',url:'https://wmsc.lcsc.com/wmsc/upload/file/pdf/v2/lcsc/2201121830_Infineon-Technologies-BSC093N15NS5ATMA1_C2939952.pdf'},
 {pn:'IPP60R180P7',src:'Farnell (Infineon datasheet)',mfr:'Infineon',fam:'CoolMOS P7',tech:'sj',vds:600,rds:180,qg:25,eoss:2.6,pkg:'TO-220',diode:'std',url:'https://www.farnell.com/datasheets/2362697.pdf'},
 {pn:'STW45N60DM6',src:'ST',mfr:'STMicroelectronics',fam:'MDmesh DM6',tech:'sj',vds:600,rds:99,id:30,pkg:'TO-247',diode:'fast',url:'https://www.st.com/en/power-transistors/stw45n60dm6.html'},
 {pn:'IPBE65R145CFD7A',src:'Infineon',mfr:'Infineon',fam:'CoolMOS CFD7A',tech:'sj',vds:650,rds:145,qg:36,eoss:4.7,qrr:520,pkg:'D²PAK 7-pin, automotive',diode:'fast',url:'https://www.infineon.com/assets/row/public/documents/24/49/infineon-ipbe65r145cfd7a-datasheet-en.pdf'},
 {pn:'IPT65R099CFD7',src:'Infineon',mfr:'Infineon',fam:'CoolMOS CFD7',tech:'sj',vds:650,rds:99,qg:39,eoss:6.1,pkg:'TOLL (HSOF-8)',diode:'fast',url:'https://www.infineon.com/assets/row/public/documents/24/49/infineon-ipt65r099cfd7-datasheet-cn.pdf'},
 {pn:'IPP65R090CFD7',src:'Infineon',mfr:'Infineon',fam:'CoolMOS CFD7',tech:'sj',vds:650,rds:90,qg:53,eoss:7.4,pkg:'TO-220',diode:'fast',url:'https://www.infineon.com/assets/row/public/documents/24/49/infineon-ipp65r090cfd7-datasheet-en.pdf'},
 {pn:'IPP65R075CFD7A',src:'Infineon',mfr:'Infineon',fam:'CoolMOS CFD7A',tech:'sj',vds:650,rds:75,qg:68,eoss:8.8,pkg:'TO-220, automotive',diode:'fast',url:'https://www.infineon.com/assets/row/public/documents/24/49/infineon-ipp65r075cfd7a-datasheet-en.pdf'},
 {pn:'IPT65R040CFD7',src:'Infineon',mfr:'Infineon',fam:'CoolMOS CFD7',tech:'sj',vds:650,rds:40,qg:97,eoss:14.8,pkg:'TOLL (HSOF-8)',diode:'fast',url:'https://www.infineon.com/assets/row/public/documents/24/49/infineon-ipt65r040cfd7-datasheet-cn.pdf'},
 {pn:'C3M0065100K',src:'Wolfspeed',mfr:'Wolfspeed',fam:'C3M SiC',tech:'sic',vds:1000,rds:78,id:35,qg:35,pkg:'TO-247-4',diode:'sic',vgs:15,note:'last-time buy',url:'https://www.wolfspeed.com/c3m0065100k'},
 {pn:'IPW65R310CFD',src:'Mouser (Infineon datasheet)',mfr:'Infineon',fam:'CoolMOS CFD2',tech:'sj',vds:650,rds:310,qg:41,eoss:3.5,pkg:'TO-247 (also TO-220, D²PAK)',diode:'fast',url:'https://www.mouser.com/datasheet/2/196/Infineon-IPX65R310CFD-DS-v02_03-en-356119.pdf'},
 {pn:'IPW65R099C6',src:'Mouser (Infineon datasheet)',mfr:'Infineon',fam:'CoolMOS C6',tech:'sj',vds:650,rds:99,qg:127,eoss:10,pkg:'TO-247 (also TO-220, D²PAK)',diode:'std',url:'https://www.mouser.com/ds/2/196/Infineon-IPW65R099C6-DS-v02_00-en-773970.pdf'},
 {pn:'FCH190N65F',src:'Mouser (onsemi datasheet)',mfr:'onsemi',fam:'SUPERFET II FRFET',tech:'sj',vds:650,rds:190,id:20.6,qg:60,pkg:'TO-247',diode:'fast',url:'https://www.mouser.com/datasheet/2/308/FCH190N65F_D-1805897.pdf'},
 {pn:'NTHL065N65S3HF',src:'onsemi',mfr:'onsemi',fam:'SUPERFET III FRFET',tech:'sj',vds:650,rds:65,id:46,qg:98,pkg:'TO-247',diode:'fast',url:'https://www.onsemi.com/products/discrete-power-modules/mosfets/high-voltage-mosfets/nthl065n65s3hf'},
 {pn:'TK040N65Z',src:'Toshiba / DigiKey',mfr:'Toshiba',fam:'DTMOS VI',tech:'sj',vds:650,rds:40,id:57,qg:105,qrr:8000,pkg:'TO-247',diode:'std',url:'https://toshiba.semicon-storage.com/info/lookup.jsp?pid=TK040N65Z'},
 {pn:'C3M0060065K',src:'Wolfspeed datasheet',mfr:'Wolfspeed',fam:'C3M SiC',tech:'sic',vds:650,rds:79,id:37,qg:46,eoss:15,eossV:600,pkg:'TO-247-4',diode:'sic',vgs:15,url:'https://forum.wolfspeed.com/uploads/STLEPVMH4ALA/cree-c3m0060065k.pdf'},
 {pn:'NTH4L023N065M3S',src:'Mouser (onsemi datasheet)',mfr:'onsemi',fam:'EliteSiC M3S',tech:'sic',vds:650,rds:23,id:40,qg:69,pkg:'TO-247-4L',diode:'sic',vgs:18,url:'https://www.mouser.com/pdfDocs/NTH4L023N065M3S.pdf'},
];
/* relative rise of the on-resistance per °C, by technology */
export const HOT={lv:{a:0.0065},sj:{a:0.0095},sic:{a:0.0025}};

export const DIODES=[
 {pn:'STPS40L45C',src:'Farnell (ST datasheet)',mfr:'STMicroelectronics',type:'Schottky, low drop',vrrm:45,ifav:20,vt0:0.28,rd:10.5,vfmax:0.49,vfAt:'20 A, 125 °C',ifsm:220,pkg:'TO-220AB / TO-247 / D²PAK, dual common cathode',dual:true,url:'https://www.farnell.com/datasheets/1786042.pdf'},
 {pn:'STPS30150C',src:'ST datasheet',mfr:'STMicroelectronics',type:'Schottky',vrrm:150,ifav:15,vt0:0.64,rd:7.3,vfmax:0.75,vfAt:'15 A, 125 °C',ifsm:220,pkg:'TO-220AB / TO-247 / D²PAK, dual common cathode',dual:true,url:'https://datasheet.ciiva.com/906/cd00002412-906803.pdf'},
 {pn:'V30200C',src:'Arrow (Vishay datasheet)',mfr:'Vishay',type:'Trench MOS Schottky (TMBS)',vrrm:200,ifav:15,vf:0.648,vfAt:'typical',vfmax:1.1,ifsm:250,pkg:'TO-220AB, dual common cathode',dual:true,url:'https://static6.arrow.com/aropdfconversion/2dbb722dfa2784571d283ebed01c2d0a2d8ebdc5/v30200c.pdf'},
 {pn:'STTH3002',src:'ST datasheet',mfr:'STMicroelectronics',type:'Ultrafast silicon',vrrm:200,ifav:30,vf:0.77,vfAt:'typical',vfmax:1.05,trr:22,ifsm:300,pkg:'DO-247 / D²PAK, single (two needed)',url:'https://static.chipdip.ru/lib/510/DOC034510668.pdf'},
 {pn:'C3D10065A',src:'Wolfspeed',mfr:'Wolfspeed',type:'SiC Schottky',vrrm:650,ifav:10,vf:1.5,vfAt:'10 A, 25 °C; 2.0 V at 175 °C',vfmax:1.8,qc:24,pkg:'TO-220-2, single (two needed)',note:'NRND',url:'https://assets.wolfspeed.com/uploads/2020/12/C3D10065E.pdf'},
 {pn:'STPS20H100C',src:'Farnell (ST datasheet)',mfr:'STMicroelectronics',type:'Schottky',vrrm:100,ifav:10,vt0:0.55,rd:9,vfmax:0.64,vfAt:'10 A, 125 °C',pkg:'TO-220AB / D²PAK / I²PAK, dual common cathode',dual:true,url:'https://www.farnell.com/datasheets/83904.pdf'},
 {pn:'IDH10G65C6',src:'Infineon / RS',mfr:'Infineon',type:'SiC Schottky, CoolSiC G6',vrrm:650,ifav:10,vf:1.25,vfAt:'10 A, 25 °C',pkg:'TO-220-2, single (two needed)',url:'https://infineon.com/cms/en/product/power/diodes-thyristors/coolsic-schottky-diodes/idh10g65c6'},
];

export const CAPS=[
 {pn:'C5750X7S2A106M230KB',src:'Arrow listing',mfr:'TDK',type:'MLCC, X7S 2220',mlcc:true,c:10,v:100,esr:3,esrEst:true,irip:null,pkg:'SMD 2220',note:'NRND',url:'https://www.arrow.com/en/products/c5750x7s2a106m230kb/tdk.html'},
 {pn:'EEH-ZA1J330P',src:'Panasonic',mfr:'Panasonic',type:'Hybrid polymer, ZA',c:33,v:63,esr:40,irip:1.7,pkg:'SMD can 8 × 10.2 mm',url:'https://na.industrial.panasonic.com/products/capacitors/polymer-capacitors/series/79/model/105'},
 {pn:'EEU-FR1J101',src:'LCSC / RS listing',mfr:'Panasonic',type:'Aluminium electrolytic, FR',c:100,v:63,esr:63,irip:0.761,pkg:'Radial 10 × 12.5 mm',url:'https://www.lcsc.com/product-detail/C407952.html'},
 {pn:'EEH-ZA1E221P',src:'Panasonic',mfr:'Panasonic',type:'Hybrid polymer, ZA',c:220,v:25,esr:27,irip:2.3,pkg:'SMD can 8 × 10.2 mm',url:'https://na.industrial.panasonic.com/products/capacitors/lineup/polymer-capacitors/series/79/model/82'},
 {pn:'PCR1J101MCL1GS',src:'DigiKey listing',mfr:'Nichicon',type:'Conductive polymer, CR',c:100,v:63,esr:24,irip:3,pkg:'SMD can 10 × 12.7 mm',url:'https://www.digikey.com.br/en/products/detail/nichicon/PCR1J101MCL1GS/4694705'},
 {pn:'63PJV100M10X12.5',src:'DigiKey listing',mfr:'Rubycon',type:'Hybrid polymer, PJV',c:100,v:63,esr:19,irip:2.7,pkg:'SMD can 10 × 12.8 mm',url:'https://www.digikey.com/en/products/detail/rubycon/63PJV100M10X12-5/15964419'},
 {pn:'63PZJ100M10X11',src:'DigiKey listing',mfr:'Rubycon',type:'Hybrid polymer, PZF',c:100,v:63,esr:19,irip:2.7,pkg:'Radial 10 × 16.5 mm',url:'https://www.digikey.com.au/en/products/detail/rubycon/63PZJ100M10X11/15964357'},
 {pn:'63PKV100M10X10.5',src:'DigiKey listing',mfr:'Rubycon',type:'Hybrid polymer, PKV',c:100,v:63,esr:30,irip:2,pkg:'SMD can 10 × 10.5 mm',url:'https://www.digikey.ca/en/products/detail/rubycon/63PKV100M10X10-5/27484904'},
 {pn:'63ZLJ100M8X16',src:'Arrow listing',mfr:'Rubycon',type:'Aluminium electrolytic, ZLJ',c:100,v:63,esr:130,esrEst:true,irip:0.99,pkg:'Radial 8 × 16 mm',url:'https://www.arrow.com/en/products/63zlj100m8x16/rubycon'},
 {pn:'100ZLH33MEFC8X11.5',src:'LCSC listing',mfr:'Rubycon',type:'Aluminium electrolytic, ZLH',c:33,v:100,esr:360,irip:0.462,pkg:'Radial 8 × 11.5 mm',url:'https://www.lcsc.com/product-detail/C441625.html'},
];

/* output inductors; isat is the current at 10 % inductance drop where the maker states it */
export const INDUCTORS=[
 {pn:'74437641413302',mfr:'Würth Elektronik',type:'MnZn, flat wire, through-hole',L:33,tol:20,dcr:1.55,isat:30.9,isat30:58,irms:51.7,rise:40,url:'https://www.we-online.com/components/products/datasheet/74437641413302.pdf',src:'Würth datasheet'},
 {pn:'7443763540330',mfr:'Würth Elektronik',type:'WE-HCFT, MnZn, through-hole',L:33,tol:20,dcr:6.38,isat:38.9,irms:32,url:'https://uk.rs-online.com/web/p/leaded-inductors/1857298',src:'RS and element14 listings'},
 {pn:'7443633300',mfr:'Würth Elektronik',type:'WE-HCF 2013, MnZn, SMD',L:33,tol:15,dcr:11.4,isat:11,irms:12,url:'https://uk.rs-online.com/web/p/surface-mount-inductors/7445053',src:'RS and element14 listings'},
 {pn:'IHLP6767GZER330M11',mfr:'Vishay',type:'IHLP-6767GZ-11, metal composite, SMD',L:33,tol:20,dcr:35.1,isat:null,irms:10.7,url:'https://uk.rs-online.com/web/p/surface-mount-inductors/7487628',src:'RS and Future listings'},
 {pn:'SER2918H-333KL',mfr:'Coilcraft',type:'SER2900, ferrite, flat wire, SMD',L:33,tol:10,dcr:2.86,isat:7,isat30:9.6,irms:28,rise:40,url:'https://www.coilcraft.com/pdfs/ser2900.pdf',src:'Coilcraft Document 644'},
 {pn:'SER2918H-223KL',mfr:'Coilcraft',type:'SER2900, ferrite, flat wire, SMD',L:22,tol:10,dcr:2.86,isat:12,isat30:15,irms:28,rise:40,url:'https://www.coilcraft.com/pdfs/ser2900.pdf',src:'Coilcraft Document 644'},
 {pn:'SER2918H-153KL',mfr:'Coilcraft',type:'SER2900, ferrite, flat wire, SMD',L:15,tol:10,dcr:2.86,isat:18,isat30:21.9,irms:28,rise:40,url:'https://www.coilcraft.com/pdfs/ser2900.pdf',src:'Coilcraft Document 644'},
 {pn:'SER2918H-103KL',mfr:'Coilcraft',type:'SER2900, ferrite, flat wire, SMD',L:10,tol:10,dcr:2.86,isat:28,isat30:32.1,irms:28,rise:40,url:'https://www.coilcraft.com/pdfs/ser2900.pdf',src:'Coilcraft Document 644'},
 {pn:'SER2915H-472KL',mfr:'Coilcraft',type:'SER2900, ferrite, flat wire, SMD',L:4.7,tol:10,dcr:2.05,isat:42,isat30:50.1,irms:30,rise:40,url:'https://www.coilcraft.com/pdfs/ser2900.pdf',src:'Coilcraft Document 644'},
];

/* Transformers are wound for the design, so these are starting points, not products. Lm and Lk in the units of the parameters. */
export const TRANSFORMERS=[
 {pn:'Example 7.1',mfr:'Design value',type:'400 V to 48 V, ideal coupling',n:0.3,Lm:2,Lk:0},
 {pn:'Example 7.1 with leakage',mfr:'Design value',type:'400 V to 48 V, 4 µH leakage',n:0.3,Lm:2,Lk:4},
 {pn:'48 V to 12 V',mfr:'Design value',type:'120 W example',n:0.65,Lm:0.25,Lk:0.2},
 {pn:'750 W project, 1 : 1.3',mfr:'Design value',type:'98 to 130 V in, 50 V out',n:1.3,Lm:0.5,Lk:0},
];

/* PWM controllers. dmax is the largest duty cycle of each output (guaranteed minimum where the maker gives one); fmax is the
   highest switching frequency in kHz, half of the oscillator frequency because the two outputs alternate. */
export const CONTROLLERS=[
 {id:'ideal',pn:'Ideal PWM',mfr:'',type:'No limits of its own',dmax:0.49,fmax:Infinity,fmin:0},
 {id:'SG3525A',pn:'SG3525A',mfr:'onsemi',type:'Voltage mode, two alternating outputs, soft start',dmax:0.45,dtyp:0.49,fmax:200,fmin:0.05,vcc:[8,35],url:'https://www.onsemi.com/products/power-management/dc-dc-power-conversion/controllers/sg3525a',src:'onsemi SG3525A/D: DCmax 45 % min, 49 % typ; oscillator 100 Hz to 400 kHz'},
 {id:'TL494',pn:'TL494',mfr:'Texas Instruments',type:'Voltage mode, push-pull outputs, dead-time control',dmax:0.45,fmax:150,fmin:0.5,vcc:[7,40],url:'https://www.ti.com/product/TL494',src:'TI SLVS074: 45 % maximum duty cycle per output; recommended oscillator up to 300 kHz'},
];

/* ---------- gate drivers: typical values, onsemi NCP51530/D Rev. 6 (February 2023), in V, A, Ω, ns, µs, mA ---------- */
export const GDURL='https://www.onsemi.com/download/data-sheet/pdf/ncp51530-d.pdf';
export const GDB={rsrc:1.5,rsnk:1.25,ipu:3.5,ipd:3,tdon:25,tdoff:25,tdmax:40,uvcOn:9.1,uvbOn:8.5,uvbOff:8,tst:10,iqc:0.15,iqb:0.1,ioc:0.7,iob:0.7,vmin:10,vmax:17,vhb:700,rth:183};
export const GDLIB={B:{...GDB,pn:'NCP51530B',mfr:'onsemi',sub:'25 ns delay'},A:{...GDB,pn:'NCP51530A',mfr:'onsemi',sub:'60 ns delay',tdon:60,tdoff:60,tdmax:100},C:{...GDB,pn:'Custom driver',mfr:'',sub:'your values',tdmax:NaN,custom:true}};
export const GDFLD=[['rsrc','Output resistance, source','Ω'],['rsnk','Output resistance, sink','Ω'],['ipu','Peak source current','A'],['ipd','Peak sink current','A'],['tdon','Turn-on delay','ns'],['tdoff','Turn-off delay','ns'],['uvcOn','V<sub>CC</sub> lockout, on above','V'],['uvbOn','V<sub>B</sub> lockout, on above','V'],['uvbOff','V<sub>B</sub> lockout, off below','V'],['tst','High-side start-up time','µs'],['iqc','Quiescent current, V<sub>CC</sub>','mA'],['iqb','Quiescent current, V<sub>B</sub>','mA']];

/* shop search pages, opened in the web browser on request */
export const SHOPS=[['Mouser','https://www.mouser.com/c/?q='],['DigiKey','https://www.digikey.com/en/products/result?keywords='],['element14','https://www.farnell.com/search?st='],['RS','https://uk.rs-online.com/web/c/?searchTerm='],['Arrow','https://www.arrow.com/en/products/search?q='],['LCSC','https://www.lcsc.com/search?q='],['Octopart','https://octopart.com/search?q=']];
