/* Dec 2: the engine says what happened as a short list of typed events (s.ev), so the board can animate it:
   an attack, damage, HP loss, a heal, a card played, cards drawn, a level, a death, a summon, a status.
   Before this the board could only guess from the words in the log. The events must match what really happened,
   must never say anything a player can't already see (no card ids for Hidden cards or draws), and must cross to the
   other browser unchanged.
   Run: node tests/engine_events.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,AI=ctx.CQAI,ui=fs.readFileSync(path.join(A,"play-ui.js"),"utf8");
const ST=vm.runInNewContext("("+ui.match(/const STARTERS=(\[[\s\S]*?\]);/)[1]+")"),SL=vm.runInNewContext("("+ui.match(/const STARTER_LISTS=(\[[\s\S]*?\]);\nfunction starterDeck/)[1]+")");
const deck=i=>({name:ST[i].name,heroes:ST[i].heroes.map(n=>"h:"+n),cards:Object.assign({},SL[i])});
const clone=x=>JSON.parse(JSON.stringify(x));
let fails=0,n=0;const seen={};const ok=(c,m)=>{n++;if(!c){fails++;if(!seen[m]){seen[m]=1;console.log("FAIL "+m)}}};
const mk=(seed,a,b)=>E.newGame({seed,players:[{name:"A",ai:true,deck:deck(a)},{name:"B",ai:true,deck:deck(b)}]});
/* every event has k (its kind) and n (its number); amounts are v */
const KINDS={atk:["a","t","b","pid"],dmg:["t","v","by","c"],lose:["t","v"],heal:["t","v"],play:["pid","a","id","t"],draw:["pid","v"],lvl:["t","v"],die:["t"],sum:["t"],st:["t","s","v"]};
const CAP=60;
/* the events added since event number `from` (null if the ring has already dropped some of them) */
const since=(s,from)=>{const ev=(s.ev||[]).filter(e=>e.n>from);return (s.evN||0)-from===ev.length?ev:null};
/* every Hero and everything on the battlefield, by uid */
function units(s){const m={};s.p.forEach(pl=>pl.heroes.concat(pl.bf).forEach(o=>{m[o.uid]={dmg:o.dmg||0,dead:!!o.dead,kind:o.kind,name:o.name,o}}));return m}
/* one action by whoever has something to do; returns false when nobody does */
function step(s,each){for(const pid of[0,1]){const x=AI.choose(s,pid);if(!x)continue;const before=units(s),n0=s.evN||0,l0=s.logN||0;const r=E.act(s,pid,x);
    if(!r.ok&&s.phase==="battle"&&s.prio===pid)E.act(s,pid,{type:"pass"});each(before,n0,l0,x);return true}
  const pr=s.pend[0];if(pr){const x=AI.choose(s,pr.pid);const before=units(s),n0=s.evN||0,l0=s.logN||0;if(x)E.act(s,pr.pid,x);else s.pend.shift();each(before,n0,l0,x);return true}return false}

/* 1. a new game already has an event list, numbered from 1 */
{const s=mk(11,0,1);ok(Array.isArray(s.ev)&&s.evN===s.ev.length&&s.ev.every((e,i)=>e.n===i+1),"a new game has a numbered event list");
  ok([0,1].every(p=>s.ev.filter(e=>e.k==="draw"&&e.pid===p).reduce((t,e)=>t+e.v,0)===s.p[p].hand.length)&&s.ev.every(e=>e.k==="draw"),"the opening hands show up as draw events that add up to each hand")}

