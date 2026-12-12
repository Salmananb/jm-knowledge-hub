// Cek unduh sesi .md/.txt: `node tests/export-check.js` (tanpa dependency, tanpa jaringan).
// Menjalankan app.js pada DOM tiruan dengan satu sesi berisi semua tipe blok, lalu memeriksa
// isi sessionExport, nama file, dan tombol Download (Blob yang dibuat beserta MIME-nya).
const fs=require("fs"),path=require("path"),vm=require("vm");

function boot(data){
  const on={},blobs=[],clicks=[];
  const el=()=>{let h="";return{
    get innerHTML(){return h},set innerHTML(v){h=String(v)},
    textContent:"",value:"",dataset:{},style:{},firstElementChild:{style:{}},viewBox:{baseVal:{width:1,height:1}},
    classList:{add(){},remove(){},toggle(){},contains:()=>false},
    setAttribute(){},removeAttribute(){},addEventListener(){},appendChild(){},remove(){},focus(){},querySelector:()=>null,getBoundingClientRect:()=>({bottom:0}),
    click(){clicks.push({name:this.download,href:this.href})}}};
  const store=()=>{const m={};return{getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]}}};
  const listen=(type,fn)=>(on[type]=on[type]||[]).push(fn);
  const ctx={
    KNOWLEDGE_DATA:data,URLSearchParams,location:{hash:""},localStorage:store(),sessionStorage:store(),
    document:{querySelector:s=>el(),querySelectorAll:()=>[],getElementById:()=>null,createElement:el,addEventListener:listen,body:el(),documentElement:el()},
    addEventListener:listen,scrollTo(){},scrollY:0,innerHeight:800,setTimeout(){},clearTimeout(){},setInterval(){},requestAnimationFrame(){},
    IntersectionObserver:class{observe(){}disconnect(){}},
    Blob,URL:{createObjectURL:b=>{blobs.push(b);return "blob:"+blobs.length},revokeObjectURL(){}},
    fetch(){throw new Error("cek ini tidak boleh memakai jaringan")}
  };
  ctx.window=ctx;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"..","src","js","app.js"),"utf8"),ctx);
  (on.DOMContentLoaded||[]).forEach(fn=>fn());
  const act=dataset=>{const t={dataset,closest:()=>null};(on.click||[]).forEach(fn=>fn({target:{closest:s=>s==="[data-act]"?t:null},preventDefault(){}}))};
  return{hub:ctx.JMHub,act,blobs,clicks};
}

const blocks=[
  {type:"p",text:"Paragraf <script>alert(1)</script> & teks"},
  {type:"ul",items:["satu","dua"]},
  {type:"ol",items:["langkah A"]},
  {type:"ol",items:["langkah B"]},
  {type:"quote",text:"kutipan baris 1\nbaris 2"},
  {type:"callout",text:"perhatikan tenggat"},
  {type:"code",lang:"excel",text:"=SUM(A1:A3)\n=IF(B1>0,\"ya\",\"tidak\")"},
  {type:"flow",steps:["Terima","Verifikasi","Bayar"]},
  {type:"table",headers:["Akun","Ket"],rows:[["Kas | Bank","baris1\nbaris2"],["Piutang"]]},
  {type:"org",label:"Struktur ATA",nodes:[{id:"r",label:"Kepala",sub:"GM"},{id:"c1",parent:"r",label:"Staf",sub:""},{id:"c2",parent:"c1",label:"Junior"}]},
  {type:"chart",kind:"bar",title:"Pajak",unit:"juta",labels:["PPh","PPN"],values:[10,20],note:"Data contoh"},
  {type:"chart",kind:"grouped-bar",title:"Tren",series:["2025","2026"],groups:[{label:"Q1",values:[1,2]}]},
  {type:"chart",kind:"heatmap",title:"Risiko",xLabels:["1","2"],yLabels:["2","1"],rows:[[3,4],[1,2]],markers:[{label:"Batas",value:12}]},
  {type:"image",src:"assets/peta (1).png",label:"Peta",caption:"Keterangan gambar"},
  {type:"bogus",text:"tidak dikenal"}
];
const session={id:"d3-s3",day:3,number:3,title:"Sesi 3 Day 3 - Accounting & Tax Group (ATA)",category:"Keuangan & Pajak",
  speaker:"Tim ATA",role:"Accounting & Tax Group",date:"10 Des 2026",sourceFile:"ata.pdf",
  objectives:["Memahami lingkup ATA"],overviewBlocks:[{type:"p",text:"ATA ngelola keuangan."}],keyTakeaways:["Kas dijaga"],
  topics:[{id:"t1",title:"Ruang lingkup",blocks,children:[{id:"t1a",title:"Rincian",blocks:[{type:"p",text:"isi subtopik"}]}]},
    {id:"t2",title:"Kosong",blocks:[]}]};
