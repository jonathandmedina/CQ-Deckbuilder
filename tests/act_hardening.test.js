/* Dec 2: E.act is the trust boundary. Online, the host runs E.act on whatever action a guest's browser sends, so an
   action a modified client could craft must be rejected, and an engine error must never leave a half-applied state
   that reports success. Run: node tests/act_hardening.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,AI=ctx.CQAI,S=ctx.CQ_SCRIPTS,ui=fs.readFileSync(path.join(A,"play-ui.js"),"utf8");
const ST=vm.runInNewContext("("+ui.match(/const STARTERS=(\[[\s\S]*?\]);/)[1]+")"),SL=vm.runInNewContext("("+ui.match(/const STARTER_LISTS=(\[[\s\S]*?\]);\nfunction starterDeck/)[1]+")");
const deck=i=>({name:ST[i].name,heroes:ST[i].heroes.map(n=>"h:"+n),cards:Object.assign({},SL[i])});
const clone=x=>JSON.parse(JSON.stringify(x));
let fails=0,n=0;const ok=(c,m)=>{n++;if(!c){fails++;console.log("FAIL "+m)}};
const noLog=s=>JSON.stringify(Object.assign({},s,{log:[]}));
const core=s=>JSON.stringify(Object.assign({},s,{log:[],logN:0,seq:0})); /* everything but the log and its counters */
const lastLog=(s,k)=>s.log.slice(-(k||6)).map(l=>l.m).join(" / ");
const section=(name,fn)=>{try{fn()}catch(e){n++;fails++;console.log("FAIL "+name+" threw: "+(e&&e.message))}};

/* a battle where player 0 has priority, plenty of Aura and `name` in hand; the opponent has no Hidden cards to answer with */
const FILL={Potion:3,Antidote:3,Humble:3,Inspiration:3};
function setup(name,oppHeroes){const d=E.DB[name];
  const hs=Object.values(E.DB).filter(h=>h.kind==="hero"&&!h.dep&&!h.hc&&h.id.startsWith("h:")&&(d.cls==="Generic"||h.cls===d.cls)).slice(0,3).map(h=>h.id);
  const s=E.newGame({seed:5,players:[{name:"A",deck:{name:"A",heroes:hs,cards:Object.assign({[d.id]:3},FILL)}},{name:"B",deck:{name:"B",heroes:oppHeroes||["h:Dark Fang","h:Divine Knight","h:Hexcaster"],cards:Object.assign({},FILL)}}]});
  E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});let g=0;while(s.phase!=="battle"&&g++<20)for(const p of[0,1]){const o=E.options(s,p).find(x=>x.type==="dawnDone");if(o)E.act(s,p,o)}
  const pl=s.p[0];if(!pl.hand.some(c=>c.id===d.id)){const i=pl.lib.findIndex(c=>c.id===d.id);pl.hand.push(pl.lib.splice(i,1)[0])}
  pl.aura=12;s.prio=0;return s}
function aiBattle(seed,a,b){const s=E.newGame({seed,players:[{name:"A",ai:true,deck:deck(a)},{name:"B",ai:true,deck:deck(b)}]});let g=0;
  const step=()=>{for(const pid of[0,1]){const x=AI.choose(s,pid);if(!x)continue;const r=E.act(s,pid,x);if(!r.ok&&s.phase==="battle"&&s.prio===pid)E.act(s,pid,{type:"pass"});return true}
    const pr=s.pend[0];if(pr){const x=AI.choose(s,pr.pid);if(x){E.act(s,pr.pid,x);return true}}return false};
  while(!s.over&&g++<2000&&!(s.phase==="battle"&&s.round>=2&&!s.pend.length))if(!step())break;return s}

