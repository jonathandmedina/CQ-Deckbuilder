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
  const anchors={};["hand","gold","aura","lib","disc","exile","stall","echo","inv","who"].forEach((nm,i)=>[0,1].forEach(p=>{if(o.noAnchor&&o.noAnchor.includes(nm))return;const e=el("span");made.pop();e.dataset.p=String(p);e.rect={left:600+i*40,top:p?80:500,width:36,height:20};anchors[nm+p]=e}));
  const pick=sel=>{const m=/\[data-u="([^"]*)"\]/.exec(sel);if(m)return unitEls[m[1]]?[unitEls[m[1]]]:[];const h=/\[data-fx="(\w+)"\]\[data-p="(\d)"\]/.exec(sel);if(h)return anchors[h[1]+h[2]]?[anchors[h[1]+h[2]]]:[];
    if(/\.ph\[data-u\]|\.ps\[data-u\]/.test(sel))return Object.values(unitEls);return[]};
  const body=el("body"),head=el("head");made.length=0;
  const document={hidden:false,body,head,createElement:el,getElementById:id=>made.find(e=>e.id===id&&e.isConnected)||null,querySelector:s=>pick(s)[0]||null,querySelectorAll:s=>pick(s)};
  const win={document,console:{log(){},warn(){},error(){}},Math,JSON,Date,CSS:{escape:s=>String(s).replace(/["\\]/g,"\\$&")},
    localStorage:{getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v)}},matchMedia:()=>({matches:!!o.calm}),performance:{now:()=>now},
    setTimeout:(f,ms)=>{timers.push({id:++tid,at:now+(ms||0),f});return tid},clearTimeout:id=>{timers=timers.filter(t=>t.id!==id)},
    requestAnimationFrame:f=>win.setTimeout(f,16),BYID:new Map([["Potion",{id:"Potion",name:"Potion"}]]),artSrc:c=>"img/"+c.id+".png"};
  /* the engine's part is tested in vis_events.test.js; here a state simply carries the extra events its last step should give (s.x) */
  let diffs=0;win.CQE={STATUS_NAME:{poison:"Poisoned",stun:"Stunned",burn:"Burned"},vis:s=>({x:s.x||[]}),visDiff:(b,a)=>{diffs++;return a.x}};
  win.window=win;win.globalThis=win;vm.createContext(win);vm.runInContext(SRC,win);
  const tick=ms=>{const end=now+ms;for(;;){const due=timers.filter(t=>t.at<=end).sort((a,b)=>a.at-b.at||a.id-b.id)[0];if(!due)break;timers=timers.filter(t=>t!==due);now=Math.max(now,due.at);due.f()}now=end};
  const shown=cls=>made.filter(e=>(" "+e.className+" ").includes(" "+cls+" "));
  return{win,Fx:win.CQFx,made,unitEls,store,tick,shown,html:()=>html,diffs:()=>diffs,text:cls=>shown(cls).map(e=>e.textContent)}}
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

