/* Dec 2: the effects layer (assets/play-fx.js) plays the engine's events back over the board: numbers float off a unit that
   is hit or healed, the attacker lunges, a banner calls the round. This checks its bookkeeping with a stand-in page:
   it plays only what is new, never replays after an undo or a new game, stays out of the way when it is switched off,
   always finishes (the AI waits for it), and only ever writes plain text (a state from another browser can't inject markup).
   Run: node tests/play_fx.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");
const SRC=fs.readFileSync(path.join(__dirname,"..","assets","play-fx.js"),"utf8");
let fails=0,n=0;const ok=(c,m)=>{n++;if(!c){fails++;console.log("FAIL "+m)}};

/* a stand-in page: just enough of the DOM for the layer to draw into, with a clock the test moves by hand */
function page(o){o=o||{};const made=[],unitEls={},store=Object.assign({},o.store||{});let now=0,timers=[],tid=0,html=0;
  function el(tag){const e={tag,style:{},dataset:{},children:[],className:"",textContent:"",isConnected:true,anims:[],
      appendChild(c){e.children.push(c);c.parent=e;return c},remove(){if(e.parent)e.parent.children=e.parent.children.filter(x=>x!==e);e.isConnected=false},
      setAttribute(k,v){e[k]=v},getAttribute(k){return e[k]},animate(fr,op){e.anims.push({fr,op});return{cancel(){},finished:{then(){},catch(){}}}},
      getBoundingClientRect(){return e.rect||{left:0,top:0,width:0,height:0}},querySelector(){return null},querySelectorAll(){return[]},
      classList:{add(){},remove(){},toggle(){}}};
    Object.defineProperty(e,"innerHTML",{set(v){html++;e._html=v},get(){return e._html||""}});made.push(e);return e}
  const unit=(u,x,y)=>{const e=el("div");made.pop();e.dataset.u=u;e.rect={left:x,top:y,width:100,height:140};unitEls[u]=e;return e};
  (o.units||["o1","o2","o3","o54"]).forEach((u,i)=>unit(u,100+i*150,i<2?400:100));
  const hand=[0,1].map(p=>{const e=el("span");made.pop();e.dataset.p=String(p);e.rect={left:600,top:p?80:500,width:60,height:20};return e});
  const pick=sel=>{const m=/\[data-u="([^"]*)"\]/.exec(sel);if(m)return unitEls[m[1]]?[unitEls[m[1]]]:[];const h=/\[data-fx="hand"\]\[data-p="(\d)"\]/.exec(sel);if(h)return[hand[+h[1]]];
    if(/\.ph\[data-u\]|\.ps\[data-u\]/.test(sel))return Object.values(unitEls);return[]};
  const body=el("body"),head=el("head");made.length=0;
  const document={hidden:false,body,head,createElement:el,getElementById:id=>made.find(e=>e.id===id&&e.isConnected)||null,querySelector:s=>pick(s)[0]||null,querySelectorAll:s=>pick(s)};
  const win={document,console:{log(){},warn(){},error(){}},Math,JSON,Date,CSS:{escape:s=>String(s).replace(/["\\]/g,"\\$&")},
    localStorage:{getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v)}},matchMedia:()=>({matches:!!o.calm}),performance:{now:()=>now},
    setTimeout:(f,ms)=>{timers.push({id:++tid,at:now+(ms||0),f});return tid},clearTimeout:id=>{timers=timers.filter(t=>t.id!==id)},
    requestAnimationFrame:f=>win.setTimeout(f,16),CQE:{STATUS_NAME:{poison:"Poisoned",stun:"Stunned",burn:"Burned"}},BYID:new Map([["Potion",{id:"Potion",name:"Potion"}]]),artSrc:c=>"img/"+c.id+".png"};
  win.window=win;win.globalThis=win;vm.createContext(win);vm.runInContext(SRC,win);
  const tick=ms=>{const end=now+ms;for(;;){const due=timers.filter(t=>t.at<=end).sort((a,b)=>a.at-b.at||a.id-b.id)[0];if(!due)break;timers=timers.filter(t=>t!==due);now=Math.max(now,due.at);due.f()}now=end};
  const shown=cls=>made.filter(e=>(" "+e.className+" ").includes(" "+cls+" "));
  return{win,Fx:win.CQFx,made,unitEls,store,tick,shown,html:()=>html,text:cls=>shown(cls).map(e=>e.textContent)}}