/* 1. "Choose two" means two different listed modes */
section("1. \"Choose two\" means two different listed modes",()=>{const s0=setup("Noble Choice");const c=s0.p[0].hand.find(x=>x.id==="Noble Choice");
  const tryM=modes=>{const s=clone(s0);const base={type:"play",uid:c.uid,modes};let targets=[];try{targets=E.need(s,0,base).map(sl=>sl.cands[0]||null)}catch(e){}const r=E.act(s,0,Object.assign({},base,{targets}));return{r,s}};
  ok(tryM([0,1]).r.ok,"Noble Choice with two different modes is legal");
  ok(!tryM([0,1,2]).r.ok,"Noble Choice with all three modes is rejected");
  const dup=tryM([0,0,0,0]);ok(!dup.r.ok,"Noble Choice with the same mode four times is rejected");
  ok(dup.s.p[0].bf.length===s0.p[0].bf.length,"a rejected mode list summons nothing");
  ok(!tryM([0,7]).r.ok,"a mode index that isn't on the card is rejected");
  ok(!tryM("01").r.ok,"modes must be a list");});

/* 2. band attacks check their target like any other attack */
section("2. band attacks check their target like any other attack",()=>{const s=aiBattle(7,0,1);const pid=s.prio;s.p[pid].heroes.forEach(h=>h.fl.bandRound=s.round);
  const ob=E.options(s,pid).filter(x=>x.type==="band");ok(ob.length>0,"setup: a band attack is on offer");
  if(ob.length){const own=s.p[pid].heroes.find(h=>!h.dead).uid;const enemy=E.need(s,pid,{type:"band",att:ob[0].att})[0].cands[0];
    const c1=clone(s);const r1=E.act(c1,pid,{type:"band",att:ob[0].att});
    ok(!r1.ok,"a band attack with no target is rejected");ok(noLog(c1)===noLog(s),"...and changes nothing");
    const c2=clone(s);const r2=E.act(c2,pid,{type:"band",att:ob[0].att,targets:[own]});
    ok(!r2.ok,"a band attack on your own Hero is rejected");ok(c2.p[pid].heroes.every((h,i)=>h.dmg===s.p[pid].heroes[i].dmg),"...and deals no damage");
    const c3=clone(s);ok(E.act(c3,pid,{type:"band",att:ob[0].att,targets:[enemy]}).ok,"a band attack on a legal enemy still works")}});

/* 3. an engine error undoes the action and says so */
section("3. an engine error undoes the action and says so",()=>{const s=setup("Lightning Bolt");const c=s.p[0].hand.find(x=>x.id==="Lightning Bolt");const run=S["Lightning Bolt"].run;
  S["Lightning Bolt"].run=()=>{throw new Error("boom")};
  const a={type:"play",uid:c.uid};a.targets=E.need(s,0,a).map(sl=>sl.cands[0]||null);
  const before=noLog(s),aura=s.p[0].aura;const r=E.act(s,0,a);S["Lightning Bolt"].run=run;
  ok(!r.ok,"an action whose script throws does not report success");ok(/boom/.test(r.err||""),"...and the error says what went wrong");
  ok(core(s)===core(JSON.parse(before)),"...and the game state is exactly as it was before the action");
  ok(s.p[0].aura===aura&&s.p[0].hand.some(x=>x.uid===c.uid),"...so the card is still in hand and no Aura was spent");
  ok(/Engine error/.test(lastLog(s,2)),"...and the log records the engine error");
  const r2=E.act(s,0,a);ok(r2.ok,"the same action works once the script is sound again")});

/* 3b. an error while answering a prompt drops that prompt instead of freezing the game on it */
section("3b. an error while answering a prompt drops that prompt instead of freezing the game on it",()=>{const s=aiBattle(11,2,3);const pid=s.prio,pl=s.p[pid];ctx.CQ_CHOOSE_OPS.boomOp=()=>{throw new Error("kaboom")};
  E.pushChoose(s,pid,{title:"broken prompt",cards:pl.hand.map(x=>x.uid),from:"hand",min:1,max:1,op:"boomOp"});
  const hand=pl.hand.map(x=>x.uid).join(),pend=s.pend.length;const r=E.act(s,pid,{type:"choose",picks:[pl.hand[0].uid]});delete ctx.CQ_CHOOSE_OPS.boomOp;
  ok(r.ok,"an error inside a prompt answer is handled");ok(s.pend.length===pend-1&&!s.pend.some(p=>p.title==="broken prompt"),"...the broken prompt is removed so the game can go on");
  ok(pl.hand.map(x=>x.uid).join()===hand,"...and nothing else changed");ok(/Engine error/.test(lastLog(s,3)),"...and the log records it")});

