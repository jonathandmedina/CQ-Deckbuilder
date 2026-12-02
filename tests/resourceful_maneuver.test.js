/* Dec 1: Resourceful Maneuver asks which Dagger in your discard pile to equip to the target Rogue. Run: node tests/resourceful_maneuver.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,S=ctx.CQ_SCRIPTS;const f={Potion:3,Antidote:3,Humble:3,Inspiration:3};
const s=E.newGame({seed:5,players:[{name:"A",deck:{name:"A",heroes:["h:Dark Fang","h:Venom Dancer","h:Valdo Sticky Fingers"],cards:f}},{name:"B",deck:{name:"B",heroes:["h:Fury Titan","h:Divine Knight","h:Hexcaster"],cards:f}}]});
E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});const [fang,vd]=s.p[0].heroes;
s.p[0].disc.push({uid:"d1",id:"Dagger of Riverstead",owner:0},{uid:"d2",id:"Long Dagger",owner:0});
const c=E.mkCtx(s,0,fang,E.DB["Resourceful Maneuver"],{uid:"x",id:"Resourceful Maneuver",owner:0},[vd.uid]);S["Resourceful Maneuver"].run.call(S["Resourceful Maneuver"],c);
const pr=s.pend[0];let ok=pr&&pr.type==="ask"&&pr.opts.length===2;const i=pr.opts.findIndex(o=>o.label==="Long Dagger");ok=ok&&E.act(s,0,{type:"ask",i}).ok&&E.eqList(vd).some(e=>e.name==="Long Dagger")&&s.p[0].disc.some(x=>x.id==="Dagger of Riverstead");console.log(ok?"Resourceful Maneuver: ok":"Resourceful Maneuver: FAIL");process.exit(ok?0:1);
