/* Dec 2: what E.redact sends to the other browser must not let it work out hidden cards.
   Before this, the view kept every hidden card's real uid (uids are handed out in decklist order before the shuffle, so
   uid -> card for anyone who knows the list), the library order, and the rng state. Now hidden cards carry stand-in ids,
   and E.unview turns the stand-ins in a guest's action back into real uids on the host.
   Run: node tests/redact_view.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,AI=ctx.CQAI,ui=fs.readFileSync(path.join(A,"play-ui.js"),"utf8");
const ST=vm.runInNewContext("("+ui.match(/const STARTERS=(\[[\s\S]*?\]);/)[1]+")"),SL=vm.runInNewContext("("+ui.match(/const STARTER_LISTS=(\[[\s\S]*?\]);\nfunction starterDeck/)[1]+")");
const deck=i=>({name:ST[i].name,heroes:ST[i].heroes.map(n=>"h:"+n),cards:Object.assign({},SL[i])});
const clone=x=>JSON.parse(JSON.stringify(x));
let fails=0,n=0;const seen={};const ok=(c,m)=>{n++;if(!c){fails++;if(!seen[m]){seen[m]=1;console.log("FAIL "+m)}}};
const mk=(seed,a,b)=>E.newGame({seed,players:[{name:"A",ai:true,deck:deck(a)},{name:"B",ai:true,deck:deck(b)}]});
function step(s){for(const pid of[0,1]){const x=AI.choose(s,pid);if(!x)continue;const r=E.act(s,pid,x);if(!r.ok&&s.phase==="battle"&&s.prio===pid)E.act(s,pid,{type:"pass"});return true}
  const pr=s.pend[0];if(pr){const x=AI.choose(s,pr.pid);if(x)E.act(s,pr.pid,x);else s.pend.shift();return true}return false}
/* every real uid the viewer must not be able to see: other players' hands, every library, cards under and face-down in other inventories.
   Cards in the viewer's own open prompts (a scry, a "choose a card from their hand") are theirs to see. */
function hiddenFrom(s,viewer){const keep=new Set();s.pend.forEach(pr=>{if(pr.pid===viewer)(pr.cards||pr.cands||[]).forEach(u=>keep.add(u))});const H=new Set();
  s.p.forEach((pl,pid)=>{pl.lib.forEach(c=>{if(!keep.has(c.uid))H.add(c.uid)});
    if(pid!==viewer){pl.hand.forEach(c=>{if(!keep.has(c.uid))H.add(c.uid)});pl.inv.forEach(o=>{if(o.fd)H.add(o.uid);(o.under||[]).forEach(c=>H.add(c.uid))})}});return H}
const uidsIn=json=>new Set(json.match(/"o\d+"/g)||[]);

/* 1. the leak this replaces: the opponent's opening hand, read straight off the view with nothing but their decklist */
{const s=mk(12345,0,1);const v=E.redact(s,1);
  ok(!("rng" in v)&&!("nx" in v),"the view doesn't carry the rng state or the uid counter");
  const other=mk(999,0,1);const map={};other.p.forEach(pl=>pl.hand.concat(pl.lib).forEach(c=>map[c.uid]=c.id)); /* same lists, any seed: uid -> card */
  const guess=v.p[0].hand.map(c=>map[c.uid]),truth=s.p[0].hand.map(c=>c.id);
  ok(guess.join()!==truth.join()&&guess.every(g=>g===undefined),"the opponent's hand can't be read off the view from their decklist (guessed: "+guess.join(", ")+")");
  ok(v.p[0].hand.length===s.p[0].hand.length&&v.p[0].lib.length===s.p[0].lib.length&&v.p[1].lib.length===s.p[1].lib.length,"hand and library sizes are still shown");
  ok(JSON.stringify(v.p[1].hand)===JSON.stringify(s.p[1].hand),"your own hand is untouched");
  ok(v.p[0].hand.every(c=>c.id===null)&&v.p[0].lib.every(c=>c.id===null)&&v.p[1].lib.every(c=>c.id===null),"hidden cards have no card id")}

