/* Dec 2: effects layer for the Play board. The engine lists what just happened (s.ev: an attack, damage, a heal, a card played...);
   this plays it back over the board: the attacker lunges, the target shakes and the number floats off it, a card rises from the Hero
   that played it, levels and deaths get their mark, and a banner calls each new round.
   It never changes the game: it only reads the events and draws in its own layer on top of the board, plus short animations on the
   unit tiles (which the next board redraw simply drops). Everything it writes is plain text, a number, or a card picture looked up
   by id, so a game state sent by another browser can't inject markup through it.
   API: CQFx.feed(state, gameKey) after every board draw; CQFx.busy() while effects are still playing (the AI waits for it);
        CQFx.mode() / CQFx.cycle() / CQFx.label() for the Animations setting: Normal, Fast, Off (saved in this browser).
   Reduced motion (the system setting): numbers and banners fade in place, nothing on the board moves.
   Dec 2 (later): the engine's events cover fights and card plays. Everything else that changes on the board (Gold and Aura,
   Strength and Defense, equipment and items changing hands, cards moving between piles, statuses coming off, phases, passes...)
   is found by comparing the public picture of the board before and after each draw (CQE.vis / CQE.visDiff), and gets a mark too.
   The comparison only looks at what both players can see, so a guest's or spectator's hidden-card view gives the same marks.
   Dec 2 (later still): the board now keeps its tiles from one draw to the next (assets/play-morph.js), so the layer also says
   WHEN a change should show. While a hit, a loss, a heal or a death is still waiting in the queue, CQFx.held(uid) tells the
   board how much of it has not landed yet, and the board draws the unit as it was (HP not yet lowered, a dying Hero not yet
   flipped, a destroyed summon still standing). CQFx.shown(uid, hp, max) gives the HP a tile should show for the state's HP. When the event plays, CQFx.onTick() asks the board to draw again, so the number
   on the tile changes as the hit lands. The game state stays the truth: what is held is worked out from the queue alone, so
   when the queue is empty, cut short or switched off, nothing is held and the board shows exactly the state.
   CQFx.take(state, gameKey) before the board draws and CQFx.go() after it (CQFx.feed does both, for a board that redraws whole).
   CQFx.out(el) fades a tile that left the board and removes it; CQFx.into(el) brings a new hand card in. */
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
#cq-fx .n.gold{color:#ffd24a;font-size:26px}
#cq-fx .n.aura{color:#8fd0ff;font-size:24px}
#cq-fx .n.stat{font-size:24px;color:#9be7a8}#cq-fx .n.stat.dn{color:#ff9d8a}
#cq-fx .n.tag{color:#ece6da;font-size:22px;letter-spacing:.04em}
#cq-fx .n.eqp,#cq-fx .n.item,#cq-fx .n.obj{color:#f3dcae;font-size:20px}
#cq-fx .n.ench{color:#d7b3ff;font-size:20px}
#cq-fx .n.pile{color:#a9d6ff;font-size:22px}
#cq-fx .n.turn{color:#ffe9b0;font-size:22px;letter-spacing:.04em}
#cq-fx .coin{width:24px;height:24px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff6c4,#f2c14e 45%,#a8741a);box-shadow:0 0 12px rgba(255,210,74,.95),0 2px 4px rgba(0,0,0,.6);opacity:0;transform:translate(-50%,-50%)}
#cq-fx .ban.sm{font-size:clamp(20px,3.4vw,36px);padding:7px 48px;letter-spacing:.18em}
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
    /* a tile that has left the game but is still on screen for its last hit (data-gone) counts too; one still in play comes first */
    try{const q='[data-u="'+esc(u)+'"]';document.querySelectorAll('#play-root [data-pa="obj"]'+q+',#play-root [data-gone]'+q).forEach(x=>{if(best)return;const r=x.getBoundingClientRect();if(r.width>0&&r.height>0)best=x})}catch(e){}return best}
  const box=x=>{const r=x.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}};
  function at(u){const x=unit(u);if(x)return spots[u]=Object.assign(box(x),{age:0});return typeof u==="string"&&spots[u]||null}
  function remember(){const live={};try{document.querySelectorAll("#play-root .ph[data-u],#play-root .ps[data-u],#play-root .pp[data-u]").forEach(x=>{const r=x.getBoundingClientRect();if(r.width>0&&x.dataset&&x.dataset.u)live[x.dataset.u]=Object.assign(box(x),{age:0})})}catch(e){}
    for(const u in spots)if(!live[u]&&spots[u].age<3)live[u]=Object.assign(spots[u],{age:spots[u].age+1});spots=live}
  /* a player's counters (the board marks them data-fx="gold" data-p="0"...). k is always one of our own names, never event text */
  function spot(k,pid){if(pid!==0&&pid!==1)return null;let x=null;try{x=document.querySelector('#play-root [data-fx="'+k+'"][data-p="'+pid+'"]')}catch(e){}if(!x)return null;const b=box(x);return b.w>0?b:null}
  const handAt=pid=>spot("hand",pid);
  const where=(k,pid)=>spot(k,pid)||spot("who",pid); /* a counter that isn't on the board (no Exile pile yet): the player's name */

  /* ---------- drawing ---------- */
  let speed=1;
  function go(el,frames,ms,opt){try{return el.animate(frames,Object.assign({duration:Math.max(60,ms),easing:"ease-out",fill:"both"},opt||{}))}catch(e){return null}}
  /* a short move on a real board tile, added on top of whatever transform the tile already has */
  function nudge(el,frames,ms){if(!el||calm())return;try{el.animate(frames,{duration:Math.max(60,ms),easing:"cubic-bezier(.3,.1,.3,1)",composite:"add"})}catch(e){try{el.animate(frames,{duration:Math.max(60,ms)})}catch(e2){}}}
  function put(cls,p,ms){const el=document.createElement("div");el.className=cls;el.style.left=p.x+"px";el.style.top=p.y+"px";L().appendChild(el);setTimeout(()=>{try{el.remove()}catch(e){}},ms+80);return el}
  const stack={}; /* numbers that land on the same unit close together fan out instead of piling up */
  function num(u,text,cls,p){p=p||at(u);if(!p)return;const now=performance.now(),k=String(u),s=stack[k]&&now-stack[k].t<700?stack[k]:(stack[k]={i:0,t:now});const i=s.i++;s.t=now;
    const down=p.y<96,ms=(mode==="fast"?800:1150),words=!/^(dmg|lose|heal|zero|die)/.test(cls), /* hit numbers fan out sideways; labels ("+2 STR", "Exhausted") stack in a column so each can be read */
      el=put("n "+cls,{x:p.x+(words?0:[0,30,-30,16,-16][i%5]),y:p.y+(down?1:-1)*Math.min(i,4)*(words?24:8)},ms);el.textContent=text;
    const y=o=>down?-100-o:o; /* next to the top edge (the opponent's counters) the text drifts down instead of off the screen */
    if(calm())go(el,[{opacity:0},{opacity:1,offset:.15},{opacity:1,offset:.75},{opacity:0}],ms);
    else go(el,[{transform:`translate(-50%,${y(-50)}%) scale(.3)`,opacity:0},{transform:`translate(-50%,${y(-85)}%) scale(1.3)`,opacity:1,offset:.16},{transform:`translate(-50%,${y(-120)}%) scale(1)`,opacity:1,offset:.32},{transform:`translate(-50%,${y(-175)}%) scale(1)`,opacity:1,offset:.75},{transform:`translate(-50%,${y(-215)}%) scale(.9)`,opacity:0}],ms)}
  function flash(u,color,ms){const p=at(u);if(!p)return;const el=put("fl",{x:p.x-p.w/2,y:p.y-p.h/2},ms);el.style.width=p.w+"px";el.style.height=p.h+"px";el.style.background=color;go(el,[{opacity:0},{opacity:.85,offset:.2},{opacity:0}],ms)}
  function ring(u,ms){const p=at(u);if(!p)return;const el=put("ring",{x:p.x-p.w/2,y:p.y-p.h/2},ms);el.style.width=p.w+"px";el.style.height=p.h+"px";
    go(el,calm()?[{opacity:0},{opacity:1,offset:.3},{opacity:0}]:[{opacity:0,transform:"scale(.94)"},{opacity:1,transform:"scale(1)",offset:.3},{opacity:0,transform:"scale(1.14)"}],ms)}
  /* a card picture looked up by id (a card back when the id is unknown or hidden) */
  function card(p,id,ms){let c=null;try{c=typeof id==="string"&&typeof BYID!=="undefined"?BYID.get(id):null}catch(e){}
    const el=put("ghost"+(c?"":" back"),{x:p.x,y:Math.max(110,p.y-(p.h||0)*.15)},ms);
    if(c){let src="";try{src=typeof artSrc==="function"?String(artSrc(c)||""):""}catch(e){}if(!src){el.className="ghost back"}else{const im=document.createElement("img");im.alt="";im.src=src;el.appendChild(im)}}
    return el}
  /* something crossing the board from a to b: a coin, or a card changing hands */
  function travel(el,a,b,ms,sc){const dx=(b.x-a.x).toFixed(1),dy=(b.y-a.y).toFixed(1),s=sc||1;
    if(calm()){el.style.left=b.x+"px";el.style.top=b.y+"px";go(el,[{opacity:0},{opacity:1,offset:.2},{opacity:1,offset:.7},{opacity:0}],ms);return}
    go(el,[{transform:`translate(-50%,-50%) translate(0px,0px) scale(${s*.6})`,opacity:0},{transform:`translate(-50%,-50%) translate(0px,0px) scale(${s})`,opacity:1,offset:.15},{transform:`translate(-50%,-50%) translate(${dx}px,${dy}px) scale(${s})`,opacity:1,offset:.8},{transform:`translate(-50%,-50%) translate(${dx}px,${dy}px) scale(${s*.7})`,opacity:0}],ms,{easing:"ease-in-out"})}
  function flyCard(a,b,id,ms){travel(card({x:a.x,y:a.y,h:0},id,ms),{x:a.x,y:Math.max(110,a.y)},b,ms,.7)}
  function ghost(p,id,ms){if(!p)return;const el=card(p,id,ms);
    go(el,calm()?[{opacity:0},{opacity:1,offset:.2},{opacity:1,offset:.7},{opacity:0}]:[{transform:"translate(-50%,-30%) scale(.5)",opacity:0},{transform:"translate(-50%,-70%) scale(1)",opacity:1,offset:.25},{transform:"translate(-50%,-80%) scale(1)",opacity:1,offset:.7},{transform:"translate(-50%,-120%) scale(.9)",opacity:0}],ms)}
  function banner(text,ms,small){const el=put(small?"ban sm":"ban",{x:0,y:0},ms);el.style.left="50%";el.style.top=small?"31%":"38%";el.textContent=text;
    go(el,calm()?[{opacity:0},{opacity:1,offset:.2},{opacity:1,offset:.75},{opacity:0}]:[{opacity:0,transform:"translate(-50%,-50%) scaleX(.6)"},{opacity:1,transform:"translate(-50%,-50%) scaleX(1)",offset:.2},{opacity:1,transform:"translate(-50%,-50%) scaleX(1)",offset:.75},{opacity:0,transform:"translate(-50%,-50%) scaleX(1.1)"}],ms)}
  function lunge(a,t,ms){const A=unit(a),p=at(a),q=at(t);if(!A||!p||!q||a===t)return;let dx=q.x-p.x,dy=q.y-p.y;const len=Math.hypot(dx,dy)||1,d=Math.min(len*.42,150);dx=dx/len*d;dy=dy/len*d;
    nudge(A,[{transform:"translate(0,0) scale(1)"},{transform:`translate(${(-dx*.14).toFixed(1)}px,${(-dy*.14).toFixed(1)}px) scale(1.03)`,offset:.22},{transform:`translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(1.08)`,offset:.55},{transform:"translate(0,0) scale(1)"}],ms)}
  const shake=(el,px,ms)=>nudge(el,[{transform:"translate(0,0)"},{transform:`translate(${-px}px,${px*.3}px)`,offset:.2},{transform:`translate(${px}px,${-px*.3}px)`,offset:.4},{transform:`translate(${-px*.6}px,0)`,offset:.6},{transform:`translate(${px*.4}px,0)`,offset:.8},{transform:"translate(0,0)"}],ms);
  const amount=v=>typeof v==="number"&&v===v?Math.max(0,Math.min(999,Math.round(v))):null;
  const uids=x=>Array.isArray(x)?x.filter(u=>typeof u==="string").slice(0,12):[];
  const signed=v=>typeof v==="number"&&v===v?Math.max(-999,Math.min(999,Math.round(v))):0;
  const pm=v=>(v>0?"+":"-")+Math.abs(v);
  const label=x=>typeof x==="string"&&x?x.slice(0,40):""; /* a card or object name: shown as plain text, cut short */
  const own=(map,k)=>typeof k==="string"&&Object.prototype.hasOwnProperty.call(map,k)?map[k]:"";
  const side=p=>p===0||p===1;
  const STAT={str:"STR",def:"DEF",hp:"Max HP",guard:"Guard"},PHASE={dawn:"Dawn",battle:"Battle",dusk:"Dusk",town:"Town"},
    TAG={ex:"Exhausted",ready:"Ready",rev:"Revived",up:"Upgraded",med:"Meditating",wake:"Wakes",stealth:"Stealth",seen:"Revealed",ctrl:"Changes sides"},
    PILE={hand:"Hand",lib:"Library",disc:"Discard",exile:"Exile",stall:"Stalled",echo:"Echo"};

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
    st(e){if(!at(e.t))return 0;let nm="";try{nm=window.CQE&&CQE.STATUS_NAME&&typeof e.s==="string"&&Object.prototype.hasOwnProperty.call(CQE.STATUS_NAME,e.s)?String(CQE.STATUS_NAME[e.s]):""}catch(x){}if(!nm)return 0;
      const v=signed(e.v);num(e.t,v<0?nm+" "+v:nm,"st");return 100}, /* a negative amount is a status wearing off or being removed */
    /* ----- the rest come from comparing the board before and after (CQE.visDiff) ----- */
    gold(e){const v=signed(e.v);if(!v||!side(e.pid))return 0;
      if(e.from!=null){const a=where("gold",e.from),b=where("gold",e.pid);if(!a||!b||e.from===e.pid||v<0)return 0; /* stolen: a coin crosses from the loser to the thief */
        num("gold"+e.from,"-"+v+" Gold","gold",a);travel(put("coin",a,700*Math.max(.6,speed)),a,b,700*Math.max(.6,speed));setTimeout(()=>num("gold"+e.pid,"+"+v+" Gold","gold",b),380*speed);return 460}
      const p=where("gold",e.pid);if(!p)return 0;num("gold"+e.pid,pm(v)+" Gold","gold",p);return 110},
    aura(e){const v=signed(e.v),p=where("aura",e.pid);if(!v||!p)return 0;num("aura"+e.pid,pm(v)+" Aura","aura",p);return 70},
    stat(e){const v=signed(e.v),nm=own(STAT,e.s);if(!v||!nm||!at(e.t))return 0;num(e.t,pm(v)+" "+nm,"stat "+(v>0?"up":"dn"));return 80},
    tag(e){const nm=own(TAG,e.s);if(!nm||!at(e.t))return 0;num(e.t,nm,"tag");if(e.s==="rev"||e.s==="up"||e.s==="ctrl")ring(e.t,620);return 100},
    eq(e){const nm=label(e.name)||"Equipment",on=e.v>0,p=at(e.t);if(!p)return 0;
      if(on&&typeof e.from==="string"&&e.from!==e.t&&at(e.from)){const a=at(e.from);num(e.t,"+ "+nm,"eqp");num(e.from,"- "+nm,"eqp");flyCard(a,p,e.id,760*Math.max(.6,speed));return 420} /* taken from one Hero by another */
      num(e.t,(on?"+ ":"- ")+nm,"eqp");if(on)ghost(p,e.id,mode==="fast"?600:820);return 140},
    ench(e){const nm=label(e.name),p=at(e.t);if(!nm||!p)return 0;num(e.t,(e.v>0?"+ ":"- ")+nm,"ench");return 110},
    inv(e){if(!side(e.pid))return 0;const p=where("inv",e.pid);if(!p)return 0;const nm=label(e.name)||"Face-down card",on=e.v>0;
      if(on&&side(e.from)&&e.from!==e.pid){const a=where("inv",e.from);if(a){num("inv"+e.pid,"+ "+nm,"item",p);num("inv"+e.from,"- "+nm,"item",a);flyCard(a,p,e.id,760*Math.max(.6,speed));return 420}} /* taken from the other player */
      num("inv"+e.pid,(on?"+ ":"- ")+nm,"item",p);ghost(p,e.id,mode==="fast"?600:820);return 150},
    ent(e){const nm=label(e.name),p=at(e.t)||where("who",e.pid);if(!nm||!p)return 0;num(typeof e.t==="string"?e.t:"ent","+ "+nm,"obj",p);if(unit(e.t))ring(e.t,520);return 140},
    gone(e){const nm=label(e.name),p=at(e.t)||where("who",e.pid);if(!nm||!p)return 0;num(typeof e.t==="string"?e.t:"gone","- "+nm,"obj",p);return 120},
    pile(e){const v=signed(e.v),nm=own(PILE,e.z);if(!v||!nm||!side(e.pid))return 0;const chip=spot(e.z,e.pid),p=chip||spot("who",e.pid);if(!p)return 0;
      num(e.z+e.pid,pm(v)+(chip?"":" "+nm),"pile",p);
      if(e.z==="disc"&&v>0)uids(e.ids).slice(0,3).forEach((id,i)=>{const show=()=>ghost({x:p.x+i*28,y:p.y,h:0},id,mode==="fast"?560:760);if(i)setTimeout(show,i*90*speed);else show()}); /* the discarded cards themselves */
      return 80},
    phase(e){const nm=own(PHASE,e.v);if(!nm)return 0;banner(nm,950*Math.max(.6,speed),true);return 240},
    pass(e){const p=where("who",e.pid);if(!p)return 0;num("who"+e.pid,"Passed","turn",p);return 90},
    init(e){const p=where("who",e.pid);if(!p)return 0;num("who"+e.pid,"Initiative","turn",p);return 90}
  };

  /* ---------- the queue ---------- */
  const Q=[];let timer=null,running=false,last=0,key=null,seen=0,round=0,kick=null,quiet=false;
  const ENG=new WeakSet(); /* the events in the queue that came from the engine (the rest come from comparing boards and hold nothing back) */
  const api={onTick:null};
  /* tell the board that something it was holding back has now played (hp: a unit's HP or death is among it) */
  function tick(hp){if(quiet)return;try{if(typeof api.onTick==="function")api.onTick(!!hp)}catch(e){}}
  const HP={dmg:1,lose:1,heal:1,die:1};
  /* what has not landed on a unit yet: hp = damage still to show (a heal counts the other way), die = its death, any = something of the engine's still involves it */
  function held(u){const r={hp:0,die:false,any:false};if(typeof u!=="string"||!u)return r;
    for(let i=0;i<Q.length;i++){const e=Q[i];if(!ENG.has(e))continue;
      if(e.t===u){r.any=true;const v=amount(e.v)||0;if(e.k==="dmg"||e.k==="lose")r.hp+=v;else if(e.k==="heal")r.hp-=v;else if(e.k==="die")r.die=true}
      else if(e.k==="atk"&&(e.a===u||uids(e.b).indexOf(u)>=0))r.any=true}
    return r}
  /* the HP a unit's tile should show now, given the HP in the state (hp, of max): the state's HP with what is held back put
     back on. A Hero that falls is left on exactly 0 however hard it was hit (4 damage on 1 HP is 0, not -3), so while its
     fall is still on its way the tile never shows more than it showed before: the extra comes off the last hit, not the first.
     The board asks between take() and go(), which is when everything new is still held. */
  let tiles={};
  function shown(u,hp,max){hp=typeof hp==="number"&&hp===hp?hp:0;max=typeof max==="number"&&max===max?max:hp;if(typeof u!=="string"||!u)return hp;
    const H=held(u),h=H.hp,rec=Object.prototype.hasOwnProperty.call(tiles,u)?tiles[u]:null;let v=hp,sur=0;
    if(h>0){sur=rec?rec.sur:0;v=hp+Math.max(0,h-sur);if(H.die&&rec&&v>rec.v){sur+=v-rec.v;v=rec.v}}else if(h<0)v=hp+h;
    v=Math.max(Math.min(0,hp),Math.min(Math.max(max,hp),v));tiles[u]={v,sur:h>0?sur:0};return v}
  let prev=null; /* the public picture of the board at the last draw (CQE.vis), to compare the next one with */
  const eng=()=>{try{const E=window.CQE;return E&&typeof E.vis==="function"&&typeof E.visDiff==="function"?E:null}catch(e){return null}};
  const snap=s=>{const E=eng();if(!E)return null;try{return E.vis(s)||null}catch(e){return null}};
  const known=e=>e&&typeof e==="object"&&typeof e.k==="string"&&e.k!=="round"&&Object.prototype.hasOwnProperty.call(PLAY,e.k);
  function step(){timer=null;last=performance.now();
    /* a pile-up (catching up after a slow moment) plays faster, and a long one drops its oldest effects */
    let any=false,hp=false;const out=e=>{if(ENG.has(e)){any=true;if(HP[e.k])hp=true}};
    if(Q.length>40)Q.splice(0,Q.length-40).forEach(out);speed=(mode==="fast"?.5:1)*(Q.length>16?.3:Q.length>8?.6:1);
    let wait=0;while(Q.length&&!wait){const e=Q.shift();out(e);try{wait=(PLAY[e.k](e)||0)*speed}catch(x){wait=0}}
    if(!Q.length&&!wait)running=false;else timer=setTimeout(step,Math.max(16,wait));
    if(any)tick(hp)} /* the number has just floated off the tile: now the tile's own number changes */
  function stop(){const had=Q.some(e=>ENG.has(e));Q.length=0;clearTimeout(timer);clearTimeout(kick);timer=kick=null;running=false;if(had)tick(true)}
  /* take: read what is new in this state and queue it (so the board, drawn next, knows what to hold back); go: start playing */
  function take(s,gameKey){quiet=true;try{take0(s,gameKey)}finally{quiet=false}
    if(Q.length&&!running){clearTimeout(kick);kick=setTimeout(start,80)}} /* if the board never calls CQFx.go (an error while drawing), the queue still plays and lets go of what it holds */
  function take0(s,gameKey){if(!s||typeof s!=="object")return;const N=typeof s.evN==="number"?s.evN:0,evs=Array.isArray(s.ev)?s.ev:[],rd=typeof s.round==="number"?s.round:0;
    /* a different game, or the counter went back (an undo, a replay stepping backwards): nothing to replay, start from here */
    if(key!==gameKey||N<seen){key=gameKey;seen=N;round=rd;stop();tiles={};prev=mode==="off"?null:snap(s);return}
    const raw=evs.filter(e=>e&&typeof e==="object"&&typeof e.n==="number"&&e.n>seen),fresh=raw.filter(known);
    const newRound=rd>round&&!s.over;seen=N;round=rd;
    if(mode==="off"){stop();prev=null;return} /* switched off: no picture is kept, so nothing is compared */
    const was=prev,now=snap(s);prev=now;
    if(document.hidden){stop();return}
    /* what changed besides the engine's own events; the engine's events are passed in so nothing is shown twice */
    let extra=[];if(was&&now){try{const x=eng().visDiff(was,now,raw);if(Array.isArray(x))extra=x.filter(known).slice(0,40)}catch(e){extra=[]}}
    if(newRound){Q.push({k:"round",v:rd});extra=extra.filter(e=>!(e.k==="phase"&&(e.v==="dawn"||e.v==="battle")))} /* the round banner already says a round is starting */
    extra.forEach(e=>{if(e.k==="phase")Q.push(e)}); /* the phase is called first, then what happened in it */
    fresh.forEach(e=>{const p=Q[Q.length-1];
      if(e.k==="draw"&&p&&p.k==="draw"&&p.pid===e.pid&&typeof e.v==="number"&&typeof p.v==="number")p.v+=e.v; /* cards drawn one after another show as one count */
      else{const x=e.k==="draw"?{k:"draw",pid:e.pid,v:e.v}:e;ENG.add(x);Q.push(x)}});
    extra.forEach(e=>{if(e.k!=="phase")Q.push(e)})}
  function start(){clearTimeout(kick);kick=null;if(Q.length&&!running){running=true;step()}remember()}
  function feed(s,gameKey){take(s,gameKey);start()}
  /* ---------- tiles coming and going (the board keeps its tiles now, so they can) ---------- */
  /* a tile that left the board (a destroyed summon, a used item, a played card) fades and shrinks where it stood, then it is removed */
  function out(el,quick){if(!el)return;const done=()=>{try{el.remove()}catch(e){}};if(mode==="off"||document.hidden||typeof el.animate!=="function"){done();return}
    const ms=Math.max(60,(quick?180:320)*(mode==="fast"?.5:1));let o0=1;try{o0=+getComputedStyle(el).opacity||1}catch(e){}
    go(el,[{opacity:o0},{opacity:0}],ms,{easing:"ease-in"});if(!calm())nudge(el,[{transform:"translate(0,0) scale(1)"},{transform:quick?"translate(0,-18px) scale(.9)":"translate(0,6px) scale(.5)"}],ms+60);
    setTimeout(done,ms)}
  /* a card arriving in your hand slides up into place (i: its place among the cards arriving together, so they follow one another) */
  function into(el,i){if(!el||mode==="off"||document.hidden||typeof el.animate!=="function")return;const ms=Math.max(60,260*(mode==="fast"?.5:1)),d=Math.min(6,Math.max(0,i|0))*45*(mode==="fast"?.5:1);
    go(el,calm()?[{opacity:0},{opacity:1}]:[{opacity:0,transform:"translate(0,26px) scale(.92)"},{opacity:1,transform:"translate(0,0) scale(1)"}],ms,{delay:d,fill:"backwards"})}
  /* busy while effects are queued; a stalled timer (a tab that went to sleep) never holds the game up for more than a few seconds */
  function busy(){if(!running)return false;if(performance.now()-last>4000){stop();return false}return true}
  function cycle(){mode=MODES[(MODES.indexOf(mode)+1)%MODES.length];try{localStorage.setItem(KEY,mode)}catch(e){}if(mode==="off"){stop();prev=null}return mode}
  window.CQFx=Object.assign(api,{feed,take,go:start,held,shown,out,into,busy,cycle,mode:()=>mode,label:()=>NAME[mode]});
})();
