// Dobbelanimatie: kopie van Dobbelstenen/code/dice.js met twee aanpassingen voor het bord
// (gooien vanuit de hoek van de speler, landen binnen het bord). Zie randomThrow() en run().
// Let op: ES-module met three.js/cannon-es van esm.sh, werkt dus alleen online (niet via dubbelklik).
import * as THREE from 'https://esm.sh/three@0.160.0';
import * as CANNON from 'https://esm.sh/cannon-es@0.20.0';
const TAU=Math.PI*2,G=500,FPS=60,cl=(v,a,b)=>Math.max(a,Math.min(b,v)),R=Math.random,rr=(a,b)=>a+R()*(b-a);
const RY={body:'#c4161b',pip:'#e9d01c',rough:.28},YR={body:'#f3cf0e',pip:'#c0221a',rough:.28};
// Aanpassing De kolonisten van Gennep: lavasteen (vulkaan, js/volcano.js): basalt met gloeiende barsten en oranje ogen
const LAVA={body:'#2b1a14',pip:'#ff8a1e',rough:.5,cracks:true};
const SCHEMES={'rood/geel':[RY,YR],ivoor:[{body:'#efe6d1',pip:'#1c1915',rough:.36}],rood:[{body:'#9c1c17',pip:'#f5efe3',rough:.3}],zwart:[{body:'#1f1d1b',pip:'#ecdfc4',rough:.34}]};
const A=.27,M=.5,Z=.73,PIPS={1:[[M,M]],2:[[A,A],[Z,Z]],3:[[A,A],[M,M],[Z,Z]],4:[[A,A],[Z,A],[A,Z],[Z,Z]],5:[[A,A],[Z,A],[A,Z],[Z,Z],[M,M]],6:[[A,A],[A,M],[A,Z],[Z,A],[Z,M],[Z,Z]]};
const FACE_VALS=[1,6,2,5,3,4],FACE_N=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(a=>new THREE.Vector3(...a));
const DIRS=['rechts','rechtsonder','onder','linksonder','links','linksboven','boven','rechtsboven'];

function roundedBox(size,r,seg){const g=new THREE.BoxGeometry(size,size,size,seg,seg,seg),p=g.attributes.position,n=g.attributes.normal,h=size/2-r,v=new THREE.Vector3(),c=new THREE.Vector3(),d=new THREE.Vector3();
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);c.set(cl(v.x,-h,h),cl(v.y,-h,h),cl(v.z,-h,h));d.copy(v).sub(c).normalize();v.copy(c).addScaledVector(d,r);p.setXYZ(i,v.x,v.y,v.z);n.setXYZ(i,d.x,d.y,d.z);}
  p.needsUpdate=n.needsUpdate=true;return g;}
function faceMaps(v,sc,N=512,aniso=8){const mk=()=>{const c=document.createElement('canvas');c.width=c.height=N;return[c,c.getContext('2d')];},[c1,x]=mk(),[c2,b]=mk();
  x.fillStyle=sc.body;x.fillRect(0,0,N,N);for(let i=0;i<2500;i++){x.fillStyle=R()<.5?'rgba(255,255,255,.035)':'rgba(0,0,0,.035)';x.fillRect(R()*N,R()*N,1+R()*3,1+R()*3);}
  b.fillStyle='#fff';b.fillRect(0,0,N,N);const pr=N*.082;
  if(sc.cracks){x.lineCap='round';x.lineJoin='round';for(let k=0;k<6;k++){let px=R()*N,py=R()*N,a=R()*TAU;const pts=[[px,py]];for(let s=0;s<6;s++){a+=rr(-.8,.8);px+=Math.cos(a)*N*.07;py+=Math.sin(a)*N*.07;pts.push([px,py]);}
    [['rgba(255,80,20,.5)',N*.016],['rgba(255,200,90,.75)',N*.005]].forEach(([c,w])=>{x.strokeStyle=c;x.lineWidth=w;x.beginPath();pts.forEach(([u,v],i)=>i?x.lineTo(u,v):x.moveTo(u,v));x.stroke();});}}
  PIPS[v].forEach(([u,w])=>{const px=u*N,py=w*N;let g=x.createRadialGradient(px,py,0,px,py,pr*1.12);g.addColorStop(0,sc.pip);g.addColorStop(.82,sc.pip);g.addColorStop(1,'rgba(0,0,0,0)');
    x.fillStyle=g;x.beginPath();x.arc(px,py,pr*1.12,0,TAU);x.fill();
    x.strokeStyle='rgba(0,0,0,.28)';x.lineWidth=pr*.14;x.beginPath();x.arc(px,py,pr*.98,Math.PI*1.05,Math.PI*1.95);x.stroke();x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=pr*.1;x.beginPath();x.arc(px,py,pr*.95,Math.PI*.1,Math.PI*.9);x.stroke();
    g=b.createRadialGradient(px,py,0,px,py,pr*1.15);g.addColorStop(0,'#1a1a1a');g.addColorStop(.6,'#3a3a3a');g.addColorStop(.88,'#b8b8b8');g.addColorStop(1,'#fff');b.fillStyle=g;b.beginPath();b.arc(px,py,pr*1.15,0,TAU);b.fill();});
  const map=new THREE.CanvasTexture(c1);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=aniso;const bump=new THREE.CanvasTexture(c2);return{map,bump};}
