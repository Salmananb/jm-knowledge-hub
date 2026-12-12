(function(){
  const $=(s,r=document)=>r.querySelector(s);
  const ENV_CFG=window.__JM_ENV__||{};
  const APP_ENV=ENV_CFG.env==="production"?"production":(ENV_CFG.env==="local"?"local":"");
  const SB_URL=String(ENV_CFG.supabaseUrl||"").replace(/\/+$/,"");
  const SB_KEY=String(ENV_CFG.supabaseKey||"");
  const AUTH_KEY="jmhub.auth";
  function isLocalHostUrl(url){
    try{
      const u=new URL(String(url||""),location.origin);
      return (u.protocol==="http:"||u.protocol==="https:")&&["127.0.0.1","localhost","::1"].includes(u.hostname.toLowerCase());
    }catch(e){return false}
  }
  function envError(){
    if(!APP_ENV||!SB_URL||!SB_KEY)return "Konfigurasi environment belum dibuat. Jalankan `python build.py` terlebih dahulu.";
    if(APP_ENV==="local"&&(!isLocalHostUrl(SB_URL)||SB_URL.toLowerCase().includes("supabase.co")))return "Pelanggaran isolasi environment: mode LOCAL tidak boleh terhubung ke URL produksi.";
    if(APP_ENV==="production"&&(isLocalHostUrl(SB_URL)||SB_KEY.toLowerCase().includes("local-dev")))return "Pelanggaran isolasi environment: mode PRODUCTION tidak boleh memakai konfigurasi local/mock.";
    return "";
  }
  const roleLabel=r=>r==="owner"?"Owner":r==="admin"?"Admin":r==="maintainer"?"Maintainer":r==="viewer"?"Viewer":"Akses terbatas";
  function api(path,opts={},token){
    const err=envError();
    if(err)return Promise.reject(new Error(err));
    const headers={apikey:SB_KEY,"Content-Type":"application/json",...(opts.headers||{})};
    if(token)headers.Authorization="Bearer "+token;
    return fetch(SB_URL+path,{...opts,headers});
  }
  function readAuth(){try{return JSON.parse(localStorage.getItem(AUTH_KEY)||"null")}catch(e){return null}}
  function saveAuth(a){try{localStorage.setItem(AUTH_KEY,JSON.stringify(a))}catch(e){}}
  window.JH_SUPABASE={url:SB_URL,key:SB_KEY,getSession:readAuth};
  function setAppLocked(locked){
    const app=document.querySelector(".app");
    if(app){app.inert=locked;if(locked)app.setAttribute("aria-hidden","true");else app.removeAttribute("aria-hidden")}
    document.body.classList.toggle("jh-locked",locked);
    document.body.classList.toggle("jh-ready",!locked);
  }
  function showLogin(message){
    $("#jhLoginCard").hidden=false;$("#jhPendingCard").hidden=true;
    const err=$("#jhError");if(err)err.textContent=message||"";
    setAppLocked(true);
  }
  function showPending(status){
    $("#jhLoginCard").hidden=true;$("#jhPendingCard").hidden=false;
    const title=$("#jhPendingTitle"),text=$("#jhPendingText");
    if(status==="rejected"){
      if(title)title.textContent="Pendaftaran ditolak";
      if(text)text.textContent="Akun ini tidak disetujui admin. Hubungi admin bila menurutmu ini keliru.";
    }else if(status==="disabled"){
      if(title)title.textContent="Akun dinonaktifkan";
      if(text)text.textContent="Akses akun ini sedang dinonaktifkan. Hubungi admin.";
    }else{
      if(title)title.textContent="Menunggu persetujuan";
      if(text)text.textContent="Akunmu sudah terdaftar. Admin perlu menyetujui sebelum data bisa dibuka.";
    }
    setAppLocked(true);
  }
  async function refreshAuth(sess){
    if(!sess||!sess.refresh_token)return false;
    const r=await api("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:JSON.stringify({refresh_token:sess.refresh_token})});
    if(!r.ok)return false;
    const j=await r.json();
    sess.access_token=j.access_token;sess.refresh_token=j.refresh_token||sess.refresh_token;
    sess.expires_at=Date.now()+(Number(j.expires_in)||3600)*1000;
    saveAuth(sess);return true;
  }
  async function memberApi(path,opts={}){
    const sess=readAuth();
    if(!sess||!sess.access_token)throw new Error("Sesi berakhir. Silakan masuk lagi.");
    if(Number(sess.expires_at||0)<=Date.now()+30000&&!await refreshAuth(sess)){
      throw new Error("Sesi berakhir. Silakan masuk lagi.");
    }
    let response=await api(path,opts,sess.access_token);
    if(response.status===401){
      if(!sess.refresh_token||!await refreshAuth(sess))throw new Error("Sesi berakhir. Silakan masuk lagi.");
      response=await api(path,opts,sess.access_token);
    }
    return response;
  }
  window.JH_SUPABASE.authFetch=memberApi;
  async function loadProfile(sess){
    const r=await api("/rest/v1/profiles?id=eq."+encodeURIComponent(sess.uid)+"&select=email,role,status,active,display_name",{},sess.access_token);
    if(!r.ok)return null;
    const rows=await r.json();return Array.isArray(rows)?rows[0]:null;
  }
  function showDenied(message){
    $("#jhLoginCard").hidden=true;$("#jhPendingCard").hidden=false;
    const t=$("#jhPendingTitle"),p=$("#jhPendingText");
    if(t)t.textContent="Akses terbatas";
    if(p)p.textContent=message||"Jetro Hub belum dibuka untuk role kamu.";
    setAppLocked(true);
  }
  async function appFlags(sess){
    try{
      const r=await api("/rest/v1/rpc/get_app_flags",{method:"POST",body:"{}"},sess.access_token);
      if(!r.ok)return {};
      return await r.json();
    }catch(e){return {}}
  }
  async function unlockWithSession(sess){
    if(!sess||!sess.access_token)return false;
    let r=await api("/auth/v1/user",{},sess.access_token);
    if(r.status===401&&sess.refresh_token){
      if(!await refreshAuth(sess))return false;
      r=await api("/auth/v1/user",{},sess.access_token);
    }
    if(!r.ok)return false;
    const user=await r.json();
    sess.uid=user.id||sess.uid;sess.email=user.email||sess.email;
    const profile=await loadProfile(sess);
    if(!profile){showPending("pending");return false}
    sess.role=profile.role;sess.status=profile.status;sess.active=profile.active!==false;sess.name=profile.display_name||"";
    saveAuth(sess);
    if(profile.status!=="approved"||profile.active===false){
      showPending(profile.status==="rejected"?"rejected":(profile.active===false?"disabled":"pending"));
      return false;
    }
    const flags=await appFlags(sess);
    const jh=flags?.jetro_hub||{enabled:true,wip:true,roles:["owner","admin"]};
    if(jh.enabled===false){
      showDenied("Jetro Hub sedang dinonaktifkan admin.");
      return false;
    }
    if(!Array.isArray(jh.roles)||!jh.roles.includes(profile.role)){
      showDenied(`${jh.wip?"Jetro Hub masih WIP. ":""}Akses dibuka untuk: ${(jh.roles||[]).map(roleLabel).join(", ")||"belum ada role"}.`);
      return false;
    }
    setAppLocked(false);
    const name=sess.name||String(sess.email||"").split("@")[0]||"Jetro User";
    const un=$("#jhUserName"),ur=$("#jhUserRole"),av=$("#jhAvatar");
    if(un)un.textContent=name;
    if(ur)ur.textContent=roleLabel(profile.role);
    if(av)av.textContent=name.slice(0,2).toUpperCase();
    document.dispatchEvent(new CustomEvent("jh:unlocked"));
    return true;
  }
  async function login(email,password){
    const r=await api("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email,password})});
    const j=await r.json();
    if(!r.ok)throw new Error(j.error_description||j.msg||"Email atau password salah.");
    const sess={access_token:j.access_token,refresh_token:j.refresh_token||"",expires_at:Date.now()+(Number(j.expires_in)||3600)*1000,started_at:Date.now(),email,uid:j.user?.id||""};
    saveAuth(sess);
    if(!await unlockWithSession(sess)&&$("#jhPendingCard").hidden)throw new Error("Tidak dapat memuat profil akun.");
  }
  function logout(){
    try{localStorage.removeItem(AUTH_KEY)}catch(e){}
    location.href="index.html?apps=1";
  }
  // Never show cached agenda/birthday content from bfcache after a logout.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) location.reload();
  });
  $("#jhLoginForm")?.addEventListener("submit",async e=>{
    e.preventDefault();
    const email=$("#jhEmail")?.value.trim(),pass=$("#jhPass")?.value||"",err=$("#jhError"),btn=$("#jhSubmit");
    if(!email||!pass){if(err)err.textContent="Isi email dan password.";return}
    if(err)err.textContent="";
    if(btn){btn.disabled=true;btn.textContent="Masuk…"}
    try{await login(email,pass)}
    catch(x){if(err)err.textContent=x.message||"Login gagal."}
    finally{if(btn){btn.disabled=false;btn.textContent="Masuk"}}
  });
  $("#jhLogout")?.addEventListener("click",logout);
  $("#jhLogoutTop")?.addEventListener("click",logout);
  async function bootAuth(){
    const badge=$("#jhEnvBadge");if(badge)badge.hidden=APP_ENV!=="local";
    const err=envError();
    if(err){showLogin(err);return}
    const sess=readAuth();
    if(sess){try{if(await unlockWithSession(sess))return}catch(e){}}
    showLogin("");
  }

  const sidebar=$("#sidebar"),menu=$("#menuBtn");
  let toastTimer=null;
  function toast(msg){
    const t=$("#toast");if(!t)return;
    t.textContent=msg;t.classList.add("show");
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),2600);
  }
  window.JHToast = toast;
  menu?.addEventListener("click",()=>{
    const open=!sidebar.classList.contains("open");
    sidebar.classList.toggle("open",open);
    menu.setAttribute("aria-expanded",String(open));
  });
  const navButtons=Array.from(document.querySelectorAll("[data-nav]"));
  const topbarEl=document.querySelector(".topbar");
  let activeNavKey="";
  function setActiveNav(key){
    if(key===activeNavKey)return;
    activeNavKey=key;
    navButtons.forEach(button=>{
      const active=button.dataset.nav===key;
      button.classList.toggle("active",active);
      if(active)button.setAttribute("aria-current","page");
      else button.removeAttribute("aria-current");
    });
    const row=document.getElementById("sectionTabs");
    const tab=row?.querySelector(`[data-nav="${key}"]`);
    if(row&&tab&&row.clientWidth){
      const rowBox=row.getBoundingClientRect();
      const tabBox=tab.getBoundingClientRect();
      if(tabBox.left<rowBox.left+6||tabBox.right>rowBox.right-6){
        row.scrollTo({
          left:Math.max(0,row.scrollLeft+tabBox.left-rowBox.left-(row.clientWidth-tabBox.width)/2),
          behavior:"smooth"
        });
      }
    }
  }
  function setJhTab(tab){
    const isAgenda=tab==="agenda";
    const angEl=document.getElementById("jhTabAngkatan");
    const agEl=document.getElementById("jhTabAgenda");
    if(angEl)angEl.hidden=isAgenda;
    if(agEl)agEl.hidden=!isAgenda;
    const crumb=$(".crumb b");
    if(crumb)crumb.textContent=isAgenda?"Agenda & Kalender":"Angkatan";
  }
  let navLockKey="",navLockTimer=0;
  function lockNav(key){
    navLockKey=key;
    setActiveNav(key);
    clearTimeout(navLockTimer);
    navLockTimer=setTimeout(releaseNavLock,3600);
  }
  function releaseNavLock(){
    if(!navLockKey)return;
    const agEl=document.getElementById("jhTabAgenda");
    if(agEl&&!agEl.hidden)return;
    navLockKey="";
    clearTimeout(navLockTimer);
    navLockTimer=0;
    scheduleNavSpy();
  }
  function scrollToDivisionWheel(behavior){
    const story=document.getElementById("angkatanTop");
    const stage=story?.querySelector(".jx-stage");
    if(!story||!stage)return;
    const top=story.getBoundingClientRect().top+window.scrollY;
    const travel=Math.max(0,story.offsetHeight-stage.clientHeight);
    window.scrollTo({top:top+travel*0.62,behavior});
  }
  function updateNavFromScroll(){
    const agEl=document.getElementById("jhTabAgenda");
    if(agEl&&!agEl.hidden){setActiveNav("agenda");return}
    if(navLockKey)return;
    const topbarH=topbarEl?.offsetHeight||0;
    const line=topbarH+Math.min(140,window.innerHeight*0.22);
    const story=document.getElementById("angkatanTop");
    const leaders=document.getElementById("leadersSection");
    const map=document.getElementById("mapSection");
    const members=document.getElementById("membersSection");
    const games=document.getElementById("gamesSection");
    if(games&&games.getBoundingClientRect().top<=line){setActiveNav("games");return}
    if(members&&members.getBoundingClientRect().top<=line){setActiveNav("peserta");return}
    if(map&&map.getBoundingClientRect().top<=line){setActiveNav("struktur");return}
    if(leaders){
      const leadersRect=leaders.getBoundingClientRect();
      if(leadersRect.top<=line&&leadersRect.bottom>line){setActiveNav("leaders");return}
    }
    if(story){
      const stage=story.querySelector(".jx-stage");
      const travel=Math.max(1,story.offsetHeight-(stage?.clientHeight||window.innerHeight));
      const rect=story.getBoundingClientRect();
      const progress=Math.max(0,Math.min(1,(topbarH-rect.top)/travel));
      if(rect.bottom>line&&progress>=0.12){setActiveNav("divisi");return}
      setActiveNav("angkatan");
      return;
    }
    setActiveNav("angkatan");
  }
  let navSpyFrame=0;
  function scheduleNavSpy(){
    if(navSpyFrame)return;
    navSpyFrame=requestAnimationFrame(()=>{navSpyFrame=0;updateNavFromScroll()});
  }
  window.addEventListener("scroll",scheduleNavSpy,{passive:true});
  window.addEventListener("resize",scheduleNavSpy);
  window.addEventListener("jh:angkatan-render",scheduleNavSpy);
  window.addEventListener("scrollend",releaseNavLock);
  document.addEventListener("scrollend",releaseNavLock);
  scheduleNavSpy();

  document.addEventListener("click",e=>{
    const tabBtn=e.target.closest("[data-jh-tab]");
    if(tabBtn){
      setJhTab(tabBtn.dataset.jhTab);
      navLockKey="agenda";
      setActiveNav("agenda");
      window.scrollTo({top:0,behavior:"auto"});
      sidebar.classList.remove("open");menu?.setAttribute("aria-expanded","false");
      return;
    }
    const go=e.target.closest("[data-goto]");
    if(go){
      setJhTab("angkatan");
      if(go.dataset.nav)lockNav(go.dataset.nav);
      const behavior=matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth";
      if(go.dataset.nav)lockNav(go.dataset.nav);
      if(go.dataset.jump==="division")scrollToDivisionWheel(behavior);
      else document.getElementById(go.dataset.goto)?.scrollIntoView({behavior,block:"start"});
      sidebar.classList.remove("open");menu?.setAttribute("aria-expanded","false");
      return;
    }
    const soon=e.target.closest("[data-soon]");
    if(soon){toast(soon.dataset.soon+" akan dibangun setelah arsip angkatan ini.");return}
    if(!e.target.closest("#sidebar")&&!e.target.closest("#menuBtn")){
      sidebar.classList.remove("open");menu?.setAttribute("aria-expanded","false");
    }
  });

  // Galeri per divisi (Three.js) baru dimuat saat pertama dibuka.
  let hallModule=null;
  window.JetroDivisionHall={open(id){
    hallModule=hallModule||import("./assets/division-hall.js");
    hallModule.then(m=>m.open(id)).catch(error=>{
      console.warn("Galeri divisi gagal dimuat:",error);
      hallModule=null;
      window.JetroAngkatan?.openDivisionDialog(id);
    });
  }};
  function openHallFromHash(){
    const match=/^#divisi\/([\w-]+)$/.exec(location.hash);
    if(!match||!document.body.classList.contains("jh-ready"))return;
    const go=()=>window.JetroDivisionHall.open(match[1]);
    if(window.JetroAngkatan?.state?.dataReady)go();
    else window.addEventListener("jh:angkatan-data",go,{once:true});
  }
  document.addEventListener("jh:unlocked",openHallFromHash);
  window.addEventListener("hashchange",openHallFromHash);

  bootAuth();
})();
