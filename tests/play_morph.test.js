/* Dec 2: the Play board is no longer thrown away and drawn again on every change. assets/play-morph.js compares the freshly
   built board with the one on screen and changes only what differs, so a tile keeps its element (and whatever animation is
   running on it) while its numbers change. This checks it with a stand-in page:
   the result always equals the new board; nothing is written when nothing changed; tiles are matched by uid and are never
   re-created or moved when a neighbour comes or goes; a button never turns into a different button (a click that started on
   one action can't land on another); classes the game puts on a tile while you drag or point are kept; a unit that left can
   be held back for its exit; and what you typed in a field is not overwritten.
   Run: node tests/play_morph.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");
const SRC=fs.readFileSync(path.join(__dirname,"..","assets","play-morph.js"),"utf8");
let fails=0,n=0;const ok=(c,m)=>{n++;if(!c){fails++;console.log("FAIL "+m)}};

/* ---------- a stand-in DOM: elements, text, attributes, and a count of every write ---------- */
const W={set:0,del:0,ins:0,rem:0,text:0,mov:0};const reset=()=>{for(const k in W)W[k]=0};const writes=()=>W.set+W.del+W.ins+W.rem+W.text;
const doc={activeElement:null};
function link(p){p.childNodes.forEach((c,i)=>{c.parentNode=p;c.nextSibling=p.childNodes[i+1]||null});p.firstChild=p.childNodes[0]||null}
function T(v){const t={nodeType:3,nodeName:"#text",parentNode:null,nextSibling:null,ownerDocument:doc,_v:String(v)};
  Object.defineProperty(t,"nodeValue",{get(){return t._v},set(x){W.text++;t._v=String(x)}});return t}
function h(tag,attrs,kids){const e={nodeType:1,nodeName:tag.toUpperCase(),parentNode:null,nextSibling:null,firstChild:null,childNodes:[],attributes:[],ownerDocument:doc,
    getAttribute(k){const a=e.attributes.find(x=>x.name===k);return a?a.value:null},hasAttribute(k){return e.attributes.some(x=>x.name===k)},
    setAttribute(k,v){W.set++;const a=e.attributes.find(x=>x.name===k);if(a)a.value=String(v);else e.attributes.push({name:k,value:String(v)})},
    removeAttribute(k){W.del++;e.attributes=e.attributes.filter(x=>x.name!==k)},
    insertBefore(c,ref){if(c.parentNode){if(c.parentNode===e)W.mov++;c.parentNode.childNodes=c.parentNode.childNodes.filter(x=>x!==c);link(c.parentNode)}
      W.ins++;const i=ref?e.childNodes.indexOf(ref):-1;if(ref&&i<0)throw new Error("insertBefore: the reference node is not a child");if(i<0)e.childNodes.push(c);else e.childNodes.splice(i,0,c);link(e);return c},
    removeChild(c){if(c.parentNode!==e)throw new Error("removeChild: not a child");W.rem++;e.childNodes=e.childNodes.filter(x=>x!==c);link(e);c.parentNode=null;c.nextSibling=null;return c}};
  for(const k in attrs||{})e.attributes.push({name:k,value:String(attrs[k])});
  (kids||[]).forEach(c=>{e.childNodes.push(typeof c==="string"?T(c):c)});link(e);
  if(e.nodeName==="INPUT"){e.value=e.getAttribute("value")||"";e.checked=e.hasAttribute("checked")}if(e.nodeName==="OPTION")e.selected=e.hasAttribute("selected");return e}
const html=x=>x.nodeType===3?x.nodeValue:"<"+x.nodeName.toLowerCase()+x.attributes.slice().sort((a,b)=>a.name<b.name?-1:1).map(a=>" "+a.name+'="'+a.value+'"').join("")+">"+x.childNodes.map(html).join("")+"</"+x.nodeName.toLowerCase()+">";
const inner=x=>x.childNodes.map(html).join("");
const find=(x,f,out)=>{out=out||[];if(x.nodeType===1){if(f(x))out.push(x);x.childNodes.forEach(c=>find(c,f,out))}return out};
const byU=(x,u,pa)=>find(x,e=>e.getAttribute("data-u")===u&&(!pa||e.getAttribute("data-pa")===pa))[0];
const cls=(x,c)=>find(x,e=>(" "+(e.getAttribute("class")||"")+" ").includes(" "+c+" "));