/* 2. over whole games: the events are well formed, and they agree with what happened to every Hero and summon and with the log */
let acts=0,evs=0,dropped=0;const count={};
for(let g=0;g<14;g++){const s=mk(700+g*7,g%5,(g*2+3)%5);let k=0;
  while(!s.over&&k++<3000&&s.round<=20){
    if(!step(s,(before,n0,l0)=>{acts++;
      ok((s.ev||[]).length<=CAP,"the event list never grows past "+CAP);
      ok((s.ev||[]).every((e,i,a)=>i===0||e.n===a[i-1].n+1)&&(!s.ev.length||s.ev[s.ev.length-1].n===s.evN),"events are numbered one after another, and the counter matches the last one");
      const ev=since(s,n0);if(!ev){dropped++;return}evs+=ev.length;
      ev.forEach(e=>{count[e.k]=(count[e.k]||0)+1;
        ok(!!KINDS[e.k],"every event is one of the known kinds (got "+e.k+")");
        ok(Object.keys(e).every(key=>key==="k"||key==="n"||(KINDS[e.k]||[]).includes(key)),"an event carries only its own fields ("+e.k+": "+Object.keys(e).join(",")+")");
        if(e.t!==undefined&&e.k!=="play")ok(typeof e.t==="string","an event's target is a uid ("+e.k+")");
        if(["dmg","lose","heal","draw","lvl"].includes(e.k))ok(Number.isInteger(e.v)&&(e.v>0||(e.k==="dmg"&&e.v===0)),"amounts are whole numbers ("+e.k+" "+e.v+")")});
      /* HP: for everything that was there before and is still alive, the change in damage is exactly damage + HP lost - healing in the events */
      const after=units(s);
      for(const u in before){const b=before[u],a=after[u];if(!a||b.dead||a.dead)continue;if(a.dmg===E.maxHp(s,a.o)-1)continue; /* saved at 1 HP by a card (Stoneplate Mantle, Shelter) */
        const sum=ev.reduce((t,e)=>e.t!==u?t:e.k==="dmg"||e.k==="lose"?t+e.v:e.k==="heal"?t-e.v:t,0);
        ok(a.dmg-b.dmg===sum,"the damage and heal events for a unit add up to its change in HP ("+b.name+": HP changed by "+(b.dmg-a.dmg)+", events say "+(-sum)+")")}
      /* deaths: a Hero that died has a die event */
      for(const u in before){const b=before[u],a=after[u];if(b.kind==="hero"&&!b.dead&&a&&a.dead)ok(ev.some(e=>e.k==="die"&&e.t===u),"a Hero that dies has a die event ("+b.name+")")}
      /* new summons have a sum event */
      for(const u in after)if(!before[u]&&after[u].kind==="summon")ok(ev.some(e=>e.k==="sum"&&e.t===u),"a new summon has a sum event ("+after[u].name+")");
      /* the log and the events tell the same story */
      const lines=s.log.filter(l=>l.n>l0).map(l=>l.m);const has=re=>lines.filter(m=>re.test(m)).length,evk=kk=>ev.filter(e=>e.k===kk);
      ok(has(/^⚔ /)===evk("atk").length,"one attack event per attack in the log");
      ok(has(/ reaches Level \d\.$/)===evk("lvl").length,"one level event per level gained in the log");
      ok(has(/ heals \d+ HP\./)===evk("heal").length,"one heal event per heal in the log");
      ok(has(/ sets a Hidden card face down\.$/)===evk("play").filter(e=>e.id===null).length,"one faceless play event per Hidden card set");
      ok(has(/^[^:]* plays (?!a card from|a Stalled card).+/)<=evk("play").filter(e=>e.id).length+has(/Not enough Aura|plays .* for free by rules fix/),"every card played in the log has a play event");
      /* nothing a player can't see: no card in a hand, a library or face down in an inventory is named or pointed at */
      const hidden=new Set();s.p.forEach(pl=>{pl.hand.concat(pl.lib).forEach(c=>hidden.add(c.uid));pl.inv.forEach(o=>{if(o.fd)hidden.add(o.uid);(o.under||[]).forEach(c=>hidden.add(c.uid))})});
      const named=JSON.stringify(s.ev).match(/"o\d+"/g)||[];ok(!named.some(q=>hidden.has(q.slice(1,-1))),"no event points at a hidden card");
      ev.filter(e=>e.k==="draw").forEach(e=>ok(Object.keys(e).sort().join()==="k,n,pid,v","a draw event says how many, never which cards"));
    }))break}
  /* 3. the events cross to the other browser unchanged, for each player and for spectators */
  for(const v of[0,1,-1]){const view=E.cleanView(clone(E.redact(s,v)));ok(view&&JSON.stringify(view.ev)===JSON.stringify(s.ev)&&view.evN===s.evN,"a player's view carries the same events as the real game (viewer "+v+")")}}
ok(acts>2000,"setup: enough actions were checked ("+acts+")");ok(dropped<acts/200,"setup: the list is long enough that an action's events are rarely dropped ("+dropped+" of "+acts+")");
["atk","dmg","heal","play","draw","lvl","die"].forEach(kk=>ok((count[kk]||0)>10,"setup: the games produced "+kk+" events ("+(count[kk]||0)+")"));

