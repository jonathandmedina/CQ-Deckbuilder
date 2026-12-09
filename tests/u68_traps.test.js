/* Update 68 (Dec 7, 2026): Frailty deprecated; Power Vacuum and Sphere of Hindrance Legendary; Ranger Traps Tripwire Volley, Hunter's Net, Deadfall, Trip Line;
   Heroes Thornwatch Lurker and Snaremaster Orrin; Generic tactic No Surprises. Run: node tests/u68_traps.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n")+"\n;globalThis.__DEP=DEPRECATED_CARDS;globalThis.__RAW=RAW_CARDS;",ctx);
const E=ctx.CQE;let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log("FAIL:",m)}};
const filler={Potion:3,Antidote:3,Humble:3,Inspiration:3};const idOf=n=>Object.keys(E.DB).find(k=>E.DB[k].name===n);
const mk=(bHeroes)=>{const s=E.newGame({seed:4,players:[{name:"A",deck:{name:"A",heroes:["h:Fury Titan","h:Dark Channeler","h:Venom Dancer"],cards:filler}},{name:"B",deck:{name:"B",heroes:bHeroes||["h:Forest Scout","h:Wild Archer","h:Hawkeye"],cards:filler}}]});
  E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});E.act(s,0,{type:"dawnDone"});E.act(s,1,{type:"dawnDone"});s.prio=0;s.init=0;s.p[0].aura=10;s.p[1].aura=10;s.p[1].inv=[];return s};
let n=0;const card=(s,pid,name,fd)=>{const o={uid:"t"+(n++),id:idOf(name),kind:"card",fd:fd!==false,name,owner:pid,ctr:{}};s.p[pid].inv.push(o);return o};
const attack=(s,ai,ti)=>{const att=s.p[0].heroes[ai||0],tgt=s.p[1].heroes[ti||0];const r=E.act(s,0,{type:"attack",att:att.uid,targets:[tgt.uid]});ok(r.ok,"attack "+(r.err||""));return{att,tgt}};
const reveal=(s,uid,m)=>{const o=E.options(s,1).find(x=>x.type==="reveal"&&x.uid===uid);ok(!!o,"can reveal "+m);return o?E.act(s,1,o):{ok:false}};
const decline=s=>{let g=0;while(s.pend.length&&s.pend[0].type==="window"&&g++<5)E.act(s,s.pend[0].pid,{type:"decline"})};
const L=s=>s.log.map(l=>l.m).join("\n");
/* data */
ok(ctx.__DEP.some(r=>r[1]==="Frailty")&&!ctx.__RAW.some(r=>r[1]==="Frailty"),"Frailty deprecated");
["Power Vacuum","Sphere of Hindrance"].forEach(nm=>{const r=ctx.__RAW.find(x=>x[1]===nm);ok(r&&r[0]===1&&r[3]==="Legendary",nm+" is Legendary, 1 copy")});
["Tripwire Volley","Hunter's Net","Deadfall","Trip Line"].forEach(nm=>{const d=E.DB[idOf(nm)];ok(d&&d.sup==="Hidden"&&d.sub==="Trap"&&d.cls==="Ranger",nm+" is a Ranger Hidden Trap")});
ok(E.DB[idOf("No Surprises")]&&E.DB[idOf("No Surprises")].cls==="Generic","No Surprises is Generic");
["Thornwatch Lurker","Snaremaster Orrin"].forEach(nm=>{const h=E.DB["h:"+nm];ok(h&&h.cls==="Ranger","hero "+nm)});
/* Hunter's Net: Fatigue the attacking hero */
{const s=mk();const tr=card(s,1,"Hunter's Net");const{att}=attack(s);reveal(s,tr.uid,"Hunter's Net");decline(s);ok((att.fat||0)>=1,"attacker Fatigued");ok(s.p[1].aura===8,"paid 2 Aura")}
/* Deadfall: 1 per inventory card incl. itself, Piercing 1 */
{const s=mk();card(s,1,"Potion");card(s,1,"Antidote");const tr=card(s,1,"Deadfall");const{att}=attack(s);const hp0=E.hp(s,att);reveal(s,tr.uid,"Deadfall");decline(s);
 ok(hp0-E.hp(s,att)>=3,"Deadfall deals 3 (3 cards): "+(hp0-E.hp(s,att)));ok(/Deadfall: 3 damage/.test(L(s)),"logged 3")}