/* 4. Mark of Doom on a Doll (a legal "target enemy") attaches instead of crashing */
section("4. Mark of Doom on a Doll (a legal \"target enemy\") attaches instead of crashing",()=>{const s=setup("Mark of Doom");const pl=s.p[0];const doll=E.makeDoll(s,1);const c=pl.hand.find(x=>x.id==="Mark of Doom");
  const where=u=>["hand","lib","disc","exile"].find(z=>s.p[0][z].some(x=>x.uid===u))||(s.p.some(p=>p.inv.some(o=>(o.ench||[]).some(e=>e.uid===u)))?"ench":null);
  ok(E.need(s,0,{type:"play",uid:c.uid})[0].cands.includes(doll.uid),"setup: the Doll is a legal target for Mark of Doom");
  const r=E.act(s,0,{type:"play",uid:c.uid,targets:[doll.uid]});
  ok(r.ok,"Mark of Doom on a Doll resolves");ok(!s.log.some(l=>/Engine error/.test(l.m)),"...with no engine error");
  ok(where(c.uid)==="ench","...and the card is attached to the Doll, not lost (found in: "+where(c.uid)+")");
  const dmg=doll.dmg;E.act(s,0,{type:"pass"});E.act(s,1,{type:"pass"});let g=0;while(s.round===1&&s.phase==="battle"&&g++<10)for(const p of[0,1])if(E.options(s,p).some(o=>o.type==="pass"))E.act(s,p,{type:"pass"});
  const d2=s.p[1].inv.find(o=>o.uid===doll.uid);ok(d2&&d2.dmg===dmg+1,"...and at dusk the Doll loses 1 Health Point");
  if(d2){E.destroyObj(s,d2);ok(where(c.uid)==="disc","when the Doll is destroyed, Mark of Doom goes to its owner's discard pile (found in: "+where(c.uid)+")")}});

/* 5. "choose 2" needs two different cards */
section("5. \"choose 2\" needs two different cards",()=>{const s=aiBattle(11,2,3);const pid=s.prio,pl=s.p[pid];
  E.pushChoose(s,pid,{title:"discard 2",cards:pl.hand.map(x=>x.uid),from:"hand",min:2,max:2,op:"discard"});const n0=pl.hand.length,u=pl.hand[0].uid;
  const r=E.act(s,pid,{type:"choose",picks:[u,u]});ok(r.ok&&pl.hand.length===n0-2,"picking the same card twice for 'discard 2' still discards two cards (hand "+n0+" -> "+pl.hand.length+")")});

/* 6. a play names the card being played, not a same-named copy in another zone */
section("6. a play names the card being played, not a same-named copy in another zone",()=>{const s=E.newGame({seed:42,players:[{name:"A",deck:deck(0)},{name:"B",deck:deck(1)}]});E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});let g=0;
  while(s.phase!=="battle"&&g++<20)for(const p of[0,1]){const o=E.options(s,p).find(x=>x.type==="dawnDone");if(o)E.act(s,p,o)}
  const pid=s.prio,pl=s.p[pid];let found=null;for(const o of E.options(s,pid).filter(o=>o.type==="play")){const hc=pl.hand.find(c=>c.uid===o.uid);const lc=hc&&pl.lib.find(c=>c.id===hc.id);if(lc){found={hc,lc};break}}
  ok(!!found,"setup: a playable card has another copy in the library");
  if(found){const before=noLog(s);const r=E.act(s,pid,{type:"play",uid:found.lc.uid,targets:[]});
    ok(!r.ok,"playing the library copy of a card you hold is rejected");ok(noLog(s)===before&&s.prio===pid,"...and priority doesn't move");
    const twin=pl.hand.find(c=>c.id===found.hc.id&&c.uid!==found.hc.uid);if(twin){const a={type:"play",uid:twin.uid};a.targets=E.need(s,pid,a).map(sl=>sl.cands[0]||null);ok(E.act(clone(s),pid,a).ok,"a second copy in hand is still playable")}}});

