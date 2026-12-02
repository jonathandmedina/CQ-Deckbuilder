/* Dec 2: effects layer for the Play board. The engine lists what just happened (s.ev: an attack, damage, a heal, a card played...);
   this plays it back over the board: the attacker lunges, the target shakes and the number floats off it, a card rises from the Hero
   that played it, levels and deaths get their mark, and a banner calls each new round.
   It never changes the game: it only reads the events and draws in its own layer on top of the board, plus short animations on the
   unit tiles (which the next board redraw simply drops). Everything it writes is plain text, a number, or a card picture looked up
   by id, so a game state sent by another browser can't inject markup through it.
   API: CQFx.feed(state, gameKey) after every board draw; CQFx.busy() while effects are still playing (the AI waits for it);
        CQFx.mode() / CQFx.cycle() / CQFx.label() for the Animations setting: Normal, Fast, Off (saved in this browser).
   Reduced motion (the system setting): numbers and banners fade in place, nothing on the board moves. */
"use strict";
(function(){
  const KEY="cq.fx",MODES=["normal","fast","off"],NAME={normal:"Normal",fast:"Fast",off:"Off"};
  let mode="normal";try{const m=localStorage.getItem(KEY);if(MODES.includes(m))mode=m}catch(e){}
  const calm=()=>{try{return !!matchMedia("(prefers-reduced-motion: reduce)").matches}catch(e){return false}};
  const css=`
#cq-fx{position:fixed;inset:0;pointer-events:none;z-index:45;overflow:hidden}
#cq-fx>*{position:absolute;left:0;top:0;will-change:transform,opacity}
#cq-fx .n{font:400 38px/1 "Pirata One",var(--display,Georgia),serif;white-space:nowrap;color:#fff;text-shadow:0 2px 0 #000,0 0 3px #000,0 0 10px rgba(0,0,0,.9);transform:translate(-50%,-50%)}
#cq-fx .n.dmg{color:#ff5b46}#cq-fx .n.big{font-size:56px}
#cq-fx .n.lose{color:#cfa2ff}
#cq-fx .n.heal{color:#74e58f}
#cq-fx .n.zero{color:#d5d9de;font-size:28px}
#cq-fx .n.st{color:#ffd166;font-size:22px;letter-spacing:.03em}
#cq-fx .n.lvl{color:#ffd24a;font-size:30px;letter-spacing:.08em}
#cq-fx .n.draw{color:#a9d6ff;font-size:24px}
#cq-fx .n.die{color:#e9e4dc;font-size:54px;text-shadow:0 0 14px #000,0 0 4px #000}
#cq-fx .fl{border-radius:12px;opacity:0}
#cq-fx .ring{border-radius:14px;border:3px solid #ffd24a;box-shadow:0 0 18px rgba(255,210,74,.9),inset 0 0 14px rgba(255,210,74,.5);opacity:0}
#cq-fx .ghost{width:96px;border-radius:7px;box-shadow:0 10px 26px rgba(0,0,0,.65);opacity:0;transform:translate(-50%,-50%)}
#cq-fx .ghost img{display:block;width:100%;border-radius:7px}
#cq-fx .ghost.back{height:134px;background:linear-gradient(135deg,#4a2f1f,#1d120c);border:2px solid #8a5e40}
#cq-fx .ban{left:50%;top:38%;transform:translate(-50%,-50%);padding:12px 64px;font:400 clamp(30px,6vw,64px)/1.1 "Pirata One",var(--display,Georgia),serif;letter-spacing:.12em;white-space:nowrap;color:#ffe9b0;
  text-shadow:0 3px 0 #000,0 0 22px rgba(242,193,78,.7);background:linear-gradient(90deg,transparent,rgba(20,10,6,.86) 20%,rgba(20,10,6,.86) 80%,transparent);opacity:0}`;
  let layer=null;
  function L(){if(layer&&layer.isConnected)return layer;layer=document.getElementById("cq-fx");
    if(!layer){const st=document.createElement("style");st.id="cq-fx-css";st.textContent=css;document.head.appendChild(st);
      layer=document.createElement("div");layer.id="cq-fx";layer.setAttribute("aria-hidden","true");document.body.appendChild(layer)}return layer}

  /* ---------- where things are on the board ---------- */
  const esc=u=>{try{return CSS.escape(u)}catch(e){return String(u).replace(/[^\w~.-]/g,"")}};
  let spots={}; /* last known middle of each unit, so a number can still float off a summon that the hit just removed */
  function unit(u){if(typeof u!=="string"||!u||u.length>40)return null;let best=null;
    try{document.querySelectorAll('#play-root [data-pa="obj"][data-u="'+esc(u)+'"]').forEach(x=>{if(best)return;const r=x.getBoundingClientRect();if(r.width>0&&r.height>0)best=x})}catch(e){}return best}
  const box=x=>{const r=x.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}};
  function at(u){const x=unit(u);if(x)return spots[u]=Object.assign(box(x),{age:0});return typeof u==="string"&&spots[u]||null}
  function remember(){const live={};try{document.querySelectorAll("#play-root .ph[data-u],#play-root .ps[data-u]").forEach(x=>{const r=x.getBoundingClientRect();if(r.width>0&&x.dataset&&x.dataset.u)live[x.dataset.u]=Object.assign(box(x),{age:0})})}catch(e){}
    for(const u in spots)if(!live[u]&&spots[u].age<3)live[u]=Object.assign(spots[u],{age:spots[u].age+1});spots=live}
  function handAt(pid){if(pid!==0&&pid!==1)return null;let x=null;try{x=document.querySelector('#play-root [data-fx="hand"][data-p="'+pid+'"]')}catch(e){}if(!x)return null;const b=box(x);return b.w>0?b:null}

  /* ---------- drawing ---------- */
  let speed=1;
  function go(el,frames,ms,opt){try{return el.animate(frames,Object.assign({duration:Math.max(60,ms),easing:"ease-out",fill:"both"},opt||{}))}catch(e){return null}}
  /* a short move on a real board tile, added on top of whatever transform the tile already has */
  function nudge(el,frames,ms){if(!el||calm())return;try{el.animate(frames,{duration:Math.max(60,ms),easing:"cubic-bezier(.3,.1,.3,1)",composite:"add"})}catch(e){try{el.animate(frames,{duration:Math.max(60,ms)})}catch(e2){}}}
  function put(cls,p,ms){const el=document.createElement("div");el.className=cls;el.style.left=p.x+"px";el.style.top=p.y+"px";L().appendChild(el);setTimeout(()=>{try{el.remove()}catch(e){}},ms+80);return el}
  const stack={}; /* numbers that land on the same unit close together fan out instead of piling up */
  function num(u,text,cls,p){p=p||at(u);if(!p)return;const now=performance.now(),k=String(u),s=stack[k]&&now-stack[k].t<700?stack[k]:(stack[k]={i:0,t:now});const i=s.i++;s.t=now;
    const ms=(mode==="fast"?800:1150),el=put("n "+cls,{x:p.x+[0,30,-30,16,-16][i%5],y:p.y-Math.min(i,4)*8},ms);el.textContent=text;
    if(calm())go(el,[{opacity:0},{opacity:1,offset:.15},{opacity:1,offset:.75},{opacity:0}],ms);
    else go(el,[{transform:"translate(-50%,-50%) scale(.3)",opacity:0},{transform:"translate(-50%,-85%) scale(1.3)",opacity:1,offset:.16},{transform:"translate(-50%,-120%) scale(1)",opacity:1,offset:.32},{transform:"translate(-50%,-175%) scale(1)",opacity:1,offset:.75},{transform:"translate(-50%,-215%) scale(.9)",opacity:0}],ms)}
  function flash(u,color,ms){const p=at(u);if(!p)return;const el=put("fl",{x:p.x-p.w/2,y:p.y-p.h/2},ms);el.style.width=p.w+"px";el.style.height=p.h+"px";el.style.background=color;go(el,[{opacity:0},{opacity:.85,offset:.2},{opacity:0}],ms)}
  function ring(u,ms){const p=at(u);if(!p)return;const el=put("ring",{x:p.x-p.w/2,y:p.y-p.h/2},ms);el.style.width=p.w+"px";el.style.height=p.h+"px";
    go(el,calm()?[{opacity:0},{opacity:1,offset:.3},{opacity:0}]:[{opacity:0,transform:"scale(.94)"},{opacity:1,transform:"scale(1)",offset:.3},{opacity:0,transform:"scale(1.14)"}],ms)}
  function ghost(p,id,ms){if(!p)return;let c=null;try{c=typeof id==="string"&&typeof BYID!=="undefined"?BYID.get(id):null}catch(e){}
    const el=put("ghost"+(c?"":" back"),{x:p.x,y:p.y-(p.h||0)*.15},ms);
    if(c){let src="";try{src=typeof artSrc==="function"?String(artSrc(c)||""):""}catch(e){}if(!src){el.className="ghost back"}else{const im=document.createElement("img");im.alt="";im.src=src;el.appendChild(im)}}
    go(el,calm()?[{opacity:0},{opacity:1,offset:.2},{opacity:1,offset:.7},{opacity:0}]:[{transform:"translate(-50%,-30%) scale(.5)",opacity:0},{transform:"translate(-50%,-70%) scale(1)",opacity:1,offset:.25},{transform:"translate(-50%,-80%) scale(1)",opacity:1,offset:.7},{transform:"translate(-50%,-120%) scale(.9)",opacity:0}],ms)}
  function banner(text,ms){const el=put("ban",{x:0,y:0},ms);el.style.left="50%";el.style.top="38%";el.textContent=text;
    go(el,calm()?[{opacity:0},{opacity:1,offset:.2},{opacity:1,offset:.75},{opacity:0}]:[{opacity:0,transform:"translate(-50%,-50%) scaleX(.6)"},{opacity:1,transform:"translate(-50%,-50%) scaleX(1)",offset:.2},{opacity:1,transform:"translate(-50%,-50%) scaleX(1)",offset:.75},{opacity:0,transform:"translate(-50%,-50%) scaleX(1.1)"}],ms)}
  function lunge(a,t,ms){const A=unit(a),p=at(a),q=at(t);if(!A||!p||!q||a===t)return;let dx=q.x-p.x,dy=q.y-p.y;const len=Math.hypot(dx,dy)||1,d=Math.min(len*.42,150);dx=dx/len*d;dy=dy/len*d;
    nudge(A,[{transform:"translate(0,0) scale(1)"},{transform:`translate(${(-dx*.14).toFixed(1)}px,${(-dy*.14).toFixed(1)}px) scale(1.03)`,offset:.22},{transform:`translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(1.08)`,offset:.55},{transform:"translate(0,0) scale(1)"}],ms)}
  const shake=(el,px,ms)=>nudge(el,[{transform:"translate(0,0)"},{transform:`translate(${-px}px,${px*.3}px)`,offset:.2},{transform:`translate(${px}px,${-px*.3}px)`,offset:.4},{transform:`translate(${-px*.6}px,0)`,offset:.6},{transform:`translate(${px*.4}px,0)`,offset:.8},{transform:"translate(0,0)"}],ms);
  const amount=v=>typeof v==="number"&&v===v?Math.max(0,Math.min(999,Math.round(v))):null;
  const uids=x=>Array.isArray(x)?x.filter(u=>typeof u==="string").slice(0,12):[];

  /* each kind of event: draw it, and say how long to wait before the next one (in ms at normal speed) */
  const PLAY={
    round(e){const v=amount(e.v);if(v==null)return 0;banner("Round "+v,1500*Math.max(.6,speed));return 520},
    atk(e){const ms=430*speed;lunge(e.a,e.t,ms);uids(e.b).forEach(u=>lunge(u,e.t,ms));return 235},
    dmg(e){const v=amount(e.v);if(v==null||!at(e.t))return 0;
      if(!v){num(e.t,"0","zero");return 120}
      num(e.t,"-"+v,"dmg"+(v>=6?" big":""));flash(e.t,"radial-gradient(circle,rgba(255,70,40,.75),rgba(255,40,20,.25) 70%,transparent)",380);shake(unit(e.t),v>=6?9:5,300*speed);
      if(v>=6){let b=null;try{b=document.querySelector("#play-root .pl-game")}catch(x){}shake(b,4,260*speed)}return 170},
    lose(e){const v=amount(e.v);if(!v||!at(e.t))return 0;num(e.t,"-"+v,"lose");flash(e.t,"radial-gradient(circle,rgba(170,110,255,.6),transparent 75%)",380);return 130},
    heal(e){const v=amount(e.v);if(!v||!at(e.t))return 0;num(e.t,"+"+v,"heal");flash(e.t,"radial-gradient(circle,rgba(90,230,130,.6),transparent 75%)",460);return 170},
    play(e){const p=at(e.a)||handAt(e.pid);if(!p)return 0;if(typeof e.a==="string"&&at(e.a))ring(e.a,520);ghost(p,e.id,mode==="fast"?700:950);
      const ts=uids(e.t);if(ts.length)setTimeout(()=>ts.forEach(u=>flash(u,"radial-gradient(circle,rgba(255,214,90,.55),transparent 75%)",420)),160*speed);return 300},
    draw(e){const v=amount(e.v),p=handAt(e.pid);if(!v||!p)return 0;num("hand"+e.pid,"+"+v,"draw",p);return 90},
    lvl(e){const v=amount(e.v);if(!v||!at(e.t))return 0;num(e.t,"Level "+v,"lvl");ring(e.t,700);return 260},
    die(e){if(!at(e.t))return 0;num(e.t,"☠","die");flash(e.t,"radial-gradient(circle,rgba(0,0,0,.8),rgba(0,0,0,.35) 70%,transparent)",700);return 320},
    sum(e){const x=unit(e.t);if(!x)return 0;ring(e.t,520);nudge(x,[{transform:"scale(.55)"},{transform:"scale(1.1)",offset:.6},{transform:"scale(1)"}],380*speed);return 140},
    st(e){if(!at(e.t))return 0;let nm="";try{nm=window.CQE&&CQE.STATUS_NAME&&typeof e.s==="string"&&Object.prototype.hasOwnProperty.call(CQE.STATUS_NAME,e.s)?String(CQE.STATUS_NAME[e.s]):""}catch(x){}if(!nm)return 0;num(e.t,nm,"st");return 100}
  };

  /* ---------- the queue ---------- */
  const Q=[];let timer=null,running=false,last=0,key=null,seen=0,round=0;
  function step(){timer=null;last=performance.now();
    /* a pile-up (catching up after a slow moment) plays faster, and a long one drops its oldest effects */
    if(Q.length>24)Q.splice(0,Q.length-24);speed=(mode==="fast"?.5:1)*(Q.length>12?.3:Q.length>6?.6:1);
    let wait=0;while(Q.length&&!wait){const e=Q.shift();try{wait=(PLAY[e.k](e)||0)*speed}catch(x){wait=0}}
    if(!Q.length&&!wait){running=false;return}
    timer=setTimeout(step,Math.max(16,wait))}
  function stop(){Q.length=0;clearTimeout(timer);timer=null;running=false}
  function feed(s,gameKey){if(!s||typeof s!=="object")return;const N=typeof s.evN==="number"?s.evN:0,evs=Array.isArray(s.ev)?s.ev:[],rd=typeof s.round==="number"?s.round:0;
    /* a different game, or the counter went back (an undo, a replay stepping backwards): nothing to replay, start from here */
    if(key!==gameKey||N<seen){key=gameKey;seen=N;round=rd;stop();remember();return}
    const fresh=evs.filter(e=>e&&typeof e==="object"&&typeof e.n==="number"&&e.n>seen&&typeof e.k==="string"&&e.k!=="round"&&Object.prototype.hasOwnProperty.call(PLAY,e.k));
    const newRound=rd>round&&!s.over;seen=N;round=rd;
    if(mode==="off"||document.hidden){stop();remember();return}
    if(newRound)Q.push({k:"round",v:rd});
    fresh.forEach(e=>{const p=Q[Q.length-1];
      if(e.k==="draw"&&p&&p.k==="draw"&&p.pid===e.pid&&typeof e.v==="number"&&typeof p.v==="number")p.v+=e.v; /* cards drawn one after another show as one count */
      else Q.push(e.k==="draw"?{k:"draw",pid:e.pid,v:e.v}:e)});
    if(Q.length&&!running){running=true;step()}
    remember()}
  /* busy while effects are queued; a stalled timer (a tab that went to sleep) never holds the game up for more than a few seconds */
  function busy(){if(!running)return false;if(performance.now()-last>4000){stop();return false}return true}
  function cycle(){mode=MODES[(MODES.indexOf(mode)+1)%MODES.length];try{localStorage.setItem(KEY,mode)}catch(e){}if(mode==="off")stop();return mode}
  window.CQFx={feed,busy,cycle,mode:()=>mode,label:()=>NAME[mode]};
})();
