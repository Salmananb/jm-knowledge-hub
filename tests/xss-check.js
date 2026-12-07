// Cek stored XSS: `node tests/xss-check.js` (tanpa dependency).
// Menjalankan app.js pada DOM tiruan, tanpa Supabase, dengan field data berbahaya,
// lalu memastikan semuanya masuk HTML sebagai teks.
const fs=require("fs"),path=require("path"),vm=require("vm");

function boot(data,appPath=path.join(__dirname,"..","app.js")){
  const html=[],els={},on={};
  const el=()=>{let h="";return{
    get innerHTML(){return h},set innerHTML(v){h=String(v);html.push(h)},
    textContent:"",value:"",dataset:{},style:{},firstElementChild:{style:{}},viewBox:{baseVal:{width:1,height:1}},
    classList:{add(){},remove(){},toggle(){},contains:()=>false},
    setAttribute(){},addEventListener(){},appendChild(){},remove(){},focus(){},querySelector:()=>null,getBoundingClientRect:()=>({bottom:0})}};
  const store=()=>{const m={};return{getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]}}};
  const listen=(type,fn)=>(on[type]=on[type]||[]).push(fn);
  const ctx={
    KNOWLEDGE_DATA:data,URLSearchParams,location:{hash:""},localStorage:store(),sessionStorage:store(),
    document:{querySelector:s=>els[s]=els[s]||el(),querySelectorAll:()=>[],getElementById:()=>null,createElement:el,addEventListener:listen,body:el(),documentElement:el()},
    addEventListener:listen,scrollTo(){},scrollY:0,innerHeight:800,setTimeout(){},clearTimeout(){},setInterval(){},requestAnimationFrame(){},
    IntersectionObserver:class{observe(){}disconnect(){}},
    fetch(){throw new Error("cek ini tidak boleh memakai jaringan")}
  };
  ctx.window=ctx;
  vm.runInNewContext(fs.readFileSync(appPath,"utf8"),ctx);
  const emit=(type,e)=>(on[type]||[]).forEach(fn=>fn(e));
  emit("DOMContentLoaded");
  return{
    html,hub:ctx.JMHub,
    visit(hash){ctx.location.hash=hash;emit("hashchange")},
    act(dataset){const t={dataset};emit("click",{target:{closest:s=>s==="[data-act]"?t:null},preventDefault(){}})}
  };
}

// Semua halaman dan form untuk satu sesi + topik + subtopik.
function tour(app,{sid,tid,cid,pid}){
  ["#/dashboard","#/sessions","#/session/"+sid,"#/session/"+sid+"/"+tid,"#/dashboard","#/topics",
   "#/search?q=zzz","#/paths","#/path/"+pid,"#/resources","#/data","#/map"].forEach(app.visit);
  app.act({act:"map-expand"});
  app.act({act:"edit-session",sid});
  app.act({act:"new-session"});
  app.act({act:"add-topic",sid});
  app.act({act:"add-subtopic",sid,tid});
  app.act({act:"edit-topic",sid,tid});
  app.act({act:"edit-subtopic",sid,tid:cid,parent:tid});
}
module.exports={boot,tour};
if(require.main!==module)return;

const bad=name=>`"'><x-${name}>`;
const sid=bad("sid"),tid=bad("tid"),cid=bad("cid"),pid=bad("pid");
const org={type:"org",label:"Struktur",nodes:[{id:bad("node"),parent:null,label:"A",sub:""},{id:"n1",parent:bad("node"),label:"B",sub:""}]};
const data={
  meta:{version:bad("version"),builtAt:bad("built")},
  categories:[bad("cat")],
  sessions:[{id:sid,day:bad("day"),number:bad("number"),title:"zzz "+bad("title"),category:bad("cat"),speaker:bad("speaker"),updatedAt:bad("updated"),
    topics:[{id:tid,title:"zzz topik",blocks:[org],children:[{id:cid,title:"zzz sub",blocks:[org]}]}]}],
  paths:[{id:pid,title:"P",description:"D",icon:bad("icon"),sessions:[sid]}],
  glossary:[{term:"zzz",definition:bad("def")}],
  sources:[{file:bad("file"),sessionId:sid,bytes:bad("bytes")}]
};
const app=boot(data);
tour(app,{sid,tid,cid,pid});

// `children`/`sources`/`glossary` yang bukan array tetapi punya `length` berisi markup.
const state=app.hub.state,topic=state.data.sessions[0].topics[0],kids=topic.children;
topic.children={length:bad("childlen")};
["#/sessions","#/path/"+pid,"#/data"].forEach(app.visit);
topic.children=kids;
state.data.sources={length:bad("sourcelen")};
state.data.glossary={length:bad("termlen")};
app.visit("#/dashboard");

const all=app.html.join("\n");
const found=re=>new Set([...all.matchAll(re)].map(m=>m[1]));
const leaked=[...found(/<x-([a-z]+)/g)];
const asText=found(/&lt;x-([a-z]+)/g);
const missing=["sid","tid","cid","pid","node","day","number","title","cat","speaker","version","built","def","file","icon"].filter(n=>!asText.has(n));
if(leaked.length||missing.length){
  console.error("GAGAL\n  masuk sebagai markup:",leaked.join(", ")||"-","\n  tidak ikut dirender:",missing.join(", ")||"-");
  process.exit(1);
}
console.log(`OK: ${asText.size} field berbahaya dirender sebagai teks, tidak ada yang menjadi markup.`);