/* 7. junk actions are refused, not thrown */
section("7. junk actions are refused, not thrown",()=>{const s=aiBattle(7,0,1);const pid=s.prio;const before=noLog(s);
  for(const junk of[null,undefined,"pass",42,[],{},{type:null},{type:"attack"},{type:"play"},{type:"use"},{type:"ability",idx:99},{type:"eqAct",uid:"nope"},{type:"useFree",uid:"nope"}]){
    let r,threw=false;try{r=E.act(s,pid,junk)}catch(e){threw=true}
    ok(!threw&&r&&r.ok===false,"junk action "+JSON.stringify(junk)+" is refused without throwing")}
  ok(noLog(s)===before,"junk actions change nothing")});

/* 8. deck lists from another browser are checked properly */
section("8. deck lists from another browser are checked properly",()=>{const good=deck(0);ok(E.validateDeck(good).length===0,"a starter deck is legal");
  const str=clone(good);Object.keys(str.cards).forEach((k,i)=>{if(i<3)str.cards[k]="3";else delete str.cards[k]});ok(E.validateDeck(str).length>0,"quantities sent as text are rejected");
  const neg=clone(good);neg.cards[Object.keys(neg.cards)[0]]=-2;ok(E.validateDeck(neg).length>0,"negative quantities are rejected");
  const frac=clone(good);frac.cards[Object.keys(frac.cards)[0]]=1.5;ok(E.validateDeck(frac).length>0,"fractional quantities are rejected");
  const noHero=clone(good);noHero.heroes[1]=Object.keys(good.cards)[0];ok(E.validateDeck(noHero).length>0,"a card in a Hero slot is rejected");
  const unk=clone(good);unk.heroes[2]="h:Nobody At All";ok(E.validateDeck(unk).length>0,"an unknown Hero is rejected");
  const hInDeck=clone(good);hInDeck.cards[good.heroes[0]]=1;ok(E.validateDeck(hInDeck).length>0,"a Hero in the card list is rejected");
  ok(E.validateDeck(null).length>0&&E.validateDeck({heroes:"x",cards:"y"}).length>0,"a list that isn't a deck is rejected, not thrown");
  const sb=x=>Object.assign(clone(good),{side:x});let threw=false,res=[];try{res=[sb("x"),sb({heroes:"x"}),sb({cards:"y"}),sb({cards:{[Object.keys(good.cards)[0]]:"1"}}),sb({heroes:[7]})].map(d=>E.validateSide(d).length)}catch(e){threw=true}
  ok(!threw&&res.length===5&&res.every(k=>k>0),"a sideboard that isn't one is rejected, not thrown ("+res.join()+")");
  ok(E.validateSide(good).length===0&&E.validateSide(sb({heroes:[],cards:{}})).length===0,"no sideboard, or an empty one, is fine")});

/* 9. seed 0 is a seed like any other */
section("9. seed 0 is a seed like any other",()=>{const mk=()=>E.newGame({seed:0,players:[{name:"A",deck:deck(0)},{name:"B",deck:deck(1)}]});const a=mk(),b=mk();
  ok(a.p[0].hand.map(c=>c.id).join()===b.p[0].hand.map(c=>c.id).join()&&a.rng===b.rng,"two games with seed 0 deal the same hands")});

/* 10. the state keeps its own copy of an action's targets (a shared list made in-place play and a saved-and-reloaded game drift apart after a Redirect) */
section("10. lastCard owns its targets",()=>{const s=setup("Lightning Bolt");const c=s.p[0].hand.find(x=>x.id==="Lightning Bolt");
  const a={type:"play",uid:c.uid};a.targets=E.need(s,0,a).map(sl=>sl.cands[0]||null);const want=a.targets.join();
  ok(E.act(s,0,a).ok&&s.lastCard&&s.lastCard.id==="Lightning Bolt","setup: Lightning Bolt was played");
  const w=s.pend.find(p=>p.cont&&p.cont.targets);ok(s.lastCard.targets!==a.targets&&(!w||w.cont.targets!==s.lastCard.targets),"lastCard.targets is its own list");
  a.targets[0]="changed";ok(s.lastCard.targets.join()===want,"...so changing the action afterwards doesn't change the game state")});

console.log(fails?`${fails} of ${n} checks FAILED`:`PASS act_hardening (${n} checks)`);process.exit(fails?1:0);