/* 2. over whole games, for each player and for spectators: no hidden uid anywhere in the view, and the game plays the same from it */
let views=0,fdViews=0,targetedFd=0;
for(let g=0;g<8;g++){const s=mk(300+g*13,g%5,(g*3+1)%5);let k=0;const aliasOf={};
  while(!s.over&&k++<3000&&s.round<=20){
    for(const viewer of[0,1,-1]){const before=JSON.stringify(Object.assign({},s,{va:null}));const v=E.redact(s,viewer);views++;
      ok(JSON.stringify(Object.assign({},s,{va:null}))===before,"making a view doesn't change the game");
      const H=hiddenFrom(s,viewer),inView=uidsIn(JSON.stringify(v));let leak=null;H.forEach(u=>{if(inView.has('"'+u+'"'))leak=u});
      ok(!leak,"no hidden card's real uid appears anywhere in the view (viewer "+viewer+", leaked "+leak+")");
      ok(!("rng" in v)&&!("nx" in v)&&!("va" in v),"no rng, uid counter or stand-in table in the view");
      ok(v.p.every((pl,i)=>pl.hand.length===s.p[i].hand.length&&pl.lib.length===s.p[i].lib.length&&pl.inv.length===s.p[i].inv.length),"zone sizes match the real game");
      const all=[];v.p.forEach(pl=>pl.hand.concat(pl.lib,pl.inv,pl.bf,pl.heroes).forEach(o=>all.push(o.uid)));ok(new Set(all).size===all.length,"every object in the view has its own id");
      if(viewer>=0){
        /* the guest's browser works out what is legal from the view; sent back through E.unview it must be exactly what the host would offer */
        const mine=E.options(s,viewer),theirs=E.options(v,viewer);
        ok(JSON.stringify(E.unview(s,theirs))===JSON.stringify(mine),"legal actions worked out from the view match the real game (viewer "+viewer+")");
        theirs.slice(0,4).forEach((o,i)=>{if(!["attack","play","ability","use"].includes(o.type))return;let a,b;try{a=E.need(v,viewer,o).map(sl=>sl.cands);b=E.need(s,viewer,mine[i]).map(sl=>sl.cands)}catch(e){ok(false,"E.need works on a view: "+e.message);return}
          ok(JSON.stringify(E.unview(s,a))===JSON.stringify(b),"legal targets worked out from the view match the real game");
          const fdReal=new Set();s.p.forEach((pl,pid)=>{if(pid!==viewer)pl.inv.forEach(x=>{if(x.fd)fdReal.add(x.uid)})});if(b.some(c=>c.some(u=>fdReal.has(u))))targetedFd++});
        /* a face-down card keeps one stand-in for as long as it stays face down, and it leads back to the real card */
        s.p.forEach((pl,pid)=>{if(pid===viewer)return;pl.inv.forEach((o,i)=>{if(!o.fd)return;fdViews++;const al=v.p[pid].inv[i].uid;
          ok(al!==o.uid&&E.unview(s,{targets:[al]}).targets[0]===o.uid,"a face-down card's stand-in id leads back to the real card on the host");
          const key=viewer+":"+o.uid;if(aliasOf[key])ok(aliasOf[key]===al,"...and stays the same from one view to the next");aliasOf[key]=al})})}}
    if(!step(s))break}}
ok(views>1500,"setup: enough views were checked ("+views+")");ok(fdViews>20,"setup: face-down cards were seen ("+fdViews+")");

/* 3. E.unview only translates; it never invents a card */
{const s=mk(5,0,1);E.redact(s,1);const a={type:"play",uid:"o999",targets:["~h0.0","~l1.3",null,7],modes:[0,1]};
  ok(JSON.stringify(E.unview(s,a))===JSON.stringify(a),"ids that aren't a face-down card's stand-in pass through unchanged (and the engine then refuses them)");
  ok(E.unview(s,null)===null&&E.unview(s,"x")==="x","junk passes through")}