/* 14. everything else that changes on the board (found by the engine comparing before and after) gets its own mark */
{const P=page(),Fx=P.Fx;const s=st([]);Fx.feed(s,"g");const X=(x,o)=>Object.assign({},s,{x},o||{});
  Fx.feed(X([{k:"gold",pid:0,v:3},{k:"gold",pid:1,v:-2},{k:"aura",pid:0,v:2},{k:"aura",pid:1,v:-1}]),"g");P.tick(4000);
  ok(P.text("gold").join()==="+3 Gold,-2 Gold","Gold gained and spent show by each player's Gold ("+P.text("gold").join()+")");ok(P.text("aura").join()==="+2 Aura,-1 Aura","Aura gained and lost show by the Aura bar ("+P.text("aura").join()+")");
  Fx.feed(X([{k:"gold",pid:0,v:2,from:1}]),"g");P.tick(4000);
  ok(P.text("gold").slice(2).sort().join()==="+2 Gold,-2 Gold"&&P.shown("coin").length===1,"stolen Gold: a coin crosses from one player to the other, -2 for the loser and +2 for the thief ("+P.text("gold").slice(2).join()+")");
  Fx.feed(X([{k:"stat",t:"o1",s:"str",v:2},{k:"stat",t:"o2",s:"def",v:-1},{k:"stat",t:"o3",s:"hp",v:3},{k:"stat",t:"o3",s:"<b>",v:1},{k:"stat",t:"o1",s:"guard",v:2}]),"g");P.tick(4000);
  {const a=P.shown("stat").filter(e=>e.textContent==="+2 STR"||e.textContent==="+2 Guard");ok(a.length===2&&a[0].style.left===a[1].style.left&&Math.abs(parseFloat(a[0].style.top)-parseFloat(a[1].style.top))>=20,"two labels on the same unit stack in a column instead of covering each other ("+a.map(e=>e.style.left+"/"+e.style.top).join(" ")+")")}
  ok(P.text("stat").join()==="+2 STR,-1 DEF,+3 Max HP,+2 Guard","Strength, Defense and maximum HP changes float off the unit ("+P.text("stat").join()+")");
  Fx.feed(X([{k:"tag",t:"o1",s:"ex"},{k:"tag",t:"o1",s:"ready"},{k:"tag",t:"o2",s:"rev"},{k:"tag",t:"o2",s:"up"},{k:"tag",t:"o3",s:"med"},{k:"tag",t:"o3",s:"wake"},{k:"tag",t:"o1",s:"stealth"},{k:"tag",t:"o1",s:"seen"},{k:"tag",t:"o1",s:"ctrl"},{k:"tag",t:"o1",s:"<i>"}]),"g");P.tick(6000);
  ok(P.text("tag").join()==="Exhausted,Ready,Revived,Upgraded,Meditating,Wakes,Stealth,Revealed,Changes sides","exhausted, readied, revived, upgraded and the rest are named on the unit ("+P.text("tag").join()+")");
  Fx.feed(X([{k:"st",t:"o1",s:"poison",v:-1},{k:"st",t:"o1",s:"burn",v:2}]),"g");P.tick(4000);ok(P.text("st").join()==="Poisoned -1,Burned","a status coming off shows as its name and -1 ("+P.text("st").join()+")");
  Fx.feed(X([{k:"eq",t:"o1",v:1,id:"Potion",name:"Potion"},{k:"eq",t:"o2",v:-1,id:null,name:"Great Axe"},{k:"eq",t:"o3",v:1,id:"Potion",name:"Potion",from:"o54"},{k:"ench",t:"o1",v:1,name:"Mark of Doom"},{k:"ench",t:"o1",v:-1,name:"Mark of Doom"}]),"g");P.tick(6000);
  ok(P.text("eqp").join()==="+ Potion,- Great Axe,+ Potion,- Potion","equipment going on, coming off and being taken is named on the Heroes involved ("+P.text("eqp").join()+")");
  ok(P.text("ench").join()==="+ Mark of Doom,- Mark of Doom","enchantments and curses going on and coming off are named ("+P.text("ench").join()+")");
  const g0=P.shown("ghost").length;Fx.feed(X([{k:"inv",pid:0,v:1,id:"Potion",name:"Potion"},{k:"inv",pid:1,v:-1,id:null,name:null},{k:"inv",pid:0,v:1,id:"Potion",name:"Potion",from:1}]),"g");P.tick(6000);
  ok(P.shown("ghost").length-g0===3&&P.shown("back").length>=1,"items entering, leaving and being taken show as a card by the inventory (a face-down one as a card back) ("+(P.shown("ghost").length-g0)+")");
  ok(P.text("item").join()==="+ Potion,- Face-down card,+ Potion,- Potion","...with the item's name, where it is public ("+P.text("item").join()+")");
  Fx.feed(X([{k:"ent",t:"o3",name:"Pain Pillar",pid:0},{k:"gone",t:"gone9",name:"Revenant",pid:0}]),"g");P.tick(4000);ok(P.text("obj").join()==="+ Pain Pillar,- Revenant","things entering and leaving the battlefield are named ("+P.text("obj").join()+")");
  const g1=P.shown("ghost").length;Fx.feed(X([{k:"pile",pid:0,z:"disc",v:1,ids:["Potion"]},{k:"pile",pid:1,z:"lib",v:-2},{k:"pile",pid:0,z:"hand",v:1},{k:"pile",pid:0,z:"exile",v:1},{k:"pile",pid:0,z:"zzz",v:1}]),"g");P.tick(6000);
  ok(P.text("pile").join()==="+1,-2,+1,+1","cards moving between piles show as a count by the pile ("+P.text("pile").join()+")");ok(P.shown("ghost").length-g1===1,"...and a discarded card shows as the card itself");
  Fx.feed(X([{k:"phase",v:"town"},{k:"phase",v:"mull"},{k:"phase",v:"<b>"},{k:"pass",pid:1},{k:"init",pid:0}]),"g");P.tick(6000);
  ok(P.text("ban").join()==="Town","a new phase is called with a banner ("+P.text("ban").join()+")");ok(P.text("turn").join()==="Passed,Initiative","a pass and a change of initiative show by the player's name ("+P.text("turn").join()+")");
  Fx.feed(X([{k:"phase",v:"dawn"},{k:"aura",pid:0,v:5}],{round:2}),"g");P.tick(6000);ok(P.text("ban").join()==="Town,Round 2","a new round's banner stands in for Dawn ("+P.text("ban").join()+")");
  ok(P.html()===0,"none of it builds markup from a string");
  /* hostile names are plain text and cut to a sensible length */
  const evil="<img src=x onerror=alert(1)>".repeat(5);Fx.feed(X([{k:"eq",t:"o1",v:1,id:evil,name:evil},{k:"ench",t:"o1",v:1,name:evil},{k:"ent",t:"o1",name:{a:1}},{k:"inv",pid:"x",v:1,id:evil,name:evil},{k:"inv",pid:0,v:1,id:evil,name:evil},{k:"gold",pid:7,v:"x"},{k:"gold",pid:0,v:1e12},{k:"pile",pid:0,z:"disc",v:1,ids:"nope"}],{round:2}),"g");
  let threw=null;try{P.tick(6000)}catch(e){threw=e}ok(!threw&&P.html()===0&&!Fx.busy(),"hostile names in these events are shown as plain text ("+(threw&&threw.message)+")");ok(P.shown("n").every(e=>String(e.textContent).length<=44),"...and cut to a sensible length");
  ok(P.made.every(e=>!/[<>]/.test(e.className)),"...and never end up in a class name")}

