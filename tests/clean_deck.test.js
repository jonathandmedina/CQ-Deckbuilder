/* Dec 2: decks that other players published (Best Decks, community decks, public profile decks) are drawn in list views that
   print the copy count as-is, so a count that isn't a number could carry markup. cleanDeck (app.js) makes every count a whole
   number from 1 to 99 and every Hero an id string, before the deck reaches any view. Run: node tests/clean_deck.test.js */
const fs=require("fs"),vm=require("vm"),path=require("path");const app=fs.readFileSync(path.join(__dirname,"..","assets","app.js"),"utf8");
const m=app.match(/^function cleanDeck\(d\)\{.*$/m);let fails=0,n=0;const ok=(c,msg)=>{n++;if(!c){fails++;console.log("FAIL "+msg)}};
ok(!!m,"app.js defines cleanDeck");
if(m){const cleanDeck=vm.runInNewContext("("+m[0]+")");
  const d=cleanDeck({id:"comm:1",name:"x",heroes:["h:Ember Mage",{a:1},"h:Hawkeye","h:Extra"],cards:{"Lightning Bolt":3,"Potion":"2","Evil":"<img src=x onerror=alert(1)>","Zero":0,"Neg":-4,"Half":2.7,"Huge":1e9,"Obj":{q:1}},side:{heroes:"nope",cards:{"Potion":"1","Bad":"<b>"}}});
  ok(d.cards["Lightning Bolt"]===3&&d.cards.Potion===2,"real counts are kept as numbers");
  ok(!("Evil" in d.cards)&&!("Zero" in d.cards)&&!("Neg" in d.cards)&&!("Obj" in d.cards),"counts that aren't a positive number are dropped");
  ok(d.cards.Half===2&&d.cards.Huge===99,"counts are whole numbers, 99 at most");
  ok(Object.values(d.cards).every(q=>Number.isInteger(q)&&q>0),"every count left is a positive whole number");
  ok(Array.isArray(d.heroes)&&d.heroes.every(h=>typeof h==="string")&&d.heroes[0]==="h:Ember Mage","Heroes are id strings");
  ok(Array.isArray(d.side.heroes)&&d.side.heroes.length===0&&d.side.cards.Potion===1&&!("Bad" in d.side.cards),"the sideboard is cleaned the same way");
  ok(!/[<>]/.test(JSON.stringify([d.cards,d.side.cards,d.heroes])),"no markup survives in counts or Hero ids");
  const e=cleanDeck({name:"y",heroes:"zzz",cards:"abc"});ok(Array.isArray(e.heroes)&&e.heroes.length===0&&Object.keys(e.cards).length===0,"a deck with junk for its lists becomes an empty deck, not a crash");
  ok(cleanDeck(null)===null,"no deck in, no deck out")}
console.log(fails?`${fails} of ${n} checks FAILED`:`PASS clean_deck (${n} checks)`);process.exit(fails?1:0);