const win={console};win.window=win;vm.createContext(win);vm.runInContext(SRC,win);const M=win.CQMorph;
ok(M&&typeof M.morph==="function","the morph is there (CQMorph.morph)");
const morph=(a,b,o)=>M.morph(a,b,o||{});

/* pieces of a board, shaped like the real one */
const summon=(u,hp,x)=>h("button",Object.assign({class:"ps","data-pa":"obj","data-u":u},x||{}),[h("b",{},["Wolf"]),h("span",{},["2 STR · "+hp+"/3 HP"])]);
const hero=(u,hp,c)=>h("div",{class:"ph"+(c||""),role:"button","data-pa":"obj","data-u":u},[h("span",{class:"ph-top"},["Lead"]),
  h("button",{class:"hk-sq hk-str","data-pa":"stat","data-u":u,"data-f":"str"},[h("b",{},["3"])]),h("button",{class:"hk-sq hk-hp","data-pa":"stat","data-u":u,"data-f":"hp"},[h("b",{},[String(hp)])])]);
const row=kids=>h("div",{class:"pl-row"},[h("span",{class:"lbl"},["Battlefield"])].concat(kids));
const board=(heroes,sums,acts)=>h("div",{id:"root"},[h("div",{class:"pl-game"},[h("div",{class:"pl-heroes"},heroes),row(sums),h("div",{class:"pl-acts"},acts||[])])]);
const act=(a,label)=>h("button",{class:"btn","data-pa":"do","data-a":a},[label]);

/* 1. the same board again: nothing is written */
{const a=board([hero("o1",7),hero("o2",5)],[summon("o9",3)]),b=board([hero("o1",7),hero("o2",5)],[summon("o9",3)]);const want=inner(b);reset();morph(a,b);
  ok(inner(a)===want,"an unchanged board stays as it is");ok(writes()===0,"...and nothing on the page is written ("+writes()+" writes)")}

/* 2. one number changes: one write, and every tile is still the same element */
{const a=board([hero("o1",7),hero("o2",5)],[summon("o9",3)]),h1=byU(a,"o1","obj"),hp=byU(a,"o1","stat"),s9=byU(a,"o9"),b=board([hero("o1",4),hero("o2",5)],[summon("o9",3)]);const want=inner(b);reset();morph(a,b);
  ok(inner(a)===want,"a Hero's HP going from 7 to 4 shows");ok(writes()===1&&W.text===1,"...as one text change and nothing else ("+JSON.stringify(W)+")");
  ok(byU(a,"o1","obj")===h1&&byU(a,"o9")===s9,"...and the Hero's tile and the summon are the same elements as before (their animations carry on)");
  ok(byU(a,"o1","stat")===hp,"the stat buttons inside a Hero (same uid, different stat) are matched one to one")}

/* 3. classes and other attributes: added, changed and taken away */
{const a=board([hero("o1",7," actor")],[summon("o9",3,{style:"--cc:red",title:"old"})]),h1=byU(a,"o1","obj"),b=board([hero("o1",7," ex cand")],[summon("o9",3,{style:"--cc:blue","aria-label":"new"})]);const want=inner(b);morph(a,b);
  ok(inner(a)===want,"classes and attributes follow the new board");ok(byU(a,"o1","obj")===h1,"...on the same element")}

/* 4. a summon leaves: its neighbours are not re-created and not moved */
{const a=board([],[summon("o7",3),summon("o8",3),summon("o9",3)]),s7=byU(a,"o7"),s9=byU(a,"o9"),b=board([],[summon("o7",3),summon("o9",2)]);const want=inner(b);reset();morph(a,b);
  ok(inner(a)===want,"a destroyed summon is gone from the row");ok(byU(a,"o7")===s7&&byU(a,"o9")===s9,"...and the summons beside it are the same elements");
  ok(W.mov===0&&W.ins===0,"...which were not taken out and put back (a move restarts a tile's animation) ("+JSON.stringify(W)+")")}

/* 5. a summon arrives in the middle: it is the only new element, and the caller is told so it can animate it in */
{const a=board([],[summon("o7",3),summon("o9",3)]),s7=byU(a,"o7"),s9=byU(a,"o9"),b=board([],[summon("o7",3),summon("o8",3),summon("o9",3)]);const want=inner(b),born=[];reset();morph(a,b,{enter:x=>born.push(x)});
  ok(inner(a)===want,"a new summon appears between two others");ok(byU(a,"o7")===s7&&byU(a,"o9")===s9&&W.mov===0,"...without touching them");
  ok(born.length===1&&born[0].getAttribute("data-u")==="o8","...and it is reported as new, once")}