/* Trip Line (Update 69 text): choose one, then another Trap without exhausting a Hero */
{const s=mk();const tl=card(s,1,"Trip Line");const bt=card(s,1,"Bear Trap");s.p[1].heroes.forEach((h,i)=>{if(i>0)h.ex=true});
 const{att}=attack(s);const hp0=E.hp(s,att);reveal(s,tl.uid,"Trip Line");while(s.pend[0]&&s.pend[0].type==="ask")E.act(s,1,{type:"ask",i:0});ok(s.p[1].heroes.every(h=>h.ex),"all B heroes exhausted after Trip Line");
 reveal(s,bt.uid,"Bear Trap with no ready hero");ok(/without exhausting a Hero \(Trip Line\)/.test(L(s)),"free reveal logged");decline(s);ok(hp0-E.hp(s,att)>=3,"Bear Trap hit")}
/* without Trip Line, no reveal when every hero is exhausted */
{const s=mk();const bt=card(s,1,"Bear Trap");s.p[1].heroes.forEach(h=>h.ex=true);attack(s);ok(!E.options(s,1).some(o=>o.type==="reveal"),"no reveal with all heroes exhausted")}
/* Thornwatch Lurker: reveals Traps while exhausted when every slot is face down */
{const s=mk(["h:Thornwatch Lurker","h:Wild Archer","h:Hawkeye"]);const bt=card(s,1,"Bear Trap");card(s,1,"Potion");card(s,1,"Snare");card(s,1,"Antidote");s.p[1].heroes.forEach(h=>h.ex=true);
 attack(s);const rv=E.options(s,1).filter(o=>o.type==="reveal");ok(rv.length>0&&rv.every(o=>o.hero===s.p[1].heroes[0].uid),"exhausted Lurker can reveal with a full face-down inventory");}
{const s=mk(["h:Thornwatch Lurker","h:Wild Archer","h:Hawkeye"]);card(s,1,"Bear Trap");card(s,1,"Potion");s.p[1].heroes.forEach(h=>h.ex=true);attack(s);ok(!E.options(s,1).some(o=>o.type==="reveal"),"not with an empty slot")}
{const s=mk(["h:Thornwatch Lurker","h:Wild Archer","h:Hawkeye"]);s.p[1].heroes[0].lvl=3;["Potion","Snare","Antidote","Bear Trap"].forEach(x=>card(s,1,x));const h0=s.p[1].hand.length;s.pend=[];
 E.doDawn(s);ok(/Thornwatch Lurker: every inventory slot/.test(L(s))&&s.p[1].hand.length===h0+2,"Lurker L3 draws (plus the Dawn draw) at Dawn with a full face-down inventory");
 const s2=mk(["h:Thornwatch Lurker","h:Wild Archer","h:Hawkeye"]);s2.p[1].heroes[0].lvl=3;["Potion","Snare"].forEach(x=>card(s2,1,x));s2.pend=[];E.doDawn(s2);ok(!/Thornwatch Lurker: every/.test(L(s2)),"no draw with empty slots")}