/* 15. the before-and-after comparison is skipped when it can't be right or isn't wanted */
{const P=page(),Fx=P.Fx;const s=st([{k:"draw",pid:0,v:1}]);Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:9}]}),"g");P.tick(2000);ok(!P.text("gold").length,"the first board of a game shows nothing (there is no before)");
  Fx.feed({round:1,over:false,ev:[],evN:0,x:[{k:"gold",pid:0,v:9}]},"g");P.tick(2000);ok(!P.text("gold").length,"after an undo nothing is compared across it");
  Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:9}]}),"g2");P.tick(2000);ok(!P.text("gold").length,"a different game isn't compared with the last one");
  Fx.cycle();Fx.cycle();const n0=P.diffs();Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:9}]}),"g2");ok(P.diffs()===n0&&!Fx.busy(),"switched off: the comparison isn't even made");
  Fx.cycle();Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:9}]}),"g2");P.tick(2000);ok(!P.text("gold").length,"switched back on: the first board is only the new starting point");
  Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:4}]}),"g2");P.tick(2000);ok(P.text("gold").join()==="+4 Gold","...and the next change shows ("+P.text("gold").join()+")");
  P.win.document.hidden=true;Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:5}]}),"g2");P.win.document.hidden=false;P.tick(2000);ok(P.text("gold").length===1&&!Fx.busy(),"a hidden tab shows none of it");
  const Q=page({noAnchor:["gold","exile"]});Q.Fx.feed(s,"g");Q.Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:1},{k:"pile",pid:0,z:"exile",v:1}]}),"g");let threw=null;try{Q.tick(3000)}catch(e){threw=e}
  ok(!threw&&!Q.Fx.busy()&&Q.text("pile").join()==="+1 Exile","a pile with no counter on the board yet (the first exiled card) shows by the player's name, with the pile's name ("+Q.text("pile").join()+")");
  const Z=page({noAnchor:["gold","who"]});Z.Fx.feed(s,"g");Z.Fx.feed(Object.assign({},s,{x:[{k:"gold",pid:0,v:1},{k:"gold",pid:1,v:2,from:0}]}),"g");threw=null;try{Z.tick(3000)}catch(e){threw=e}ok(!threw&&!Z.Fx.busy()&&!Z.text("gold").length,"a spot that isn't on the board is skipped without breaking anything");
  const B=page();B.win.CQE.visDiff=()=>{throw new Error("boom")};B.Fx.feed(s,"g");threw=null;try{B.Fx.feed(Object.assign({},s,{ev:s.ev.concat([{n:2,k:"heal",t:"o1",v:2}]),evN:2}),"g");B.tick(3000)}catch(e){threw=e}
  ok(!threw&&B.text("heal").join()==="+2","if the comparison fails, the engine's own events still play");
  const N=page();delete N.win.CQE.vis;N.Fx.feed(s,"g");threw=null;try{N.Fx.feed(Object.assign({},s,{ev:s.ev.concat([{n:2,k:"heal",t:"o1",v:2}]),evN:2,x:[{k:"gold",pid:0,v:1}]}),"g");N.tick(3000)}catch(e){threw=e}
  ok(!threw&&N.text("heal").join()==="+2"&&!N.text("gold").length,"an engine without the comparison still plays its own events")}