const odd={id:"x",day:6,number:null,title:'Sesi 1 Day 6 - A/B: C*D? "E" <F> | G\\H É',category:"c",topics:[]};
const app=boot({meta:{},categories:["c"],sessions:[session,odd],paths:[],glossary:[],sources:[]});
const hub=app.hub;

const fails=[];
const check=(ok,msg)=>{if(!ok)fails.push(msg)};
const has=(out,label,...parts)=>parts.forEach(p=>check(out.includes(p),`${label}: tidak ada ${JSON.stringify(p)}`));
const lacks=(out,label,...parts)=>parts.forEach(p=>check(!out.includes(p),`${label}: tidak boleh ada ${JSON.stringify(p)}`));
const clean=(out,label)=>{
  lacks(out,label,"undefined","[object Object]","null","&lt;","&amp;","NaN");
  check(!/[ \t]+$/m.test(out),`${label}: ada spasi di akhir baris`);
  check(!/\n{3,}/.test(out),`${label}: ada lebih dari satu baris kosong berurutan`);
  check(out.endsWith("\n")&&!out.endsWith("\n\n"),`${label}: harus diakhiri satu newline`);
};

const now=new Date(2026,11,10);
const md=hub.sessionExport(session,"md",now),txt=hub.sessionExport(session,"txt",now);
clean(md,"md");clean(txt,"txt");
has(md,"md",
  "# Sesi 3 Day 3 - Accounting & Tax Group (ATA)\n",
  "- **Sesi:** Day 3 · Sesi 3","- **Kategori:** Keuangan & Pajak","- **Narasumber:** Tim ATA · Accounting & Tax Group","- **Tanggal:** 10 Des 2026",
  "## Tujuan pembelajaran\n\n- Memahami lingkup ATA","## Ringkasan\n\nATA ngelola keuangan.","## Materi",
  "### 1. Ruang lingkup","#### 1.1 Rincian\n\nisi subtopik","### 2. Kosong","## Key takeaways\n\n- Kas dijaga",
  "Paragraf <script>alert(1)</script> & teks",
  "- satu\n- dua","1. langkah A\n2. langkah B",
  "> kutipan baris 1\n> baris 2","> **Catatan:** perhatikan tenggat",
  "```excel\n=SUM(A1:A3)\n=IF(B1>0,\"ya\",\"tidak\")\n```",
  "Terima → Verifikasi → Bayar",
  "| Akun | Ket |\n| --- | --- |\n| Kas \\| Bank | baris1 baris2 |\n| Piutang |  |",
  "**Struktur ATA**\n\n- **Kepala** — GM\n  - **Staf**\n    - **Junior**",
  "**Grafik: Pajak**\n\n| Label | Nilai (juta) |\n| --- | --- |\n| PPh | 10 |\n| PPN | 20 |\n\n*Data contoh*",
  "| Grup | 2025 | 2026 |\n| --- | --- | --- |\n| Q1 | 1 | 2 |",
  "|  | 1 | 2 |\n| --- | --- | --- |\n| 2 | 3 | 4 |\n| 1 | 1 | 2 |\n\n- Batas: 12",
  "![Peta](assets/peta%20%281%29.png)\n*Keterangan gambar*",
  "---\n\nSumber: ata.pdf · 10 Des 2026\n\nDiekspor dari Jetro Knowledge Hub pada 2026-12-10");