/* a game state as the layer sees it: only round, over, ev and evN matter */
const st=(evs,round)=>({round:round||1,over:false,ev:evs.map((e,i)=>Object.assign({n:i+1},e)),evN:evs.length});
const more=(s,evs,round)=>{const base=s.evN;return{round:round||s.round,over:false,ev:s.ev.concat(evs.map((e,i)=>Object.assign({n:base+i+1},e))).slice(-60),evN:base+evs.length}};

/* 1. joining or resuming a game doesn't replay what already happened */
{const P=page(),Fx=P.Fx;ok(Fx&&typeof Fx.feed==="function"&&typeof Fx.busy==="function","the layer is there (CQFx.feed, CQFx.busy)");
  const s=st([{k:"draw",pid:0,v:4},{k:"dmg",t:"o1",v:3,by:"o2",c:1}]);Fx.feed(s,"g1");P.tick(3000);
  ok(!Fx.busy()&&P.shown("n").length===0,"the first board of a game shows no effects for events that are already there");

  /* 2. an attack: the attacker lunges, the number comes off the target, and it ends */
  const s2=more(s,[{k:"atk",pid:0,a:"o1",t:"o54"},{k:"dmg",t:"o54",v:3,by:"o1",c:1}]);Fx.feed(s2,"g1");
  ok(Fx.busy(),"while effects are playing the layer says it is busy");P.tick(4000);
  ok(!Fx.busy(),"...and it finishes on its own");
  ok(P.text("dmg").join()==="-3","damage floats off the target as -3 (got "+P.text("dmg").join()+")");
  ok(P.unitEls.o1.anims.length>0,"the attacker's tile is animated (the lunge)");
  ok(P.unitEls.o54.anims.length>0,"the target's tile is animated (the hit)");
  Fx.feed(s2,"g1");P.tick(2000);ok(P.text("dmg").length===1,"drawing the same board again doesn't replay anything");

  /* 3. heals, HP loss, blocked damage, levels, statuses, deaths */
  const s3=more(s2,[{k:"heal",t:"o1",v:2},{k:"lose",t:"o2",v:1},{k:"dmg",t:"o3",v:0,by:null,c:0},{k:"lvl",t:"o1",v:3},{k:"st",t:"o2",s:"poison",v:1},{k:"die",t:"o3"}]);Fx.feed(s3,"g1");P.tick(5000);
  ok(P.text("heal").join()==="+2","a heal floats as +2");ok(P.text("lose").join()==="-1","HP loss floats as -1");ok(P.text("zero").join()==="0","damage that is all blocked floats as 0");
  ok(P.text("lvl").join()==="Level 3","a level shows as Level 3");ok(P.text("st").join()==="Poisoned","a status shows by its name");ok(P.shown("die").length===1,"a death gets its mark");

  /* 4. several draws in a row show as one count; a new round gets a banner */
  const s4=more(s3,[{k:"draw",pid:1,v:1},{k:"draw",pid:1,v:1},{k:"draw",pid:1,v:1},{k:"draw",pid:0,v:2}],2);Fx.feed(s4,"g1");P.tick(5000);
  ok(P.text("draw").join()==="+3,+2","draws for the same player in a row are added up ("+P.text("draw").join()+")");
  ok(P.text("ban").join()==="Round 2","a new round is called with a banner ("+P.text("ban").join()+")");

  /* 5. an undo takes the event counter back: nothing replays, and the next real event still plays */
  const before=P.shown("n").length;const und={round:2,over:false,ev:s4.ev.slice(0,-3),evN:s4.evN-3};Fx.feed(und,"g1");P.tick(3000);
  ok(P.shown("n").length===before&&!Fx.busy(),"after an undo nothing is replayed");
  Fx.feed(more(und,[{k:"heal",t:"o2",v:5}]),"g1");P.tick(3000);ok(P.text("heal").join()==="+2,+5","the next event after an undo plays");

  /* 6. a different game starts clean */
  Fx.feed(st([{k:"dmg",t:"o1",v:9,by:null,c:0}]),"g2");P.tick(3000);ok(!P.text("dmg").includes("-9"),"a new game doesn't play the events it starts with");
  ok(P.html()===0,"the layer never builds markup from a string")}

