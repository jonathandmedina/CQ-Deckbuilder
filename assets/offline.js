/* Riverstead: offline play (Dec 19).
   Registers the service worker (sw.js), which keeps a copy of the site on this device, and asks it to save every file a few
   seconds after the page loads (it then only fetches what's new). Tracks whether the device is online: going offline shows
   a toast once; coming back online sends deck changes and game results made offline (app.js CQAcctSync, play-ui.js CQOutbox).
   window.CQOffline: state() → {state:"none"|"saving"|"ready"|"partial"|"off", done, total, files, at}, label() → a short line
   for the Play lobby's Offline play panel, sync(force), online(). */
(function(){
  "use strict";
  const listeners=[];let st={state:"none"};
  const can="serviceWorker"in navigator&&(location.protocol==="https:"||location.hostname==="localhost"||location.hostname==="127.0.0.1");
  if(!can)st={state:"off"};
  const audioExt=()=>{try{return new Audio().canPlayType('audio/ogg; codecs="vorbis"')?"ogg":"mp3"}catch(e){return"mp3"}};
  const saveData=()=>{const c=navigator.connection;return!!(c&&(c.saveData||/(^|-)2g$/.test(c.effectiveType||"")))};
  const nf=n=>Number(n||0).toLocaleString();
  function label(){
    if(st.state==="off")return"This browser can't save Riverstead for offline play.";
    if(st.state==="saving")return`Saving for offline play: ${nf(st.done)} of ${nf(st.total)} files…`;
    if(st.state==="ready")return`Saved on this device${st.at?" ("+new Date(st.at).toLocaleDateString()+")":""}. With no connection you can still play against the AI, build decks and read the rules.`;
    if(st.state==="partial")return`Mostly saved on this device: ${nf(st.failed)} file${st.failed===1?"":"s"} didn't download. Press Save now to try again.`;
    if(st.state==="error")return"Saving for offline play stopped. Press Save now to try again.";
    return saveData()?"Not saved yet (your browser asked to save data). Press Save now to download it (about 50 MB).":"Not saved on this device yet.";
  }
  function set(n){st=Object.assign({},n);delete st.type;
    const el=document.getElementById("pl-offline-st");if(el)el.textContent=label();
    const b=document.getElementById("pl-offline-go");if(b)b.disabled=st.state==="saving"||st.state==="off"||!navigator.onLine;
    listeners.forEach(f=>{try{f(st)}catch(e){}})}
  let reg=null;
  async function post(msg){try{const r=reg||await navigator.serviceWorker.ready;const w=r.active||r.waiting||r.installing;if(w)w.postMessage(msg)}catch(e){}}
  function sync(force){if(!can||!navigator.onLine)return;post({type:"offline-sync",audio:audioExt(),force:!!force})}
  if(can){
    navigator.serviceWorker.onmessage=e=>{const d=e.data||{};if(d.type!=="offline")return;
      const wasFirst=d.first&&d.state==="ready";set(d);
      if(wasFirst&&typeof toast==="function"){try{if(!localStorage.getItem("cq.offline.told")){localStorage.setItem("cq.offline.told","1");toast("Riverstead is saved on this device. You can play against the AI with no connection.")}}catch(e){}}};
    addEventListener("load",()=>{
      /* anything left from offline play goes up once the page has settled */
      setTimeout(()=>{if(!navigator.onLine)return;try{if(window.CQOutbox)window.CQOutbox.flush()}catch(e){}},6000);
      navigator.serviceWorker.register("sw.js").then(r=>{reg=r;post({type:"offline-status"});
        /* the first save waits a little so it doesn't slow the page; later visits only fetch what changed */
        if(!saveData())setTimeout(()=>sync(false),4000)}).catch(e=>{console.warn("Offline play unavailable:",e);set({state:"off"})});
    });
  }
  /* online / offline */
  function mark(redraw){document.documentElement.classList.toggle("is-offline",!navigator.onLine);
    /* the Play lobby hides online rooms while offline: redraw it (not a game in progress) */
    if(redraw)try{if(location.hash==="#play"&&window.CQPlay&&CQPlay.mode!=="game")CQPlay.render()}catch(e){}}
  mark(false);
  addEventListener("offline",()=>{mark(true);set(st);if(typeof toast==="function")toast("You're offline. Games against the AI, deck building and the rules still work.")});
  addEventListener("online",()=>{mark(true);set(st);
    try{if(window.CQAcctSync)window.CQAcctSync()}catch(e){console.warn(e)}
    try{if(window.CQOutbox)window.CQOutbox.flush()}catch(e){console.warn(e)}
    setTimeout(()=>sync(false),3000)});
  document.addEventListener("click",e=>{if(e.target.closest("#pl-offline-go"))sync(true)});
  window.CQOffline={state:()=>st,label,sync,online:()=>navigator.onLine,on:f=>listeners.push(f)};
})();
