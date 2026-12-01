/* Update 63 (Dec 1, 2026): Armed equips from inventory for free, Blademaster's Choice new modes, Second Wind, Ritual of Fang deprecated, Viper Fang Dagger equipment card (Poisonous 1 only when upgraded). Run: node tests/u63_cards.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n")+"\n;globalThis.__DEP=typeof DEPRECATED_CARDS!=='undefined'?DEPRECATED_CARDS:[];",ctx);
const E=ctx.CQE,S=ctx.CQ_SCRIPTS;let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log("FAIL:",m)}};
const filler={Potion:3,Antidote:3,Humble:3,Inspiration:3};const idOf=n=>Object.keys(E.DB).find(k=>E.DB[k].name===n);
const s=E.newGame({seed:9,players:[{name:"A",deck:{name:"A",heroes:["h:Dark Fang","h:Bar-Bear Ian","h:Venom Dancer"],cards:filler}},{name:"B",deck:{name:"B",heroes:["h:Fury Titan","h:Divine Knight","h:Hexcaster"],cards:filler}}]});
E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});
const [fang,barb,dancer]=s.p[0].heroes;const run=(name,actor,targets,modes)=>{const sc=S[name];const c=E.mkCtx(s,0,actor,E.DB[idOf(name)],{uid:"x",id:idOf(name),owner:0},(targets||[]).map(o=>o&&o.uid));c.modes=modes;sc.run.call(sc,c)};
/* Armed */
{const d=E.makeEqToken(s,0,"Dagger");s.p[0].inv.push(d);const aura=s.p[0].aura;run("Armed",fang,[d,dancer]);
 ok(E.eqList(dancer).includes(d),"Armed equips the inventory Dagger to the Rogue");ok(!s.p[0].inv.includes(d),"it leaves the inventory");ok(s.p[0].aura===aura,"no Aura paid")}
/* Armed respects class: a Barbarian can't take a Rogue Dagger even if targeted */
{const d=E.makeEqToken(s,0,"Dagger");s.p[0].inv.push(d);run("Armed",fang,[d,barb]);ok(s.p[0].inv.includes(d)&&!E.eqList(barb).includes(d),"class restriction still applies")}
ok(/from your inventory/.test(E.DB[idOf("Armed")].rules),"Armed text");
/* Blademaster's Choice: +2 STR and stealth */
{const st0=E.str(s,dancer);run("Blademaster's Choice",fang,[dancer,dancer],[1,2]);ok(E.str(s,dancer)===st0+2,"+2 STR");ok(E.stealth(s,dancer),"stealth")}
{s.p[1].gold=5;s.p[0].gold=0;run("Blademaster's Choice",fang,[],[0]);ok(s.p[0].gold===2&&s.p[1].gold===3,"steals 2 gold")}
/* Second Wind */
{barb.ex=true;run("Second Wind",fang,[barb]);ok(!barb.ex,"readies");ok(barb.fl.loseCtrlRound===s.round,"HP can't drop below 1 this turn");ok(/^Ready target enraged Barbarian/.test(E.DB[idOf("Second Wind")].rules),"new Second Wind text")}
/* Ritual of Fang deprecated; Viper Fang Dagger equipment */
ok(ctx.__DEP.some(r=>r[1]==="Ritual of Fang"),"Ritual of Fang deprecated");
{const id=idOf("Viper Fang Dagger");const d=E.DB[id];ok(d&&d.type==="Equipment"&&d.cls==="Rogue"&&String(d.cost)==="1","Viper Fang Dagger is a 1 Aura Rogue equipment");
 const e=E.eqObjFromCard(s,0,{uid:"vf",id,owner:0});E.equipTo(s,dancer,e);const p0=E.poisonous(s,dancer);s.upg=s.upg||{};s.upg[e.uid]=4;const p1=E.poisonous(s,dancer);
 ok(p1===p0+1,"upgraded side adds Poisonous 1 ("+p0+"→"+p1+")");ok(E.str(s,dancer)>=1,"gives Strength")}
console.log(`Update 63: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