/* 7. the setting: Normal, Fast, Off; remembered in this browser; Off shows nothing and never holds the AI up */
{const P=page(),Fx=P.Fx;ok(Fx.mode()==="normal"&&Fx.label()==="Normal","animations start on Normal");
  ok(Fx.cycle()==="fast"&&P.store["cq.fx"]==="fast"&&Fx.label()==="Fast","the first press switches to Fast and remembers it");
  ok(Fx.cycle()==="off"&&P.store["cq.fx"]==="off"&&Fx.label()==="Off","the next press switches them off");
  const s=st([]);Fx.feed(s,"g");const s2=more(s,[{k:"atk",pid:0,a:"o1",t:"o54"},{k:"dmg",t:"o54",v:3,by:"o1",c:1}]);Fx.feed(s2,"g");
  ok(!Fx.busy()&&P.shown("n").length===0&&P.unitEls.o1.anims.length===0,"switched off: nothing is drawn and the layer is never busy");
  ok(Fx.cycle()==="normal","a third press is back to Normal");
  Fx.feed(more(s2,[{k:"heal",t:"o1",v:1}]),"g");P.tick(3000);ok(P.text("heal").join()==="+1"&&!P.text("dmg").length,"switched back on: only what happens from then on is shown");
  const Q=page({store:{"cq.fx":"off"}});ok(Q.Fx.mode()==="off","the choice is read back the next time the page loads");
  const R=page({store:{"cq.fx":"<junk>"}});ok(R.Fx.mode()==="normal","a saved value that isn't one of the three is ignored")}

/* 8. Fast is quicker than Normal */
{const time=md=>{const P=page({store:{"cq.fx":md}}),Fx=P.Fx;const s=st([]);Fx.feed(s,"g");Fx.feed(more(s,[{k:"atk",pid:0,a:"o1",t:"o54"},{k:"dmg",t:"o54",v:3,by:"o1",c:1},{k:"play",pid:0,a:"o1",id:"Potion",t:["o2"]},{k:"heal",t:"o2",v:3}]),"g");
    let t=0;while(Fx.busy()&&t<10000){P.tick(10);t+=10}return t};
  const tn=time("normal"),tf=time("fast");ok(tn>300&&tn<2500,"a short exchange holds the game up for about a second at most on Normal ("+tn+" ms)");ok(tf<tn*0.7,"Fast is clearly quicker ("+tf+" ms vs "+tn+" ms)")}

/* 9. reduced motion: the numbers still show, nothing on the board moves */
{const P=page({calm:true}),Fx=P.Fx;const s=st([]);Fx.feed(s,"g");Fx.feed(more(s,[{k:"atk",pid:0,a:"o1",t:"o54"},{k:"dmg",t:"o54",v:7,by:"o1",c:1},{k:"sum",t:"o3"}]),"g");P.tick(4000);
  ok(P.text("dmg").join()==="-7","with reduced motion the number still shows");
  ok(Object.values(P.unitEls).every(e=>e.anims.length===0),"with reduced motion no tile is moved");
  ok(P.shown("n").every(e=>e.anims.every(a=>a.fr.every(f=>!("transform" in f)))),"...and the numbers fade instead of flying")}

