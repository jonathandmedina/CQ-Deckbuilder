/* Dec 2: "show everything that happens". The engine's own events (s.ev) cover attacks, damage, heals, cards played and draws.
   Everything else a player can see change is found by comparing the board before and after: E.vis(s) is a summary of what is
   visible, and E.visDiff(before, after, events) turns the differences into more events: gold and Aura gained, spent or stolen,
   Strength / Defense / maximum HP changes, exhausted and readied units, revives, equipment and items attached, taken or lost,
   cards moving between piles, phases, passes and initiative. (Example that started this: Thief's Dagger stole Gold and nothing showed.)
   This checks that every visible change gets an event, that the amounts add up, and that a player's redacted view gives the
   same events as the real game (so a guest sees them too, and nothing hidden is named).
   Run: node tests/vis_events.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,AI=ctx.CQAI;
let fails=0,n=0;const seen={};const ok=(c,m)=>{n++;if(!c){fails++;const k=m.replace(/\(.*$/,"");if(!seen[k]){seen[k]=1;console.log("FAIL "+m)}}};
const clone=x=>JSON.parse(JSON.stringify(x));
let R=7;const rnd=()=>{R=(R*1103515245+12345)&0x7fffffff;return R/0x7fffffff};const pick=a=>a[Math.floor(rnd()*a.length)];
const heroes=Object.values(E.DB).filter(d=>d.kind==="hero"&&!d.dep&&!d.hc&&!d.boss&&d.id.startsWith("h:"));
const pool=Object.values(E.DB).filter(d=>(d.kind==="card"||d.kind==="equip")&&!d.dep&&!d.tok&&!d.made&&E.DB[d.id]===d);
function rdeck(){const hs=[];while(hs.length<3){const h=pick(heroes);if(!hs.includes(h))hs.push(h)}const cls=new Set(hs.map(h=>h.cls));
  const okc=pool.filter(d=>d.cls==="Generic"||cls.has(d.cls)||[...cls].some(c=>String(d.cls).includes(c)));const cards={};let k=0,g=0;
  while(k<50&&g++<5000){const d=pick(okc);const mx=d.sup==="Legendary"?1:3;if((cards[d.id]||0)<mx){cards[d.id]=(cards[d.id]||0)+1;k++}}
  return{name:hs.map(h=>h.name).join("/"),heroes:hs.map(h=>h.id),cards}}
const mk=seed=>E.newGame({seed,players:[{name:"A",ai:true,deck:rdeck()},{name:"B",ai:true,deck:rdeck()}]});
function step(s){for(const pid of[0,1]){const x=AI.choose(s,pid);if(!x)continue;const r=E.act(s,pid,x);if(!r.ok&&s.phase==="battle"&&s.prio===pid)E.act(s,pid,{type:"pass"});return true}
  const pr=s.pend[0];if(pr){const x=AI.choose(s,pr.pid);if(x)E.act(s,pr.pid,x);else s.pend.shift();return true}return false}
const toBattle=s=>{let g=0;E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});while(s.phase!=="battle"&&g++<20)for(const p of[0,1]){const o=E.options(s,p).find(x=>x.type==="dawnDone");if(o)E.act(s,p,o)}return s};
ok(typeof E.vis==="function"&&typeof E.visDiff==="function","the engine has E.vis and E.visDiff");
if(typeof E.vis!=="function"||typeof E.visDiff!=="function"){console.log(`${fails} of ${n} checks FAILED`);process.exit(1)}
const diff=(s,b,evs)=>E.visDiff(b,E.vis(s),evs||[]);const kinds=d=>d.map(e=>e.k).join();

/* 1. one change at a time, made by hand */
{const s=toBattle(mk(31));const p0=s.p[0],p1=s.p[1],h=p0.heroes[0],g=p1.heroes[0];let b=E.vis(s);
  ok(diff(s,b).length===0,"nothing changed: no events");
  p0.gold=5;p1.gold=5;b=E.vis(s);p0.gold+=3;let d=diff(s,b);ok(d.length===1&&d[0].k==="gold"&&d[0].pid===0&&d[0].v===3&&d[0].from===undefined,"Gold gained: one gold event, +3");
  b=E.vis(s);p1.gold-=2;d=diff(s,b);ok(d.length===1&&d[0].k==="gold"&&d[0].pid===1&&d[0].v===-2,"Gold spent: one gold event, -2");
  b=E.vis(s);p1.gold-=2;p0.gold+=2;d=diff(s,b);ok(d.length===1&&d[0].k==="gold"&&d[0].pid===0&&d[0].v===2&&d[0].from===1,"Gold stolen (Thief's Dagger): one event that says who gained it and from whom");
  b=E.vis(s);p1.gold-=1;p0.gold+=3;d=diff(s,b);ok(d.length===2&&d[0].from===1&&d[0].v===1&&d[1].pid===0&&d[1].v===2&&d[1].from===undefined,"a steal plus extra Gold: the stolen part and the rest are told apart");
  b=E.vis(s);p0.aura+=2;p1.aura=Math.max(0,p1.aura-1);d=diff(s,b);ok(d.filter(e=>e.k==="aura").length===2&&d.find(e=>e.pid===0).v===2&&d.find(e=>e.pid===1).v===-1,"Aura gained and lost");
  b=E.vis(s);E.addMod(h,{str:2});d=diff(s,b);ok(d.length===1&&d[0].k==="stat"&&d[0].t===h.uid&&d[0].s==="str"&&d[0].v===2,"a Strength buff: stat event on that Hero, +2");
  b=E.vis(s);E.addMod(g,{def:-1});d=diff(s,b).filter(e=>e.k==="stat"&&e.t===g.uid&&e.s==="def");{const mv=E.heroStats(s,g).def-b.u[g.uid].def;ok(mv===0?d.length===0:(d.length===1&&d[0].v===mv),"a Defense change shows by how much it really moved (none when it can't move, e.g. at 0 Defense)")}
  b=E.vis(s);h.ex=true;d=diff(s,b);ok(d.length===1&&d[0].k==="tag"&&d[0].t===h.uid&&d[0].s==="ex","a Hero exhausted by an ability: tag event");
  ok(diff(s,b,[{k:"atk",a:h.uid,t:g.uid}]).length===0&&diff(s,b,[{k:"play",a:h.uid,id:"Potion",t:[]}]).length===0,"...but not when it attacked or played a card (that already shows)");
  b=E.vis(s);h.ex=false;d=diff(s,b);ok(d.length===1&&d[0].k==="tag"&&d[0].s==="ready","readied mid-round: tag event");
  g.ex=true;b=E.vis(s);s.round++;g.ex=false;const b2=E.vis(s);s.round--;ok(!E.visDiff(b,b2,[]).some(e=>e.k==="tag"&&e.s==="ready"),"everything readying at a new round isn't called out unit by unit");
  b=E.vis(s);h.dead=true;const b3=E.vis(s);h.dead=false;d=E.visDiff(b3,E.vis(s),[]);ok(d.some(e=>e.k==="tag"&&e.t===h.uid&&e.s==="rev"),"a revived Hero: tag event");
  b=E.vis(s);h.guard+=2;d=diff(s,b).filter(e=>e.k==="stat"&&e.s==="guard");ok(d.length===1&&d[0].t===h.uid&&d[0].v===2,"Guard gained: stat event on that Hero, +2");
  b=E.vis(s);h.guard=0;d=diff(s,b).filter(e=>e.k==="stat"&&e.s==="guard");ok(d.length===1&&d[0].v===-2,"Guard used up or cleared: stat event, -2");
  b=E.vis(s);h.st.poison=2;const b4=E.vis(s);h.st.poison=1;d=E.visDiff(b4,E.vis(s),[]).filter(e=>e.k==="st");ok(d.length===1&&d[0].t===h.uid&&d[0].s==="poison"&&d[0].v===-1,"a status counter coming off: st event with a negative amount");
  ok(E.visDiff(b,b4,[]).some(e=>e.k==="st"&&e.v===2)&&!E.visDiff(b,b4,[{k:"st",t:h.uid,s:"poison",v:2}]).some(e=>e.k==="st"),"a status going on is reported once (not again if the engine already said so)");h.st.poison=0;
  b=E.vis(s);h.med=true;d=diff(s,b);ok(d.some(e=>e.k==="tag"&&e.s==="med"),"Meditating: tag event");h.med=false;
  b=E.vis(s);h.lvl++;d=diff(s,b);ok(d.some(e=>e.k==="lvl"&&e.t===h.uid&&e.v===h.lvl)&&!diff(s,b,[{k:"lvl",t:h.uid,v:h.lvl}]).some(e=>e.k==="lvl"),"a level change the engine didn't announce is still reported");
  /* cards between piles */
  b=E.vis(s);const c=p0.hand.pop();p0.disc.push(c);d=diff(s,b);const pd=d.find(e=>e.k==="pile"&&e.z==="disc");
  ok(pd&&pd.pid===0&&pd.v===1&&pd.ids.join()===c.id&&d.some(e=>e.k==="pile"&&e.z==="hand"&&e.v===-1),"a discard: the discard pile gains the card (named: the pile is public) and the hand loses one");
  b=E.vis(s);const c2=p0.hand.pop();p0.disc.push(c2);d=diff(s,b,[{k:"play",pid:0,a:h.uid,id:c2.id,t:[]}]);ok(!d.some(e=>e.k==="pile"),"a card that was played and went to the discard pile isn't reported a second time");
  b=E.vis(s);const m1=p1.lib.pop(),m2=p1.lib.pop();p1.disc.push(m1,m2);d=diff(s,b);ok(d.some(e=>e.k==="pile"&&e.z==="lib"&&e.pid===1&&e.v===-2)&&d.some(e=>e.k==="pile"&&e.z==="disc"&&e.v===2),"a mill: library -2, discard +2");
  b=E.vis(s);p1.lib.push(p1.disc.pop());d=diff(s,b);const pl=d.find(e=>e.k==="pile"&&e.z==="lib");ok(pl&&pl.v===1&&!pl.ids&&d.some(e=>e.k==="pile"&&e.z==="disc"&&e.v===-1),"shuffled back in: library +1 with no card named, discard -1");
  b=E.vis(s);p0.hand.push(p0.lib.pop());ok(!diff(s,b,[{k:"draw",pid:0,v:1}]).some(e=>e.k==="pile"),"a draw the engine announced isn't reported again");
  d=diff(s,b);ok(d.some(e=>e.k==="pile"&&e.z==="hand"&&e.v===1&&!e.ids),"a card reaching a hand some other way: hand +1, card not named");
  b=E.vis(s);p0.exile.push(p0.disc.pop());d=diff(s,b);ok(d.some(e=>e.k==="pile"&&e.z==="exile"&&e.v===1),"exiled: exile +1");
  /* turn flow */
  b=E.vis(s);s.phase="town";d=diff(s,b);ok(d.some(e=>e.k==="phase"&&e.v==="town"),"a new phase: phase event");s.phase="battle";
  b=E.vis(s);s.passed[1]=true;d=diff(s,b);ok(d.length===1&&d[0].k==="pass"&&d[0].pid===1,"a pass: pass event");s.passed[1]=false;
  b=E.vis(s);s.init=1-s.init;d=diff(s,b);ok(d.length===1&&d[0].k==="init"&&d[0].pid===s.init,"initiative changing hands: init event")}