/* Snaremaster Orrin: Trap goes back face down once per round; L3 +1 damage */
{const s=mk(["h:Snaremaster Orrin","h:Wild Archer","h:Hawkeye"]);const bt=card(s,1,"Bear Trap");const{att}=attack(s);const hp0=E.hp(s,att);reveal(s,bt.uid,"Bear Trap (Orrin)");decline(s);
 ok(s.p[1].inv.includes(bt)&&bt.fd,"Bear Trap back face down");ok(!s.p[1].disc.some(c=>c.uid===bt.uid),"not discarded");
 s.pend=[];s.prio=0;s.p[1].heroes[1].ex=false;const att2=s.p[0].heroes[1];E.act(s,0,{type:"attack",att:att2.uid,targets:[s.p[1].heroes[1].uid]});reveal(s,bt.uid,"Bear Trap again");decline(s);
 ok(!s.p[1].inv.includes(bt),"second time the same round it's discarded")}
{const s=mk(["h:Snaremaster Orrin","h:Wild Archer","h:Hawkeye"]);s.p[1].heroes[0].lvl=3;const bt=card(s,1,"Bear Trap");const{att}=attack(s);const hp0=E.hp(s,att);const w0=att.st.wound||0;reveal(s,bt.uid,"Bear Trap L3");decline(s);ok(hp0-E.hp(s,att)===3&&(att.st.wound||0)===w0+1,"Orrin L3 (Update 69): Bear Trap deals 3 and Wounds the attacker")}
/* Tripwire Volley: the revealing Ranger activates an Arrow, paying its cost, without another exhaust */
{const s=mk();const tv=card(s,1,"Tripwire Volley");const ar=card(s,1,"Serrated Arrow",false);const{att}=attack(s,0,1);const hp0=E.hp(s,att);const a0=s.p[1].aura;
 reveal(s,tv.uid,"Tripwire Volley");let q=s.pend[0];ok(q&&q.type==="ask"&&q.op==="volleyPick","asks which Arrow");E.act(s,1,{type:"ask",i:0});
 q=s.pend[0];ok(q&&q.type==="ask"&&q.op==="volleyTgt","asks the Arrow's target");const ti=q?q.opts.findIndex(o=>o.v===att.uid):-1;E.act(s,1,{type:"ask",i:Math.max(0,ti)});decline(s);
 ok(hp0-E.hp(s,att)>=3,"Arrow hit the attacker ("+(hp0-E.hp(s,att))+")");ok(s.p[1].disc.some(c=>c.uid===ar.uid),"Arrow discarded");ok(a0-s.p[1].aura===2,"paid 1 + 1 Aura");
 ok(s.p[1].heroes.filter(h=>h.ex).length===1,"only the revealing Ranger is exhausted")}
{const s=mk();card(s,1,"Tripwire Volley");attack(s);ok(!E.options(s,1).some(o=>o.type==="reveal"),"Tripwire Volley needs an Arrow")}
/* No Surprises */
{const s=mk();const fdc=card(s,1,"Bear Trap");s.p[0].hand.push({uid:"ns",id:idOf("No Surprises"),owner:0});const r=E.act(s,0,{type:"play",uid:"ns",targets:[fdc.uid]});ok(r.ok,"No Surprises played "+(r.err||""));decline(s);
 ok(!s.p[1].inv.includes(fdc),"face-down card destroyed");ok(s.p[1].disc.some(c=>c.uid===fdc.uid),"to the discard pile")}
{const s=mk();const up=card(s,1,"Serrated Arrow",false);const c=E.candidates(s,0,ctx.CQ_SCRIPTS["No Surprises"].t[0],{});ok(!c.includes(up.uid),"can't target a face-up card")}
/* Forest Scout: first Trap each turn triggers twice; L3 every Trap */
{const s=mk(["h:Forest Scout","h:Wild Archer","h:Hawkeye"]);const b1=card(s,1,"Bear Trap");const b2=card(s,1,"Bear Trap");const{att}=attack(s,0,1);const hp0=E.hp(s,att);reveal(s,b1.uid,"Bear Trap (Scout)");decline(s);
 ok(hp0-E.hp(s,att)===6,"first Trap triggers twice: 6 damage ("+(hp0-E.hp(s,att))+")");
 s.pend=[];s.prio=0;const att2=s.p[0].heroes[1];const hp1=E.hp(s,att2);E.act(s,0,{type:"attack",att:att2.uid,targets:[s.p[1].heroes[2].uid]});reveal(s,b2.uid,"second Bear Trap");decline(s);ok(hp1-E.hp(s,att2)===3,"second Trap the same turn once ("+(hp1-E.hp(s,att2))+")")}
{const s=mk(["h:Forest Scout","h:Wild Archer","h:Hawkeye"]);s.p[1].heroes[0].lvl=3;s.p[1].fl.scoutRound=s.round;const b1=card(s,1,"Bear Trap");const{att}=attack(s,0,1);const hp0=E.hp(s,att);reveal(s,b1.uid,"Bear Trap (Scout L3)");decline(s);ok(hp0-E.hp(s,att)===6,"L3: every Trap triggers twice")}
{const s=mk(["h:Forest Scout","h:Wild Archer","h:Hawkeye"]);const sn=card(s,1,"Snare");attack(s,0,1);reveal(s,sn.uid,"Snare (Scout)");ok((L(s).match(/attacker gets -3 STR/g)||[]).length===2,"Snare triggers twice")}
console.log(`Update 68: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
