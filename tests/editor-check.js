// Cek editor tidak merusak materi: `node tests/editor-check.js` (tanpa dependency, tanpa jaringan).
// Membuka editor tiap topik/subtopik di knowledge.json lalu Simpan tanpa mengubah apa pun;
// bloknya harus tetap sama persis.
const fs=require("fs"),path=require("path"),vm=require("vm");
const root=path.join(__dirname,"..");
const dataPath=path.join(root,"knowledge.json");
if(!fs.existsSync(dataPath)){console.log("SKIP editor-check: knowledge.json is server-only (no local fixture).");process.exit(0)}
const data=JSON.parse(fs.readFileSync(dataPath,"utf8"));

const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,n)=>({amp:"&",lt:"<",gt:">",quot:'"',"#39":"'"}[n]));
// Kontrol di dalam #blockList beserta `value`-nya seperti di browser.
function controls(html){
  return [...html.matchAll(/<(input|textarea|select|button)\b([^>]*)>(?:([\s\S]*?)<\/\1>)?/g)].map(([,tag,attrs,inner=""])=>{
    const dataset={};
    for(const [,k,v] of attrs.matchAll(/data-([a-z]+)="([^"]*)"/g))dataset[k]=decode(v);
    let value="";
    if(tag==="input")value=decode((attrs.match(/\svalue="([^"]*)"/)||[,""])[1]);
    else if(tag==="textarea")value=decode(inner);
    else if(tag==="select"){
      const options=[...inner.matchAll(/<option value="([^"]*)"([^>]*)>/g)];
      value=decode((options.find(o=>o[2].includes("selected"))||options[0]||[,""])[1]);
    }
    return{tag,dataset,value};
  });
}

const on={},els={};
let title="";
const el=()=>({innerHTML:"",textContent:"",value:"",dataset:{},style:{},firstElementChild:{style:{}},
  classList:{add(){},remove(){},toggle(){},contains:()=>false},
  setAttribute(){},addEventListener(){},appendChild(){},remove(){},focus(){},querySelector:()=>null,getBoundingClientRect:()=>({bottom:0})});
const store=()=>{const m={};return{getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]}}};
const listen=(type,fn)=>(on[type]=on[type]||[]).push(fn);
const blockList=el();
const localStorage=store();
localStorage.setItem("jmhub.unlocked","1");
localStorage.setItem("jmhub.unlocked_at",String(Date.now()));
const ctx={
  KNOWLEDGE_DATA:data,URLSearchParams,location:{hash:""},localStorage,sessionStorage:store(),
  document:{
    querySelector:s=>s==="#blockList"?blockList:s==="#tTitle"?{value:title}:els[s]=els[s]||el(),
    // Mendukung "#blockList [data-bi]" dan "#blockList input[data-bi],…".
    querySelectorAll:s=>{
      if(!s.startsWith("#blockList"))return[];
      const tags=[...s.matchAll(/(input|textarea|select)\[data-bi\]/g)].map(m=>m[1]);
      return controls(blockList.innerHTML).filter(c=>c.dataset.bi!==undefined&&(!tags.length||tags.includes(c.tag)));
    },
    getElementById:()=>null,createElement:el,addEventListener:listen,body:el(),documentElement:el()
  },
  addEventListener:listen,scrollTo(){},scrollY:0,innerHeight:800,setTimeout(){},clearTimeout(){},setInterval(){},requestAnimationFrame(){},
  IntersectionObserver:class{observe(){}disconnect(){}},
  fetch(){throw new Error("cek ini tidak boleh memakai jaringan")}
};
ctx.window=ctx;
vm.runInNewContext(fs.readFileSync(path.join(root,"src","js","app.js"),"utf8"),ctx);
const hub=ctx.JMHub;
const save=()=>{
  const button={dataset:{act:"save-topic"}};
  (on.click||[]).forEach(fn=>fn({target:{closest:s=>s==='[data-act="save-topic"]'?button:null},preventDefault(){}}));
};

let total=0;
const changed=[];
for(const s of hub.state.data.sessions){
  const list=s.topics.flatMap(t=>[[t,null],...(t.children||[]).map(c=>[c,t.id])]);
  for(const [topic,parent] of list){
    const before=JSON.stringify(topic.blocks);
    title=topic.title;
    hub.openTopicForm(s.id,topic.id,parent);
    save();
    const topics=hub.sessionById(s.id).topics;
    const now=(parent?topics.find(t=>t.id===parent).children:topics).find(t=>t.id===topic.id);
    total++;
    if(JSON.stringify(now.blocks)!==before)changed.push(topic.id);
  }
}
if(!total||changed.length){
  console.error(`GAGAL: ${changed.length} dari ${total} topik berubah setelah Simpan tanpa edit:`,changed.slice(0,8).join(", "));
  process.exit(1);
}
console.log(`OK: ${total} topik/subtopik tetap sama setelah dibuka di editor lalu disimpan.`);
