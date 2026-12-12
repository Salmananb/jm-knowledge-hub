// Cek navigasi mind map: `node tests/mindmap-check.js` (tanpa dependency, tanpa jaringan).
// Menjalankan app.js dengan DOM tiruan: klik badan node menuju materi, caret membuka cabang,
// dan transform memakai piksel canvas sehingga node tetap berada di dalam pandangan.
const fs=require("fs"),path=require("path"),vm=require("vm");
const root=path.join(__dirname,"..");
const dataPath=path.join(root,"knowledge.json");
if(!fs.existsSync(dataPath)){console.log("SKIP mindmap-check: knowledge.json is server-only (no local fixture).");process.exit(0)}
const data=JSON.parse(fs.readFileSync(dataPath,"utf8"));

const on={},els={};
const el=()=>({innerHTML:"",textContent:"",value:"",dataset:{},style:{},attrs:{},firstElementChild:{style:{}},
  classList:{add(){},remove(){},toggle(){},contains:()=>false},
  setAttribute(k,v){this.attrs[k]=String(v)},addEventListener(){},appendChild(){},remove(){},focus(){},
  contains:()=>false,querySelector:()=>null,getBoundingClientRect:()=>({left:0,top:0,bottom:0})});
const store=()=>{const m={};return{getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]}}};
const listen=(type,fn)=>(on[type]=on[type]||[]).push(fn);
const canvas=Object.assign(el(),{clientWidth:946,clientHeight:550,setPointerCapture(){}});
els["#mapCanvas"]=canvas;
const localStorage=store();
localStorage.setItem("jmhub.unlocked","1");
localStorage.setItem("jmhub.unlocked_at",String(Date.now()));
const location={hash:"#/map"};
const ctx={
  KNOWLEDGE_DATA:data,URLSearchParams,location,localStorage,sessionStorage:store(),
  document:{querySelector:s=>els[s]=els[s]||el(),querySelectorAll:()=>[],getElementById:()=>null,
    createElement:el,addEventListener:listen,body:el(),documentElement:el(),activeElement:null},
  addEventListener:listen,scrollTo(){},scrollY:0,innerHeight:800,setTimeout(){},clearTimeout(){},setInterval(){},requestAnimationFrame(){},
  IntersectionObserver:class{observe(){}disconnect(){}},
  fetch(){throw new Error("cek ini tidak boleh memakai jaringan")}
};
ctx.window=ctx;
vm.runInNewContext(fs.readFileSync(path.join(root,"src","js","app.js"),"utf8"),ctx);

const fails=[];
const ok=(cond,msg)=>{if(!cond)fails.push(msg)};
const act=(name,extra={})=>{
  const button={dataset:{act:name,...extra}};
  (on.click||[]).forEach(fn=>fn({target:{closest:s=>s==="[data-act]"?button:null},preventDefault(){}}));
};
const vp=()=>els["#mapViewport"];
const view=()=>{
  const [,px,py,z]=vp().attrs.transform.match(/translate\(([-\d.e]+),([-\d.e]+)\) scale\(([-\d.e]+)\)/).map(Number);
  return{px,py,z};
};
const nodes=()=>[...vp().innerHTML.matchAll(/class="map-node type-(\w+)" data-node="([^"]+)" transform="translate\(([-\d.]+),([-\d.]+)\)"/g)]
  .map(([,type,id,x,y])=>({type,id,x:+x,y:+y,w:type==="root"?200:190,h:46}));
const ids=type=>nodes().filter(n=>n.type===type).map(n=>n.id);
const inside=n=>{const{px,py,z}=view(),l=px+n.x*z,t=py+n.y*z;
  return l>=-1&&t>=-1&&l+n.w*z<=canvas.clientWidth+1&&t+n.h*z<=canvas.clientHeight+1};
const target=(id,caret)=>({closest:s=>s==="[data-toggle]"?(caret?{dataset:{toggle:id}}:null):s==="[data-node]"?{dataset:{node:id}}:null});
const click=(id,caret)=>{location.hash="#/map";canvas.onclick({target:target(id,caret)})};
const key=(id,k,caret)=>{location.hash="#/map";canvas.onkeydown&&canvas.onkeydown({key:k,target:target(id,caret),preventDefault(){}})};

act("map-collapse");
ok(!els["#mapSvg"]?.attrs.viewBox,"viewBox dan transform dipakai bersamaan (skala dobel)");
ok(nodes().length>1&&nodes().every(inside),"awal: ada node di luar canvas");

click("day-1");
ok(ids("session").length>0,"klik badan Day tidak membuka sesinya");
ok(location.hash==="#/map","klik badan Day tidak boleh berpindah halaman");
ok(nodes().filter(n=>n.type==="session"||n.id==="day-1").every(inside),"setelah membuka Day, sesinya tidak terlihat");
click("day-1");
ok(ids("session").length===0,"klik kedua pada Day tidak menutup cabang");

click("root");
ok(ids("day").length===0,"klik badan root tidak menutup cabang");
click("root",true);
ok(ids("day").length>0,"caret root tidak membuka cabang");

click("day-1",true);
const s=data.sessions.find(x=>x.day===1&&x.topics.some(t=>t.children.length));
const t=s.topics.find(x=>x.children.length);
click("s-"+s.id);
ok(location.hash==="#/session/"+s.id,"klik badan sesi tidak membuka materi");
ok(ids("topic").length===0,"klik badan sesi tidak boleh membuka cabang");
click("s-"+s.id,true);
ok(ids("topic").length===s.topics.length&&location.hash==="#/map","caret sesi tidak membuka topiknya");
ok(nodes().filter(n=>n.type==="topic").some(inside),"setelah membuka sesi, tidak ada topik yang terlihat");

click("t-"+t.id);
ok(location.hash===`#/session/${s.id}/${t.id}`,"klik badan topik bersubtopik tidak membuka materi");
ok(ids("subtopic").length===0,"klik badan topik tidak boleh membuka cabang");
click("t-"+t.id,true);
const c=t.children[0];
ok(ids("subtopic").includes("c-"+c.id),"caret topik tidak membuka subtopik");
click("c-"+c.id);
ok(location.hash===`#/session/${s.id}/${c.id}`,"klik subtopik tidak membuka materi");

key("s-"+s.id,"Enter");
ok(location.hash==="#/session/"+s.id,"Enter pada sesi tidak membuka materi");
key("day-1"," ");
ok(ids("session").length===0,"Spasi pada Day tidak menutup cabang");

act("map-expand");
ok(ids("session").length===data.sessions.length,"Buka semua tidak membuka semua sesi");
ok(view().z>=0.85,"Buka semua: teks terlalu kecil ("+view().z.toFixed(2)+")");
ok(inside(nodes().find(n=>n.id==="root")),"Buka semua: root tidak terlihat");

act("map-collapse");click("day-1");
act("map-fit");
ok(nodes().every(inside),"Fit: ada node di luar canvas");

const before=view();
canvas.onwheel({preventDefault(){},deltaY:-1,clientX:300,clientY:200});
const after=view();
ok(after.z>before.z,"scroll tidak memperbesar");
ok(Math.abs((300-before.px)/before.z-(300-after.px)/after.z)<0.5,"zoom tidak berpusat di kursor");

if(fails.length){console.error("GAGAL:\n- "+fails.join("\n- "));process.exit(1)}
console.log("OK: klik, caret, keyboard, fit, dan zoom mind map sesuai.");
