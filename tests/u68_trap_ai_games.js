/* AI-vs-AI games (Update 68, Dec 7, 2026): a Trap Ranger party (Thornwatch Lurker, Snaremaster Orrin, Forest Scout) with the new Traps
   and No Surprises against the 5 starter decks. 0 errors, 0 stuck; counts reveals of each new card.
   Run: node tests/u68_trap_ai_games.js [games] */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console,Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,AI=ctx.CQAI;
const ui=fs.readFileSync(path.join(A,"play-ui.js"),"utf8");
const ST=vm.runInNewContext("("+ui.match(/const STARTERS=(\[[\s\S]*?\]);/)[1]+")"),SL=vm.runInNewContext("("+ui.match(/const STARTER_LISTS=(\[[\s\S]*?\]);\nfunction starterDeck/)[1]+")");
const starter=i=>({name:ST[i].name,heroes:ST[i].heroes.map(n=>"h:"+n),cards:Object.assign({},SL[i])});
const cards={"Tripwire Volley":3,"Hunter's Net":3,"Deadfall":3,"Trip Line":3,"Flush Out":3,"Bear Trap":3,"Snare":3,"Spike Pit":3,"Serrated Arrow":3,"Flame Bolt":3,"Dual Shot":3,"No Surprises":3,"Potion":3,"Antidote":3,"Humble":3,"Inspiration":3,"Grapple":3,"Arrow of Devastation":3};
const RANG={name:"Trap Rangers",heroes:["h:Thornwatch Lurker","h:Snaremaster Orrin","h:Forest Scout"],cards};
const T={};let err=0,stuck=0,wins=0,n=0;const G=+process.argv[2]||20;
for(let i=0;i<G;i++){const seed=6800+i*13,opp=i%5,me=i%2;const decks=me?[starter(opp),RANG]:[RANG,starter(opp)];
  const s=E.newGame({seed,players:decks.map((d,k)=>({name:"P"+k,ai:true,deck:d}))});
  try{let g=0;while(!s.over&&g++<40000&&s.round<=40){let moved=false;for(const pid of[0,1]){const x=AI.choose(s,pid);if(!x)continue;const r=E.act(s,pid,x);
        if(!r.ok&&s.phase==="battle"&&s.prio===pid)E.act(s,pid,{type:"pass"});moved=true;break}
      if(!moved){const pr=s.pend[0];if(pr){const x=AI.choose(s,pr.pid);if(x)E.act(s,pr.pid,x);else s.pend.shift()}else break}}
    if(!s.over&&s.round<=40)stuck++;n++;if(s.over&&s.winner===me)wins++;
    s.log.forEach(l=>{const m=/reveals (Tripwire Volley|Hunter's Net|Deadfall|Trip Line|Flush Out)/.exec(l.m)||/(Snaremaster Orrin): .* goes back/.exec(l.m)||/(Thornwatch Lurker):/.exec(l.m)||/(No Surprises)/.exec(l.m)||/(Tripwire Volley): \S+ activates/.exec(l.m);if(m)T[m[1]+(/activates/.test(l.m)?" Arrow":"")]=(T[m[1]+(/activates/.test(l.m)?" Arrow":"")]||0)+1});
  }catch(e){err++;console.log("ERROR game",i,e&&e.stack&&e.stack.split("\n").slice(0,3).join(" | "))}}
console.log(`Trap Ranger AI games ${n} · errors ${err} · stuck ${stuck} · Ranger wins ${wins}/${n} · ${JSON.stringify(T)}`);process.exit(err||stuck?1:0);