/* 2. equipment and items, on a game that has some */
{let s=null,hA=null;for(let g=0;g<40&&!hA;g++){s=mk(900+g);let k=0;while(!s.over&&k++<1500&&s.round<=8&&!hA){step(s);if(!s.pend.length)s.p.forEach(pl=>pl.heroes.forEach(h=>{if(!hA&&!h.dead&&E.eqList(h).length)hA=h}))}}
  ok(!!hA,"setup: a Hero with equipment was found");
  if(hA){const key=Object.keys(hA.eq).find(k=>hA.eq[k]&&hA.eq[k]!=="2H"),e=hA.eq[key];const other=s.p[1-hA.owner].heroes.find(h=>!h.dead)||s.p[hA.owner].heroes.find(h=>h!==hA);
    let b=E.vis(s);delete hA.eq[key];let d=E.visDiff(b,E.vis(s),[]);let q=d.find(x=>x.k==="eq");ok(q&&q.t===hA.uid&&q.v===-1&&q.name===e.name,"equipment coming off a Hero: eq event, -1, with its name");
    const saved=other.eq[key];other.eq[key]=e;d=E.visDiff(b,E.vis(s),[]);q=d.filter(x=>x.k==="eq");ok(q.length===1&&q[0].t===other.uid&&q[0].from===hA.uid&&q[0].v===1,"equipment taken by another Hero: one eq event that says who has it now and who had it");
    const b2=E.vis(s);if(saved===undefined)delete other.eq[key];else other.eq[key]=saved;hA.eq[key]=e;d=E.visDiff(b,E.vis(s),[]);ok(!d.some(x=>x.k==="eq"),"back where it was: nothing to report");
    b=E.vis(s);delete hA.eq[key];s.fxN=(s.fxN||0)+1;s.fx=(s.fx||[]).concat([{n:s.fxN,k:"destroy",id:e.id||null,name:e.name,kind:"equip",pid:hA.owner}]);d=E.visDiff(b,E.vis(s),[]);
    ok(!d.some(x=>x.k==="eq"),"destroyed equipment already gets the DESTROYED pop-up, so it isn't reported twice");hA.eq[key]=e;
    /* inventory: an open item and a face-down card */
    const pl=s.p[0],op=s.p[1];b=E.vis(s);const it={uid:"zz1",kind:"card",fd:false,id:"Potion",name:"Potion",owner:0};pl.inv.push(it);d=E.visDiff(b,E.vis(s),[]);q=d.find(x=>x.k==="inv");
    ok(q&&q.pid===0&&q.v===1&&q.id==="Potion","an item entering an inventory: inv event with the item");
    b=E.vis(s);pl.inv.splice(pl.inv.indexOf(it),1);op.inv.push(it);d=E.visDiff(b,E.vis(s),[]);q=d.filter(x=>x.k==="inv");ok(q.length===1&&q[0].pid===1&&q[0].from===0&&q[0].id==="Potion","an item taken by the other player: one inv event, from one inventory to the other");
    b=E.vis(s);const fd={uid:"zz2",kind:"card",fd:true,id:"Larceny",name:"Larceny",owner:1};op.inv.push(fd);d=E.visDiff(b,E.vis(s),[]);q=d.find(x=>x.k==="inv");
    ok(q&&q.v===1&&q.id===null&&q.name===null&&!JSON.stringify(d).includes("Larceny")&&!JSON.stringify(d).includes("zz2")&&!JSON.stringify(E.vis(s).p[1].inv).includes("Larceny"),"a face-down card entering an inventory: the event (and the summary) say only that a card did")}}