has(txt,"txt",
  session.title+"\n"+"=".repeat(session.title.length)+"\n",
  "Sesi: Day 3 · Sesi 3","Kategori: Keuangan & Pajak","Narasumber: Tim ATA · Accounting & Tax Group",
  "Tujuan pembelajaran\n-------------------\n\n- Memahami lingkup ATA","Materi\n------",
  "1. Ruang lingkup\n~~~~~~~~~~~~~~~~","1.1 Rincian\n~~~~~~~~~~~","Key takeaways\n-------------",
  "Paragraf <script>alert(1)</script> & teks",
  "- satu\n- dua","1. langkah A\n2. langkah B",
  "> kutipan baris 1\n> baris 2","Catatan: perhatikan tenggat",
  "    =SUM(A1:A3)\n    =IF(B1>0,\"ya\",\"tidak\")",
  "Terima -> Verifikasi -> Bayar",
  "Akun | Ket\n","Kas | Bank | baris1 baris2\nPiutang |\n",
  "Struktur ATA\n\n- Kepala (GM)\n  - Staf\n    - Junior",
  "Grafik: Pajak\n\nLabel | Nilai (juta)","PPh | 10\nPPN | 20",
  "[Gambar: Peta] assets/peta (1).png\nKeterangan gambar",
  "Sumber: ata.pdf · 10 Des 2026\nDiekspor dari Jetro Knowledge Hub pada 2026-12-10");
lacks(md,"md","tidak dikenal");lacks(txt,"txt","```","**","tidak dikenal");

// Sesi minim (tanpa objectives, overview, topik) tetap bersih.
clean(hub.sessionExport({id:"m",day:1,title:"Minim",category:"",topics:[]},"md",now),"md minim");
clean(hub.sessionExport({id:"m",day:1,title:"Minim",category:"",topics:[]},"txt",now),"txt minim");

// Nama file.
const nm=hub.sessionFileName(session,"md");
check(nm==="day-3-sesi-3-accounting-tax-group-ata.md",`nama file: ${nm}`);
for(const fmt of ["md","txt"]){
  const n=hub.sessionFileName(odd,fmt);
  check(/^[a-z0-9-]+\.(md|txt)$/.test(n)&&!/[\/\\:*?"<>|]/.test(n),`nama file tidak aman: ${n}`);
  check(n.length<=84,`nama file terlalu panjang: ${n}`);
}
check(hub.sessionFileName({day:1,title:"!!!"},"txt")==="day-1.txt","nama file judul kosong");

// Gabungan semua sesi.
const all=hub.allSessionsExport("md",now);
check(all.indexOf("# Sesi 3 Day 3")<all.indexOf("# Sesi 1 Day 6"),"urutan gabungan harus mengikuti learningOrder");
check(all.split("\n---\n").length>=3,"gabungan md harus dipisah ---");
check(hub.allSessionsExport("txt",now).includes("\n"+"=".repeat(60)+"\n"),"gabungan txt harus dipisah ====");

// Tombol: dl-session dan dl-all membuat Blob dengan nama dan MIME yang benar.
(async()=>{
  app.act({act:"dl-session",sid:"d3-s3",fmt:"md"});
  app.act({act:"dl-session",sid:"d3-s3",fmt:"txt"});
  app.act({act:"dl-all",fmt:"txt"});
  check(app.clicks.length===3,`harus 3 unduhan, dapat ${app.clicks.length}`);
  const [a,b,c]=app.clicks,[ba,bb,bc]=app.blobs;
  check(a&&a.name==="day-3-sesi-3-accounting-tax-group-ata.md","nama unduhan md");
  check(b&&b.name==="day-3-sesi-3-accounting-tax-group-ata.txt","nama unduhan txt");
  check(c&&/^jetro-knowledge-hub-semua-sesi-\d{4}-\d{2}-\d{2}\.txt$/.test(c.name),"nama unduhan semua sesi");
  check(ba&&ba.type==="text/markdown;charset=utf-8","MIME md");
  check(bb&&bb.type==="text/plain;charset=utf-8","MIME txt");
  if(ba)check((await ba.text()).startsWith("# Sesi 3 Day 3"),"isi Blob md");
  if(bc)check((await bc.text()).includes("JETRO KNOWLEDGE HUB: SEMUA SESI"),"isi Blob semua sesi");
  if(fails.length){console.error("GAGAL:\n  "+fails.join("\n  "));process.exit(1)}
  console.log("OK: ekspor .md/.txt mencakup semua tipe blok, nama file aman, tombol membuat unduhan yang benar.");
})();
