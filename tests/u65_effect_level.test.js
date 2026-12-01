/* Update 65 (Dec 1): levels gained from effects (On the Job Training, Gauntlets of Growth) draw a card and let you choose the stat at even levels. Run: node tests/u65_effect_level.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE;const filler={Potion:3,Antidote:3,Humble:3,Inspiration:3};
const s=E.newGame({seed:3,players:[{name:"A",deck:{name:"A",heroes:["h:Fury Titan","h:Bar-Bear Ian","h:Rage Brute"],cards:filler}},{name:"B",deck:{name:"B",heroes:["h:Dark Fang","h:Divine Knight","h:Hexcaster"],cards:filler}}]});
E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});const h=s.p[0].heroes[0];h.lvl=1;const hand0=s.p[0].hand.length;
E.effectLevel(s,h,"Test");const pr=s.pend[0];let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log("FAIL:",m)}};ok(pr&&pr.type==="ask"&&pr.op==="lvlStat"&&pr.opts.length===3,"even level asks for a stat");
const i=pr.opts.findIndex(o=>o.v==="def");const def0=h.bon.def;const r=E.act(s,0,{type:"ask",i});ok(r.ok&&h.lvl===2&&h.bon.def-def0===1&&s.p[0].hand.length-hand0===1,"chosen DEF, drew a card");
const h2=s.p[0].heroes[1];h2.lvl=0;const n0=s.p[0].hand.length;E.effectLevel(s,h2,"Test");ok(h2.lvl===1&&s.p[0].hand.length-n0===1&&!s.pend.length,"odd level: no choice, draws");console.log(fail?"u65: FAIL":"u65 effect level: ok");process.exit(fail?1:0);
