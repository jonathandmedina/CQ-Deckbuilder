/* Update 59: Deeg's Choice's "next Arrow costs 1 less" lasts only this turn (cleared at Dusk). Run: node tests/u59_deeg_choice.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,AI=ctx.CQAI;const ui=fs.readFileSync(path.join(A,"play-ui.js"),"utf8");
const ST=vm.runInNewContext("("+ui.match(/const STARTERS=(\[[\s\S]*?\]);/)[1]+")"),SL=vm.runInNewContext("("+ui.match(/const STARTER_LISTS=(\[[\s\S]*?\]);\nfunction starterDeck/)[1]+")");
const deck=i=>({name:ST[i].name,heroes:ST[i].heroes.map(n=>"h:"+n),cards:Object.assign({},SL[i])});
const s=E.newGame({seed:77,players:[{name:"A",ai:true,deck:deck(0)},{name:"B",ai:true,deck:deck(1)}]});
let g=0;while(s.phase!=="battle"&&g++<200){const pr=s.pend[0];const pid=pr?pr.pid:[0,1].find(p=>AI.choose(s,p));if(pid==null)break;E.act(s,pid,AI.choose(s,pid))}
s.p[0].fl.arrowDisc=1;const r0=s.round;let ok=true;
g=0;while(s.round===r0&&!s.over&&g++<5000){let mv=false;for(const pid of[0,1]){const pr=s.pend[0];const who=pr?pr.pid:pid;const x=AI.choose(s,who);if(!x)continue;E.act(s,who,x);mv=true;break}if(!mv)break}
if(s.p[0].fl.arrowDisc){ok=false;console.log("FAIL: discount carried into round",s.round)}
const txt=E.DB["Deeg's Choice"]||Object.values(E.DB).find(d=>d.name==="Deeg's Choice");if(!/this turn costs 1 less/.test(txt.rules||"")){ok=false;console.log("FAIL: card text")}
console.log(ok?"u59 Deeg's Choice: ok":"u59: FAIL");process.exit(ok?0:1);
