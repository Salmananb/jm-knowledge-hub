(function(){
"use strict";
const EMBEDDED = window.KNOWLEDGE_DATA;
const LOCK_HASH="e89b49685f3364ec27cd51c1771dd671b7b066256b4d3d9dbaa2c3bb95f6aed7";
const DATA_KEY="jmhub.data.v1", PROG_KEY="jmhub.progress.v1", RECENT_KEY="jmhub.recent.v1", THEME_KEY="jmhub.theme", SAVED_KEY="jmhub.savedAt";
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const clone=o=>JSON.parse(JSON.stringify(o));
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=p=>p+"-"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const fmtDate=iso=>{try{return new Date(iso).toLocaleDateString("id-ID",{day:"2-digit",month:"short",year:"numeric"})}catch(e){return ""}};
const fmtTime=iso=>{try{return new Date(iso).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"})}catch(e){return ""}};
const words=s=>String(s||"").trim().split(/\s+/).filter(Boolean).length;

let storageOK=true;
try{localStorage.setItem("__t","1");localStorage.removeItem("__t")}catch(e){storageOK=false}
function getStore(k,fb){if(!storageOK)return fb;try{const v=localStorage.getItem(k);return v?JSON.parse(v):fb}catch(e){return fb}}
function setStore(k,v){if(!storageOK)return;try{localStorage.setItem(k,typeof v==="string"?v:JSON.stringify(v))}catch(e){storageOK=false}}

function validData(d){
  if(!d||typeof d!=="object"||!d.meta||!Array.isArray(d.sessions)||!d.sessions.length)return "Struktur utama tidak valid (meta/sessions).";
  for(const s of d.sessions){
    if(!s.id||!s.title||!Array.isArray(s.topics))return "Ada sesi tanpa id/title/topics.";
    for(const t of s.topics){if(!t.id||!t.title||!Array.isArray(t.blocks))return "Ada topik tanpa id/title/blocks.";}
  }
  return null;
}
let loaded=getStore(DATA_KEY,null);
if(loaded&&validData(loaded)){/*use*/}else{loaded=clone(EMBEDDED)}
const state={
  data:loaded,
  progress:getStore(PROG_KEY,{}),
  recent:getStore(RECENT_KEY,[]),
  theme:storageOK?(localStorage.getItem(THEME_KEY)||"light"):"light",
  route:null, lastSessionRoute:null,
  search:{q:"",cat:"",sid:""},
  map:{expanded:{},zoom:1,px:20,py:20,fitted:false},
  draft:null, modal:null, dirty:false, savedAt:getStore(SAVED_KEY,null),
  indexPath:null,
  remote:{cfg:getStore("jmhub.remote",{url:"",key:""}),token:sessionStorage.getItem("jmhub.sb.token")||"",email:storageOK?(localStorage.getItem("jmhub.sb.email")||""):"",status:"off",rev:null,timer:null},
  tracked:false
};
const sessions=()=>state.data.sessions;
const sessionById=id=>sessions().find(s=>s.id===id);
const categories=()=>state.data.categories||[...new Set(sessions().map(s=>s.category))];
const allTopics=s=>s.topics.reduce((n,t)=>n+1+t.children.length,0);

/* ---------- glossary term linking ---------- */
let TERM_RE=null, TERM_MAP={};
function initTerms(){
  const g=state.data.glossary||[];
  TERM_MAP={};g.forEach(x=>TERM_MAP[x.term.toLowerCase()]=x.definition);
  const terms=g.map(x=>x.term).sort((a,b)=>b.length-a.length).map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"));
  if(!terms.length){TERM_RE=null;return}
  TERM_RE=new RegExp("(?<![A-Za-z0-9])("+terms.join("|")+")(?![A-Za-z0-9])","gi");
}
function linkTerms(txt){
  if(!TERM_RE)return txt;
  return txt.replace(TERM_RE,m=>{
    const d=TERM_MAP[m.toLowerCase()]||"";
    return `<span class="term" title="${esc(d)}">${m}</span>`;
  });
}

/* ---------- blocks ---------- */
function blocksToText(bs){
  return (bs||[]).map(b=>{
    if(b.type==="p"||b.type==="quote"||b.type==="callout")return b.text||"";
    if(b.type==="ul"||b.type==="ol")return (b.items||[]).join(" ");
    if(b.type==="flow")return (b.steps||[]).join(" -> ");
    if(b.type==="table")return [(b.headers||[]).join(" "),(b.rows||[]).map(r=>r.join(" ")).join(" ")].join(" ");
    if(b.type==="org")return (b.nodes||[]).map(n=>n.label+" "+(n.sub||"")).join(" ");
    return "";
  }).join("\n");
}
function renderBlocks(bs){
  if(!bs||!bs.length)return `<p class="muted">Belum ada konten.</p>`;
  return bs.map(b=>{
    if(b.type==="p")return `<p class="${b.pre?"pre":""}">${linkTerms(esc(b.text))}</p>`;
    if(b.type==="ul")return `<ul>${(b.items||[]).map(i=>`<li>${linkTerms(esc(i))}</li>`).join("")}</ul>`;
    if(b.type==="ol")return `<ol>${(b.items||[]).map(i=>`<li>${linkTerms(esc(i))}</li>`).join("")}</ol>`;
    if(b.type==="quote")return `<blockquote>${linkTerms(esc(b.text))}</blockquote>`;
    if(b.type==="callout")return `<div class="callout">${linkTerms(esc(b.text))}</div>`;
    if(b.type==="flow"){
      const st=(b.steps||[]);
      return `<div class="flow">${st.map((s,i)=>`${i?`<span class="flow-arrow">→</span>`:""}<div class="flow-step"><span>${i+1}</span>${esc(s)}</div>`).join("")}</div>`;
    }
    if(b.type==="table"){
      const hs=b.headers||[],rs=b.rows||[];
      return `<div class="table-wrap"><table>${hs.length?`<thead><tr>${hs.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead>`:""}<tbody>${rs.map(r=>`<tr>${r.map(c=>`<td>${linkTerms(esc(c))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    }
    if(b.type==="org")return renderOrg(b);
    return "";
  }).join("");
}
function renderOrg(b){
  const nodes=b.nodes||[];
  if(!nodes.length)return "";
  const byParent={};nodes.forEach(n=>(byParent[n.parent||"root"]=byParent[n.parent||"root"]||[]).push(n));
  const roots=byParent.root||[nodes[0]];
  const branch=n=>`<li><div class="org-card"><b>${esc(n.label)}</b>${n.sub?`<span>${esc(n.sub)}</span>`:""}</div>${(byParent[n.id]||[]).length?`<ul>${byParent[n.id].map(branch).join("")}</ul>`:""}</li>`;
  return `<div class="org-wrap">${b.label?`<div class="org-title">${esc(b.label)}</div>`:""}<ul class="org-tree">${roots.map(branch).join("")}</ul></div>`;
}

/* ---------- save ---------- */
let saveTimer=null;
function scheduleSave(){
  state.dirty=true;updateSavePill();
  clearTimeout(saveTimer);
  saveTimer=setTimeout(saveNow,450);
}
function saveNow(){
  if(storageOK){
    try{localStorage.setItem(DATA_KEY,JSON.stringify(state.data));localStorage.setItem(SAVED_KEY,new Date().toISOString())}
    catch(e){storageOK=false;toast("Penyimpanan browser penuh atau diblokir. Perubahan hanya ada di sesi ini.")}
  }
  state.dirty=false;state.savedAt=new Date().toISOString();
  if(storageOK)setStore(SAVED_KEY,state.savedAt);
  state.indexPath=null;initTerms();updateSavePill();
  if(state.remote.cfg.url&&state.remote.cfg.key&&!state.remote.suspendPush)setTimeout(()=>sbPush(true),1000);
}
function updateSyncPill(){
  const el=$("#syncPill");if(!el)return;
  const cfg=state.remote.cfg||{};const foot=$("#footSync");
  el.className="sync-pill";
  if(!cfg.url||!cfg.key){el.innerHTML='<span class="dot"></span> Lokal';el.title="Tidak terhubung ke Supabase. Data hanya di browser ini.";if(foot)foot.textContent="Data tersimpan lokal di browser";return}
  if(String(state.remote.status).startsWith("Gagal")){el.classList.add("err");el.innerHTML='<span class="dot"></span> Supabase · error';el.title=state.remote.status;if(foot)foot.textContent="Supabase error — data lokal";return}
  el.classList.add("on");el.innerHTML='<span class="dot"></span> Supabase · editor';el.title=state.remote.status||"Edit terbuka untuk semua pengguna";if(foot)foot.textContent="Tersinkron ke Supabase"
}
function updateSavePill(){
  const el=$("#savePill");if(!el)return;
  el.classList.toggle("dirty",state.dirty);
  el.innerHTML=state.dirty?`<span class="dot"></span> Menyimpan…`:`<span class="dot"></span> ${storageOK?"Tersimpan di browser ini":"Hanya sesi ini"}`;
  el.title=state.savedAt?("Terakhir disimpan "+new Date(state.savedAt).toLocaleString("id-ID")):"Belum ada perubahan";
}
function commit(){state.indexPath=null;saveNow();}

/* ---------- router ---------- */
function parseRoute(){
  const raw=location.hash.replace(/^#/,"")||"/dashboard";
  const [path,qs]=raw.split("?");
  const parts=path.split("/").filter(Boolean);
  return {parts,q:new URLSearchParams(qs||"")};
}
function go(h){location.hash=h}
function route(){
  const r=parseRoute();state.route=r;
  const p=r.parts;
  let view="dashboard";
  if(p[0]==="sessions")view="sessions";
  else if(p[0]==="session")view="session";
  else if(p[0]==="map")view="map";
  else if(p[0]==="topics")view="topics";
  else if(p[0]==="search")view="search";
  else if(p[0]==="paths")view="paths";
  else if(p[0]==="path")view="path";
  else if(p[0]==="resources")view="resources";
  else if(p[0]==="data")view="data";
  render(view,p,r.q);
}
function setNav(view){
  $$("#nav button").forEach(b=>b.classList.toggle("active",b.dataset.nav===view));
  const sb=$("#sidebar");if(sb)sb.classList.remove("open");
}

/* ---------- render root ---------- */
function render(view,parts,q){
  setNav(view==="session"?"sessions":view==="path"?"paths":view);
  const c=$("#content"),toc=$("#toc");
  toc.classList.remove("show");toc.innerHTML="";
  if(view==="dashboard")c.innerHTML=viewDashboard();
  else if(view==="sessions")c.innerHTML=viewSessions();
  else if(view==="session"){const s=sessionById(parts[1]);c.innerHTML=s?viewSession(s,parts[2]):emptyView("Sesi tidak ditemukan","Kembali ke daftar sesi",`#/sessions`)}
  else if(view==="map")c.innerHTML=viewMap();
  else if(view==="topics")c.innerHTML=viewTopics();
  else if(view==="search")c.innerHTML=viewSearch(q);
  else if(view==="paths")c.innerHTML=viewPaths();
  else if(view==="path")c.innerHTML=viewPath(parts[1]);
  else if(view==="resources")c.innerHTML=viewResources();
  else if(view==="data")c.innerHTML=viewData();
  window.scrollTo({top:0});
  if(view==="session"){
    const s=sessionById(parts[1]);
    if(s){renderTOC(s);recordRecent(s.id,parts[2]);const target=parts[2]?document.getElementById("topic-"+parts[2]):null;if(target)setTimeout(()=>target.scrollIntoView({block:"start"}),40);setupSpy()}
  }
  if(view==="map")afterMap(true);
  if(view==="data")loadAnalytics();
  if(view==="search")setupSearchView(q);
  if(view==="resources")setupGlossaryFilter();
}

/* ---------- dashboard ---------- */
function viewDashboard(){
  const ss=sessions();const topics=ss.reduce((n,s)=>n+s.topics.length,0);
  const subtopics=ss.reduce((n,s)=>n+s.topics.reduce((m,t)=>m+t.children.length,0),0);
  const wordCount=ss.reduce((n,s)=>n+s.topics.reduce((m,t)=>m+words(blocksToText(t.blocks))+(t.children.reduce((k,c)=>k+words(blocksToText(c.blocks)),0)),0),0);
  const done=ss.filter(s=>state.progress[s.id]).length;
  const pct=ss.length?Math.round(done/ss.length*100):0;
  const recent=[...ss].sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0,5);
  const last=state.recent[0]?sessionById(state.recent[0].sid):null;
  const catCount={};ss.forEach(s=>catCount[s.category]=(catCount[s.category]||0)+1);
  return `
  <section class="hero">
    <div class="eyebrow">Corporate Learning Knowledge Platform</div>
    <h1>Jasa Marga Knowledge Hub</h1>
    <p>Pengetahuan dari ${ss.length} sesi Kejasamargaan Day 1–Day 5, dirapikan menjadi satu platform yang bisa dicari, dijelajahi lewat mind map, dan diperbarui sendiri.</p>
    <div class="hero-actions">
      <a class="btn primary" href="#/sessions">Jelajahi sesi</a>
      <a class="btn ghost" href="#/map">Buka mind map</a>
      <a class="btn ghost" href="#/paths">Learning path</a>
    </div>
  </section>
  <div class="stats">
    <div class="stat accent"><div class="n">${ss.length}</div><div class="l">Sesi</div></div>
    <div class="stat"><div class="n">${topics}</div><div class="l">Topik</div></div>
    <div class="stat"><div class="n">${subtopics}</div><div class="l">Subtopik</div></div>
    <div class="stat"><div class="n">${(state.data.glossary||[]).length}</div><div class="l">Istilah</div></div>
    <div class="stat"><div class="n">${(state.data.sources||[]).length}</div><div class="l">Sumber</div></div>
    <div class="stat"><div class="n">${wordCount.toLocaleString("id-ID")}</div><div class="l">Kata</div></div>
  </div>
  <div class="banner ${storageOK?"info":""}">
    <span>${storageOK?"ℹ️":"⚠️"}</span>
    <span>${storageOK?(state.remote.cfg.url?"Data awal tertanam di file ini. Perubahan disimpan lokal dan <b>disinkronkan ke Supabase</b> untuk semua pengguna (mode editor terbuka).":"Data awal tertanam di file ini. Perubahan disimpan otomatis di <b>browser ini</b>."):"Penyimpanan browser tidak tersedia. Perubahan hanya bertahan selama tab ini terbuka — segera ekspor JSON sebagai backup."}</span>
  </div>
  <div class="grid-2">
    <div class="card">
      <h3>Progres belajar <span class="chip">${done}/${ss.length} sesi</span></h3>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="small muted" style="margin-top:8px">${pct}% sesi ditandai selesai.</div>
      <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
        ${last?`<a class="btn primary" href="#/session/${last.id}">Lanjutkan: ${esc(short(last.title,42))}</a>`:""}
        <a class="btn" href="#/paths">Lihat learning path</a>
      </div>
    </div>
    <div class="card">
      <h3>Baru diperbarui</h3>
      <div class="list">${recent.map(s=>`<a href="#/session/${s.id}"><span class="mini">D${s.day}</span><span>${esc(short(s.title.replace(/^Sesi \d+ Day \d+ - /,""),52))}<div class="mini">${s.category} · ${fmtDate(s.updatedAt)}</div></span></a>`).join("")}</div>
    </div>
  </div>
  <div class="grid-2">
    <div class="card">
      <h3>Kategori</h3>
      <div class="chips">${Object.entries(catCount).sort().map(([c,n])=>`<a class="chip cat" href="#/topics?cat=${encodeURIComponent(c)}">${esc(c)} <b>${n}</b></a>`).join("")}</div>
    </div>
    <div class="card">
      <h3>Terakhir dijelajahi</h3>
      ${state.recent.length?`<div class="list">${state.recent.slice(0,5).map(r=>{const s=sessionById(r.sid);if(!s)return"";const t=r.tid?(s.topics.find(x=>x.id===r.tid)||s.topics.find(x=>x.children.some(c=>c.id===r.tid))):null;return `<a href="#/session/${s.id}${r.tid?"/"+r.tid:""}"><span>${esc(short(s.title.replace(/^Sesi \d+ Day \d+ - /,""),48))}<div class="mini">${t?esc(t.title)+" · ":""}${fmtDate(r.ts)}</div></span></a>`}).join("")}</div>`:`<p class="muted small">Belum ada. Buka salah satu sesi untuk mulai.</p>`}
    </div>
  </div>
  <h2>Learning path</h2>
  <div class="path-grid">${state.data.paths.map(p=>pathCard(p)).join("")}</div>`;
}
function pathCard(p){
  const done=p.sessions.filter(id=>state.progress[id]).length;
  const pct=p.sessions.length?Math.round(done/p.sessions.length*100):0;
  return `<a class="path-card" href="#/path/${p.id}"><div class="icon">${p.icon||"•"}</div><h3>${esc(p.title)}</h3><div class="small muted">${esc(p.description)}</div><div class="progress"><i style="width:${pct}%"></i></div><div class="steps">${done}/${p.sessions.length} sesi selesai</div></a>`;
}
function short(s,n){s=String(s||"");return s.length>n?s.slice(0,n-1)+"…":s}
function emptyView(title,sub,href){return `<div class="empty"><b>${esc(title)}</b><div>${esc(sub||"")}</div>${href?`<p style="margin-top:12px"><a class="btn" href="${href}">Kembali</a></p>`:""}</div>`}

/* ---------- sessions list ---------- */
function viewSessions(){
  const days=[...new Set(sessions().map(s=>s.day))].sort((a,b)=>a-b);
  return `<div class="breadcrumb">Knowledge Hub / Semua sesi</div><h1>Semua sesi</h1>
  <p class="muted">${sessions().length} sesi dari Day 1 sampai Day 5. Klik untuk membuka materi lengkap.</p>
  ${days.map(d=>{
    const ss=sessions().filter(s=>s.day===d).sort((a,b)=>(a.number||0)-(b.number||0));
    return `<div class="day-head"><span class="badge">Day ${d}</span><h2>${ss.length} sesi</h2></div>
    <div class="sessions">${ss.map(s=>`<a class="scard" href="#/session/${s.id}">${state.progress[s.id]?`<span class="done">✓</span>`:""}
      <div class="top"><span class="chip day">D${s.day}${s.number?" · S"+s.number:""}</span><span class="chip cat">${esc(s.category)}</span></div>
      <h3>${esc(s.title.replace(/^Sesi \d+ Day \d+ - /,""))}</h3>
      <div class="meta"><span>${esc(s.speaker||"Narasumber tidak dicatat")}</span><span>${allTopics(s)} topik</span></div>
      <div class="foot"><span class="small muted">${fmtDate(s.updatedAt)}</span><span class="chip">${state.progress[s.id]?"Selesai":"Belum"}</span></div></a>`).join("")}</div>`;
  }).join("")}`;
}

/* ---------- session view ---------- */
function viewSession(s,topicId){
  const idx=sessions().findIndex(x=>x.id===s.id);
  const prev=sessions()[idx-1],next=sessions()[idx+1];
  const overview=s.overview||(s.topics[0]?blocksToText(s.topics[0].blocks).slice(0,360):"");
  return `<div class="breadcrumb"><a href="#/dashboard">Dashboard</a> / <a href="#/sessions">Semua sesi</a> / Day ${s.day}${s.number?" · Sesi "+s.number:""}</div>
  <section class="session-head">
    <div class="chips"><span class="chip day">Day ${s.day}${s.number?" · Sesi "+s.number:""}</span><span class="chip cat">${esc(s.category)}</span>${state.progress[s.id]?`<span class="chip ok">✓ Selesai</span>`:""}</div>
    <h1>${esc(s.title)}</h1>
    <div class="sub">${esc(s.speaker||"Narasumber tidak dicatat")}${s.role?" · "+esc(s.role):""}${s.date?" · "+esc(s.date):""}</div>
    <div class="actions">
      <button class="btn primary" data-act="toggle-done" data-sid="${s.id}">${state.progress[s.id]?"Tandai belum selesai":"Tandai selesai"}</button>
      <button class="btn" data-act="edit-session" data-sid="${s.id}">Edit sesi</button>
      <button class="btn" data-act="add-topic" data-sid="${s.id}">Tambah topik</button>
      ${prev?`<a class="btn" href="#/session/${prev.id}">← Sebelumnya</a>`:""}
      ${next?`<a class="btn" href="#/session/${next.id}">Berikutnya →</a>`:""}
    </div>
  </section>
  ${s.objectives&&s.objectives.length?`<div class="objectives"><b>Tujuan pembelajaran</b><ul>${s.objectives.map(o=>`<li>${esc(o)}</li>`).join("")}</ul></div>`:""}
  ${overview?`<div class="card"><h3 style="margin-top:0">Ringkasan</h3>${renderBlocks(s.overviewBlocks&&s.overviewBlocks.length?s.overviewBlocks:[{type:"p",text:overview}])}</div>`:""}
  <h2>Materi</h2>
  ${s.topics.length?s.topics.map((t,i)=>topicHtml(s,t,i)).join(""):`<div class="empty"><b>Belum ada topik</b><div>Tambahkan topik pertama untuk sesi ini.</div></div>`}
  ${s.keyTakeaways&&s.keyTakeaways.length?`<div class="takeaways"><h3>Key takeaways</h3><ul>${s.keyTakeaways.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>`:""}
  ${s.related&&s.related.length?`<h2>Sesi terkait</h2><div class="related">${s.related.map(id=>{const r=sessionById(id);return r?`<a href="#/session/${r.id}"><b>${esc(short(r.title.replace(/^Sesi \d+ Day \d+ - /,""),52))}</b><span>Day ${r.day}${r.number?" · Sesi "+r.number:""} · ${esc(r.category)}</span></a>`:""}).join("")}</div>`:""}
  <div class="source">Sumber: <b>${esc(s.sourceFile||s.sourceLabel||"-")}</b>${s.date?" · "+esc(s.date):""} · Terakhir diperbarui ${fmtDate(s.updatedAt)}</div>`;
}
function topicHtml(s,t,i){
  return `<section class="topic" id="topic-${t.id}">
    <h3><span class="num">${String(i+1).padStart(2,"0")}</span><span>${esc(t.title)}</span>
      <span class="topic-actions">
        <button title="Naikkan" data-act="move-topic" data-sid="${s.id}" data-tid="${t.id}" data-dir="-1">↑</button>
        <button title="Turunkan" data-act="move-topic" data-sid="${s.id}" data-tid="${t.id}" data-dir="1">↓</button>
        <button title="Tambah subtopik" data-act="add-subtopic" data-sid="${s.id}" data-tid="${t.id}">+</button>
        <button title="Edit konten topik" data-act="edit-topic" data-sid="${s.id}" data-tid="${t.id}">✎</button>
      </span></h3>
    <div class="body">${renderBlocks(t.blocks)}
      <div class="topic-edit-row"><button class="btn sm" data-act="edit-topic" data-sid="${s.id}" data-tid="${t.id}">✎ Edit konten</button></div>
      ${t.children.map(c=>`<div class="subtopic" id="topic-${c.id}"><h4>${esc(c.title)} <span style="float:right;font-weight:400"><button class="mini-btn" data-act="edit-subtopic" data-sid="${s.id}" data-tid="${c.id}" data-parent="${t.id}">Edit</button> <button class="mini-btn danger" data-act="del-subtopic" data-sid="${s.id}" data-tid="${c.id}">Hapus</button></span></h4>${renderBlocks(c.blocks)}</div>`).join("")}
    </div>
  </section>`;
}
function renderTOC(s){
  const toc=$("#toc");toc.classList.add("show");
  toc.innerHTML=`<h4>Daftar isi</h4>${s.topics.map((t,i)=>`<a href="#/session/${s.id}/${t.id}" data-toc="topic-${t.id}">${i+1}. ${esc(short(t.title,42))}</a>${t.children.map(c=>`<a class="sub" href="#/session/${s.id}/${c.id}" data-toc="topic-${c.id}">${esc(short(c.title,38))}</a>`).join("")}`).join("")}`;
  toc.onclick=e=>{const a=e.target.closest("a[data-toc]");if(!a)return;e.preventDefault();const el=document.getElementById(a.dataset.toc);if(el)el.scrollIntoView({behavior:"smooth",block:"start"});};
}
let spy=null;
function setupSpy(){
  if(spy)spy.disconnect();
  const els=$$(".topic,.subtopic");if(!els.length)return;
  spy=new IntersectionObserver(entries=>{entries.forEach(en=>{if(en.isIntersecting){$$("#toc a").forEach(a=>a.classList.toggle("active",a.dataset.toc===en.target.id))}})},{rootMargin:"-20% 0px -70% 0px"});
  els.forEach(el=>spy.observe(el));
}
function recordRecent(sid,tid){
  if(state.lastSessionRoute===sid+"/"+(tid||""))return;
  state.lastSessionRoute=sid+"/"+(tid||"");
  state.recent=[{sid,tid:tid||null,ts:new Date().toISOString()},...state.recent.filter(r=>!(r.sid===sid&&r.tid===(tid||null)))].slice(0,8);
  setStore(RECENT_KEY,state.recent);
}

/* ---------- topics ---------- */
function viewTopics(){
  const cat=new URLSearchParams(location.hash.split("?")[1]||"").get("cat");
  const list=categories();
  return `<div class="breadcrumb">Knowledge Hub / Topik & kategori</div><h1>Topik & kategori</h1>
  <div class="chips" style="margin:12px 0 18px"><a class="chip ${!cat?"cat":""}" href="#/topics">Semua</a>${list.map(c=>`<a class="chip ${cat===c?"cat":""}" href="#/topics?cat=${encodeURIComponent(c)}">${esc(c)}</a>`).join("")}</div>
  ${list.filter(c=>!cat||c===cat).map(c=>`<div class="day-head"><span class="badge" style="background:var(--accent)">${esc(c)}</span><h2>${sessions().filter(s=>s.category===c).length} sesi</h2></div>
    <div class="card">${sessions().filter(s=>s.category===c).map(s=>`<div style="margin:10px 0 16px"><a href="#/session/${s.id}" style="font-weight:600">${esc(s.title.replace(/^Sesi \d+ Day \d+ - /,""))}</a><div class="small muted">Day ${s.day}${s.number?" · Sesi "+s.number:""}</div><div class="chips" style="margin-top:6px">${s.topics.map(t=>`<a class="chip" href="#/session/${s.id}/${t.id}">${esc(short(t.title,36))}</a>`).join("")}</div></div>`).join("")}</div>`).join("")}`;
}

/* ---------- search ---------- */
function buildIndex(){
  if(state.indexPath)return state.indexPath;
  const arr=[];
  sessions().forEach(s=>{
    arr.push({type:"session",sid:s.id,title:s.title,text:[s.speaker,s.role,s.category,s.overview,(s.objectives||[]).join(" "),(s.keyTakeaways||[]).join(" ")].join(" ")});
    s.topics.forEach(t=>{
      arr.push({type:"topic",sid:s.id,tid:t.id,title:t.title,text:blocksToText(t.blocks)});
      t.children.forEach(c=>arr.push({type:"subtopic",sid:s.id,tid:c.id,parent:t.id,title:c.title,text:blocksToText(c.blocks)}));
    });
  });
  (state.data.glossary||[]).forEach(g=>arr.push({type:"term",title:g.term,text:g.definition}));
  state.indexPath=arr;return arr;
}
function scoreEntry(e,q,toks){
  const title=e.title.toLowerCase(),text=(e.text||"").toLowerCase(),qq=q.toLowerCase();
  let sc=0;
  if(title===qq)sc+=40;else if(title.includes(qq))sc+=18;
  if(text.includes(qq))sc+=8;
  toks.forEach(t=>{if(title.includes(t))sc+=6;if(text.includes(t))sc+=1});
  if(toks.every(t=>title.includes(t)||text.includes(t)))sc+=3;
  return sc;
}
function searchAll(q,cat,sid){
  q=(q||"").trim();if(!q)return[];
  const toks=q.toLowerCase().split(/\s+/).filter(Boolean);
  return buildIndex().map(e=>{
    const s=e.sid?sessionById(e.sid):null;
    if(cat&&(!s||s.category!==cat))return null;
    if(sid&&e.sid!==sid)return null;
    const sc=scoreEntry(e,q,toks);
    return sc>0?{...e,session:s,score:sc}:null;
  }).filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,80);
}
function highlight(text,q){
  let out=esc(text);const toks=(q||"").split(/\s+/).filter(t=>t.length>1).sort((a,b)=>b.length-a.length);
  toks.forEach(t=>{const re=new RegExp("("+t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+")","gi");out=out.replace(re,"<mark>$1</mark>")});
  return out;
}
function snippet(text,q){
  const t=String(text||"");const i=t.toLowerCase().indexOf((q||"").toLowerCase().split(/\s+/)[0]||"");
  const start=Math.max(0,i-60);return (start>0?"…":"")+t.slice(start,start+180)+(start+180<t.length?"…":"");
}
function resultHTML(r,q){
  const s=r.session;const label=r.type==="session"?"Sesi":r.type==="topic"?"Topik":r.type==="subtopic"?"Subtopik":"Istilah";
  const href=r.type==="session"?`#/session/${r.sid}`:r.type==="term"?"#/resources":`#/session/${r.sid}/${r.tid}`;
  return `<a class="result" href="${href}"><div class="r-top"><span class="chip">${label}</span>${s?`<span class="chip cat">${esc(s.category)}</span><span class="small muted">Day ${s.day}${s.number?" · Sesi "+s.number:""}</span>`:""}</div><div class="r-title">${highlight(r.title,q)}</div><div class="snippet">${highlight(snippet(r.text,q),q)}</div></a>`;
}
function viewSearch(q){
  const params=q||new URLSearchParams();
  const qq=params.get?params.get("q")||"":state.search.q;
  const cat=params.get?params.get("cat")||"":"";
  state.search={q:qq,cat};
  return `<div class="breadcrumb">Knowledge Hub / Pencarian</div><h1>Pencarian</h1>
  <div class="searchbox"><input id="searchInput" type="text" placeholder="Cari sesi, topik, istilah, atau proses…" value="${esc(qq)}" autocomplete="off">
  <select id="searchCat"><option value="">Semua kategori</option>${categories().map(c=>`<option ${cat===c?"selected":""}>${esc(c)}</option>`).join("")}</select></div>
  <div id="searchMeta" class="small muted"></div><div id="searchResults" class="results"></div>`;
}
function setupSearchView(q){
  const input=$("#searchInput"),sel=$("#searchCat"),meta=$("#searchMeta"),box=$("#searchResults");
  const initial=q&&q.get?q.get("q")||"":state.search.q;
  const cat=q&&q.get?q.get("cat")||"":"";
  const run=()=>{
    const qq=input.value.trim();
    const res=searchAll(qq,sel.value,"");
    meta.textContent=qq?`${res.length} hasil untuk “${qq}”`:"Ketik minimal satu kata untuk mencari.";
    box.innerHTML=qq?(res.length?res.map(r=>resultHTML(r,qq)).join(""):`<div class="empty"><b>Tidak ada hasil</b><div>Coba kata lain, singkatan, atau hapus filter kategori.</div></div>`):`<div class="empty"><b>Mulai mencari</b><div>Contoh: SPM, KIK-EBA, 7 Habits, ODOL, DRJM, human capital.</div></div>`;
  };
  input.value=initial;sel.value=cat;run();
  let t=null;
  input.addEventListener("input",()=>{clearTimeout(t);t=setTimeout(()=>{run();const u=new URLSearchParams();if(input.value)u.set("q",input.value);if(sel.value)u.set("cat",sel.value);history.replaceState(null,"","#/search"+(u.toString()?"?"+u:""))},180)});
  sel.addEventListener("change",()=>{run();const u=new URLSearchParams();if(input.value)u.set("q",input.value);if(sel.value)u.set("cat",sel.value);history.replaceState(null,"","#/search"+(u.toString()?"?"+u:""))});
  setTimeout(()=>input.focus(),30);
}

/* ---------- paths ---------- */
function viewPaths(){
  return `<div class="breadcrumb">Knowledge Hub / Learning path</div><h1>Learning path</h1><p class="muted">Urutan belajar yang disusun dari fondasi ke topik lanjutan. Progres tersimpan di browser ini.</p>
  <div class="path-grid">${state.data.paths.map(p=>pathCard(p)).join("")}</div>`;
}
function viewPath(id){
  const p=state.data.paths.find(x=>x.id===id);if(!p)return emptyView("Path tidak ditemukan","",`#/paths`);
  const done=p.sessions.filter(sid=>state.progress[sid]).length;
  return `<div class="breadcrumb"><a href="#/paths">Learning path</a> / ${esc(p.title)}</div><div class="path-detail">
  <h1>${esc(p.title)}</h1><p class="muted">${esc(p.description)}</p><div class="progress"><i style="width:${Math.round(done/p.sessions.length*100)}%"></i></div><div class="small muted" style="margin:6px 0 16px">${done}/${p.sessions.length} sesi selesai</div>
  ${p.sessions.map((sid,i)=>{const s=sessionById(sid);if(!s)return"";return `<div class="pstep ${state.progress[sid]?"done":""}"><div class="no">${state.progress[sid]?"✓":i+1}</div><div style="flex:1"><a href="#/session/${s.id}" style="font-weight:600">${esc(s.title.replace(/^Sesi \d+ Day \d+ - /,""))}</a><div class="small muted">Day ${s.day}${s.number?" · Sesi "+s.number:""} · ${esc(s.category)} · ${allTopics(s)} topik</div></div><button class="btn sm" data-act="toggle-done" data-sid="${s.id}">${state.progress[sid]?"Batalkan":"Selesai"}</button></div>`}).join("")}
  </div>`;
}

/* ---------- resources ---------- */
function viewResources(){
  return `<div class="breadcrumb">Knowledge Hub / Sumber & istilah</div><h1>Sumber & istilah</h1>
  <div class="grid-2"><div class="card"><h3>Glosarium</h3><input id="glossaryFilter" class="field" style="width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text)" placeholder="Cari istilah…"><div id="glossaryList" class="glossary" style="margin-top:12px">${(state.data.glossary||[]).map(g=>`<div class="gterm" data-term="${esc(g.term.toLowerCase())}"><b>${esc(g.term)}</b><span>${esc(g.definition)}</span></div>`).join("")}</div></div>
  <div class="card"><h3>Perpustakaan sumber</h3><p class="small muted">${(state.data.sources||[]).length} file sumber. Semua konten awal berasal dari file ini.</p><div class="table-wrap"><table><thead><tr><th>File</th><th>Sesi</th><th>Ukuran</th></tr></thead><tbody>${(state.data.sources||[]).map(x=>{const s=sessionById(x.sessionId);return `<tr><td class="mono">${esc(x.file)}</td><td>${s?`<a href="#/session/${s.id}">${esc(s.id)}</a>`:"-"}</td><td>${Math.round(x.bytes/1024)} KB</td></tr>`}).join("")}</tbody></table></div></div></div>`;
}
function setupGlossaryFilter(){
  const f=$("#glossaryFilter");if(!f)return;f.addEventListener("input",()=>{const q=f.value.toLowerCase();$$("#glossaryList .gterm").forEach(el=>el.style.display=el.dataset.term.includes(q)?"":"none")});
}

/* ---------- data view ---------- */
function viewData(){
  const bytes=storageOK?(localStorage.getItem(DATA_KEY)||"").length:0;
  return `<div class="breadcrumb">Knowledge Hub / Data</div><h1>Data & pengaturan</h1>
  <div class="banner ${storageOK?"info":""}"><span>${storageOK?"💾":"⚠️"}</span><span>${storageOK?(state.remote.cfg.url?"Perubahan disimpan otomatis di <b>browser ini</b> dan disinkronkan ke <b>Supabase</b> setiap kali menyimpan. Semua pengunjung dapat mengedit (mode editor terbuka).":"Perubahan disimpan otomatis di <b>browser ini</b>."):"Penyimpanan browser tidak tersedia. Gunakan ekspor JSON sebelum menutup tab."}</span></div>
  <div class="grid-2"><div class="card"><h3>Status penyimpanan</h3>
    <div class="list small"><div>Penyimpanan: <b>${storageOK?"localStorage tersedia":"tidak tersedia"}</b></div><div>Ukuran data: <b>${(bytes/1024).toFixed(1)} KB</b></div><div>Terakhir disimpan: <b>${state.savedAt?new Date(state.savedAt).toLocaleString("id-ID"):"-"}</b></div><div>Sesi: <b>${sessions().length}</b> · Topik: <b>${sessions().reduce((n,s)=>n+s.topics.length,0)}</b> · Subtopik: <b>${sessions().reduce((n,s)=>n+s.topics.reduce((m,t)=>m+t.children.length,0),0)}</b></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn primary" data-act="export">Export JSON</button><button class="btn" data-act="backup">Backup</button><button class="btn" data-act="import">Import JSON</button><button class="btn" data-act="new-session">Sesi baru</button></div>
  </div>
  <div class="card"><h3>Distribusi & versi</h3><p class="small muted">Untuk membagikan versi terbaru, ekspor JSON lalu gabungkan ke HTML dengan build script, atau kirim file HTML ini beserta JSON-nya. Data yang diimpor akan menggantikan data di browser ini.</p><div class="field"><label>Versi data</label><input readonly value="${esc(state.data.meta.version||"1.0.0")}"></div><div class="field"><label>Dibangun</label><input readonly value="${esc(state.data.meta.builtAt||"-")}"></div></div></div>
  <div class="card"><h3>Akses & pengunjung <span class="chip">live</span></h3>
    <p class="small muted">Ringkasan kunjungan dari Supabase. “Aktif sekarang” dihitung dari heartbeat 2 menit terakhir. IP disamarkan.</p>
    <div id="analyticsBody"><p class="small muted">Memuat…</p></div>
  </div>
  <div class="danger-zone"><h3>Zona berbahaya</h3><p class="small">Reset akan menghapus perubahan lokal dan memuat kembali data awal yang tertanam di file HTML. Ekspor backup dulu bila ragu.</p><button class="btn danger" data-act="reset">Reset ke data awal</button></div>`;
}

/* ---------- mind map ---------- */
function mapTree(){
  const ex=state.map.expanded;
  const days=[...new Set(sessions().map(s=>s.day))].sort((a,b)=>a-b);
  const sessNode=s=>{
    const node={id:"s-"+s.id,type:"session",label:s.title.replace(/^Sesi \d+ Day \d+ - /,""),sub:`D${s.day}${s.number?" · S"+s.number:""} · ${s.category}`,sid:s.id,hasKids:s.topics.length>0,children:[]};
    if(ex[node.id])node.children=s.topics.map(t=>topicNode(t,s.id));
    return node;
  };
  const topicNode=(t,sid)=>{
    const node={id:"t-"+t.id,type:"topic",label:t.title,sub:"Topik",sid,tid:t.id,hasKids:t.children.length>0,children:[]};
    if(ex[node.id])node.children=t.children.map(c=>({id:"c-"+c.id,type:"subtopic",label:c.title,sub:"Subtopik",sid,tid:c.id,hasKids:false,children:[]}));
    return node;
  };
  const root={id:"root",type:"root",label:"Jasa Marga Knowledge Hub",sub:`${sessions().length} sesi · ${sessions().reduce((n,s)=>n+allTopics(s),0)} topik`,hasKids:true,children:[]};
  root.children=days.map(d=>{
    const node={id:"day-"+d,type:"day",label:"Day "+d,sub:`${sessions().filter(s=>s.day===d).length} sesi`,hasKids:true,children:[]};
    if(ex[node.id]===true)node.children=sessions().filter(s=>s.day===d).sort((a,b)=>(a.number||0)-(b.number||0)).map(sessNode);
    return node;
  });
  return root;
}
function viewMap(){
  return `<div class="breadcrumb">Knowledge Hub / Mind map</div><div style="display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:12px"><div><h1 style="margin:0">Mind map</h1><p class="muted" style="margin:4px 0 0">Klik node untuk membuka materi. Gunakan tombol +/− untuk membuka cabang, scroll untuk zoom, drag untuk menggeser.</p></div></div>
  <div class="map-shell"><div class="map-toolbar"><button class="btn sm" data-act="map-expand">Buka semua sesi</button><button class="btn sm" data-act="map-collapse">Ringkas</button><span class="spacer"></span><button class="btn sm" data-act="map-zoom" data-dir="-1">−</button><button class="btn sm" data-act="map-zoom" data-dir="1">+</button><button class="btn sm" data-act="map-fit">Fit</button></div>
  <div class="map-canvas" id="mapCanvas"><svg id="mapSvg"><g id="mapViewport"></g></svg></div>
  <div class="legend"><span><i style="background:var(--navy)"></i>Hari</span><span><i style="background:var(--panel);border:1px solid var(--line-2)"></i>Sesi</span><span><i style="background:var(--panel-2);border:1px solid var(--line-2)"></i>Topik</span><span><i style="background:var(--yellow)"></i>Aksen</span></div></div>`;
}
let MAP_NODES={},MAP_LAST=null;
function afterMap(refit){
  const root=mapTree();MAP_NODES={};MAP_LAST=root;
  const ROW=64,COL=238,NH=46;
  let cursor=0;
  (function layout(n,depth){
    n.x=30+depth*COL;
    n.children=n.children||[];
    if(n.children.length){const ys=n.children.map(c=>layout(c,depth+1));n.y=(ys[0]+ys[ys.length-1])/2}
    else{n.y=cursor*ROW+ROW/2;cursor++}
    return n.y;
  })(root,0);
  const svg=$("#mapSvg"),vp=$("#mapViewport");
  const links=[];const nodes=[];
  (function walk(n){
    MAP_NODES[n.id]=n;nodes.push(n);
    n.children.forEach(c=>{links.push([n,c]);walk(c)});
  })(root);
  const maxX=Math.max(...nodes.map(n=>n.x))+220, maxY=Math.max(...nodes.map(n=>n.y))+60;
  svg.setAttribute("viewBox",`0 0 ${maxX} ${maxY}`);
  vp.innerHTML=links.map(([a,b])=>`<path class="map-link" d="M ${a.x+208} ${a.y} C ${a.x+250} ${a.y}, ${b.x-40} ${b.y}, ${b.x} ${b.y}"/>`).join("")+
   nodes.map(n=>{
     const w=n.type==="root"?200:190,h=NH;
     const trunc=(s,l)=>String(s||"").length>l?String(s).slice(0,l-1)+"…":String(s||"");
     return `<g class="map-node type-${n.type}" data-node="${n.id}" transform="translate(${n.x},${n.y-h/2})">
       <rect width="${w}" height="${h}" rx="9"></rect><rect class="bar" width="4" height="${h}" rx="2"></rect>
       <text x="13" y="19">${esc(trunc(n.label,n.type==="day"?16:27))}</text>
       <text class="sub" x="13" y="34">${esc(trunc(n.sub,32))}</text>
       ${n.hasKids?`<g class="caret-wrap" data-toggle="${n.id}" transform="translate(${w-16},${h/2})"><circle class="caret" r="9"></circle><text class="caret-t" x="0" y="4" text-anchor="middle">${n.children&&n.children.length?"−":"+"}</text></g>`:""}
     </g>`
   }).join("");
  $("#mapCanvas").onwheel=e=>{e.preventDefault();const z=state.map.zoom*(e.deltaY>0?0.9:1.1);zoomMap(Math.max(.3,Math.min(2.2,z)),e.offsetX,e.offsetY)};
  let drag=null;
  $("#mapCanvas").onpointerdown=e=>{if(e.target.closest("[data-toggle]"))return;drag={x:e.clientX,y:e.clientY,px:state.map.px,py:state.map.py};$("#mapCanvas").classList.add("grabbing");e.currentTarget.setPointerCapture(e.pointerId)};
  $("#mapCanvas").onpointermove=e=>{if(!drag)return;state.map.px=drag.px+(e.clientX-drag.x);state.map.py=drag.py+(e.clientY-drag.y);applyMapTransform()};
  $("#mapCanvas").onpointerup=()=>{drag=null;$("#mapCanvas").classList.remove("grabbing")};
  $("#mapViewport").onclick=e=>{
    const tog=e.target.closest("[data-toggle]");
    if(tog){const id=tog.dataset.toggle;state.map.expanded[id]=!state.map.expanded[id];afterMap(false);return}
    const g=e.target.closest("[data-node]");if(!g)return;const n=MAP_NODES[g.dataset.node];if(!n)return;
    if(n.type==="session")go("#/session/"+n.sid);
    else if(n.type==="topic"){
      if(n.hasKids&&!state.map.expanded[n.id]){
        state.map.expanded[n.id]=true;
        const s=sessionById(n.sid);const t=s&&s.topics.find(x=>x.id===n.tid);
        if(t)t.children.forEach(c=>state.map.expanded["c-"+c.id]=true);
        afterMap(false);
      }else go("#/session/"+n.sid+"/"+n.tid);
    }
    else if(n.type==="subtopic")go("#/session/"+n.sid+"/"+n.tid);
    else if(n.type==="day"){state.map.expanded[n.id]=state.map.expanded[n.id]===false;afterMap(false)}
    else if(n.type==="root"){state.map.expanded={};afterMap(true)}
  };
  if(refit||!state.map.fitted){
    state.map.fitted=true;state.map.zoom=1;state.map.px=0;state.map.py=0;applyMapTransform();
    requestAnimationFrame(()=>requestAnimationFrame(()=>fitMap(false)));
  }else{applyMapTransform()}
}
function applyMapTransform(){$("#mapViewport").setAttribute("transform",`translate(${state.map.px},${state.map.py}) scale(${state.map.zoom})`)}
function zoomMap(z,cx,cy){const m=state.map;const ox=(cx-m.px)/m.zoom,oy=(cy-m.py)/m.zoom;m.zoom=z;m.px=cx-ox*z;m.py=cy-oy*z;applyMapTransform()}
function fitMap(animate){
  const svg=$("#mapSvg");if(!svg)return;const box=svg.viewBox.baseVal;const c=$("#mapCanvas");const w=c.clientWidth,h=c.clientHeight;
  const z=Math.max(.35,Math.min((w-30)/box.width,(h-30)/box.height,1.25));state.map.zoom=z;state.map.px=(w-box.width*z)/2;state.map.py=(h-box.height*z)/2;applyMapTransform();
}

/* ---------- actions ---------- */
document.addEventListener("click",e=>{
  const t=e.target.closest("[data-act]");if(t){handleAction(t);return}
  if(e.target.closest("[data-close]"))closeModal();
  if(e.target.id==="modalBack")closeModal();
});
function handleAction(el){
  const a=el.dataset.act, sid=el.dataset.sid;
  if(a==="toggle-done"){state.progress[sid]=!state.progress[sid];setStore(PROG_KEY,state.progress);route();return}
  if(a==="edit-session"){openSessionForm(sid);return}
  if(a==="new-session"){openSessionForm(null);return}
  if(a==="add-topic"){openTopicForm(sid,null,null);return}
  if(a==="edit-topic"){openTopicForm(sid,el.dataset.tid,null);return}
  if(a==="add-subtopic"){openTopicForm(sid,null,el.dataset.tid);return}
  if(a==="edit-subtopic"){openTopicForm(sid,el.dataset.tid,el.dataset.parent);return}
  if(a==="del-subtopic"){if(confirm("Hapus subtopik ini?")){const s=sessionById(sid);s.topics.forEach(t=>t.children=t.children.filter(c=>c.id!==el.dataset.tid));s.updatedAt=new Date().toISOString();commit();route()}return}
  if(a==="move-topic"){moveTopic(sid,el.dataset.tid,Number(el.dataset.dir));return}
  if(a==="export"){exportData();return}
  if(a==="backup"){exportData(true);return}
  if(a==="import"){pickImport();return}
  if(a==="sb-save"){const url=$("#sbUrl")?.value.trim(),key=$("#sbKey")?.value.trim();if(!url||!key){toast("Isi URL dan key");return}state.remote.cfg={url,key};setStore("jmhub.remote",state.remote.cfg);startRemote();sbPull(true);return}
  if(a==="sb-login"){sbLogin();return}
  if(a==="sb-pull"){sbPull(true);return}
  if(a==="sb-push"){sbPush(false);return}
  if(a==="sb-logout"){sbLogout();return}
  if(a==="analytics-refresh"){loadAnalytics();return}
  if(a==="reset"){resetData();return}
  if(a==="map-zoom"){zoomMap(state.map.zoom*(Number(el.dataset.dir)>0?1.15:0.87),$("#mapCanvas").clientWidth/2,$("#mapCanvas").clientHeight/2);return}
  if(a==="map-fit"){fitMap();return}
  if(a==="map-expand"){sessions().forEach(s=>{state.map.expanded["s-"+s.id]=true;state.map.expanded["day-"+s.day]=true});afterMap(true);return}
  if(a==="map-collapse"){state.map.expanded={};afterMap(true);return}
}
function moveTopic(sid,tid,dir){
  const s=sessionById(sid);const i=s.topics.findIndex(t=>t.id===tid);const j=i+dir;if(j<0||j>=s.topics.length)return;
  [s.topics[i],s.topics[j]]=[s.topics[j],s.topics[i]];s.updatedAt=new Date().toISOString();commit();route();
}

/* ---------- modal ---------- */
function openModal(html,ctx){
  closeModal();
  const back=document.createElement("div");back.id="modalBack";back.className="modal-back";back.innerHTML=`<div class="modal ${ctx&&ctx.small?"sm":""}" role="dialog" aria-modal="true"><div class="modal-head"><h3>${esc(ctx&&ctx.title||"")}</h3><button class="x" data-close aria-label="Tutup">×</button></div><div class="modal-body">${html}</div><div class="modal-foot">${ctx&&ctx.foot||""}</div></div>`;
  document.body.appendChild(back);state.modal=ctx;
  const first=back.querySelector("input,textarea,select");if(first)setTimeout(()=>first.focus(),30);
}
function closeModal(){const m=$("#modalBack");if(m)m.remove();state.modal=null;state.draft=null}
document.addEventListener("keydown",e=>{
  if(e.key==="Escape")closeModal();
  if(e.key==="/"&&!e.target.matches("input,textarea,select")){e.preventDefault();$("#globalSearch")?.focus()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();saveNow();toast("Data disimpan")}
});

/* ---------- session editor ---------- */
function openSessionForm(sid){
  const s=sid?sessionById(sid):null;
  const v=(k,d="")=>esc(s?(s[k]??d):d);
  const html=`<div class="form-grid">
    <div class="field"><label>Judul sesi</label><input id="fTitle" value="${v("title")}" placeholder="Sesi X Day Y - ..."></div>
    <div class="field"><label>Kategori</label><input id="fCat" list="catList" value="${v("category")}"><datalist id="catList">${categories().map(c=>`<option>${esc(c)}</option>`).join("")}</datalist></div>
    <div class="field"><label>Day</label><input id="fDay" type="number" min="1" max="9" value="${s?s.day:5}"></div>
    <div class="field"><label>Nomor sesi</label><input id="fNum" type="number" min="1" max="20" value="${s&&s.number?s.number:""}" placeholder="kosongkan bila tidak ada"></div>
    <div class="field"><label>Narasumber</label><input id="fSpeaker" value="${v("speaker")}"></div>
    <div class="field"><label>Jabatan / peran</label><input id="fRole" value="${v("role")}"></div>
    <div class="field"><label>Tanggal</label><input id="fDate" value="${v("date")}" placeholder="contoh: 7 Desember 2026"></div>
    <div class="field"><label>File sumber</label><input id="fSource" value="${v("sourceFile")}"></div>
  </div>
  <div class="field"><label>Ringkasan</label><textarea id="fOverview" style="min-height:90px">${v("overview")}</textarea></div>
  <div class="form-grid"><div class="field"><label>Tujuan pembelajaran (satu per baris)</label><textarea id="fObj">${esc((s&&s.objectives||[]).join("\n"))}</textarea></div>
  <div class="field"><label>Key takeaways (satu per baris)</label><textarea id="fTake">${esc((s&&s.keyTakeaways||[]).join("\n"))}</textarea></div></div>
  <div class="field"><label>ID sesi terkait (pisahkan koma)</label><input id="fRelated" value="${esc((s&&s.related||[]).join(", "))}" placeholder="d2-1, d3-2"></div>
  ${s?`<div class="banner"><span>⚠️</span><span>Menghapus sesi juga menghapus seluruh topik di dalamnya. Tindakan ini tidak bisa dibatalkan.</span></div>`:""}`;
  const foot=`${s?`<button class="btn danger" data-act="delete-session" data-sid="${s.id}">Hapus sesi</button>`:""}<span style="flex:1"></span><button class="btn" data-close>Batal</button><button class="btn primary" data-act="save-session" data-sid="${sid||""}">Simpan</button>`;
  openModal(html,{title:s?"Edit sesi":"Sesi baru",foot});
}
function saveSessionForm(sid){
  const s=sid?sessionById(sid):null;
  const val=id=>$("#"+id)?.value.trim()||"";
  const day=Number(val("fDay"))||1,num=val("fNum")?Number(val("fNum")):null;
  if(!val("fTitle")){toast("Judul wajib diisi");return}
  const obj=val("fObj").split("\n").map(x=>x.trim()).filter(Boolean);
  const take=val("fTake").split("\n").map(x=>x.trim()).filter(Boolean);
  const rel=val("fRelated").split(",").map(x=>x.trim()).filter(Boolean);
  if(!s){
    const id=uid("d"+day+"-"+(num||"x")).replace(/[^a-z0-9-]/gi,"");
    state.data.sessions.push({id,day,number:num,title:val("fTitle"),speaker:val("fSpeaker"),role:val("fRole"),date:val("fDate")||null,category:val("fCat")||"Lainnya",sourceFile:val("fSource")||"input manual",sourceLabel:val("fSource")||"input manual",overview:val("fOverview"),metaLines:[],objectives:obj,keyTakeaways:take,related:rel,topics:[],updatedAt:new Date().toISOString()});
  }else{
    Object.assign(s,{day,number:num,title:val("fTitle"),speaker:val("fSpeaker"),role:val("fRole"),date:val("fDate")||null,category:val("fCat")||"Lainnya",sourceFile:val("fSource")||s.sourceFile,overview:val("fOverview"),objectives:obj,keyTakeaways:take,related:rel,updatedAt:new Date().toISOString()});
  }
  state.data.categories=[...new Set(sessions().map(x=>x.category))].sort();
  commit();closeModal();route();toast("Sesi disimpan");
}
function deleteSession(sid){
  if(!confirm("Hapus sesi ini beserta semua topiknya? Tindakan ini tidak bisa dibatalkan."))return;
  state.data.sessions=state.data.sessions.filter(s=>s.id!==sid);commit();closeModal();go("#/sessions");toast("Sesi dihapus");
}
document.addEventListener("click",e=>{if(e.target.closest('[data-act="save-session"]'))saveSessionForm(e.target.closest('[data-act="save-session"]').dataset.sid);
  if(e.target.closest('[data-act="delete-session"]'))deleteSession(e.target.closest('[data-act="delete-session"]').dataset.sid)});

/* ---------- topic / block editor ---------- */
function openTopicForm(sid,tid,parentTid){
  const s=sessionById(sid);if(!s)return;
  let t=null;let parent=null;
  if(tid){if(parentTid){parent=s.topics.find(x=>x.id===parentTid);t=parent?.children.find(c=>c.id===tid)}else t=s.topics.find(x=>x.id===tid)}
  if(parentTid&&!parent)return;
  const draft={sid,tid:tid||null,parentTid:parentTid||null,topic:t?clone(t):{id:uid("t"),title:"",blocks:[{type:"p",text:""}],children:[]}};
  const d=draft.topic;
  const html=`<div class="field"><label>Judul ${parentTid?"subtopik":"topik"}</label><input id="tTitle" value="${esc(d.title)}" placeholder="Judul topik"></div>
  <div class="hint">Susun konten sebagai blok. Gunakan tabel untuk data tabular, struktur organisasi untuk hierarki, dan alur untuk proses.</div>
  <div id="blockList"></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
    <button class="btn sm" data-bact="add" data-btype="p">+ Paragraf</button>
    <button class="btn sm" data-bact="add" data-btype="ul">+ Daftar</button>
    <button class="btn sm" data-bact="add" data-btype="table">+ Tabel</button>
    <button class="btn sm" data-bact="add" data-btype="org">+ Struktur</button>
    <button class="btn sm" data-bact="add" data-btype="flow">+ Alur</button>
    <button class="btn sm" data-bact="add" data-btype="quote">+ Kutipan</button>
  </div>`;
  const foot=`${t?`<button class="btn danger" data-act="delete-topic" data-sid="${sid}" data-tid="${tid}" data-parent="${parentTid||""}">Hapus</button>`:""}<span style="flex:1"></span><button class="btn" data-close>Batal</button><button class="btn primary" data-act="save-topic">Simpan</button>`;
  openModal(html,{title:t?"Edit "+(parentTid?"subtopik":"topik"):"Tambah "+(parentTid?"subtopik":"topik"),foot});
  state.draft=draft;
  renderBlockList();
}
function defaultBlock(type){
  if(type==="p")return{type:"p",text:""};
  if(type==="ul"||type==="ol")return{type,items:[""]};
  if(type==="flow")return{type,steps:[""]};
  if(type==="table")return{type,headers:["Kolom 1","Kolom 2"],rows:[["",""]]};
  if(type==="org")return{type,label:"Struktur",nodes:[{id:"n0",parent:null,label:"Puncak",sub:""}]};
  return{type,text:""};
}
function renderBlockList(){
  const d=state.draft.topic,wrap=$("#blockList");if(!wrap)return;
  wrap.innerHTML=d.blocks.map((b,i)=>blockCard(b,i)).join("")||`<div class="empty"><b>Belum ada blok</b><div>Tambahkan paragraf atau tabel.</div></div>`;
}
function blockCard(b,i){
  let body="";
  if(b.type==="p"||b.type==="quote"||b.type==="callout")body=`<textarea data-bi="${i}" data-bf="text" placeholder="Tulis teks…">${esc(b.text||"")}</textarea>`;
  else if(b.type==="ul"||b.type==="ol")body=`<textarea data-bi="${i}" data-bf="itemsText" placeholder="Satu item per baris">${esc((b.items||[]).join("\n"))}</textarea>`;
  else if(b.type==="flow")body=`${(b.steps||[]).map((x,si)=>`<div style="display:flex;gap:6px;margin-bottom:5px"><span class="chip">${si+1}</span><input data-bi="${i}" data-si="${si}" value="${esc(x)}" style="flex:1;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--text)"><button class="mini-btn" data-bact="del-step" data-bi="${i}" data-si="${si}">×</button></div>`).join("")}<button class="mini-btn" data-bact="add-step" data-bi="${i}">+ Langkah</button>`;
  else if(b.type==="table"){
    const hs=b.headers||[],rs=b.rows||[];
    body=`<table class="table-editor"><thead><tr>${hs.map((h,ci)=>`<th><input data-bi="${i}" data-h="${ci}" value="${esc(h)}"></th>`).join("")}</tr></thead><tbody>${rs.map((r,ri)=>`<tr>${r.map((c,ci)=>`<td><input data-bi="${i}" data-r="${ri}" data-c="${ci}" value="${esc(c)}"></td>`).join("")}</tr>`).join("")}</tbody></table>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="mini-btn" data-bact="add-row" data-bi="${i}">+ Baris</button><button class="mini-btn" data-bact="add-col" data-bi="${i}">+ Kolom</button><button class="mini-btn danger" data-bact="del-row" data-bi="${i}">− Baris</button><button class="mini-btn danger" data-bact="del-col" data-bi="${i}">− Kolom</button></div>`;
  }else if(b.type==="org"){
    const nodes=b.nodes||[];
    body=`<div class="field" style="margin-bottom:6px"><label>Label struktur</label><input data-bi="${i}" data-bf="label" value="${esc(b.label||"")}"></div>
    <div class="hint">Atur induk (parent) untuk membentuk hierarki. Satu node tanpa induk menjadi akar.</div>
    ${nodes.map((n,ni)=>`<div class="org-editor-row"><input data-bi="${i}" data-n="${ni}" data-nf="label" value="${esc(n.label)}" placeholder="Nama"><input data-bi="${i}" data-n="${ni}" data-nf="sub" value="${esc(n.sub||"")}" placeholder="Jabatan/keterangan"><select data-bi="${i}" data-n="${ni}" data-np="1">${`<option value="">— akar —</option>`+nodes.filter(x=>x.id!==n.id).map(x=>`<option value="${x.id}" ${n.parent===x.id?"selected":""}>${esc(x.label)}</option>`).join("")}</select><button class="mini-btn danger" data-bact="del-node" data-bi="${i}" data-n="${ni}">×</button></div>`).join("")}
    <button class="mini-btn" data-bact="add-node" data-bi="${i}">+ Node</button>`;
  }
  return `<div class="block-card" data-block="${i}"><div class="block-card-head"><select data-btype="${i}">${[["p","Paragraf"],["ul","Daftar bullet"],["ol","Daftar nomor"],["table","Tabel"],["org","Struktur organisasi"],["flow","Alur proses"],["quote","Kutipan"],["callout","Catatan"]].map(([v,l])=>`<option value="${v}" ${b.type===v?"selected":""}>${l}</option>`).join("")}</select><span class="spacer"></span><button class="mini-btn" data-bact="up" data-bi="${i}">↑</button><button class="mini-btn" data-bact="down" data-bi="${i}">↓</button><button class="mini-btn danger" data-bact="del" data-bi="${i}">Hapus</button></div><div class="block-body">${body}</div></div>`;
}
function syncDraft(){
  const d=state.draft?.topic;if(!d)return;
  $$("#blockList [data-bi]").forEach(el=>{
    const i=Number(el.dataset.bi),b=d.blocks[i];if(!b)return;
    if(el.dataset.bf){const f=el.dataset.bf;if(f==="itemsText")b.items=el.value.split("\n");else b[f]=el.value}
    else if(el.dataset.h!==undefined){b.headers[Number(el.dataset.h)]=el.value}
    else if(el.dataset.r!==undefined){b.rows[Number(el.dataset.r)][Number(el.dataset.c)]=el.value}
    else if(el.dataset.n!==undefined&&el.dataset.nf){b.nodes[Number(el.dataset.n)][el.dataset.nf]=el.value}
    else if(el.dataset.np!==undefined){b.nodes[Number(el.dataset.n)].parent=el.value||null}
    else if(el.dataset.si!==undefined){b.steps[Number(el.dataset.si)]=el.value}
  });
}
document.addEventListener("input",e=>{
  const el=e.target;if(!el.closest("#blockList")||!state.draft)return;
  const i=Number(el.dataset.bi),b=state.draft.topic.blocks[i];if(!b)return;
  if(el.dataset.bf){if(el.dataset.bf==="itemsText")b.items=el.value.split("\n");else b[el.dataset.bf]=el.value}
  else if(el.dataset.h!==undefined){b.headers[Number(el.dataset.h)]=el.value}
  else if(el.dataset.r!==undefined){b.rows[Number(el.dataset.r)][Number(el.dataset.c)]=el.value}
  else if(el.dataset.nf){b.nodes[Number(el.dataset.n)][el.dataset.nf]=el.value}
  else if(el.dataset.np!==undefined){b.nodes[Number(el.dataset.n)].parent=el.value||null}
  else if(el.dataset.si!==undefined){b.steps[Number(el.dataset.si)]=el.value}
});
document.addEventListener("change",e=>{
  const el=e.target;
  if(el.matches("[data-btype]")&&state.draft){syncDraft();const i=Number(el.dataset.btype);state.draft.topic.blocks[i]=defaultBlock(el.value);renderBlockList();return}
  if(el.matches("[data-bact]"))return;
});
document.addEventListener("click",e=>{
  const btn=e.target.closest("[data-bact]");if(!btn||!state.draft)return;
  e.preventDefault();syncDraft();const i=Number(btn.dataset.bi),d=state.draft.topic,act=btn.dataset.bact;
  if(act==="add"){d.blocks.push(defaultBlock(btn.dataset.btype||"p"));renderBlockList();return}
  if(act==="del"){d.blocks.splice(i,1);renderBlockList();return}
  if(act==="up"&&i>0){[d.blocks[i-1],d.blocks[i]]=[d.blocks[i],d.blocks[i-1]];renderBlockList();return}
  if(act==="down"&&i<d.blocks.length-1){[d.blocks[i+1],d.blocks[i]]=[d.blocks[i],d.blocks[i+1]];renderBlockList();return}
  const b=d.blocks[i];if(!b)return;
  if(act==="add-step"){b.steps.push("");renderBlockList();return}
  if(act==="del-step"){b.steps.splice(Number(btn.dataset.si),1);renderBlockList();return}
  if(act==="add-row"){b.rows.push(b.headers.map(()=>""));renderBlockList();return}
  if(act==="add-col"){b.headers.push("Kolom");b.rows.forEach(r=>r.push(""));renderBlockList();return}
  if(act==="del-row"){b.rows.pop();renderBlockList();return}
  if(act==="del-col"){b.headers.pop();b.rows.forEach(r=>r.pop());renderBlockList();return}
  if(act==="add-node"){b.nodes.push({id:"n"+Date.now().toString(36),parent:(b.nodes[0]||{}).id||null,label:"Node baru",sub:""});renderBlockList();return}
  if(act==="del-node"){const n=b.nodes[Number(btn.dataset.n)];b.nodes=b.nodes.filter(x=>x.id!==n.id);b.nodes.forEach(x=>{if(x.parent===n.id)x.parent=null});renderBlockList();return}
});
document.addEventListener("click",e=>{
  const btn=e.target.closest('[data-act="save-topic"]');if(btn){saveTopicForm();return}
  const del=e.target.closest('[data-act="delete-topic"]');if(del){deleteTopic(del.dataset.sid,del.dataset.tid,del.dataset.parent);return}
});
function saveTopicForm(){
  syncDraft();const d=state.draft?.topic;if(!d)return;
  if(!$("#tTitle")?.value.trim()){toast("Judul topik wajib diisi");return}
  d.title=$("#tTitle").value.trim();d.content=blocksToText(d.blocks);d.blocks=d.blocks.filter(b=>blocksToText([b]).trim()||b.type==="table"||b.type==="org");
  const s=sessionById(state.draft.sid);
  if(state.draft.parentTid){
    const p=s.topics.find(t=>t.id===state.draft.parentTid);
    if(state.draft.tid){const idx=p.children.findIndex(c=>c.id===state.draft.tid);p.children[idx]=d}
    else p.children.push(d);
  }else{
    if(state.draft.tid){const idx=s.topics.findIndex(t=>t.id===state.draft.tid);s.topics[idx]=d}
    else s.topics.push(d);
  }
  s.updatedAt=new Date().toISOString();commit();closeModal();route();toast("Topik disimpan");
}
function deleteTopic(sid,tid,parent){
  if(!confirm("Hapus topik ini?"))return;
  const s=sessionById(sid);
  if(parent){const p=s.topics.find(t=>t.id===parent);p.children=p.children.filter(c=>c.id!==tid)}
  else s.topics=s.topics.filter(t=>t.id!==tid);
  s.updatedAt=new Date().toISOString();commit();closeModal();route();toast("Topik dihapus");
}

/* ---------- Supabase shared sync (publishable key + authenticated editor) ---------- */
function sbBase(){return (state.remote.cfg.url||"").replace(/\/+$/,"")}
function sbHeaders(auth){
  const h={"apikey":state.remote.cfg.key,"Content-Type":"application/json"};
  if(auth&&state.remote.token)h.Authorization="Bearer "+state.remote.token;else h.Authorization="Bearer "+state.remote.cfg.key;
  return h;
}
function sbStatus(txt,ok){state.remote.status=txt;const el=$("#sbStatus");if(el){el.textContent=txt;el.dataset.ok=ok?"1":"0"}updateSyncPill()}
async function sbPull(explicit){
  if(!sbBase()||!state.remote.cfg.key){if(explicit)toast("Isi URL dan publishable key dulu");return}
  try{
    sbStatus("Menarik data…");
    const r=await fetch(sbBase()+"/rest/v1/hub_state?id=eq.main&select=data,updated_at",{headers:sbHeaders(false)});
    if(!r.ok)throw new Error(await r.text());
    const rows=await r.json();
    if(!rows.length){sbStatus("Terhubung · belum ada data remote",true);if(explicit)toast("Remote masih kosong");return}
    const row=rows[0];const err=validData(row.data);
    if(err){sbStatus("Data remote tidak valid",false);if(explicit)alert("Data remote tidak valid: "+err);return}
    if(!explicit&&state.dirty){sbStatus("Remote lebih baru, tapi ada perubahan lokal",false);return}
    if(!explicit&&state.remote.rev&&new Date(row.updated_at)<=new Date(state.remote.rev)){sbStatus("Tersinkron",true);return}
    if(explicit&&!confirm("Tarik data remote dan ganti data di browser ini?"))return;
    state.remote.suspendPush=true;state.data=row.data;state.remote.rev=row.updated_at;state.indexPath=null;initTerms();saveNow();state.remote.suspendPush=false;route();
    sbStatus("Tersinkron · "+new Date(row.updated_at).toLocaleTimeString("id-ID"),true);toast("Data remote diterapkan");
  }catch(e){sbStatus("Gagal menarik: "+e.message,false);if(explicit)alert(e.message)}
}
async function sbPush(silent){
  if(!sbBase()||!state.remote.cfg.key){if(!silent)toast("Supabase belum dikonfigurasi");return false}
  try{
    sbStatus("Mengirim…");
    const body=[{id:"main",data:state.data,updated_at:new Date().toISOString()}];
    const r=await fetch(sbBase()+"/rest/v1/hub_state?on_conflict=id",{method:"POST",headers:{...sbHeaders(true),"Prefer":"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(body)});
    if(!r.ok)throw new Error(await r.text());
    state.remote.rev=new Date().toISOString();
    sbStatus("Tersinkron · "+new Date().toLocaleTimeString("id-ID"),true);
    if(!silent)toast("Data terkirim ke Supabase");
    return true;
  }catch(e){sbStatus("Gagal mengirim: "+e.message,false);if(!silent)alert(e.message);return false}
}
async function sbLogin(){
  const url=$("#sbUrl")?.value.trim(),key=$("#sbKey")?.value.trim(),email=$("#sbEmail")?.value.trim(),pass=$("#sbPass")?.value||"";
  if(!url||!key||!email||!pass){toast("Lengkapi URL, key, email, dan password");return}
  state.remote.cfg={url,key};setStore("jmhub.remote",state.remote.cfg);
  try{
    sbStatus("Login…");
    const r=await fetch(url.replace(/\/+$/,"")+"/auth/v1/token?grant_type=password",{method:"POST",headers:{"apikey":key,"Content-Type":"application/json"},body:JSON.stringify({email,password:pass})});
    const j=await r.json();if(!r.ok)throw new Error(j.error_description||j.msg||"Login gagal");
    state.remote.token=j.access_token;sessionStorage.setItem("jmhub.sb.token",j.access_token);localStorage.setItem("jmhub.sb.email",email);state.remote.email=email;
    sbStatus("Login sebagai "+email,true);route();toast("Login berhasil");
  }catch(e){sbStatus("Login gagal: "+e.message,false)}
}
function sbLogout(){state.remote.token="";sessionStorage.removeItem("jmhub.sb.token");sbStatus("Belum terhubung");route()}
function startRemote(){
  const cfg=state.remote.cfg||{};
  if(!cfg.url||!cfg.key)return;
  clearInterval(state.remote.timer);
  state.remote.timer=setInterval(()=>{if(!state.dirty)sbPull(false)},8000);
  sbPull(false);
}

/* ---------- visitor analytics ---------- */
function visitorId(){
  let v=null;try{v=localStorage.getItem("jmhub.visitor")}catch(e){}
  if(!v){v=(crypto.randomUUID?crypto.randomUUID():uid("v"));try{localStorage.setItem("jmhub.visitor",v)}catch(e){}}
  return v;
}
function sessionId(){let s=sessionStorage.getItem("jmhub.session");if(!s){s=uid("s");sessionStorage.setItem("jmhub.session",s)}return s}
function deviceLabel(ua){
  ua=ua||"";const b=/Edg\//.test(ua)?"Edge":/Chrome\//.test(ua)?"Chrome":/Firefox\//.test(ua)?"Firefox":/Safari\//.test(ua)?"Safari":"Browser";
  const o=/Windows/.test(ua)?"Windows":/Android/.test(ua)?"Android":/iPhone|iPad|iOS/.test(ua)?"iOS":/Mac OS X/.test(ua)?"macOS":/Linux/.test(ua)?"Linux":"?";
  return b+" · "+o;
}
async function publicIP(){
  let ip=sessionStorage.getItem("jmhub.ip");if(ip)return ip;
  try{const r=await fetch("https://api.ipify.org?format=json",{cache:"no-store"});const j=await r.json();ip=j.ip;sessionStorage.setItem("jmhub.ip",ip)}catch(e){ip=null}
  return ip;
}
async function trackVisit(kind){
  const cfg=state.remote.cfg||{};if(!cfg.url||!cfg.key)return;
  const ip=await publicIP();
  const body={visitor_id:visitorId(),session_id:sessionId(),ip,ua:navigator.userAgent,path:location.hash||"#/dashboard",referrer:document.referrer||null,lang:navigator.language||null,tz:(Intl.DateTimeFormat().resolvedOptions().timeZone||null),screen:`${innerWidth}x${innerHeight}`};
  const h={apikey:cfg.key,Authorization:"Bearer "+cfg.key,"Content-Type":"application/json"};
  try{
    if(kind==="open")await fetch(cfg.url.replace(/\/+$/,"")+"/rest/v1/rpc/log_visit",{method:"POST",headers:h,body:JSON.stringify({p_visitor_id:body.visitor_id,p_session_id:body.session_id,p_ip:body.ip,p_ua:body.ua,p_path:body.path,p_referrer:body.referrer,p_lang:body.lang,p_tz:body.tz,p_screen:body.screen})});
    await fetch(cfg.url.replace(/\/+$/,"")+"/rest/v1/rpc/touch_presence",{method:"POST",headers:h,body:JSON.stringify({p_visitor_id:body.visitor_id,p_session_id:body.session_id,p_ip:body.ip,p_ua:body.ua,p_path:body.path,p_lang:body.lang,p_tz:body.tz,p_screen:body.screen})});
  }catch(e){}
}
function startTracking(){
  if(state.tracked)return;state.tracked=true;
  trackVisit("open");
  setInterval(()=>{if(document.visibilityState==="visible")trackVisit("heartbeat")},60000);
}
async function loadAnalytics(){
  const box=$("#analyticsBody");if(!box)return;
  const cfg=state.remote.cfg||{};
  if(!cfg.url||!cfg.key){box.innerHTML=`<p class="small muted">Aktifkan Supabase untuk melihat statistik akses.</p>`;return}
  box.innerHTML=`<p class="small muted">Memuat statistik…</p>`;
  const h={apikey:cfg.key,Authorization:"Bearer "+cfg.key};
  try{
    const base=cfg.url.replace(/\/+$/,"");
    const [sr,rr]=await Promise.all([
      fetch(base+"/rest/v1/hub_stats?select=*",{headers:h}),
      fetch(base+"/rest/v1/hub_recent?select=*&order=created_at.desc&limit=30",{headers:h})
    ]);
    if(!sr.ok)throw new Error(await sr.text());
    const s=(await sr.json())[0]||{};
    const rows=rr.ok?await rr.json():[];
    const n=v=>Number(v||0).toLocaleString("id-ID");
    box.innerHTML=`<div class="analytics-grid">
      <div class="stat"><div class="n">${n(s.active_now)}</div><div class="l">Aktif sekarang (±2 mnt)</div></div>
      <div class="stat"><div class="n">${n(s.unique_visitors)}</div><div class="l">Pengunjung unik</div></div>
      <div class="stat"><div class="n">${n(s.unique_ips)}</div><div class="l">IP unik</div></div>
      <div class="stat"><div class="n">${n(s.visits_24h)}</div><div class="l">Kunjungan 24 jam</div></div>
      <div class="stat"><div class="n">${n(s.total_visits)}</div><div class="l">Total kunjungan</div></div>
    </div>
    <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Waktu</th><th>IP</th><th>Perangkat</th><th>Halaman</th><th>Bahasa / TZ</th><th>Layar</th></tr></thead><tbody>
    ${rows.length?rows.map(r=>`<tr><td>${new Date(r.created_at).toLocaleString("id-ID")}</td><td class="mono">${esc(r.ip_masked||"-")}</td><td>${esc(deviceLabel(r.ua))}</td><td class="mono">${esc(r.path||"-")}</td><td>${esc(r.lang||"-")}<br><span class="small muted">${esc(r.tz||"")}</span></td><td>${esc(r.screen||"-")}</td></tr>`).join(""):`<tr><td colspan="6" class="muted">Belum ada kunjungan tercatat.</td></tr>`}
    </tbody></table></div>
    <div class="hint">IP disamarkan. Data mentah tidak dapat dibaca dari browser; hanya view agregat dan daftar terbaru yang diekspos.</div>
    <div style="margin-top:8px"><button class="btn sm" data-act="analytics-refresh">Refresh statistik</button></div>`;
  }catch(e){box.innerHTML=`<p class="small" style="color:var(--danger)">Gagal memuat analitik: ${esc(e.message)}</p>`}
}

/* ---------- import / export ---------- */
function download(name,obj){
  const blob=new Blob([JSON.stringify(obj,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
function exportData(backup){
  const d=clone(state.data);d.exportedAt=new Date().toISOString();d.exportedBy="JM Knowledge Hub";d.progress=state.progress;
  const stamp=new Date().toISOString().slice(0,10);
  download(`jm-knowledge-${backup?"backup-":""}${stamp}.json`,d);toast(backup?"Backup diunduh":"JSON diekspor");
}
function pickImport(){
  const inp=document.createElement("input");inp.type="file";inp.accept=".json,application/json";inp.onchange=()=>{const f=inp.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{const d=JSON.parse(r.result);const err=validData(d);if(err){alert("Import ditolak: "+err);return}if(!confirm(`Import akan mengganti ${sessions().length} sesi saat ini dengan ${d.sessions.length} sesi dari file. Lanjutkan?`))return;state.data=d;if(d.progress)state.progress=d.progress;commit();go("#/dashboard");toast("Data berhasil diimpor")}catch(e){alert("File JSON tidak valid: "+e.message)}};r.readAsText(f)};inp.click();
}
function resetData(){
  if(!confirm("Reset ke data awal? Semua perubahan lokal akan hilang."))return;
  if(!confirm("Konfirmasi terakhir: perubahan yang belum diekspor tidak bisa dikembalikan."))return;
  state.data=clone(EMBEDDED);state.progress={};setStore(PROG_KEY,{});commit();go("#/dashboard");toast("Data direset");
}

/* ---------- theme / init ---------- */
function applyTheme(){document.documentElement.dataset.theme=state.theme;$("#themeBtn").textContent=state.theme==="dark"?"☀️":"🌙"}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove("show"),2400)}
async function sha256hex(s){
  const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
function lockApp(){
  document.body.classList.add("locked");
  sessionStorage.removeItem("jmhub.unlocked");
  const i=$("#lockInput");if(i){i.value="";i.focus()}
}
async function tryUnlock(e){
  e.preventDefault();
  const input=$("#lockInput"),err=$("#lockError");
  try{
    const h=await sha256hex(input.value);
    if(h===LOCK_HASH){document.body.classList.remove("locked");sessionStorage.setItem("jmhub.unlocked","1");err.textContent="";startTracking()}
    else{err.textContent="Kata kunci salah.";input.select()}
  }catch(x){err.textContent="Browser ini tidak mendukung verifikasi kata kunci."}
}
function init(){
  if(sessionStorage.getItem("jmhub.unlocked")==="1")document.body.classList.remove("locked");else document.body.classList.add("locked");
  $("#lockForm")?.addEventListener("submit",tryUnlock);
  $("#lockBtn")?.addEventListener("click",lockApp);
  initTerms();applyTheme();updateSavePill();updateSyncPill();
  const countEl=$('#nav button[data-nav="sessions"] .count');if(countEl)countEl.textContent=sessions().length;
  const sideCount=$("#sideCount");if(sideCount)sideCount.textContent=sessions().length;
  const sd=$("#sideDate");if(sd&&state.data.meta.builtAt)sd.textContent=fmtDate(state.data.meta.builtAt);
  $("#themeBtn").onclick=()=>{state.theme=state.theme==="dark"?"light":"dark";if(storageOK)localStorage.setItem(THEME_KEY,state.theme);applyTheme()};
  $("#menuBtn").onclick=()=>$("#sidebar").classList.toggle("open");
  $("#globalSearch").addEventListener("keydown",e=>{if(e.key==="Enter"){go("#/search?q="+encodeURIComponent(e.target.value.trim()))}});
  $("#globalSearch").addEventListener("input",e=>{});
  $("#searchTopBtn").onclick=()=>go("#/search?q="+encodeURIComponent($("#globalSearch").value.trim()));
  $("#nav").addEventListener("click",e=>{const b=e.target.closest("button[data-nav]");if(b)go(b.dataset.href||("#/"+b.dataset.nav))});
  window.addEventListener("hashchange",route);
  const su=state.data.meta.supabase||{};
  if((!state.remote.cfg.url||!state.remote.cfg.key)&&su.url&&su.key)state.remote.cfg={url:su.url,key:su.key};
  if(sessionStorage.getItem("jmhub.unlocked")==="1")startTracking();
  startRemote();
  route();
  setInterval(()=>{if(state.dirty)saveNow()},5000);
}
window.JMHub={state,sessions,sessionById,openTopicForm,renderBlockList,sbPush,sbPull};
document.addEventListener("DOMContentLoaded",init);
})();