// Aanpassing De kolonisten van Gennep (Burchten en Barbaren): de gebeurtenissteen, ivoor (variant A uit het plan-artifact).
// Waarde 1-3 = schip (zwart drakenschip, zwart-rood zeil), 4 = poort blauw (politiek), 5 = groen (wetenschap), 6 = geel (handel).
// Getekend in een 100x100-ontwerp (zelfde paden als het artifact) en iets ingekrompen, vrij van de afgeronde rand.
const EV_GATE={4:'#2d63c8',5:'#2f8f46',6:'#e0a91b'};
function eventMaps(v,N=512,aniso=8){const mk=()=>{const c=document.createElement('canvas');c.width=c.height=N;return[c,c.getContext('2d')];},[c1,x]=mk(),[c2,b]=mk();
  x.fillStyle='#efe6d1';x.fillRect(0,0,N,N);for(let i=0;i<2500;i++){x.fillStyle=R()<.5?'rgba(255,255,255,.035)':'rgba(0,0,0,.035)';x.fillRect(R()*N,R()*N,1+R()*3,1+R()*3);}
  b.fillStyle='#fff';b.fillRect(0,0,N,N);
  const k=N/100*.86,o=N*.07;
  // fill/stroke op beide canvassen: kleur op de textuur, licht verdiept in de bumpmap (ingelegd)
  const P=(d,fill,stroke,w,alpha=1)=>{const p=new Path2D(d);[[x,fill,stroke],[b,fill&&'#b4b4b4',stroke&&'#9a9a9a']].forEach(([c,f,s])=>{c.save();c.setTransform(k,0,0,k,o,o);c.globalAlpha=alpha;c.lineJoin='round';c.lineCap='round';
    if(f){c.fillStyle=f;c.fill(p);}if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke(p);}c.restore();});};
  const circ=(cx,cy,r)=>`M${cx-r} ${cy}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
  if(v<=3){const h='#191614',ol='#000',sail='M29 26H71Q74 42 71 57H29Q26 42 29 26Z';
    P('M10 86q10-5 20 0t20 0 20 0 20 0 20 0',null,'#3a6f98',3,.75);P('M50 22V64',null,ol,3.4);
    P(sail,h,ol,2.4);P('M36 26.5h8V56.5h-8ZM56 26.5h8V56.5h-8Z','#c8372d');P(sail,null,ol,2.4);
    P('M12 60Q50 70 88 60Q84 76 50 78Q17 76 12 60Z',h,ol,2.6);P('M85 61Q94 50 90 38Q88 32 82 33Q80 37 85 40Q88 48 82 56',h,ol,2.4);P(circ(85.5,36.5,1.4),ol);
    P('M15 61Q7 52 11 42Q14 38 17 42Q14 49 19 56',h,ol,2.4);[26,37,48,59,70].forEach(cx=>P(circ(cx,66.5,4),'#d9a21b',ol,1.6));}
  else{const f=EV_GATE[v],ol='#2a1208';P('M26 82V34h48v48Z',f,ol,2.8);[26,39.5,52.5,65].forEach(mx=>P(`M${mx} 24h9v11h-9Z`,f,ol,2.4));P('M28 33.6h44',null,f,3);
    P('M38 82V58A12 12 0 0 1 62 58V82Z',ol,ol,2.4);P('M44 50v32M50 47v35M56 50v32M38.5 64h23M38 73h24',null,'#b8ad98',2);P('M30 46h8M62 46h8M30 58h4M66 58h4',null,ol,1.6,.45);}
  const map=new THREE.CanvasTexture(c1);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=aniso;const bump=new THREE.CanvasTexture(c2);return{map,bump};}
function envMap(r){const s=new THREE.Scene();s.add(new THREE.Mesh(new THREE.BoxGeometry(20,20,20),new THREE.MeshBasicMaterial({color:0x5e554c,side:THREE.BackSide})));
  const add=(w,h,pos,k,col)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(col).multiplyScalar(k),side:THREE.DoubleSide}));m.position.set(...pos);m.lookAt(0,0,0);s.add(m);};
  add(8,8,[-5,9,-5],6,'#fff3e0');add(6,3,[7,5,3],2.2,'#e6edff');add(4,4,[3,8,6],1.5,'#ffffff');add(19,19,[0,-9.8,0],.7,'#9a7a4c');
  const pm=new THREE.PMREMGenerator(r),t=pm.fromScene(s,.04).texture;pm.dispose();return t;}
function blobTex(){const N=128,c=document.createElement('canvas');c.width=c.height=N;const x=c.getContext('2d'),g=x.createRadialGradient(N/2,N/2,0,N/2,N/2,N/2);
  g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.45,'rgba(255,255,255,.6)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,N,N);return new THREE.CanvasTexture(c);}
function randQuat(){const u=R(),v=R(),w=R();return[Math.sqrt(1-u)*Math.sin(TAU*v),Math.sqrt(1-u)*Math.cos(TAU*v),Math.sqrt(u)*Math.sin(TAU*w),Math.sqrt(u)*Math.cos(TAU*w)];}
function randVec(m){const a=R()*TAU,z=R()*2-1,s=Math.sqrt(1-z*z);return[Math.cos(a)*s*m,z*m,Math.sin(a)*s*m];}

const STYLES=[['worp',.3],['rol',.22],['schuif',.12],['hard',.16],['val',.12],['spin',.08]];
const SNAME={worp:'boogworp',rol:'lage rol',schuif:'schuivend',hard:'harde worp',val:'val van hoog',spin:'tollend'};
const MODE2={naast:'naast elkaar',achter:'achter elkaar',spreid:'uiteenlopend',samen:'tegen elkaar'};

export class DiceRoller{
  constructor(host,o={}){this.host=host;this.onResult=o.onResult;
    // Aanpassing 2026-12-18: kwaliteit 'licht' (standaard) of 'zwaar' (het oude). Licht = pixelratio 1, Phong i.p.v.
    // MeshPhysical (clearcoat/sheen: veel zwaardere shader, ±2,8 s compileren), geen PMREM-omgevingskaart (render-
    // targets + extra shaders), textures 256 i.p.v. 512 en minder hoekpunten. Vergelijken: dice-vergelijk.html.
    const lite=this.lite=o.quality!=='zwaar';
    // Aanpassing De kolonisten van Gennep: lichter voor de GPU. Gemeten op Intel Iris Xe: dobbelstenen alleen (89 worpen)
    // en het spel zonder dobbelstenen (39 worpen) gingen goed, samen crashte het GPU-proces rond worp 15 (wit scherm).
    // Daarom: geen MSAA (schermvullend canvas, 4x geheugen) maar lichte supersampling, geen schaduwkaart (de stenen
    // hebben een zachte blob-schaduw), geen preserveDrawingBuffer.
    // powerPreference 'default': geen wissel naar een andere GPU (laptops met twee GPU's), de stenen zijn licht genoeg
    const r=this.renderer=new THREE.WebGLRenderer({antialias:false,alpha:true,powerPreference:'default'});r.setPixelRatio(lite?1:Math.min(1.5,Math.max(1.25,devicePixelRatio)));r.outputColorSpace=THREE.SRGBColorSpace;
    // Context kwijt: niets meer tekenen en een lopende worp meteen afronden (het bord bepaalt de uitslag toch)
    // Een canvas zonder context tekent Chrome WIT over het hele scherm (bord en zee weg, alleen de spelershoeken
    // erboven bleven staan): dus meteen onzichtbaar maken, en pas weer tonen als de context terug is.
    r.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.lost=true;r.domElement.style.visibility='hidden';console.warn('Dobbelstenen: WebGL-context kwijt');
      const busy=this.play||this.pending||this.fade;this.play=null;this.pending=null;this.fade=null;if(busy&&this.onResult)this.onResult({});});
    r.domElement.addEventListener('webglcontextrestored',()=>{this.lost=false;this.warm=false;this.dirty=true;r.domElement.style.visibility='';console.info('Dobbelstenen: WebGL-context hersteld');});
    r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.05;r.shadowMap.enabled=false;r.setClearColor(0,0);
    r.domElement.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';host.appendChild(r.domElement);
    this.scene=new THREE.Scene();if(!lite)this.scene.environment=envMap(r);this.cam=new THREE.PerspectiveCamera(24,1,.1,1000);
    const dl=this.dl=new THREE.DirectionalLight(0xfff0d8,lite?2.6:2.3);if(!lite){dl.castShadow=true;dl.shadow.mapSize.set(1024,1024);dl.shadow.bias=-.0004;dl.shadow.normalBias=.03;}this.scene.add(dl,dl.target);
    this.scene.add(new THREE.HemisphereLight(0xfff4e6,0x5a4a35,lite?1.5:.35));
    // Licht: zonder omgevingskaart een tweede, zacht licht van de andere kant zodat de schaduwzijde niet zwart wordt
    if(lite){const fl=new THREE.DirectionalLight(0xe6edff,.7);fl.position.set(6,5,4);this.scene.add(fl);}
    const gp=this.ground=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShadowMaterial({opacity:.4}));gp.rotation.x=-Math.PI/2;gp.receiveShadow=true;gp.visible=false;this.scene.add(gp);
    this.geo=roundedBox(1,.15,lite?6:12);const bt=blobTex();
    // Aanpassing: drie stenen (de derde = gebeurtenissteen, Burchten en Barbaren); this.n = hoeveel er deze worp meedoen
    this.n=2;this.dice=[0,1,2].map(()=>{const outer=new THREE.Group(),inner=new THREE.Mesh(this.geo,[]);inner.castShadow=true;outer.add(inner);outer.visible=false;this.scene.add(outer);
      const blob=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({map:bt,color:0,transparent:true,depthWrite:false,opacity:0}));blob.rotation.x=-Math.PI/2;blob.position.y=.002;blob.visible=false;this.scene.add(blob);return{outer,inner,blob};});
    this.setColor(o.color||'rood/geel');this.view=10;this.ro=new ResizeObserver(()=>this.resize());this.ro.observe(host);this.resize();
    this.loop=this.loop.bind(this);this.raf=requestAnimationFrame(this.loop);}
  setColor(name){const set=SCHEMES[name]||SCHEMES['rood/geel'];if(this.colorName===name)return;this.colorName=name;const old=this.mats;
    const lite=this.lite,mat=({map,bump},rough)=>lite?new THREE.MeshPhongMaterial({map,bumpMap:bump,bumpScale:2.5,shininess:70,specular:0x555555,transparent:true})
        :new THREE.MeshPhysicalMaterial({map,bumpMap:bump,bumpScale:2.5,roughness:rough,clearcoat:.75,clearcoatRoughness:.15,sheen:.2,transparent:true});
    const sets=set.map(sc=>FACE_VALS.map(v=>mat(lite?faceMaps(v,sc,256,2):faceMaps(v,sc),sc.rough)));
    const ev=FACE_VALS.map(v=>mat(lite?eventMaps(v,256,2):eventMaps(v),.36));
    // Lavasteen: zelfde opbouw, de ogen en barsten gloeien licht op (emissive = de textuur zelf)
    const lava=FACE_VALS.map(v=>{const m=mat(lite?faceMaps(v,LAVA,256,2):faceMaps(v,LAVA),LAVA.rough);m.emissive=new THREE.Color(0xff6a00);m.emissiveMap=m.map;m.emissiveIntensity=.45;return m;});
    this.lavaMats=lava;this.base0=sets[0];
    this.dice.forEach((d,i)=>d.inner.material=i===2?ev:sets[i%sets.length]);this.mats=[...sets.flat(),...ev,...lava];if(old)old.forEach(m=>{m.map.dispose();m.bumpMap.dispose();m.dispose();});this.dirty=true;}
  resize(){const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h,false);this.aspect=w/h;this.updateCam();}
  setView(wd){if(Math.abs(wd-this.view)<.01)return;this.view=wd;this.updateCam();this.hide();}
  // Aanpassing De kolonisten van Gennep: verbergen tijdens het wegvagen voor een nieuwe worp mag die worp niet laten
  // hangen (anders komt er nooit een uitslag): de wachtende worp start dan meteen.
  hide(){const go=this.fade&&this.pending;this.play=null;this.fade=null;this.exitFx=null;this.dice.forEach(d=>{d.outer.visible=false;d.blob.visible=false;});this.dirty=true;if(go)this.start();}
  updateCam(){const a=this.aspect||1,hx=this.view/2,hz=hx/a,Hc=hz/Math.tan(this.cam.fov*Math.PI/360);Object.assign(this,{hx,hz,Hc});
    const c=this.cam;c.aspect=a;c.position.set(0,Hc,0);c.up.set(0,0,-1);c.lookAt(0,0,0);c.near=Hc*.05;c.far=Hc*3;c.updateProjectionMatrix();
    this.dl.position.set(-hx*.9,Hc*.8,-hz*.9);const s=this.dl.shadow.camera,e=Math.max(hx,hz)*1.5;Object.assign(s,{left:-e,right:e,top:e,bottom:-e,near:.1,far:Hc*3});s.updateProjectionMatrix();
    this.ground.scale.set(hx*5,hz*5,1);this.dirty=true;}
  // Aanpassing De kolonisten van Gennep: o.from = richting (radialen, vanaf het midden) waar de speler zit,
  // o.landR = straal rond het midden waarbinnen de stenen moeten landen (het bord).
  // Aanpassing: o.style dwingt een worpstijl af (windvlaag = 'rol'/'schuif' vanaf de zijkant)
  randomThrow(o={}){const hx=this.hx,hz=this.hz,u=R()*STYLES.reduce((s,x)=>s+x[1],0);let st='worp',acc=0;for(const[k,w]of STYLES){acc+=w;if(u<=acc){st=k;break;}}
    if(o.style&&SNAME[o.style])st=o.style;
    const th=o.from!=null?o.from+rr(-.3,.3):R()*TAU,c=Math.cos(th),s=Math.sin(th),k=Math.min((hx+2.2)/Math.max(1e-6,Math.abs(c)),(hz+2.2)/Math.max(1e-6,Math.abs(s))),sx=c*k,sz=s*k;
    let tx,tz;if(o.landR){const ta=R()*TAU,tr=Math.sqrt(R())*o.landR*.55;tx=Math.cos(ta)*tr;tz=Math.sin(ta)*tr;}else{tx=(R()-.5)*hx*1.1;tz=(R()-.5)*hz*1.1;}
    let dx=tx-sx,dz=tz-sz;const D=Math.hypot(dx,dz);dx/=D;dz/=D;const hm=this.Hc*.35;
    const mk=(ddx,ddz,ox,oz,sf)=>{let h,a,vy,w;const ax=[ddz,0,-ddx];
      if(st==='worp'){h=rr(1.5,5);a=rr(60,200);vy=rr(5,18);w=randVec(rr(15,40));}
      else if(st==='rol'){h=rr(.6,1);a=rr(40,140);vy=rr(0,3);w=null;}
      else if(st==='schuif'){h=rr(.52,.6);a=rr(130,210);vy=0;w=[rr(-2,2),rr(-8,8),rr(-2,2)];}
      else if(st==='hard'){h=rr(1,3);a=rr(200,420);vy=rr(8,20);w=randVec(rr(30,60));}
      else if(st==='val'){h=rr(8,14);a=rr(40,120);vy=rr(-2,2);w=randVec(rr(10,30));}
      else{h=rr(.6,1.4);a=rr(90,200);vy=rr(1,5);w=[rr(-4,4),(R()<.5?-1:1)*rr(30,55),rr(-4,4)];}
      h=Math.min(h,hm);const vh=Math.sqrt(2*a*D)*sf;
      if(!w){const m=vh/.5*rr(.55,1.15);w=[ax[0]*m+rr(-5,5),rr(-5,5),ax[2]*m+rr(-5,5)];}
      return{p:[sx+ox,h,sz+oz],q:randQuat(),v:[ddx*vh,vy,ddz*vh],w,delay:0};};
    const m2=['naast','naast','achter','spreid','samen'][R()*5|0],px=-dz,pz=dx,sg=R()<.5?-1:1,d1=mk(dx,dz,0,0,1);let d2;
    if(m2==='naast'){const o=rr(1.2,2.6)*sg;d2=mk(dx,dz,px*o,pz*o,rr(.88,1.12));d2.delay=rr(0,.08);}
    else if(m2==='achter'){const o=rr(1.3,3),l=rr(-.8,.8);d2=mk(dx,dz,-dx*o+px*l,-dz*o+pz*l,rr(.9,1.15));d2.delay=rr(.05,.3);}
    else if(m2==='spreid'){const r=sg*rr(.12,.35),cr=Math.cos(r),sr=Math.sin(r),o=rr(.8,1.6)*sg;d2=mk(dx*cr-dz*sr,dx*sr+dz*cr,px*o,pz*o,rr(.85,1.15));d2.delay=rr(0,.12);}
    else{const o=rr(1.05,1.3)*sg;d2=mk(dx,dz,px*o,pz*o,rr(.97,1.03));d2.v[0]-=px*o*rr(1,4);d2.v[2]-=pz*o*rr(1,4);}
    // Aanpassing: derde steen (gebeurtenissteen) aan de andere kant van de eerste, iets later of iets achter
    const dice=[d1,d2];if((o.count||2)>2){const o3=-sg*rr(1.2,2.4),l=rr(0,.9);const d3=mk(dx,dz,px*o3-dx*l,pz*o3-dz*l,rr(.88,1.12));d3.delay=rr(0,.15);dice.push(d3);}
    // Aanpassing: count 1 = één losse steen (de lavasteen van de vulkaan)
    return{dice:dice.slice(0,Math.max(1,o.count||2)),landR:o.landR||0,info:{style:SNAME[st],from:DIRS[((Math.round(th/(Math.PI/4))%8)+8)%8],mode:MODE2[m2]}};}
  run(P){const w=new CANNON.World({gravity:new CANNON.Vec3(0,-G,0)});w.allowSleep=true;w.solver.iterations=14;
    const mD=new CANNON.Material(),mT=new CANNON.Material();w.addContactMaterial(new CANNON.ContactMaterial(mD,mT,{friction:.34,restitution:.32}));w.addContactMaterial(new CANNON.ContactMaterial(mD,mD,{friction:.22,restitution:.45}));
    const g=new CANNON.Body({mass:0,shape:new CANNON.Plane(),material:mT});g.quaternion.setFromEuler(-Math.PI/2,0,0);w.addBody(g);
    const B=P.dice.map(d=>{const b=new CANNON.Body({mass:1,shape:new CANNON.Box(new CANNON.Vec3(.5,.5,.5)),material:mD,linearDamping:.05,angularDamping:.09,allowSleep:true,sleepSpeedLimit:.3,sleepTimeLimit:.25});
      b.position.set(...d.p);b.quaternion.set(...d.q);b.velocity.set(...d.v);b.angularVelocity.set(...d.w);return b;});
    const added=B.map(()=>0),fr=B.map(()=>[]),dt=1/240;let t=0,n=0;
    while(t<9){B.forEach((b,i)=>{if(!added[i]&&t>=P.dice[i].delay){w.addBody(b);added[i]=1;}});w.step(dt);t+=dt;n++;
      if(n%4===0)B.forEach((b,i)=>fr[i].push([b.position.x,b.position.y,b.position.z,b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w]));
      if(added.every(Boolean)&&B.every(b=>b.sleepState===CANNON.Body.SLEEPING))break;}
    for(let k=0;k<6;k++)B.forEach((b,i)=>fr[i].push(fr[i][fr[i].length-1]));
    const fin=fr.map(f=>f[f.length-1]),q=new THREE.Quaternion(),up=new THREE.Vector3();let ok=true,score=0;
    fin.forEach(f=>{q.set(f[3],f[4],f[5],f[6]);up.set(0,1,0).applyQuaternion(q.invert());const m=Math.max(...[up.x,up.y,up.z].map(Math.abs));
      // Met landR wordt de plek later bepaald door fit(); hier alleen: plat en stil op tafel
      const inX=P.landR?0:this.hx-1-Math.abs(f[0]),inZ=P.landR?0:this.hz-1-Math.abs(f[2]);
      if(m<.985||f[1]>.65||inX<0||inZ<0)ok=false;score+=Math.min(inX,inZ,0)+(m-1)*10;});
    return{frames:fr,final:fin,ok,score};}
  // Een worp op een vlakke tafel blijft natuurkundig gelijk als je hem verschuift. Verschuif de hele worp zodat
  // de stenen binnen o.landR eindigen, mits ze dan nog van buiten beeld en uit de richting o.from komen.
  // Aanpassing: eenmaal in beeld mag een steen niet meer (deels) uit beeld stuiteren.
  fit(r,o){const fin=r.final,[mx,mz]=this.mid(fin),ta=R()*TAU,tr=Math.sqrt(R())*o.landR*.45;
    const dx=Math.cos(ta)*tr-mx,dz=Math.sin(ta)*tr-mz,ux=Math.cos(o.from),uz=Math.sin(o.from),ex=this.hx-.75,ez=this.hz-.75;
    if(fin.some(f=>Math.hypot(f[0]+dx,f[2]+dz)>o.landR-.7))return null;
    for(const fr of r.frames){const s=fr[0],sx=s[0]+dx,sz=s[2]+dz;if(Math.abs(sx)<this.hx+.8&&Math.abs(sz)<this.hz+.8)return null;if(sx*ux+sz*uz<=0)return null;
      let inside=false;for(const p of fr){const x=Math.abs(p[0]+dx),z=Math.abs(p[2]+dz);if(x<ex&&z<ez)inside=true;else if(inside)return null;}}
    return this.shift(r,dx,dz);}
  // Midden van de eindposities (2 of 3 stenen)
  mid(fin){return[fin.reduce((s,f)=>s+f[0],0)/fin.length,fin.reduce((s,f)=>s+f[2],0)/fin.length];}
  shift(r,dx,dz){const seen=new Set();r.frames.forEach(fr=>fr.forEach(p=>{if(seen.has(p))return;seen.add(p);p[0]+=dx;p[2]+=dz;}));return r;}
  // Noodgeval (geen worp past netjes): toch zo verschuiven dat de stenen binnen o.landR eindigen, met de start
  // zo ver mogelijk buiten beeld. Geeft null als de stenen te ver uit elkaar liggen.
  fitLoose(r,o){const fin=r.final,[mx,mz]=this.mid(fin);let bd=null,bs=-1e9;
    for(let k=0;k<60;k++){const ta=R()*TAU,tr=k?Math.sqrt(R())*o.landR:0,dx=Math.cos(ta)*tr-mx,dz=Math.sin(ta)*tr-mz;
      if(fin.some(f=>Math.hypot(f[0]+dx,f[2]+dz)>o.landR-.7))continue;
      const sc=Math.min(...r.frames.map(fr=>Math.max(Math.abs(fr[0][0]+dx)-this.hx,Math.abs(fr[0][2]+dz)-this.hz)));if(sc>bs){bs=sc;bd=[dx,dz];}}
    if(!bd)return null;this.shift(r,bd[0],bd[1]);if(bs<.8)this.leadIn(r);return r;}
  // Laat beide stenen in een rechte lijn (met hun beginsnelheid) van buiten beeld aanvliegen: de baan wordt naar
  // achteren doorgetrokken, voor beide stenen evenveel frames zodat hun botsing gelijk blijft.
  leadIn(r){const L=r.frames.map(fr=>{let j=0;while(j<fr.length-2&&Math.hypot(fr[j+1][0]-fr[j][0],fr[j+1][2]-fr[j][2])<1e-4)j++;
      const a=fr[j],b=fr[j+1],vx=b[0]-a[0],vz=b[2]-a[2];let k=0;
      if(Math.hypot(vx,vz)>1e-3)while(k<600&&Math.abs(a[0]-vx*k)<this.hx+.8&&Math.abs(a[2]-vz*k)<this.hz+.8)k++;
      return{fr,j,a,vx,vz,k};});
    const N=Math.max(0,...L.map(l=>l.k-l.j));
    L.forEach(({fr,j,a,vx,vz})=>{const pre=[];for(let i=-(N+j);i<0;i++)pre.push([a[0]+vx*i,a[1],a[2]+vz*i,a[3],a[4],a[5],a[6]]);fr.splice(0,j,...pre);});}
  // Aanpassing "Uit de wolken": de stenen vallen recht van grote hoogte op het eiland (geen aanloop vanaf de rand)
  dropThrow(o){const ta=R()*TAU,tr=Math.sqrt(R())*o.landR*.4,tx=Math.cos(ta)*tr,tz=Math.sin(ta)*tr,h=this.Hc*.62,a=R()*TAU,d=rr(.9,1.5);
    const mk=(ox,oz,dh)=>({p:[tx+ox,h+dh,tz+oz],q:randQuat(),v:[rr(-3,3),-rr(0,15),rr(-3,3)],w:randVec(rr(8,25)),delay:0});
    // Drie stenen: op een driehoek (120° uit elkaar) in plaats van tegenover elkaar
    const n=o.count||2,dice=[...Array(n)].map((_,i)=>{const b=a+i*TAU/n;return mk(Math.cos(b)*d,Math.sin(b)*d,i?rr(-1.5,1.5):0);});
    return{dice,landR:o.landR,info:{style:'uit de wolken',from:'boven',mode:'naast elkaar'}};}
  simulate(o){let best=null;const oks=[],t0=performance.now();
    if(o&&o.style==='drop'&&o.landR)for(let i=0;i<40;i++){const P=this.dropThrow(o),r=this.run(P);r.info=P.info;r.drop=true;
      if(r.ok&&r.final.every(f=>Math.hypot(f[0],f[2])<o.landR-.7))return r;}
    for(let i=0;i<120&&(i<40||performance.now()-t0<400);i++){const P=this.randomThrow(o),r=this.run(P);r.info=P.info;
      if(r.ok&&o&&o.landR){for(let k=0;k<8;k++){const s=this.fit(r,o);if(s)return s;}oks.push(r);continue;}
      if(r.ok)return r;if(!best||r.score>best.score)best=r;}
    // Noodgeval: de goede worp met de stenen het dichtst bij elkaar binnen het bord schuiven
    if(o&&o.landR){const gap=r=>{const[mx,mz]=this.mid(r.final);return Math.max(...r.final.map(f=>Math.hypot(f[0]-mx,f[2]-mz)));};
      for(const r of [...oks.sort((a,b)=>gap(a)-gap(b)),...(best?[best]:[])])if(this.fitLoose(r,o))return r;}
    return best||this.run(this.randomThrow({count:o&&o.count}));}
  // Aanpassing (js/dice-fx.js): klappen op het bord vooraf uit de baan halen (steen daalt en stopt met dalen,
  // dicht bij de tafel), met een sterkte 0..1 naar de valsnelheid
  impacts(frames){const out=[];frames.forEach((F,i)=>{let last=-99;for(let j=1;j<F.length-1;j++){const y0=F[j-1][1],y1=F[j][1],y2=F[j+1][1],v=(y0-y1)*FPS;
      if(y1<1&&v>4&&y2>=y1-1e-3&&j-last>5){out.push({f:j,i,s:Math.min(1,v/35)});last=j;}}});return out.sort((a,b)=>a.f-b.f);}
  // Schermpositie (px binnen de host) van een wereldpunt
  screen(x,y,z){const v=this._v||(this._v=new THREE.Vector3());v.set(x,y,z).project(this.cam);return[(v.x+1)/2*this.host.clientWidth,(1-v.y)/2*this.host.clientHeight];}
  // Waar liggen de stenen nu: g = punt op tafel, t = bovenkant, h = hoogte boven de rustpositie; unit = px per steenbreedte
  positions(){return{unit:this.host.clientWidth/(2*this.hx),dice:this.dice.slice(0,this.n).map(d=>{const p=d.outer.position,g=this.screen(p.x,0,p.z),t=this.screen(p.x,p.y+.5,p.z);
      return{gx:g[0],gy:g[1],tx:t[0],ty:t[1],h:Math.max(0,p.y-.5),visible:d.outer.visible};})};}
  resetLook(){this.exitFx=null;if(this.mats)this.mats.forEach(m=>{m.opacity=1;m.color.setRGB(1,1,1);});this.dice.forEach(d=>d.outer.scale.setScalar(1));}
  // Verdwijnen zonder de CSS-vervaging: 'sink' = krimpen, donker worden en vervagen; 'fade' = alleen vervagen
  exitAnim(kind,ms){if(!this.dice[0].outer.visible)return;this.exitFx={kind,ms,t0:null};this.dirty=true;}
  roll(force,o){const res=this.simulate(o);res.slow=Boolean(o&&o.slow);res.lava=Boolean(o&&o.lava);this.pending={res,force:force||[]};if(this.dice[0].outer.visible&&!this.fade){this.fade=performance.now();this.play=null;}else if(!this.fade)this.start();this.dirty=true;return res.info;}
  start(){const{res,force}=this.pending;this.pending=null;const vals=[],q=new THREE.Quaternion(),up=new THREE.Vector3();
    res.final.forEach((f,i)=>{q.set(f[3],f[4],f[5],f[6]).invert();up.set(0,1,0).applyQuaternion(q);let k=0,bd=-2;FACE_N.forEach((n,j)=>{const d=n.dot(up);if(d>bd){bd=d;k=j;}});
      const want=force[i]>=1&&force[i]<=6?force[i]:FACE_VALS[k],idx=FACE_VALS.indexOf(want);this.dice[i].inner.quaternion.setFromUnitVectors(FACE_N[idx],FACE_N[k]);vals.push(want);});
    // t0 pas bij de eerste getekende frame zetten, anders springt de animatie na een trage eerste frame vooruit
    this.n=res.final.length;this.resetLook();this.dice[0].inner.material=res.lava?this.lavaMats:this.base0; // o.lava: eerste steen = lavasteen
this.dice.forEach((d,i)=>{d.outer.visible=d.blob.visible=i<this.n;});
    // Klappen voor de effecten; slow motion vlak voor de eerste flinke klap tot ~0,7 s (scènetijd) daarna
    const imp=this.impacts(res.frames),big=imp.find(x=>x.s>.3)||imp[0],slow=res.slow&&big?[Math.max(0,big.f-12),big.f+30]:null;
    this.play={res,t0:null,vals,imp,ii:0,slow};}
  // Aanpassing De kolonisten van Gennep: alles wat de eerste worp anders laat haperen vooraf doen,
  // onzichtbaar (renderen en weer leegmaken binnen dezelfde taak): textures naar de GPU, shaders en
  // schaduwpas compileren, en de natuurkunde één keer laten draaien zodat de JS-engine hem kent.
  warmup(){if(this.warm)return;this.warm=true;const r=this.renderer;
    try{this.mats.forEach(m=>{r.initTexture(m.map);r.initTexture(m.bumpMap);});
      this.dice.forEach((d,i)=>{d.outer.visible=true;d.blob.visible=true;d.outer.position.set((i-1)*1.4,.5,0);d.blob.material.opacity=.3;});
      r.compile(this.scene,this.cam);r.render(this.scene,this.cam);
      this.dice.forEach(d=>{d.outer.visible=false;d.blob.visible=false;});r.render(this.scene,this.cam);
      this.run(this.randomThrow({from:0,landR:3}));}catch(e){console.warn('Opwarmen dobbelstenen mislukt:',e);}}
  loop(now){if(this.disposed)return;this.raf=requestAnimationFrame(this.loop);
    // Vangnet: niet altijd komt er een webglcontextlost-melding, en een dood canvas wordt wit getekend
    const el=this.renderer.domElement,gone=this.renderer.getContext().isContextLost();if(gone!==(el.style.visibility==='hidden'))el.style.visibility=gone?'hidden':'';
    if(gone&&!this.lost){this.lost=true;const busy=this.play||this.pending||this.fade;this.play=null;this.pending=null;this.fade=null;if(busy&&this.onResult)this.onResult({});}
    if(this.lost)return;
    if(this.fade){const k=(now-this.fade)/240;if(k>=1){this.fade=null;this.start();}else{this.mats.forEach(m=>m.opacity=1-k);this.dice.forEach(d=>{d.outer.position.y+=.04;d.blob.material.opacity*=.9;});this.renderer.render(this.scene,this.cam);return;}}
    if(this.play){const P=this.play;
      // Aanpassing: scènetijd optellen per frame (max. 6 frames per keer) zodat slow motion kan; snelheid 0,25 binnen P.slow
      if(P.t0==null){P.t0=P.last=now;P.f=0;}else{const rate=P.slow&&P.f>=P.slow[0]&&P.f<P.slow[1]?.25:1;P.f+=Math.min(6,Math.max(0,(now-P.last)/1000*FPS))*rate;P.last=now;}
      const f=P.f,q1=new THREE.Quaternion(),q2=new THREE.Quaternion();let done=true;
      if(P.res.drop)this.mats.forEach(m=>m.opacity=Math.min(1,f/8)); // uit de wolken: zacht in beeld komen
      P.res.frames.forEach((fr,i)=>{const L=fr.length,j=Math.min(Math.floor(f),L-2),u=cl(f-j,0,1),a=fr[j],b=fr[j+1],d=this.dice[i];if(f<L-1)done=false;
        d.outer.position.set(a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u);q1.set(a[3],a[4],a[5],a[6]);q2.set(b[3],b[4],b[5],b[6]);d.outer.quaternion.slerpQuaternions(q1,q2,u);
        const y=d.outer.position.y;d.blob.position.x=d.outer.position.x+.06;d.blob.position.z=d.outer.position.z+.06;d.blob.material.opacity=.5*cl(1-(y-.5)/3,0,1);d.blob.scale.setScalar(1+Math.max(0,y-.5)*.25);});
      this.renderer.render(this.scene,this.cam);
      if(this.onFrame||this.onImpact){const pos=this.positions();
        while(P.ii<P.imp.length&&P.imp[P.ii].f<=f){const e=P.imp[P.ii++],d=pos.dice[e.i];this.onImpact&&this.onImpact({x:d.gx,y:d.gy,s:e.s,i:e.i,unit:pos.unit});}
        let sv=0;if(P.slow){const a=P.slow[0],b=P.slow[1];sv=cl(Math.min((f-a+8)/8,(b+8-f)/8),0,1);}pos.slow=sv;this.onFrame&&this.onFrame(pos);}
      if(done){const v=P.vals;this.play=null;const det={a:v[0],b:v[1],sum:v[0]+v[1],...(v.length>2?{ev:v[2]}:{}),...(P.res.lava?{lava:true}:{}),...P.res.info};this.onResult&&this.onResult(det);window.dispatchEvent(new CustomEvent('dice-result',{detail:det}));}return;}
    if(this.exitFx){const E=this.exitFx;if(E.t0==null)E.t0=now;const k=cl((now-E.t0)/E.ms,0,1),e=k*k*(3-2*k);
      this.mats.forEach(m=>{m.opacity=1-e;if(E.kind==='sink')m.color.setRGB(1-.7*e,1-.6*e,1-.55*e);});
      this.dice.forEach(d=>{if(E.kind==='sink')d.outer.scale.setScalar(1-.55*e);d.blob.material.opacity=.5*(1-e);});
      this.renderer.render(this.scene,this.cam);if(k>=1)this.exitFx=null;return;}
    if(this.dirty){this.dirty=false;this.renderer.render(this.scene,this.cam);}}
  // Aanpassing: echt opruimen, ook de WebGL-context (forceContextLoss), anders houdt de GPU hem vast tot de pagina sluit
  dispose(){this.disposed=true;this.onResult=null;this.play=this.pending=this.fade=null;cancelAnimationFrame(this.raf);this.ro.disconnect();
    this.mats&&this.mats.forEach(m=>{m.map.dispose();m.bumpMap.dispose();m.dispose();});this.geo.dispose();
    if(this.scene.environment)this.scene.environment.dispose();this.renderer.dispose();this.renderer.forceContextLoss();this.renderer.domElement.remove();}
}
window.DiceRoller=DiceRoller;window.dispatchEvent(new Event('dice-ready'));
