// Cek stored XSS: `node tests/xss-check.js` (tanpa dependency).
// Menjalankan app.js pada DOM tiruan, tanpa Supabase, dengan field data berbahaya,
// lalu memastikan semuanya masuk HTML sebagai teks.
const fs=require("fs"),path=require("path"),vm=require("vm");

function boot(data,appPath=path.join(__dirname,"..","src","js","app.js")){
  const html=[],els={},on={};
  const el=()=>{let h="";return{
    get innerHTML(){return h},set innerHTML(v){h=String(v);html.push(h)},
    textContent:"",value:"",dataset:{},style:{},firstElementChild:{style:{}},viewBox:{baseVal:{width:1,height:1}},
    classList:{add(){},remove(){},toggle(){},contains:()=>false},
    setAttribute(){},removeAttribute(){},addEventListener(){},appendChild(){},remove(){},focus(){},querySelector:()=>null,getBoundingClientRect:()=>({bottom:0})}};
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
    unlock(){this.hub.state.auth={access_token:"test",refresh_token:"",expires_at:Date.now()+3600000,started_at:Date.now(),email:"test@example.com",uid:"00000000-0000-0000-0000-000000000000",role:"owner",status:"approved",active:true}},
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
// Blok chart/alur/gambar dan cheat sheet: halaman grafik, cheat sheet, dan pencarian.
const csid=bad("csid"),color=bad("color"),text=bad("charttext"),value=bad("value");
const series={title:text,unit:bad("unit"),note:bad("note"),labels:[bad("label")],values:[value],colors:[color],series:[bad("series")],center:bad("center")};
const charts=[
  ...["bar","line","donut"].map(kind=>({type:"chart",kind,...series})),
  {type:"chart",kind:"grouped-bar",...series,groups:[{label:bad("group"),values:[value]}]},
  {type:"chart",kind:"heatmap",title:text,xLabels:["1",bad("xlabel")],yLabels:["1",bad("ylabel")],rows:[[value]],markers:[{x:"1",y:"1",label:bad("marker"),value}],xLabel:bad("xaxis"),yLabel:bad("yaxis")}
];
data.sessions[0].topics[0].blocks.push(...charts,
  {type:"flow",steps:[bad("step")]},
  {type:"image",src:bad("src"),label:bad("imglabel"),caption:bad("caption")});
data.sessions.push({id:"s2",day:1,number:1,title:"s2",category:"c",topics:[]});
data.cheatsheets=[
  {id:csid,sessionId:sid,title:"zzz "+bad("cstitle"),subtitle:bad("cssub"),sections:[
    {heading:bad("heading"),type:"table",headers:[bad("th")],rows:[[bad("td")]]},
    {heading:"o",type:"ol",items:[bad("li")]},{heading:"p",type:"p",text:bad("cstext")}]},
  {id:"cs-rusak",sessionId:"s2",title:"zzz rusak",sections:{length:bad("seclen")}}
];
const app=boot(data);
// Editor UI needs an approved account; inject a fake owner session for the render test.
app.unlock();
tour(app,{sid,tid,cid,pid});
["#/cheatsheet","#/cheatsheet/"+csid,"#/search?q=zzz"].forEach(app.visit);
app.visit("#/visuals");
app.act({act:"edit-cheat",id:csid});

// Quiz: isi datang dari RPC, dan bank soal bisa disunting siapa saja.
const qid=bad("qid"),question={question_id:qid,session_id:"s2",session_title:bad("qsession"),question:bad("qtext"),options:[bad("qoption"),"b","c","d"],source_ref:bad("qref")};
const quiz={mode:"latihan",sessionId:"",jetNumber:"",questions:[question],answers:{[qid]:bad("qoption")},
  checked:{[qid]:{question_id:qid,is_correct:false,correct_answer:bad("qcorrect"),explanation:bad("qexplain")}},
  checking:"",results:null,saved:null,finished:false,index:0,loading:false,submitting:false,error:"",checkError:bad("qerror"),submitError:"",token:"t"};
app.hub.state.quiz=quiz;
app.visit("#/quiz/run?mode=latihan");
quiz.finished=true;
app.visit("#/quiz/run?mode=latihan");
const rowid=bad("rowid");
app.hub.state.quizEditor={sessionId:"s2",loading:false,error:"",token:"t",distractors:new Map([[rowid,[bad("distractor")]]]),
  rows:[{id:rowid,session_id:"s2",question:bad("rowquestion"),correct_answer:bad("rowanswer"),explanation:bad("rowexplain"),source_ref:bad("rowref"),active:true}]};
app.visit("#/quiz/editor");
app.act({act:"quiz-question-edit",id:rowid});

// `children`/`sources`/`glossary` yang bukan array tetapi punya `length` berisi markup.
const state=app.hub.state,topic=state.data.sessions[0].topics[0],kids=topic.children;
topic.children={length:bad("childlen")};
["#/sessions","#/path/"+pid,"#/data"].forEach(app.visit);
topic.children=kids;
state.data.sources={length:bad("sourcelen")};
state.data.glossary={length:bad("termlen")};
["#/dashboard","#/visuals"].forEach(app.visit);

const all=app.html.join("\n");
const found=re=>new Set([...all.matchAll(re)].map(m=>m[1]));
const leaked=[...found(/<x-([a-z]+)/g)];
const asText=found(/&lt;x-([a-z]+)/g);
const missing=["sid","tid","cid","pid","node","day","number","title","cat","speaker","version","built","def","file","icon",
  "csid","charttext","unit","note","label","value","series","center","group","xlabel","ylabel","marker","xaxis","yaxis","step","imglabel","caption","src",
  "cstitle","cssub","heading","th","td","li","cstext",
  "qid","qsession","qtext","qoption","qref","qcorrect","qexplain","qerror","rowid","distractor","rowquestion","rowanswer","rowexplain","rowref"].filter(n=>!asText.has(n));
if(leaked.length||missing.length){
  console.error("GAGAL\n  masuk sebagai markup:",leaked.join(", ")||"-","\n  tidak ikut dirender:",missing.join(", ")||"-");
  process.exit(1);
}
console.log(`OK: ${asText.size} field berbahaya dirender sebagai teks, tidak ada yang menjadi markup.`);