/* 10. junk and hostile events are ignored or shown as plain text, and never leave the layer stuck */
{const P=page(),Fx=P.Fx;const s=st([]);Fx.feed(s,"g");let threw=null;
  const bad=[null,7,"x",{k:"zzz"},{k:"dmg"},{k:"dmg",t:"nobody",v:3},{k:"dmg",t:"o1",v:"<b>"},{k:"dmg",t:"o1",v:1e12},{k:"heal",t:{a:1},v:2},{k:"st",t:"o1",s:"<img src=x onerror=alert(1)>",v:1},
    {k:"play",pid:"<i>",a:"o1",id:"<img src=x onerror=alert(1)>",t:"notalist"},{k:"play",pid:0,a:'o1"]<x',id:"Potion",t:[null,{},"o2"]},{k:"atk",a:"o1",t:"o1",b:"x"},{k:"draw",pid:9,v:-4},{k:"lvl",t:"o1",v:"<u>"},{k:"round",v:"<b>"}];
  try{Fx.feed(more(s,bad),"g");P.tick(8000)}catch(e){threw=e}
  ok(!threw,"junk events don't throw ("+(threw&&threw.message)+")");ok(!Fx.busy(),"...and don't leave the layer busy");
  ok(P.html()===0&&P.made.every(e=>!/[<>]/.test(e.className)),"hostile text never becomes markup");
  ok(P.text("dmg").every(t=>/^-\d{1,3}$/.test(t)),"amounts are always small whole numbers ("+P.text("dmg").join()+")");
  try{Fx.feed(null,"g");Fx.feed({},"g");Fx.feed({ev:"x",evN:"y"},"g");P.tick(1000)}catch(e){threw=e}ok(!threw&&!Fx.busy(),"a state with no usable events is ignored")}

/* 11. a long backlog (a slow connection catching up) is cut short instead of playing for a minute */
{const P=page(),Fx=P.Fx;const s=st([]);Fx.feed(s,"g");const lots=[];for(let i=0;i<60;i++)lots.push({k:"dmg",t:"o1",v:1,by:null,c:0});Fx.feed(more(s,lots),"g");
  let t=0;while(Fx.busy()&&t<60000){P.tick(50);t+=50}ok(t<=4000,"sixty events at once are over within a few seconds ("+t+" ms)")}

/* 12. a hidden tab plays nothing (timers crawl there, and the AI would wait on it) */
{const P=page(),Fx=P.Fx;const s=st([]);Fx.feed(s,"g");P.win.document.hidden=true;Fx.feed(more(s,[{k:"dmg",t:"o1",v:2,by:null,c:0}]),"g");ok(!Fx.busy()&&!P.shown("n").length,"nothing is queued while the tab is hidden")}

/* 13. it is wired into the page: loaded with the other scripts, fed after every board draw, the AI waits for it, and the gear menu has the setting */
{const A=path.join(__dirname,".."),html=fs.readFileSync(path.join(A,"index.html"),"utf8"),ui=fs.readFileSync(path.join(A,"assets","play-ui.js"),"utf8");
  const tag=/<script src="assets\/play-fx\.js\?v=(\w+)"><\/script>/.exec(html),uiTag=/<script src="assets\/play-ui\.js\?v=(\w+)"><\/script>/.exec(html);
  ok(tag&&uiTag&&tag[1]===uiTag[1],"index.html loads play-fx.js with the same version stamp as the board");
  const render=ui.slice(ui.indexOf("\nfunction render(){"),ui.indexOf("\nfunction render(){")+3000);ok(/CQFx\.feed\(s,U\.gameKey\)/.test(render),"the board feeds the layer every time it draws");
  const pump=ui.slice(ui.indexOf("\nfunction pumpAI(){"),ui.indexOf("\nfunction pumpAI(){")+900);ok(/CQFx\.busy\(\)/.test(pump),"the AI waits while effects are playing");
  ok(/data-dk="fx"/.test(ui)&&/CQFx\.cycle\(\)/.test(ui)&&/CQFx\.label\(\)/.test(ui),"the gear menu has the Animations button");
  ok(/data-fx="hand" data-p="\$\{pid\}"/.test(ui),"each player's Hand count is marked so draws can show next to it")}

console.log(fails?`${fails} of ${n} checks FAILED`:`PASS play_fx (${n} checks)`);process.exit(fails?1:0);