/* 3. whole games: every visible change has an event, amounts add up, and a redacted view gives the same events */
const CAT={};const cov=(cat,c,why)=>{const t=CAT[cat]||(CAT[cat]={n:0,miss:0,why:""});t.n++;if(!c){t.miss++;if(!t.why)t.why=why||""}};
let acts=0,extra=0,guardSeen=0;const made={};
for(let g=0;g<40;g++){const s=mk(5000+g);let k=0;
  while(!s.over&&k++<2500&&s.round<=14){
    const b=E.vis(s),n0=s.evN||0,vb=[0,1,-1].map(v=>g%4===0?E.vis(E.redact(s,v)):null);
    if(!step(s))break;acts++;const a=E.vis(s),evs=(s.ev||[]).filter(e=>e.n>n0);if((s.evN||0)-n0!==evs.length)continue; /* the ring dropped some: skip */
    const d=E.visDiff(b,a,evs),all=evs.concat(d);extra+=d.length;d.forEach(e=>made[e.k]=(made[e.k]||0)+1);const has=(kk,f)=>all.some(e=>e.k===kk&&(!f||f(e)));
    ok(d.every(e=>e&&typeof e.k==="string"&&e.n===undefined),"the extra events have a kind and no number of their own");
    /* amounts add up: gold and Aura per player; Strength, Defense and maximum HP per unit that was there before and after */
    a.p.forEach((pa,pid)=>{const pb=b.p[pid];
      const gsum=d.filter(e=>e.k==="gold").reduce((t,e)=>t+(e.pid===pid?e.v:0)-(e.from===pid?e.v:0),0);ok(pa.gold-pb.gold===gsum,"gold events add up to the change in a player's Gold ("+(pa.gold-pb.gold)+" vs "+gsum+")");
      const asum=d.filter(e=>e.k==="aura"&&e.pid===pid).reduce((t,e)=>t+e.v,0);ok(pa.aura-pb.aura===asum,"aura events add up to the change in a player's Aura");
      /* every pile */
      if(pa.gold!==pb.gold)cov("Gold",has("gold",e=>e.pid===pid||e.from===pid));if(pa.aura!==pb.aura)cov("Aura",has("aura",e=>e.pid===pid));
      if(pa.hand>pb.hand)cov("Cards added to a hand",has("draw",e=>e.pid===pid)||has("pile",e=>e.pid===pid&&e.z==="hand"));
      if(pa.hand<pb.hand)cov("Cards leave a hand",has("play",e=>e.pid===pid)||has("pile",e=>e.pid===pid&&e.z==="hand"));
      if(pa.lib!==pb.lib)cov("Library changes",has("draw",e=>e.pid===pid)||has("play",e=>e.pid===pid)||has("pile",e=>e.pid===pid&&e.z==="lib"));
      if(pa.disc.length>pb.disc.length)cov("Cards go to a discard pile",has("play",e=>e.pid===pid)||a.fx.some(f=>f.n>b.fxN)||has("pile",e=>e.pid===pid&&e.z==="disc"));
      if(pa.disc.length<pb.disc.length)cov("Cards leave a discard pile",has("pile",e=>e.pid===pid&&e.z==="disc")||has("play",e=>e.pid===pid));
      ["exile","stall","echo"].forEach(z=>{if(pa[z]!==pb[z])cov("Exile, Stall and Echo piles",has("pile",e=>e.pid===pid&&e.z===z)||(z!=="exile"&&has("play",e=>e.pid===pid)),z)});
      if(pa.passed&&!pb.passed)cov("A player passes",has("pass",e=>e.pid===pid));
      const invNew=pa.inv.filter(x=>!pb.inv.some(y=>y.u===x.u)),invGone=pb.inv.filter(x=>!pa.inv.some(y=>y.u===x.u));
      if(invNew.length)cov("Item or Hidden card enters an inventory",has("play",e=>e.pid===pid)||has("inv",e=>e.pid===pid&&e.v>0));
      if(invGone.length)cov("Item or Hidden card leaves an inventory",a.fx.some(f=>f.n>b.fxN)||has("inv",e=>(e.pid===pid&&e.v<0)||e.from===pid),invGone.map(x=>x.name).join());
      pa.bf.filter(x=>!pb.bf.some(y=>y.u===x.u)).forEach(x=>cov("Summon or Pillar enters the battlefield",has("sum",e=>e.t===x.u)||has("ent",e=>e.t===x.u)));
      pb.bf.filter(x=>!pa.bf.some(y=>y.u===x.u)).forEach(x=>cov("Summon or Pillar leaves the battlefield",a.fx.some(f=>f.n>b.fxN)||has("gone",e=>e.t===x.u)||!!a.u[x.u]))});
    if(a.phase!==b.phase)cov("Phase change",has("phase"));if(a.init!==b.init)cov("Initiative changes hands",has("init"));
    for(const u in b.u){const x=b.u[u],y=a.u[u];if(!y)continue;
      if(!x.dead&&!y.dead){const hh=u2=>{let r=null;s.p.forEach(pl=>pl.heroes.forEach(q=>{if(q.uid===u2)r=q}));return r},hero=hh(u);
        if(hero){const gsum=d.filter(e=>e.k==="stat"&&e.t===u&&e.s==="guard").reduce((t,e)=>t+e.v,0);ok((hero.guard|0)+(hero.eqGuard|0)-x.guard===gsum,"stat events add up to the change in Guard ("+x.name+")");if(gsum)guardSeen++}
        ["str","def","max"].forEach(f=>{const sum=d.filter(e=>e.k==="stat"&&e.t===u&&e.s===(f==="max"?"hp":f)).reduce((t,e)=>t+e.v,0);ok(y[f]-x[f]===sum,"stat events add up to the change in "+f+" ("+x.name+": "+(y[f]-x[f])+" vs "+sum+")")});
        if(y.str!==x.str||y.def!==x.def||y.max!==x.max)cov("Strength, Defense or maximum HP changes",has("stat",e=>e.t===u))}
      if(x.dead&&!y.dead)cov("Hero revived",has("tag",e=>e.t===u&&e.s==="rev"));
      if(y.lvl!==x.lvl)cov("Level changes",has("lvl",e=>e.t===u));
      if(!x.ex&&y.ex&&!y.dead)cov("Unit becomes Exhausted",has("atk",e=>e.a===u||(e.b||[]).includes(u))||has("play",e=>e.a===u)||has("tag",e=>e.t===u&&e.s==="ex"));
      if(x.ex&&!y.ex&&a.round===b.round&&!y.dead)cov("Unit readied mid-round",has("tag",e=>e.t===u&&e.s==="ready"));
      for(const kk in y.st){const dd=(y.st[kk]||0)-(x.st[kk]||0);if(dd&&!y.dead)cov(dd>0?"Status counter added":"Status counter removed",has("st",e=>e.t===u&&e.s===kk&&(dd>0?e.v>0:e.v<0)))}
      if(x.kind==="hero"){y.eq.filter(e=>!x.eq.some(z=>z.u===e.u)).forEach(e=>cov("Equipment attached to a Hero",has("play",q=>q.a===u&&q.id===e.id)||has("eq",q=>q.t===u&&q.v>0)));
        x.eq.filter(e=>!y.eq.some(z=>z.u===e.u)).forEach(e=>cov("Equipment removed from a Hero",a.fx.some(f=>f.n>b.fxN)||has("eq",q=>(q.t===u&&q.v<0)||q.from===u)));
        if(y.eq.some(e=>e.up&&x.eq.some(z=>z.u===e.u&&!z.up)))cov("Equipment upgraded",has("tag",e=>e.t===u&&e.s==="up"))}
      if(y.ench.join()!==x.ench.join()&&!y.dead)cov("Enchantment or curse attached or removed",has("ench",e=>e.t===u)||has("play"));
      if(y.med!==x.med)cov("Meditating starts or ends",has("tag",e=>e.t===u&&(e.s==="med"||e.s==="wake")));
      if(y.pid!==x.pid)cov("Control of a unit changes",has("tag",e=>e.t===u&&e.s==="ctrl"))}
    /* a guest's or spectator's redacted view must give the same extra events as the real game */
    if(vb[0])[0,1,-1].forEach((v,i)=>{const dv=E.visDiff(vb[i],E.vis(E.redact(s,v)),evs);
      ok(JSON.stringify(dv)===JSON.stringify(d),"a redacted view gives the same events as the real game (viewer "+v+": "+kinds(dv).slice(0,80)+" vs "+kinds(d).slice(0,80)+")")});
    /* nothing hidden is named */
    const hidden=new Set();s.p.forEach(pl=>{pl.hand.concat(pl.lib).forEach(c=>hidden.add(c.uid));pl.inv.forEach(o=>{if(o.fd)hidden.add(o.uid);(o.under||[]).forEach(c=>hidden.add(c.uid))})});
    const named=JSON.stringify(d).match(/"o\d+"/g)||[];ok(!named.some(q=>hidden.has(q.slice(1,-1))),"no extra event points at a hidden card")}}
ok(acts>5000,"setup: enough actions were checked ("+acts+")");
Object.keys(CAT).sort().forEach(c=>ok(CAT[c].miss===0,"every time it happens, there is an event: "+c+" ("+CAT[c].miss+" of "+CAT[c].n+" had none"+(CAT[c].why?"; e.g. "+CAT[c].why:"")+")"));
["Gold","Aura","Strength, Defense or maximum HP changes","Unit becomes Exhausted","Phase change","A player passes","Initiative changes hands","Cards go to a discard pile","Equipment attached to a Hero","Equipment removed from a Hero","Item or Hidden card leaves an inventory"].forEach(c=>ok(CAT[c]&&CAT[c].n>20,"setup: the games included: "+c+" ("+(CAT[c]?CAT[c].n:0)+")"));

console.log(fails?`${fails} of ${n} checks FAILED`:`PASS vis_events (${n} checks, ${acts} actions, ${extra} extra events: ${Object.keys(made).sort().map(k=>k+" "+made[k]).join(", ")})`);process.exit(fails?1:0);