/* 13. it is wired into the page: loaded with the other scripts, fed after every board draw, the AI waits for it, and the gear menu has the setting */
{const A=path.join(__dirname,".."),html=fs.readFileSync(path.join(A,"index.html"),"utf8"),ui=fs.readFileSync(path.join(A,"assets","play-ui.js"),"utf8");
  const tag=/<script src="assets\/play-fx\.js\?v=(\w+)"><\/script>/.exec(html),uiTag=/<script src="assets\/play-ui\.js\?v=(\w+)"><\/script>/.exec(html);
  ok(tag&&uiTag&&tag[1]===uiTag[1],"index.html loads play-fx.js with the same version stamp as the board");
  const render=ui.slice(ui.indexOf("\nfunction render(){"),ui.indexOf("\nfunction render(){")+3000);ok(/CQFx\.feed\(s,U\.gameKey\)/.test(render),"the board feeds the layer every time it draws");
  const pump=ui.slice(ui.indexOf("\nfunction pumpAI(){"),ui.indexOf("\nfunction pumpAI(){")+900);ok(/CQFx\.busy\(\)/.test(pump),"the AI waits while effects are playing");
  ok(/data-dk="fx"/.test(ui)&&/CQFx\.cycle\(\)/.test(ui)&&/CQFx\.label\(\)/.test(ui),"the gear menu has the Animations button");
  ok(/data-fx="hand" data-p="\$\{pid\}"/.test(ui),"each player's Hand count is marked so draws can show next to it");
  ["who","gold","aura","lib","disc","exile","stall","echo","inv"].forEach(k=>ok(new RegExp('data-fx="'+k+'" data-p="\\$\\{').test(ui),"the board marks each player's "+k+" spot for the effects layer"))}

console.log(fails?`${fails} of ${n} checks FAILED`:`PASS play_fx (${n} checks)`);process.exit(fails?1:0);