/* 6. the order changes (a Hero swaps position): everything is kept, only moved */
{const a=board([hero("o1",7),hero("o2",5),hero("o3",6)],[]),els=["o1","o2","o3"].map(u=>byU(a,u,"obj")),b=board([hero("o3",6),hero("o1",7),hero("o2",5)],[]);const want=inner(b);morph(a,b);
  ok(inner(a)===want,"Heroes that changed places are in the new order");ok(["o1","o2","o3"].every((u,i)=>byU(a,u,"obj")===els[i]),"...and are still the same three elements")}

/* 7. a unit that left can be held back by the caller (for its exit animation); it is then left alone until the caller removes it */
{const a=board([],[summon("o7",3),summon("o8",3),summon("o9",3)]),s8=byU(a,"o8"),s9=byU(a,"o9"),held=[];
  const o={leave:x=>{if(x.getAttribute("data-u")!=="o8")return false;x.setAttribute("data-gone","1");x.removeAttribute("data-pa");held.push(x);return true},skip:x=>x.nodeType===1&&x.hasAttribute("data-gone")};
  morph(a,board([],[summon("o7",3),summon("o9",3)]),o);
  ok(held.length===1&&s8.parentNode&&cls(a,"ps").length===3,"a unit the caller holds back stays on the page");
  ok(byU(a,"o9")===s9,"...and the unit after it is still matched");
  morph(a,board([],[summon("o7",3),summon("o9",1)]),o);
  ok(s8.parentNode&&held.length===1&&/1\/3 HP/.test(html(s9)),"the next draws work around it and don't ask about it again");
  morph(a,board([],[summon("o7",3),summon("o8",3),summon("o9",1)]),o);
  ok(find(a,e=>e.getAttribute("data-u")==="o8").length===2&&byU(a,"o8","obj")!==s8,"if the same unit comes back while its old tile is still leaving, it gets a fresh tile");
  s8.parentNode.removeChild(s8);const b=board([],[summon("o7",3),summon("o8",3),summon("o9",1)]);const want=inner(b);morph(a,b,o);ok(inner(a)===want,"once the caller removes it the board is exactly the new one")}

/* 8. things on the page that are not part of the board (a help box another script put there) are left alone */
{const a=board([hero("o1",7)],[]);const box=h("div",{id:"pl-helpbox"},["Game Help"]);a.insertBefore(box,null);const o={skip:x=>x.nodeType===1&&x.getAttribute("id")==="pl-helpbox"};
  morph(a,board([hero("o1",3)],[]),o);ok(box.parentNode===a,"an element the caller says to skip survives the draw");ok(/>3</.test(inner(a)),"...and the board still updates around it")}

/* 9. classes the game puts on a tile while you drag, point or pick are kept; anything else not in the new board is dropped */
{const a=board([hero("o1",7," dcand tpicked")],[summon("o9",3)]);byU(a,"o9").setAttribute("class","ps dhit lifted stale");
  const keep=new Set(["dcand","dhit","lifted"]);morph(a,board([hero("o1",7," ex")],[summon("o9",3)]),{keep});
  const c1=byU(a,"o1","obj").getAttribute("class").split(" "),c9=byU(a,"o9").getAttribute("class").split(" ");
  ok(c1.includes("dcand")&&c1.includes("ex")&&c1.includes("ph"),"a kept class stays next to the new ones ("+c1.join(" ")+")");ok(!c1.includes("tpicked"),"a class that is not kept and not in the new board goes");
  ok(c9.includes("dhit")&&c9.includes("lifted")&&!c9.includes("stale"),"the same on a summon ("+c9.join(" ")+")");
  reset();morph(a,board([hero("o1",7," ex")],[summon("o9",3)]),{keep});ok(writes()===0,"a tile that only differs by its kept classes is not written again");
  const b=h("div",{},[h("span",{},["x"])]),a2=h("div",{},[h("span",{class:"lifted"},["x"])]);morph(a2,b,{keep});ok(a2.firstChild.getAttribute("class")==="lifted","a kept class stays even when the new element has no class at all")}