/* 4. one attack, step by step: the attack event names attacker and target, the damage event carries what got through */
{const s=mk(21,0,1);let g=0;E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});while(s.phase!=="battle"&&g++<20)for(const p of[0,1]){const o=E.options(s,p).find(x=>x.type==="dawnDone");if(o)E.act(s,p,o)}
  const pid=s.prio,opt=E.options(s,pid).find(o=>o.type==="attack");ok(!!opt,"setup: an attack is available");
  if(opt){const tg=E.need(s,pid,opt)[0].cands[0],n0=s.evN,t=E.find(s,tg).o,d0=t.dmg||0;E.act(s,pid,Object.assign({},opt,{targets:[tg]}));
    g=0;while(s.pend[0]&&g++<10){const pr=s.pend[0];if(pr.type==="window")E.act(s,pr.pid,{type:"decline"});else{const x=AI.choose(s,pr.pid);if(x)E.act(s,pr.pid,x);else break}}
    const ev=s.ev.filter(e=>e.n>n0),at=ev.find(e=>e.k==="atk"),dm=ev.find(e=>e.k==="dmg"&&e.t===tg);
    ok(at&&at.a===opt.att&&at.t===tg&&at.pid===pid,"the attack event names the attacker, the target and whose attack it is");
    ok(dm&&dm.c===1&&dm.by===opt.att&&dm.v===(t.dmg||0)-d0&&ev.indexOf(at)<ev.indexOf(dm),"the damage event follows it, marked as combat, with the damage that got through ("+(dm&&dm.v)+")")}}

/* 5. a Hidden card: the play event has no card id; an ordinary card's play event names the card and its targets on the board */
{const hid=Object.values(E.DB).find(d=>d.sup==="Hidden"&&d.kind==="card"&&!d.dep&&String(d.cost)!=="X"&&E.DB[d.id]===d);
  const hs=Object.values(E.DB).filter(h=>h.kind==="hero"&&!h.dep&&!h.hc&&h.id.startsWith("h:")&&h.cls===hid.cls).slice(0,3).map(h=>h.id);
  const s=E.newGame({seed:9,players:[{name:"A",deck:{name:"A",heroes:hs,cards:{[hid.id]:3,Potion:3,Antidote:3,Humble:3,Inspiration:3}}},{name:"B",deck:deck(1)}]});
  let g=0;E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});while(s.phase!=="battle"&&g++<20)for(const p of[0,1]){const o=E.options(s,p).find(x=>x.type==="dawnDone");if(o)E.act(s,p,o)}
  const pl=s.p[0];if(!pl.hand.some(c=>c.id===hid.id)){const i=pl.lib.findIndex(c=>c.id===hid.id);pl.hand.push(pl.lib.splice(i,1)[0])}pl.aura=12;s.prio=0;
  const c=pl.hand.find(x=>x.id===hid.id),opt=E.options(s,0).find(o=>o.type==="play"&&o.uid===c.uid),n0=s.evN;ok(!!opt,"setup: the Hidden card ("+hid.id+") can be played");
  if(opt){E.act(s,0,opt);const pe=s.ev.filter(e=>e.n>n0&&e.k==="play");
    ok(pe.length===1&&pe[0].id===null&&pe[0].pid===0&&!JSON.stringify(pe).includes(c.uid)&&!JSON.stringify(pe).includes(hid.id),"setting a Hidden card makes a play event with no card id and no card uid")}
  const pot=pl.hand.find(x=>x.id==="Potion")||(pl.hand.push(pl.lib.splice(pl.lib.findIndex(x=>x.id==="Potion"),1)[0]),pl.hand[pl.hand.length-1]);
  pl.heroes[0].dmg=3;s.prio=0;g=0;while(s.pend[0]&&g++<5)E.act(s,s.pend[0].pid,{type:"decline"});
  const po=E.options(s,0).find(o=>o.type==="play"&&o.uid===pot.uid);
  if(po){const nd=E.need(s,0,po),tg=nd.length?[nd[0].cands.find(u=>u===pl.heroes[0].uid)||nd[0].cands[0]]:[],n1=s.evN;E.act(s,0,Object.assign({},po,{targets:tg}));
    const pe=s.ev.filter(e=>e.n>n1&&e.k==="play")[0];ok(pe&&pe.id==="Potion"&&Array.isArray(pe.t)&&pe.t.join()===tg.join()&&!JSON.stringify(pe).includes(pot.uid),"an ordinary card's play event names the card and its targets, not the card's own uid")}
  else ok(false,"setup: Potion can be played")}

console.log(fails?`${fails} of ${n} checks FAILED`:`PASS engine_events (${n} checks, ${acts} actions, ${evs} events: ${Object.keys(count).sort().map(k=>k+" "+count[k]).join(", ")})`);process.exit(fails?1:0);
