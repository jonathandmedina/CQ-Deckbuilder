/* Update 64 (Dec 1, 2026): Barbarian review. Trophy Rack 3, Bruised, Beat Down, Battered, Brutality's Choice, Gleeful Destruction (was Smash and Grab), Scrap Brute, Vigor Amulet. Run: node tests/u64_cards.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n")+"\n;globalThis.__REN=CARD_RENAMES;",ctx);
const E=ctx.CQE,S=ctx.CQ_SCRIPTS;let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log("FAIL:",m)}};
const filler={Potion:3,Antidote:3,Humble:3,Inspiration:3};const idOf=n=>Object.keys(E.DB).find(k=>E.DB[k].name===n);
const s=E.newGame({seed:11,players:[{name:"A",deck:{name:"A",heroes:["h:Scrap Brute","h:Bar-Bear Ian","h:Fury Titan"],cards:filler}},{name:"B",deck:{name:"B",heroes:["h:Dark Fang","h:Divine Knight","h:Hexcaster"],cards:filler}}]});
E.act(s,0,{type:"keep"});E.act(s,1,{type:"keep"});
const [brute,bear,titan]=s.p[0].heroes;const [fang,knight]=s.p[1].heroes;
const run=(name,actor,targets,modes)=>{const sc=S[name];const c=E.mkCtx(s,0,actor,E.DB[idOf(name)],{uid:"x",id:idOf(name),owner:0},(targets||[]).map(o=>o&&o.uid));c.modes=modes;sc.run.call(sc,c)};
ok(E.DB[idOf("Trophy Rack")].cost==="3","Trophy Rack costs 3");
/* Scrap Brute */
{ok(E.DB["h:Scrap Brute"]&&E.DB["h:Scrap Brute"].cls==="Barbarian","Scrap Brute exists");const v0=E.str(s,brute);
 s.p[1].disc.push({uid:"d1",id:idOf("Long Dagger"),owner:1});s.p[0].disc.push({uid:"d2",id:idOf("Great Axe"),owner:0});s.p[0].disc.push({uid:"d3",id:idOf("Potion"),owner:0});
 ok(E.str(s,brute)===v0+2,"Scrap Brute +1 STR per equipment in all discard piles ("+v0+"→"+E.str(s,brute)+")")}
/* Bruised */
{const v0=E.str(s,bear);run("Bruised",bear,[]);ok(E.str(s,bear)===v0+1,"Bruised +1 STR");ok(E.DB[idOf("Bruised")].cost==="0","Bruised 0 Aura")}
/* Battered: with Bruised in the discard pile, +1 STR before the damage */
{s.p[0].disc.push({uid:"b1",id:"Bruised",owner:0});const v0=E.str(s,titan);const hp0=E.hp(s,fang);run("Battered",titan,[fang]);ok(E.str(s,titan)===v0+1,"Battered +1 STR");ok(hp0-E.hp(s,fang)===Math.max(0,v0+1-E.defn(s,fang)),"Battered hits with the bonus")}
/* Brutality's Choice: free equip from inventory */
{const ax=E.eqObjFromCard(s,0,{uid:"ax",id:idOf("Great Axe"),owner:0});s.p[0].inv.push(ax);const aura=s.p[0].aura;run("Brutality's Choice",bear,[ax],[2]);
 ok(E.eqList(bear).includes(ax)&&!s.p[0].inv.includes(ax)&&s.p[0].aura===aura,"Brutality's Choice equips from inventory for free")}
/* Gleeful Destruction */
{ok(E.DB[idOf("Gleeful Destruction")].cost==="3"&&!idOf("Smash and Grab"),"renamed, 3 Aura");ok(ctx.__REN["Smash and Grab"]==="Gleeful Destruction","saved decks are renamed");
 const cheap=E.eqObjFromCard(s,1,{uid:"c1",id:idOf("Long Dagger"),owner:1});E.equipTo(s,fang,cheap);const big=E.eqObjFromCard(s,1,{uid:"c2",id:idOf("Deeg's Heavy Bow"),owner:1});
 const spec=S["Gleeful Destruction"].t[0];titan.lvl=0;const c0=E.candidates(s,0,spec,{actor:titan});ok(c0.includes("c1"),"cheap equipment is a target");
 knight.eq.H1=big;const c1=E.candidates(s,0,spec,{actor:titan});ok(!c1.includes("c2"),"5-Aura equipment isn't a target before Level 3");titan.lvl=3;ok(E.candidates(s,0,spec,{actor:titan}).includes("c2"),"Level 3: any equipment");knight.eq.H1=null;
 titan.ex=false;run("Gleeful Destruction",titan,[cheap]);ok(!E.eqList(fang).includes(cheap)&&titan.ex,"destroys it and exhausts")}
/* Vigor Amulet */
{const am=E.eqObjFromCard(s,0,{uid:"am",id:idOf("Vigor Amulet"),owner:0});ok(E.DB[idOf("Vigor Amulet")].sub==="Amulet"&&am.region==="Accessory","Amulet, Accessory");E.equipTo(s,titan,am);
 fang.lvl=0;const a0=E.str(s,titan,fang);fang.lvl=1;const a1=E.str(s,titan,fang);ok(a1===a0+2,"+2 STR vs a level 1+ enemy");s.upg=s.upg||{};s.upg.am=4;ok(E.str(s,titan,fang)===a0+3,"upgraded +3")}
console.log(`Update 64: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