/* 4. the whole trip: the guest targets the host's face-down card by its stand-in, and the host resolves it on the real card */
{const cls=E.DB["Larceny"].cls;const hs=Object.values(E.DB).filter(h=>h.kind==="hero"&&!h.dep&&!h.hc&&h.id.startsWith("h:")&&h.cls===cls).slice(0,3).map(h=>h.id);
  const FILL={Potion:3,Antidote:3,Humble:3,Inspiration:3};
  const s=E.newGame({seed:5,players:[{name:"Host",deck:{name:"H",heroes:["h:Dark Fang","h:Divine Knight","h:Hexcaster"],cards:Object.assign({},FILL)}},{name:"Guest",deck:{name:"G",heroes:hs,cards:Object.assign({Larceny:3},FILL)}}]});
  E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});let g=0;while(s.phase!=="battle"&&g++<20)for(const p of[0,1]){const o=E.options(s,p).find(x=>x.type==="dawnDone");if(o)E.act(s,p,o)}
  const host=s.p[0],guest=s.p[1];if(!guest.hand.some(c=>c.id==="Larceny")){const i=guest.lib.findIndex(c=>c.id==="Larceny");guest.hand.push(guest.lib.splice(i,1)[0])}guest.aura=12;s.prio=1;
  const c=host.lib.pop();host.inv.push(Object.assign({kind:"card",fd:true,name:E.DB[c.id].name},c));
  const view=E.cleanView(JSON.parse(JSON.stringify(E.redact(s,1)))); /* exactly what crosses the network */
  const lar=view.p[1].hand.find(x=>x.id==="Larceny");const a={type:"play",uid:lar.uid};const cands=E.need(view,1,a)[0].cands;const standIn=view.p[0].inv[view.p[0].inv.length-1].uid;
  ok(/^~f\d+$/.test(standIn)&&cands.includes(standIn)&&!cands.includes(c.uid),"on the guest's side the face-down card is a legal Larceny target under its stand-in ("+standIn+")");
  ok(!E.act(E.clone(s),1,Object.assign({},a,{targets:[standIn]})).ok,"the stand-in means nothing to the engine until the host translates it");
  const r=E.act(s,1,E.unview(s,Object.assign({},a,{targets:[standIn]})));g=0;while(s.pend[0]&&s.pend[0].type==="window"&&g++<5)E.act(s,s.pend[0].pid,{type:"decline"});
  ok(r.ok&&guest.inv.some(o=>o.uid===c.uid)&&!host.inv.some(o=>o.uid===c.uid),"the host resolves it on the real card: Larceny takes it")}

/* 5. a hidden card that something else still points at (the last card played targeted it, then it was shuffled away or drawn):
      the view must not tie that pointer to a place in the library or a slot in the hand */
{const s=mk(77,0,1);const libC=s.p[0].lib[5],handC=s.p[0].hand[1];s.lastCard={id:"Potion",pid:0,targets:[libC.uid,handC.uid],modes:null,x:0,round:1,type:"Item"};
  const v=E.redact(s,1),j=JSON.stringify(v);const slots=j.match(/"~[lhu]\d+\.[\d.]+"/g)||[];
  ok(slots.length>20&&new Set(slots).size===slots.length,"each hidden card's place in its pile is named once, by the pile itself, and nowhere else");
  ok(v.lastCard.targets.every(u=>!/^~[lhu]/.test(u))&&!v.lastCard.targets.includes(libC.uid)&&!v.lastCard.targets.includes(handC.uid),"a pointer to a card that is now hidden says only that it is hidden ("+v.lastCard.targets.join(", ")+")")}

console.log(fails?`${fails} of ${n} checks FAILED`:`PASS redact_view (${n} checks, ${views} views, ${fdViews} face-down sightings, ${targetedFd} face-down targets)`);process.exit(fails?1:0);
