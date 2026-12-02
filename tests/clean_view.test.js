/* Dec 2: a guest or a spectator draws whatever game state the other browser sends, and the board is built as HTML.
   E.cleanView makes that state safe to draw: only the fields that hold words (names, log lines, card ids, prompt titles,
   which the board escapes when it draws them) may contain HTML characters; anywhere else they are neutralised, so an id or a
   number can't smuggle in markup. A real view must come through untouched.
   Run: node tests/clean_view.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const A=path.join(__dirname,"..","assets");
const ctx={console:{log(){},warn(){},error(){}},Math,Date,JSON};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
vm.runInContext(["cards-data.js","play-engine.js","play-cards.js","play-ai.js"].map(f=>fs.readFileSync(path.join(A,f),"utf8")).join("\n;\n"),ctx);
const E=ctx.CQE,AI=ctx.CQAI;
let fails=0,n=0;const seen={};const ok=(c,m)=>{n++;if(!c){fails++;if(!seen[m]){seen[m]=1;console.log("FAIL "+m)}}};
const clone=x=>JSON.parse(JSON.stringify(x));const RAW=/[<>"'`]/;
/* random legal-ish decks over the whole card pool, so every card's names and prompts pass through the cleaner */
let R=7;const rnd=()=>{R=(R*1103515245+12345)&0x7fffffff;return R/0x7fffffff};const pick=a=>a[Math.floor(rnd()*a.length)];
const heroes=Object.values(E.DB).filter(d=>d.kind==="hero"&&!d.dep&&!d.hc&&!d.boss&&d.id.startsWith("h:"));
const pool=Object.values(E.DB).filter(d=>(d.kind==="card"||d.kind==="equip")&&!d.dep&&!d.tok&&!d.made&&E.DB[d.id]===d);
function rdeck(){const hs=[];while(hs.length<3){const h=pick(heroes);if(!hs.includes(h))hs.push(h)}const cls=new Set(hs.map(h=>h.cls));
  const okc=pool.filter(d=>d.cls==="Generic"||cls.has(d.cls)||[...cls].some(c=>String(d.cls).includes(c)));const cards={};let k=0,g=0;
  while(k<50&&g++<5000){const d=pick(okc);const mx=d.sup==="Legendary"?1:3;if((cards[d.id]||0)<mx){cards[d.id]=(cards[d.id]||0)+1;k++}}
  return{name:hs.map(h=>h.name).join("/"),heroes:hs.map(h=>h.id),cards}}
function step(s){for(const pid of[0,1]){const x=AI.choose(s,pid);if(!x)continue;const r=E.act(s,pid,x);if(!r.ok&&s.phase==="battle"&&s.prio===pid)E.act(s,pid,{type:"pass"});return true}
  const pr=s.pend[0];if(pr){const x=AI.choose(s,pr.pid);if(x)E.act(s,pr.pid,x);else s.pend.shift();return true}return false}

/* 1. real views are not changed at all */
let views=0;
for(let g=0;g<60;g++){const s=E.newGame({seed:2000+g,players:[{name:"Ann O'Neil",ai:true,deck:rdeck()},{name:'B "the <b>" & co',ai:true,deck:rdeck()}]});let k=0;
  while(!s.over&&k++<2500&&s.round<=16){if(k%4===0)for(const v of[0,1,-1]){const view=clone(E.redact(s,v));const before=JSON.stringify(view);const out=E.cleanView(view);views++;
      ok(out&&JSON.stringify(out)===before,"a real view comes through the cleaner unchanged (game "+g+", round "+s.round+")")}
    if(!step(s))break}}
ok(views>3000,"setup: enough real views were checked ("+views+")");

/* 2. markup hidden in fields the board draws as-is is neutralised */
{const s=E.newGame({seed:3,players:[{name:"A",ai:true,deck:rdeck()},{name:"B",ai:true,deck:rdeck()}]});for(let k=0;k<40;k++)step(s);
  const evil='x" onmouseover="alert(1)',img="<img src=x onerror=alert(1)>";
  const v=clone(E.redact(s,1));v.p[0].heroes[0].uid=evil;v.p[0].heroes[1].cls='Mage"><script>alert(1)</script>';v.p[0].gold=img;v.p[0].aura=img;v.round=img;v.p[0].heroes[0].lvl=img;
  v.p[0].heroes[0].base.str=img;v.p[0].heroes[2].eq={[evil]:null};v.p[0].inv.push({uid:"o1",kind:"card",fd:false,id:"Potion",name:"Potion",owner:0,ctr:{camp:img}});v.pend=[{type:"ask",pid:1,title:"t",opts:[{label:"ok",v:img}]}];
  v.p[1].name="<b>Bob</b>";v.log.push({n:99999,r:1,m:"<script>alert(1)</script> says hi",p:0});
  const out=E.cleanView(v);ok(!!out,"a tampered view is still a view");
  if(out){const h=out.p[0].heroes;
    ok(!RAW.test(h[0].uid)&&!RAW.test(h[1].cls),"quotes and tags in an id or a class are neutralised ("+h[0].uid+")");
    ok(![out.p[0].gold,out.p[0].aura,out.round,h[0].lvl,h[0].base.str,out.p[0].inv[out.p[0].inv.length-1].ctr.camp,out.pend[0].opts[0].v].some(x=>RAW.test(String(x))),"markup where a number belongs is neutralised");
    ok(Object.keys(h[2].eq).every(k=>!RAW.test(k)),"markup in a field name is neutralised");
    ok(out.p[1].name==="<b>Bob</b>"&&out.log[out.log.length-1].m==="<script>alert(1)</script> says hi","names and log lines are left as typed (the board escapes them when it draws them)");
    ok(JSON.stringify(E.cleanView(clone(out)))===JSON.stringify(out),"cleaning twice changes nothing more")}}

/* 3. things that aren't a game state are refused */
{for(const junk of[undefined,"<img>",42,[],{},{p:"x"},{p:[],log:[],pend:[]},{p:[{},{}],log:"x",pend:[]},{p:[1,2],log:[],pend:[]}])
    ok(E.cleanView(junk)===null,"not a game state: "+JSON.stringify(junk));
  const s=E.newGame({seed:3,players:[{name:"A",ai:true,deck:rdeck()},{name:"B",ai:true,deck:rdeck()}]});const v=JSON.parse(JSON.stringify(E.redact(s,1)).replace('"round":','"__proto__":{"over":true},"round":'));
  const out=E.cleanView(v);ok(out&&out.over!==true&&!Object.prototype.hasOwnProperty.call(out,"__proto__"),"a smuggled __proto__ doesn't reach the cleaned state")}

/* 4. the small match record that rides along is cleaned the same way */
{const m=E.cleanPeer({id:'m1"><i>',bo:3,n:"<b>2</b>",wins:[1,"<u>"],done:false,ready:[true,false]});
  ok(!RAW.test(JSON.stringify(Object.values(m)).replace(/"/g,""))&&m.bo===3&&m.wins[0]===1&&m.done===false,"match data: numbers and flags pass, markup is neutralised")}

console.log(fails?`${fails} of ${n} checks FAILED`:`PASS clean_view (${n} checks, ${views} real views)`);process.exit(fails?1:0);
