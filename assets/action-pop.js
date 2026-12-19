/* Update 30 (proposal): opponent action pop-ups. Each opponent action floats over the play area as a stack, newest on top.
   Nov 20: no timer; each one stays until dismissed (the stack keeps the newest few); "Dismiss all" clears the stack. Hovering the stack pauses every timer.
   Only the newest pop-up draws its targeting arrow (actor -> target) and pulses its target(s); older ones show the target as text.
   API: CQPop.push({who, cardId, verb, name, dest, sub, actorU, targetU:[uids]}), CQPop.clear(), CQPop.redraw() after the board re-renders.
   Dec 18 (Arena board layout, html.pl-arena-on): the stack sits over the center line, oldest at the top and newest at the bottom, one
   row each (card art, who did what, damage, Dismiss), with Dismiss all (N) on the newest. It shows the whole stack on tablets too.
   Past what fits between the two rows of Heroes, the oldest fold into a "+N earlier" row that opens the full list. While you have
   something to answer on the center line (a target, a Hidden-card window, Keep or Mulligan), it folds into one "N pop-ups" chip. A round or phase change ({kind:"phase"}) is a banner row. */
(function(){
  const MAX=6,AMAX=40;
  const arena=()=>document.documentElement.classList.contains("pl-arena-on");
  const css=`
.ap-wrap{position:fixed;z-index:60;display:grid;gap:8px;width:min(370px,92vw);pointer-events:none}
.ap-top{display:flex;justify-content:flex-end;pointer-events:auto}
.ap-pop{pointer-events:auto;display:grid;grid-template-columns:112px minmax(0,1fr);gap:10px;align-items:start;background:rgba(42,23,17,.96);border:2px solid var(--line,#8A5E40);border-radius:12px;padding:9px 11px;box-shadow:0 12px 34px rgba(0,0,0,.6);animation:apIn .22s ease-out both;transition:opacity .25s}
.ap-pop.new{border-color:var(--accent,#F2C14E)}
.ap-pop.old{grid-template-columns:34px minmax(0,1fr);padding:6px 10px;opacity:.88}
.ap-pop.old .ap-sub,.ap-pop.old .ap-bar{display:none}
.ap-pop img{width:100%;border-radius:5px;display:block;box-shadow:0 2px 8px rgba(0,0,0,.5)}
.ap-thumb{cursor:zoom-in}
.modal.zoom-only{z-index:70} /* the big card view opens above the pop-ups */[data-apz]:focus-visible{outline:2px solid var(--accent,#F2C14E);outline-offset:2px}
.ap-card{width:112px;position:relative;z-index:2;transform-origin:top right;transition:transform .15s ease;cursor:zoom-in}
.ap-pop.new:hover{z-index:3;position:relative}
.ap-card:hover{transform:scale(1.5);filter:drop-shadow(0 12px 26px rgba(0,0,0,.7))}.ap-card .card{width:112px;margin:0;box-shadow:0 2px 8px rgba(0,0,0,.5)}.ap-card .zoom,.ap-card .flip,.ap-card .c-ctrl{display:none!important}
.ap-who{font:600 .68rem/1.2 var(--body);letter-spacing:.1em;text-transform:uppercase;color:#c99566}
.ap-what{font:600 .98rem/1.25 var(--body);color:var(--ink,#F7EEDD)}
.ap-what em{font-style:normal;color:var(--accent,#F2C14E)}
.ap-pop.old .ap-what{font-size:.86rem}
.ap-sub{font-size:.78rem;color:var(--muted,#D3BC9F)}
.ap-row{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px}
.ap-bar{flex:1;height:4px;background:rgba(0,0,0,.35);border-radius:2px;overflow:hidden}
.ap-bar i{display:block;height:100%;background:var(--accent,#F2C14E);transform-origin:left;animation:apDrain 3s linear forwards}
.ap-wrap.paused .ap-bar i{animation-play-state:paused}
.ap-x{font:600 .75rem/1 var(--body);border-radius:7px;padding:5px 8px;border:1px solid var(--line,#8A5E40);background:#4a2a20;color:var(--ink,#F7EEDD);cursor:pointer}
.ap-x:hover{border-color:var(--accent,#F2C14E)}
.ap-all{font:700 .78rem/1 var(--body);border-radius:7px;padding:6px 10px;border:1px solid var(--accent,#F2C14E);background:var(--accent,#F2C14E);color:#2A1606;cursor:pointer}
.ap-svg{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:59}
.ap-tgt{outline:3px solid var(--warn,#FF8A70)!important;outline-offset:3px;animation:apPulse 1s ease-in-out infinite}
@keyframes apIn{from{opacity:0;transform:translateY(-8px)}}
@keyframes apDrain{to{transform:scaleX(0)}}
@keyframes apPulse{50%{outline-color:rgba(255,138,112,.25)}}
.ap-pop.boss{grid-template-columns:150px minmax(0,1fr);border-color:#d4402c;background:rgba(58,22,15,.97)}.ap-pop.boss.new .ap-card,.ap-pop.boss.new .ap-card .card{width:150px}.ap-pop.boss .ap-who{color:#ff9a7a}
@media (prefers-reduced-motion:reduce){.ap-pop,.ap-bar i,.ap-tgt{animation:none}}
.ap-wrap.ar{gap:4px;width:auto;z-index:28}
.ap-ar{pointer-events:auto;display:flex;align-items:center;gap:10px;box-sizing:border-box;height:44px;padding:0 4px 0 6px;border-radius:10px;background:rgba(27,19,12,.97);border:2px solid #6b4a2a;box-shadow:0 8px 22px rgba(0,0,0,.65);color:#f3e6cf;animation:apIn .2s ease-out both}
.ap-ar.new{border-color:#ffc100}.ap-ar.op{border-color:#a8322a}.ap-ar.op.new{border-color:#ffc100;box-shadow:0 0 0 1px #a8322a,0 8px 22px rgba(0,0,0,.65)}
.ap-ar .ap-th{flex:none;width:52px;height:34px;object-fit:cover;border-radius:5px;border:1px solid #c79028;cursor:zoom-in}
.ap-ar .ap-th.none{display:grid;place-items:center;background:#2b1f15;font:700 1rem/1 var(--body);color:#c79028;cursor:default}
.ap-ar .ap-t{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;line-height:1.15}
.ap-ar .ap-who{font-size:.62rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-ar .ap-what{font-size:.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-ar .ap-dmg{flex:none;font:400 1.6rem/1 "Pirata One",var(--display,serif);color:#ff5a4a;text-shadow:0 2px 0 #000}
.ap-ar .ap-x,.ap-ar .ap-all,.ap-more{min-height:36px;flex:none}
.ap-ar .ap-x,.ap-ar .ap-all{position:relative}.ap-ar .ap-x::after,.ap-ar .ap-all::after{content:"";position:absolute;inset:-4px 0}
.ap-ar.phase{justify-content:center;background:linear-gradient(90deg,rgba(27,19,12,.6),rgba(27,19,12,.97) 20%,rgba(27,19,12,.97) 80%,rgba(27,19,12,.6));border-color:#c79028;border-left:0;border-right:0;border-radius:4px}
.ap-ar.phase .ap-ph{display:flex;align-items:baseline;gap:10px}.ap-ar.phase small{font:600 .7rem/1 var(--body);letter-spacing:.2em;text-transform:uppercase;color:#d9c7a6}.ap-ar.phase b{font:400 1.5rem/1 "Pirata One",var(--display,serif);color:#ffc100}
.ap-ar.phase .ap-x{position:absolute;right:4px}
.ap-more{pointer-events:auto;align-self:center;font:700 .82rem/1 var(--body);border-radius:999px;padding:0 16px;min-height:44px;border:2px solid #6b4a2a;background:rgba(15,10,6,.95);color:#f3e6cf;cursor:pointer}
.ap-more:hover{border-color:#ffc100}
.ap-wrap.ar.open{overflow:auto;padding:6px;border-radius:12px;background:rgba(15,10,6,.9);border:2px solid #ffc100}
html.pl-tablet .ap-wrap.ar .ap-ar{display:flex!important}`;
  const st=document.createElement("style");st.textContent=css;document.head.appendChild(st);
  let wrap=null,svg=null,items=[],paused=false,open=false;
  const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  /* Arena: the band between the two rows of Heroes (#play-root .ar-band) */
  function band(){const b=document.querySelector("#play-root .ar-band");if(!b)return null;const r=b.getBoundingClientRect();if(!r.height)return null;
    return{top:r.top+4,bot:r.bottom-18,left:r.left,width:r.width,cx:r.left+r.width/2}} /* 18: clear of the Acting / Lv badges over your Heroes */
  function anchorAr(){const b=band();if(!b){wrap.style.top="40%";wrap.style.left="50%";return}
    if(wrap.classList.contains("chip")){wrap.style.setProperty("width","auto","important");wrap.style.maxHeight="";wrap.style.left=Math.round(b.left+10)+"px";wrap.style.top=Math.round(b.top+4)+"px";return}
    /* as wide as the Hero column, so it stays clear of your action panel and the inventories */
    const hc=document.querySelector("#play-root .ar-mhero"),hw=hc?hc.getBoundingClientRect().width:b.width*.42;
    const w=Math.round(Math.min(560,Math.max(300,hw+8)));wrap.style.setProperty("width",w+"px","important");wrap.style.left=Math.round(b.cx-w/2)+"px";
    if(open){const h=Math.min(innerHeight*.7,Math.max(200,b.bot-b.top));wrap.style.maxHeight=h+"px";wrap.style.top=Math.max(8,Math.round((b.top+b.bot)/2-Math.min(wrap.scrollHeight,h)/2))+"px";return}
    wrap.style.maxHeight="";const h=wrap.offsetHeight;wrap.style.top=Math.round(Math.max(b.top,(b.top+b.bot)/2-h/2))+"px"}
  function anchor(){if(wrap.classList.contains("ar")){anchorAr();return}wrap.style.removeProperty("width");wrap.style.maxHeight="";
    const mid=document.querySelector(".pl-mid"),g=document.querySelector(".pl-game")||document.body,r=(mid||g).getBoundingClientRect();
    /* on the right of the middle (round / prompt) bar, between the two parties, so it covers neither side's Heroes or summons */
    wrap.style.top=Math.max(12,r.top+(mid?6:70))+"px";wrap.style.left=Math.max(8,Math.min(innerWidth-wrap.offsetWidth-8,r.right-wrap.offsetWidth-10))+"px"}
  function ensure(){if(wrap&&document.body.contains(wrap))return;
    wrap=document.createElement("div");wrap.className="ap-wrap";wrap.setAttribute("role","log");wrap.setAttribute("aria-live","polite");wrap.setAttribute("aria-label","Opponent actions");
    wrap.addEventListener("mouseenter",()=>{paused=true;wrap.classList.add("paused");items.forEach(i=>{clearTimeout(i.t);i.left-=Date.now()-i.at})});
    wrap.addEventListener("mouseleave",()=>{paused=false;wrap.classList.remove("paused");items.forEach(i=>arm(i,Math.max(i.left,400)))});
    /* Nov 17: clicking the card (or an older pop-up's thumbnail) opens the same big view as the hand's magnifier */
    const zoomIt=z=>{const c=typeof BYID!=="undefined"&&BYID.get(z.dataset.apz);if(c&&typeof zoomOnly==="function")zoomOnly(c)};
    wrap.addEventListener("keydown",e=>{const z=e.target.closest&&e.target.closest("[data-apz]");if(z&&(e.key==="Enter"||e.key===" ")){e.preventDefault();zoomIt(z)}});
    wrap.addEventListener("click",e=>{const z=e.target.closest("[data-apz]");if(z){zoomIt(z);return}const x=e.target.closest("[data-ap]");if(!x)return;if(x.dataset.ap==="all")clear();else if(x.dataset.ap==="more"){open=!open;draw()}else drop(+x.dataset.ap)});
    document.body.appendChild(wrap);
    svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("class","ap-svg");svg.setAttribute("aria-hidden","true");
    svg.innerHTML='<defs><marker id="apHead" markerWidth="10" markerHeight="10" refX="6" refY="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#F2C14E"/></marker></defs>';
    document.body.appendChild(svg);addEventListener("resize",()=>{anchor();arrows()});addEventListener("scroll",arrows,true)}
  function arm(){} /* Nov 20: pop-ups no longer time out */
  let seq=0;
  /* Nov 30: players can turn pop-ups off on their Account page (saved in this browser) */
  const popsOff=()=>{try{return localStorage.getItem("cq.play.pops")==="off"}catch(e){return false}};
  function push(a){if(popsOff())return;ensure();const i={id:++seq,a};items.unshift(i);while(items.length>(arena()?AMAX:MAX)){const o=items.pop();clearTimeout(o.t)}draw()}
  function drop(id){const i=items.find(x=>x.id===id);if(!i)return;clearTimeout(i.t);items=items.filter(x=>x!==i);draw()}
  function clear(){items.forEach(i=>clearTimeout(i.t));items=[];open=false;draw()}
  /* Arena: one row per pop-up, oldest first */
  const dmgOf=a=>{const m=/(\d+) damage/.exec(String(a.sub||""))||/(\d+) damage/.exec(String(a.name||""));return m?m[1]:""};
  function rowAr(i,newest,n){const a=i.a;
    if(a.kind==="phase")return`<div class="ap-ar phase${newest?" new":""}" role="status"><span class="ap-ph"><small>${esc(a.who||"")}</small><b>${esc(a.name||"")}</b></span><button type="button" class="ap-x" data-ap="${i.id}">Dismiss</button>${newest&&n>1?`<button type="button" class="ap-all" data-ap="all" style="position:absolute;right:86px">Dismiss all (${n})</button>`:""}</div>`;
    const c=a.cardId&&typeof BYID!=="undefined"?BYID.get(a.cardId):null;const dest=a.dest?` → ${esc(a.dest)}`:"";const d=dmgOf(a);
    const th=c?`<img class="ap-th" src="${esc(artSrc(c))}" alt="" data-apz="${esc(c.id)}" role="button" tabindex="0" title="Click to view ${esc(c.name)}" aria-label="View ${esc(c.name)}">`:`<span class="ap-th none" aria-hidden="true">✦</span>`;
    const what=`${a.verb?esc(a.verb)+" ":""}<em>${esc(a.name!=null&&a.name!==""?a.name:(c?c.name:""))}</em>${dest}`;
    const op=!/^You\b/.test(a.who||"");
    return`<div class="ap-ar${newest?" new":""}${op?" op":""}${a.boss?" boss":""}" title="${esc([a.who,(a.verb?a.verb+" ":"")+(a.name||"")+(a.dest?" → "+a.dest:""),a.sub].filter(Boolean).join(" · "))}">${th}<div class="ap-t"><span class="ap-who">${esc(a.who||"Opponent")}</span><span class="ap-what">${what}</span></div>${d?`<b class="ap-dmg" aria-label="${d} damage">-${d}</b>`:""}<button type="button" class="ap-x" data-ap="${i.id}">Dismiss</button>${newest&&n>1?`<button type="button" class="ap-all" data-ap="all">Dismiss all (${n})</button>`:""}</div>`}
  function drawAr(){const list=items.slice().reverse(),n=list.length;wrap.classList.toggle("open",open&&n>0);
    if(!n){open=false;wrap._h="";wrap.innerHTML="";wrap.hidden=true;return}
    /* something to answer on the center line: the stack folds into one chip at the left of the board, off the targets */
    const need=!!document.querySelector("#play-root .ar-pill.need");wrap.classList.toggle("chip",need&&!open);
    if(need&&!open){const h=`<button type="button" class="ap-more" data-ap="more" aria-expanded="false">${n} pop-up${n>1?"s":""}</button>`;if(h!==wrap._h){wrap._h=h;wrap.innerHTML=h}wrap.hidden=false;anchor();arrows();return}
    let cap=99;const b=band();if(b&&!open)cap=Math.max(1,Math.floor((b.bot-b.top+4)/48));
    let shown=list,hid=0;if(n>cap){hid=n-(cap-1);shown=list.slice(hid)}
    const html=(open?`<button type="button" class="ap-more" data-ap="more" aria-expanded="true">Show fewer</button>`:hid?`<button type="button" class="ap-more" data-ap="more" aria-expanded="false">+${hid} earlier</button>`:"")+shown.map((i,k)=>rowAr(i,k===shown.length-1,n)).join("");
    if(html!==wrap._h){wrap._h=html;wrap.innerHTML=html} /* the board redraws often: rows that didn't change keep their element (no flicker) */
    wrap.hidden=false;anchor();arrows()}
  function draw(){if(!wrap)return;const ar=arena();wrap.classList.toggle("ar",ar);if(ar){drawAr();return}open=false;wrap._h="";
    if(items.length>MAX)items.splice(MAX).forEach(o=>clearTimeout(o.t));
    wrap.innerHTML=(items.length>1?`<div class="ap-top"><button type="button" class="ap-all" data-ap="all">Dismiss all (${items.length})</button></div>`:"")+
      items.map((i,k)=>{const a=i.a,dest=a.dest?` → ${esc(a.dest)}`:"",c=a.cardId&&typeof BYID!=="undefined"?BYID.get(a.cardId):null;
        const zb=c?` data-apz="${esc(c.id)}" role="button" tabindex="0" title="Click to view ${esc(c.name)}" aria-label="View ${esc(c.name)}"`:"";const thumb=!c?"<span></span>":k?`<img src="${esc(artSrc(c))}" alt=""${zb} class="ap-thumb">`:`<div class="ap-card"${zb}>${cardHTML(c,{nozoom:true})}</div>`;return`<div class="ap-pop ${k?"old":"new"}${a.boss?" boss":""}">${thumb}
        <div style="min-width:0"><div class="ap-who">${esc(a.who||"Opponent")}</div><div class="ap-what">${a.verb?esc(a.verb)+" ":""}<em>${esc(a.name!=null&&a.name!==""?a.name:(c?c.name:""))}</em>${dest}</div>
        ${a.sub?`<div class="ap-sub">${esc(a.sub)}</div>`:""}<div class="ap-row"><span></span><button type="button" class="ap-x" data-ap="${i.id}">Dismiss</button></div></div></div>`}).join("");
    wrap.hidden=!items.length;try{if(typeof fitArt==="function")fitArt(wrap)}catch(e){}anchor();arrows()}
  function q(u){return u?document.querySelector(`[data-pa="obj"][data-u="${u}"]`):null}
  function center(el){const r=el.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,r}}
  function arrows(){if(!svg)return;svg.querySelectorAll("path.ap-a").forEach(p=>p.remove());document.querySelectorAll(".ap-tgt").forEach(e=>e.classList.remove("ap-tgt"));
    const top=items[0];const ae=top&&q(top.a.actorU);if(!ae)return;
    const s=center(ae);(top.a.targetU||[]).map(q).filter(t=>t&&t!==ae).forEach(t=>{t.classList.add("ap-tgt");const e=center(t);
      /* same row (a target in the actor's own party): arc over the top of the cards instead of cutting across them */
      const row=Math.abs(e.y-s.y)<40,up=e.y<s.y,y1=row?s.r.top+4:up?s.r.top+6:s.r.bottom-6,y2=row?e.r.top-10:up?e.r.bottom+12:e.r.top-12,mx=(s.x+e.x)/2+(!row&&Math.abs(s.x-e.x)<40?120:0),my=row?Math.max(8,Math.min(s.r.top,e.r.top)-70):(y1+y2)/2;
      const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("class","ap-a");p.setAttribute("d",`M${s.x} ${y1} Q${mx} ${my} ${e.x} ${y2}`);
      p.setAttribute("fill","none");p.setAttribute("stroke","#F2C14E");p.setAttribute("stroke-width","4");p.setAttribute("stroke-linecap","round");p.setAttribute("stroke-dasharray","10 7");p.setAttribute("marker-end","url(#apHead)");svg.appendChild(p)})}
  window.CQPop={push,clear,drop,redraw(){if(!wrap)return;const ar=arena();if(ar!==wrap.classList.contains("ar")||ar){draw();return}if(items.length){anchor();arrows()}},count:()=>items.length,list:()=>items.map(i=>i.a)};
})();