/* 10. the caller can protect an attribute (a size the layout code set, a picture that fell back to its stand-in) */
{const a=h("div",{},[h("section",{class:"pl-mid",style:"min-height:90px"},["x"]),h("img",{class:"noart",src:"fallback.png"},[])]),b=h("div",{},[h("section",{class:"pl-mid wait"},["y"]),h("img",{src:"missing.png"},[])]);
  morph(a,b,{keep:new Set(["noart"]),attr:(el,nm)=>!((nm==="style"&&/pl-mid/.test(el.getAttribute("class")||""))||(nm==="src"&&/noart/.test(el.getAttribute("class")||"")))});
  ok(a.childNodes[0].getAttribute("style")==="min-height:90px"&&a.childNodes[0].getAttribute("class")==="pl-mid wait","a protected attribute is left alone while the rest of the element updates");
  ok(a.childNodes[1].getAttribute("src")==="fallback.png","a picture that fell back keeps its stand-in")}

/* 11. a button never becomes a different button: a press that began on one action can't finish on another */
{const a=board([],[],[act('{"type":"pass"}',"Pass"),act('{"type":"attack","att":"o1"}',"Attack")]),pass=a.firstChild.childNodes[2].childNodes[0],atk=a.firstChild.childNodes[2].childNodes[1];
  const b=board([],[],[act('{"type":"attack","att":"o1"}',"Attack")]);const want=inner(b);morph(a,b);
  ok(inner(a)===want,"an action that is no longer offered is gone");ok(a.firstChild.childNodes[2].childNodes[0]===atk&&!pass.parentNode,"...the old button was removed, not rewritten into its neighbour");
  const c=board([],[],[act('{"type":"play","uid":"c5"}',"Play"),act('{"type":"attack","att":"o1"}',"Attack")]);morph(a,c);
  ok(a.firstChild.childNodes[2].childNodes[1]===atk&&a.firstChild.childNodes[2].childNodes[0].getAttribute("data-a")==='{"type":"play","uid":"c5"}',"a new action gets a new button and the old one keeps its place");
  const d=board([],[],[act('{"type":"attack","att":"o2"}',"Attack")]);morph(a,d);ok(a.firstChild.childNodes[2].childNodes[0]!==atk,"the same label with a different action is a different button")}

/* 12. counters that come and go between others (Initiative, Passed) don't disturb the ones the effects point at */
{const chip=(fx,t,x)=>h("span",Object.assign({class:"res"},fx?{"data-fx":fx,"data-p":"0"}:{},x||{}),[t]);
  const a=h("div",{},[h("div",{class:"pl-bar"},[chip("who","Ada"),chip("aura","3 Aura"),chip("gold","5 Gold")])]),au=a.firstChild.childNodes[1],go=a.firstChild.childNodes[2];
  const b=h("div",{},[h("div",{class:"pl-bar"},[chip("who","Ada"),chip(null,"Initiative",{class:"res init"}),chip("aura","2 Aura"),chip("gold","5 Gold"),chip(null,"Passed")])]);const want=inner(b);morph(a,b);
  ok(inner(a)===want,"new counters appear in the bar");ok(a.firstChild.childNodes[2]===au&&a.firstChild.childNodes[3]===go,"...and the Aura and Gold counters are the same elements")}

/* 13. a different kind of element under the same uid is replaced, not bent into shape */
{const a=h("div",{},[h("span",{class:"pi","data-pa":"obj","data-u":"o4"},["Face-down card"])]),old=a.firstChild,b=h("div",{},[h("button",{class:"pi full","data-pa":"obj","data-u":"o4"},[h("b",{},["Potion"])])]);const want=inner(b);morph(a,b);
  ok(inner(a)===want&&a.firstChild!==old,"a span that became a button is a new element")}

