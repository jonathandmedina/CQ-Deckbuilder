/* Update 69 (Dec 9, 2026): 2-Strength Rogues to 1 Strength; Snaremaster Orrin L3 wounds; Thornwatch Lurker needs every slot to hold a card (any card);
   Deadfall loses Piercing; Trip Line choose one (draw / target party discards); new Trap Flush Out (abide); trap text starts with its trigger. Run: node tests/u69_cards.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n")+"\n;globalThis.__RAW=RAW_CARDS;globalThis.__H=RAW_HEROES;",ctx);
const E=ctx.CQE;let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log("FAIL:",m)}};
const filler={Potion:3,Antidote:3,Humble:3,Inspiration:3};const idOf=n=>Object.keys(E.DB).find(k=>E.DB[k].name===n);
const mk=(bHeroes)=>{const s=E.newGame({seed:4,players:[{name:"A",deck:{name:"A",heroes:["h:Fury Titan","h:Dark Channeler","h:Venom Dancer"],cards:filler}},{name:"B",deck:{name:"B",heroes:bHeroes||["h:Wild Archer","h:Hawkeye","h:Veteran Bowman"],cards:filler}}]});
  E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});E.act(s,0,{type:"dawnDone"});E.act(s,1,{type:"dawnDone"});s.prio=0;s.init=0;s.p[0].aura=10;s.p[1].aura=10;s.p[1].inv=[];return s};
let n=0;const card=(s,pid,name,fd)=>{const o={uid:"t"+(n++),id:idOf(name),kind:"card",fd:fd!==false,name,owner:pid,ctr:{}};s.p[pid].inv.push(o);return o};
const reveal=(s,uid,m)=>{const o=E.options(s,1).find(x=>x.type==="reveal"&&x.uid===uid);ok(!!o,"can reveal "+m);return o?E.act(s,1,o):{ok:false}};
const decline=s=>{let g=0;while(s.pend.length&&s.pend[0].type==="window"&&g++<5)E.act(s,s.pend[0].pid,{type:"decline"})};
const L=s=>s.log.map(l=>l.m).join("\n");
/* Rogues */
["Dark Fang","Night Stalker","Valdo Sticky Fingers","Whisper Knife"].forEach(nm=>{const h=ctx.__H.find(r=>r[0]===nm);ok(h&&h[2]==="1","Rogue "+nm+" has 1 Strength")});
ok(!ctx.__H.some(r=>r[1]==="Rogue"&&r[2]==="2"),"no 2-Strength Rogue left");
/* data */
ok(!/Piercing/.test(E.DB[idOf("Deadfall")].rules),"Deadfall has no Piercing");
ok(/choose one/.test(E.DB[idOf("Trip Line")].rules)&&/Target party discards a card/.test(E.DB[idOf("Trip Line")].rules),"Trip Line text");
{const d=E.DB[idOf("Flush Out")];ok(d&&d.sup==="Hidden"&&d.sub==="Trap"&&d.cls==="Ranger"&&/^3\{A\}: When an enemy abides, exhaust it\.$/.test(d.rules),"Flush Out data")}
/* design rule: every live Trap's effect starts with its trigger ("When ...") */
ctx.__RAW.filter(r=>r[5]==="Trap").forEach(r=>ok(/^\d+\{A\}: When /.test(r[7]),"Trap starts with its trigger: "+r[1]));
/* Deadfall: no Piercing (3 cards vs 1 Defense target) */
{const s=mk();card(s,1,"Potion");card(s,1,"Antidote");const tr=card(s,1,"Deadfall");const att=s.p[0].heroes[0];E.addMod(att,{def:5});const tg=s.p[1].heroes[0];
 E.act(s,0,{type:"attack",att:att.uid,targets:[tg.uid]});const hp0=E.hp(s,att);reveal(s,tr.uid,"Deadfall");decline(s);ok(hp0-E.hp(s,att)===0,"no damage through 5 Defense (no Piercing)")}
/* Trip Line: draw */
{const s=mk();const tl=card(s,1,"Trip Line");const h0=s.p[1].hand.length;E.act(s,0,{type:"attack",att:s.p[0].heroes[0].uid,targets:[s.p[1].heroes[0].uid]});reveal(s,tl.uid,"Trip Line");
 const q=s.pend[0];ok(q&&q.type==="ask"&&q.op==="tripLine","Trip Line asks");E.act(s,1,{type:"ask",i:0});ok(s.p[1].hand.length===h0+1,"you draw a card")}
/* Trip Line: target party discards (their choice) */
{const s=mk();const tl=card(s,1,"Trip Line");const h0=s.p[0].hand.length;E.act(s,0,{type:"attack",att:s.p[0].heroes[0].uid,targets:[s.p[1].heroes[0].uid]});reveal(s,tl.uid,"Trip Line");
 E.act(s,1,{type:"ask",i:1});const q=s.pend[0];ok(q&&q.pid===0,"the opposing party chooses the discard");if(q){const r=E.act(s,0,{type:"choose",picks:[q.cards[0]]});ok(r.ok,"discard chosen "+(r.err||""))}ok(s.p[0].hand.length===h0-1,"A discarded a card")}
/* Thornwatch Lurker: any card in every slot (face up counts) */
{const s=mk(["h:Thornwatch Lurker","h:Wild Archer","h:Hawkeye"]);const bt=card(s,1,"Bear Trap");card(s,1,"Serrated Arrow",false);card(s,1,"Potion",false);card(s,1,"Antidote",false);s.p[1].heroes.forEach(h=>h.ex=true);
 E.act(s,0,{type:"attack",att:s.p[0].heroes[0].uid,targets:[s.p[1].heroes[1].uid]});ok(E.options(s,1).some(o=>o.type==="reveal"&&o.uid===bt.uid),"exhausted Lurker reveals with a full inventory of mixed cards")}
/* Snaremaster Orrin L3: Wound the enemy, even for a non-damage Trap */
{const s=mk(["h:Snaremaster Orrin","h:Wild Archer","h:Hawkeye"]);s.p[1].heroes[0].lvl=3;const sn=card(s,1,"Snare");const att=s.p[0].heroes[0];const w0=att.st.wound||0;
 E.act(s,0,{type:"attack",att:att.uid,targets:[s.p[1].heroes[1].uid]});reveal(s,sn.uid,"Snare (Orrin L3)");decline(s);ok((att.st.wound||0)===w0+1,"Snare also Wounds the attacker");ok(/Snaremaster Orrin: .* is Wounded/.test(L(s)),"logged")}
/* Flush Out: an enemy that Abides is exhausted */
{const s=mk();const fo=card(s,1,"Flush Out");const opt=E.options(s,0).find(o=>o.type==="step");ok(!!opt,"A can Abide");const r=E.act(s,0,opt);ok(r.ok,"abide "+(r.err||""));
 const w=s.pend[0];ok(w&&w.type==="window"&&w.pid===1,"B gets a window on Abide");const actor=s.p[0].heroes.find(h=>h.fl.stepped===s.round);reveal(s,fo.uid,"Flush Out");decline(s);
 ok(actor&&actor.ex,"the Abiding enemy is exhausted");ok(s.p[1].aura===7,"paid 3 Aura")}
{const s=mk();const opt=E.options(s,0).find(o=>o.type==="step");E.act(s,0,opt);ok(!s.pend.some(p=>p.type==="window"),"no window when B has nothing to reveal")}
console.log(`Update 69: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