/* 14. fields: what you typed stays; the field follows the board only when the board's own value changes */
{const inp=v=>h("div",{},[h("input",{type:"number",value:v,"data-pa":"man-n"},[]),h("select",{"data-pa":"man-op"},[h("option",{value:"a"},["A"]),h("option",{value:"b"},["B"])])]);
  const a=inp("1");a.firstChild.value="42";a.childNodes[1].childNodes[1].selected=true;a.childNodes[1].childNodes[0].selected=false;
  morph(a,inp("1"));ok(a.firstChild.value==="42","a number you typed is not overwritten by a redraw");ok(a.childNodes[1].childNodes[1].selected===true,"a choice you made in a list is not reset by a redraw");
  morph(a,inp("7"));ok(a.firstChild.value==="7","when the board itself changes the value, the field shows it");
  doc.activeElement=a.firstChild;a.firstChild.value="99";morph(a,inp("3"));ok(a.firstChild.value==="99"&&a.firstChild.getAttribute("value")==="3","...but never while you are typing in it");doc.activeElement=null;
  const sel=on=>h("div",{},[h("select",{},[h("option",on===0?{selected:""}:{},["A"]),h("option",on===1?{selected:""}:{},["B"])])]);const s=sel(0);morph(s,sel(1));
  ok(s.firstChild.childNodes[1].selected===true&&s.firstChild.childNodes[0].selected===false,"a list follows the board when the board picks a different entry")}

/* 15. any board into any other board: the result is always exactly the new one */
{let seed=12345;const rnd=k=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%k};const pick=a=>a[rnd(a.length)];
  const TAGS=["div","span","button","b","section"],CLS=["ph","ps","pi","res","tg","btn","pl-row"],PA=["obj","do","stat","hand"];
  function tree(d){const kids=[],used=new Set();const k=rnd(d>2?2:5);
    for(let i=0;i<k;i++){const r=rnd(10);if(r<3){kids.push("t"+rnd(4));continue}const at={};if(rnd(3))at.class=pick(CLS)+(rnd(3)?"":" "+pick(["ex","cand","actor"]));
      if(rnd(3)===0){let u="o"+rnd(7);if(used.has(u))u=null;else used.add(u);if(u){at["data-u"]=u;at["data-pa"]=pick(PA)}}else if(rnd(4)===0){at["data-pa"]="do";at["data-a"]="a"+rnd(3)}
      if(rnd(5)===0)at.style="--p:"+rnd(3);if(rnd(6)===0)at["data-fx"]=pick(["gold","aura"]);kids.push(h(pick(TAGS),at,d<4?tree(d+1):[]))}
    return kids}
  let bad=0,first="";for(let i=0;i<400;i++){const a=h("div",{},tree(0)),b=h("div",{},tree(0)),before=inner(a),want=inner(b);
    try{morph(a,b)}catch(e){bad++;first=first||("#"+i+" threw "+e.message);continue}if(inner(a)!==want){bad++;first=first||("#"+i+"\n  from "+before+"\n  want "+want+"\n  got  "+inner(a))}}
  ok(bad===0,"400 random boards each turned into another random board"+(bad?": "+bad+" wrong, first "+first:""));
  /* and with the caller's options switched on (kept classes, held units, skipped elements) it still ends up right once the held ones are removed */
  bad=0;first="";const keep=new Set(["cand"]);for(let i=0;i<200;i++){const a=h("div",{},tree(0)),b=h("div",{},tree(0)),held=[];
    const o={keep,skip:x=>x.nodeType===1&&x.hasAttribute("data-gone"),leave:x=>{if(x.getAttribute("data-pa")!=="obj")return false;x.setAttribute("data-gone","1");held.push(x);return true}};
    const strip=x=>{find(x,e=>true).forEach(e=>{const c=(e.getAttribute("class")||"").split(" ").filter(z=>z&&z!=="cand").join(" ");if(c)e.attributes.find(z=>z.name==="class").value=c;else e.attributes=e.attributes.filter(z=>z.name!=="class")});return x};
    const cloneOf=x=>{if(x.nodeType===3)return T(x.nodeValue);const at={};x.attributes.forEach(z=>{at[z.name]=z.value});return h(x.nodeName.toLowerCase(),at,x.childNodes.map(cloneOf))};
    /* two draws in a row, the second while units from the first are still being held */
    try{morph(a,b,o);const c=h("div",{},tree(0)),want=inner(strip(cloneOf(c)));morph(a,c,o);held.forEach(x=>x.parentNode&&x.parentNode.removeChild(x));
      const got=inner(strip(a));if(got!==want){bad++;first=first||("#"+i+"\n  want "+want+"\n  got  "+got)}}
    catch(e){bad++;first=first||("#"+i+" threw "+e.message)}}
  ok(bad===0,"200 more with kept classes and held units"+(bad?": "+bad+" wrong, first "+first:""))}

console.log(fails?`FAIL play_morph: ${fails} of ${n} checks failed`:`PASS play_morph (${n} checks)`);process.exit(fails?1:0);
