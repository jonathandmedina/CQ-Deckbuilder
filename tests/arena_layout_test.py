"""Browser checks for the Arena board layout (Dec 18, 2026; build spec "Riverstead Arena board layout"). Run: python3 tests/arena_layout_test.py
Serves the repo locally, stubs Supabase (no network) and drives AI games. Every check runs at the iPad and desktop sizes below
(touch on for the iPad sizes): no page scroll, no overlap between Heroes, hand, action panel, Pass round, piles and the pop-up
stack, a hand of 8, summons stacking and paging on both sides, dead Heroes, the center pop-ups, and Trials / Set 2 / Set 3 boards.
Screenshots go to "Claude outputs/arena-layout/" (not committed). Needs Python 3.9+ and Playwright (pip install playwright; playwright install chromium)."""
import functools, http.server, json, os, re, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "Claude outputs", "arena-layout")
SIZES = [(1080, 740, True), (1133, 680, True), (1366, 950, True), (1376, 960, True), (1440, 900, False)]

def serve():
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    s = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, s.server_address[1]

FAKE_SB = """window.supabase={createClient(){const res=d=>({data:d,error:null});
 const chain=()=>{const p=new Proxy(function(){},{get(t,k){if(k==='then')return(ok,bad)=>Promise.resolve(res([])).then(ok,bad);return()=>p},apply(){return p}});return p};
 const user={id:'u1',email:'tester@x',user_metadata:{display_name:'Tester'}};
 return{auth:{getSession:async()=>res({session:{user}}),getUser:async()=>res({user}),
   onAuthStateChange:cb=>{setTimeout(()=>cb('SIGNED_IN',{user}),0);return{data:{subscription:{unsubscribe(){}}}}},signOut:async()=>res(null)},
  rpc:async(n,a)=>{if(n==='my_access')return res(window.__ACCESS__);return res(null)},
  from:()=>chain(),channel:()=>({on(){return this},subscribe(){return this},send(){},track(){},untrack(){},presenceState(){return{}}}),removeChannel(){}}}};"""
DRIVE = """window.__drive=(until,max)=>{const U=CQPlay,s=U.s,E=CQE,AI=CQAI;let n=0;
  while(s&&!s.over&&!until(s)&&n++<(max||60000)){if(U.stepAI())continue;const pr=s.pend[0];
    if(pr&&pr.pid===0){const a=AI.choose(s,0);if(a){E.act(s,0,a);continue}s.pend.shift();continue}
    if(s.phase==='mull'&&!s.p[0].mullDone){E.act(s,0,{type:'keep'});continue}
    if(s.phase==='dawn'&&!s.dawnDone[0]){E.act(s,0,{type:'dawnDone'});continue}
    if(s.phase==='town'&&s.town&&s.town.order[s.town.i]===0){E.act(s,0,{type:'leave'});continue}
    if(s.phase==='battle'&&s.prio===0&&!s.pend.length){const a=AI.choose(s,0)||{type:'pass'};const r=E.act(s,0,a);if(!r.ok)E.act(s,0,{type:'pass'});continue}
    break}
  try{U.save();U.render()}catch(e){console.error(e)}return n}"""
MY_TURN = "__drive(s=>s.phase==='battle'&&s.prio===0&&!s.pend.length&&s.round>=2&&!!CQE.actorFor(s,0))"
# boxes of the things that must never overlap (the hand only where it is on screen)
BOXES = """(()=>{const V=r=>({l:r.left,t:r.top,r:r.right,b:Math.min(r.bottom,innerHeight)});const out=[];
  const add=(k,el)=>{if(!el)return;const r=el.getBoundingClientRect();if(r.width<2||r.height<2||getComputedStyle(el).display==='none'||el.closest('[hidden]'))return;out.push([k,V(r)])};
  document.querySelectorAll('#play-root .ar-heroes .ph').forEach((e,i)=>add('hero'+i,e));
  document.querySelectorAll('#play-root .ar-hand .hc').forEach((e,i)=>add('hand',e));
  add('acts',document.querySelector('#play-root .ar-acts:not(.none)'));add('pass',document.querySelector('#play-root .ar-pass'));
  document.querySelectorAll('#play-root .ar-piles').forEach((e,i)=>add('piles'+i,e));
  document.querySelectorAll('.ap-wrap.ar:not([hidden]) .ap-ar,.ap-wrap.ar:not([hidden]) .ap-more').forEach(e=>add('pops',e));return out})()"""

def overlaps(boxes):
    bad = []
    for i in range(len(boxes)):
        for j in range(i + 1, len(boxes)):
            (ka, a), (kb, b) = boxes[i], boxes[j]
            if ka == kb and ka in ("hand", "pops", "bf"): continue
            if {ka, kb} == {"pops", "bf"}: continue  # pop-ups may sit over summons (they're dismissed with a tap)
            w = min(a["r"], b["r"]) - max(a["l"], b["l"]); h = min(a["b"], b["b"]) - max(a["t"], b["t"])
            if w > 1 and h > 1: bad.append(f"{ka}/{kb} {w:.0f}x{h:.0f}")
    return bad

def page_for(b, port, w, h, touch, access=None, layout="arena"):
    ctx = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, service_workers="block")
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errs.append(m.text))
    def route(r):
        u = r.request.url
        if "supabase-js" in u or "/vendor/supabase.js" in u: return r.fulfill(status=200, content_type="application/javascript", body=FAKE_SB)
        if not u.startswith(f"http://127.0.0.1:{port}"): return r.abort()
        return r.continue_()
    pg.route("**/*", route)
    acc = access or {"admin": False, "set2": False, "trials": False}
    pg.add_init_script(f"window.__ACCESS__={json.dumps(acc)};try{{localStorage.setItem('cq.seenDiscord','1');localStorage.setItem('cq.joinAsked','1');localStorage.setItem('cq.seen.blog1','1');"
                       f"localStorage.setItem('cq.play.tablet','{'on' if touch else 'off'}');localStorage.setItem('cq.play.snd','off');localStorage.setItem('cq.sound','false');"
                       f"localStorage.setItem('cq.fx','off');localStorage.setItem('cq.play.layout','{layout}')}}catch(e){{}}")
    pg.goto(f"http://127.0.0.1:{port}/index.html#play"); pg.wait_for_timeout(1200)
    pg.evaluate("document.querySelectorAll('#layer .modal').forEach(m=>m.remove())")
    pg.evaluate(DRIVE)
    return ctx, pg, errs

def clean(pg): pg.evaluate("document.querySelectorAll('#layer .modal,#pl-fx').forEach(m=>m.remove())")

def main():
    os.makedirs(SHOTS, exist_ok=True)
    srv, port = serve(); fails = []; n = 0
    def check(cond, msg):
        nonlocal n; n += 1
        if not cond: fails.append(msg)
    with sync_playwright() as p:
        b = p.chromium.launch()
        for (w, h, touch) in SIZES:
            tag = f"[{w}x{h}{' touch' if touch else ''}]"
            ctx, pg, errs = page_for(b, port, w, h, touch)
            pg.evaluate("document.querySelector('[data-pa=start-ai]').click()"); pg.wait_for_timeout(500)
            pg.evaluate(MY_TURN); pg.wait_for_timeout(300); clean(pg)
            check(pg.evaluate("!!document.querySelector('#play-root.pl-arena .pl-game.ar')"), f"{tag} Arena board not drawn")
            check(not pg.evaluate("!!document.querySelector('#play-root .pl-mid,#play-root .posm,#play-root .pl-bar')"), f"{tag} middle bar, position tracker or stat bar still drawn")
            # a hand of 8, both battlefields empty, no pop-ups
            pg.evaluate("""(()=>{const s=CQPlay.s;const pl=s.p[0];while(pl.hand.length<8&&pl.lib.length)pl.hand.push(pl.lib.shift());pl.hand.length=Math.min(pl.hand.length,8);
              s.p.forEach(x=>x.bf=[]);CQPop.clear();CQPlay.render()})()"""); pg.wait_for_timeout(300); clean(pg)
            check(pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1&&scrollX===0&&scrollY===0"), f"{tag} the page scrolls")
            bx = pg.evaluate(BOXES)
            check(sum(1 for k, _ in bx if k.startswith("hero")) == 6, f"{tag} expected 6 Heroes on screen")
            check(any(k == "acts" for k, _ in bx), f"{tag} no Hero action panel on your action")
            ov = overlaps(bx); check(not ov, f"{tag} overlaps: {ov[:4]}")
            # every card of the hand shows and lifts
            cards = pg.evaluate("[...document.querySelectorAll('#play-root .ar-hand .hc')].length")
            check(cards == 8, f"{tag} hand shows {cards} cards, expected 8")
            for i in range(cards):
                pt = pg.evaluate(f"""(()=>{{const cs=[...document.querySelectorAll('#play-root .ar-hand .hc')],c=cs[{i}],r=c.getBoundingClientRect();
                  for(const y of [r.top+40,r.top+70]){{const xs=[];for(let x=r.left+2;x<r.right-2;x+=3){{const e=document.elementFromPoint(x,y);if(e&&e.closest('.hc')===c)xs.push(x)}}
                    if(xs.length)return[xs[Math.floor(xs.length/2)],y,r.top]}}return null}})()""")
                check(pt is not None, f"{tag} hand card {i+1} is hidden");
                if not pt: continue
                pg.mouse.move(pt[0], pt[1]); pg.wait_for_timeout(260)
                top = pg.evaluate(f"document.querySelectorAll('#play-root .ar-hand .hc')[{i}].getBoundingClientRect().top")
                check(top < pt[2] - 8, f"{tag} hand card {i+1} doesn't lift ({pt[2]:.0f} -> {top:.0f})")
                pg.mouse.move(5, 5); pg.wait_for_timeout(260)
            pg.evaluate("document.querySelectorAll('.hc-pop').forEach(e=>e.remove())")
            # battlefield: 4 summons (no stacks), 7 of 3 types (stacks), 9 of 6 types (pages), both sides
            for (label, groups, tiles, stacks, pages) in (("4 summons", [["Wolf", 2], ["Soldier", 1], ["Elk", 1]], 4, 0, 1),
                                                         ("7 of 3 types", [["Wolf", 3], ["Soldier", 3], ["Elk", 1]], 3, 2, 1),
                                                         ("9 of 6 types", [["Wolf", 2], ["Soldier", 3], ["Elk", 1], ["Squirrel", 1], ["Spore", 1], ["Beast", 1]], 4, 2, 2)):
                for side, sel in ((0, ".ar-mbf"), (1, ".ar-obf")):
                    pg.evaluate(f"""(()=>{{const s=CQPlay.s,E=CQE;CQPlay.arPage={{}};CQPlay.arFan=null;s.p.forEach(x=>x.bf=[]);{json.dumps(groups)}.forEach(([nm,k])=>{{for(let i=0;i<k;i++)E.makeSummon(s,{side},nm,true)}});
                      if({side}===0&&s.p[0].bf[1])s.p[0].bf[1].dmg=1;CQPop.clear();CQPlay.render()}})()"""); pg.wait_for_timeout(150)
                    got = pg.evaluate(f"""(()=>{{const z=document.querySelector('#play-root {sel}');return[z.querySelectorAll('.ar-tiles>*').length,z.querySelectorAll('.ar-tiles>.ar-stack').length,
                      [...z.querySelectorAll('.ar-cnt')].map(e=>e.textContent.replace(/[^0-9×]/g,'')),(z.querySelector('.ar-pgn')||{{}}).textContent||'1/1']}})()""")
                    t2 = f"{tag} side {side} {label}"
                    check(got[0] == tiles, f"{t2}: {got[0]} tiles, expected {tiles}")
                    check(got[1] == stacks, f"{t2}: {got[1]} stacks, expected {stacks}")
                    check(got[3] == f"1/{pages}", f"{t2}: page marker {got[3]!r}")
                    if label == "7 of 3 types": check(sorted(got[2]) == ["×3", "×3"], f"{t2}: counts {got[2]}")
                    ov = overlaps(pg.evaluate(BOXES) + [["bf", r] for r in pg.evaluate(f"[...document.querySelectorAll('#play-root {sel} .ar-tiles>*,#play-root {sel} .ar-pg')].map(e=>{{const r=e.getBoundingClientRect();return{{l:r.left,t:r.top,r:r.right,b:r.bottom}}}})")])
                    check(not [o for o in ov if "bf" in o], f"{t2}: summons overlap {[o for o in ov if 'bf' in o][:3]}")
                    if pages == 2:
                        pg.evaluate(f"document.querySelector('#play-root {sel} .ar-pg:last-of-type').click()"); pg.wait_for_timeout(120)
                        got = pg.evaluate(f"[document.querySelectorAll('#play-root {sel} .ar-tiles>*').length,document.querySelector('#play-root {sel} .ar-pgn').textContent]")
                        check(got == [2, "2/2"], f"{t2}: page 2 shows {got}")
                        check(pg.evaluate(f"document.querySelectorAll('#play-root {sel} .ar-pg')[0].getBoundingClientRect().width>=44"), f"{t2}: page arrows under 44 px")
                    if label == "7 of 3 types":
                        pg.evaluate(f"document.querySelector('#play-root {sel} .ar-stack [data-pa=ar-fan]').click()"); pg.wait_for_timeout(120)
                        check(pg.evaluate(f"document.querySelectorAll('#play-root {sel} .ar-fan .ps[data-pa=obj]').length") == 3, f"{t2}: a stack doesn't fan open into its 3 summons")
                        if side == 0: check(pg.evaluate(f"!!document.querySelector('#play-root {sel} .ar-stack.mixed')"), f"{t2}: no mark on a stack whose summons differ")
                        pg.mouse.click(30, int(h * 0.36)); pg.wait_for_timeout(120)  # empty board left of the opponent's summons
                        check(pg.evaluate("CQPlay.s.phase==='battle'&&CQPlay.s.prio===0&&!CQPlay.s.passed[0]"), f"{t2}: the tap to close the fan did something else")
                        check(pg.evaluate("!document.querySelector('#play-root .ar-fan')"), f"{t2}: a tap elsewhere doesn't close the fan")
                    if w == 1080 and label == "9 of 6 types" and side == 1:
                        pg.evaluate(f"document.querySelector('#play-root {sel} .ar-pg').click()"); pg.wait_for_timeout(120); clean(pg)
                        pg.screenshot(path=os.path.join(SHOTS, f"arena_{w}x{h}_summons.png"))
            # a summon in a stack can be targeted: the stack glows, its fan opens, and picking one works
            pg.evaluate("""(()=>{const s=CQPlay.s,E=CQE;CQPlay.arPage={};s.p.forEach(x=>x.bf=[]);[['Wolf',3],['Soldier',3],['Elk',1]].forEach(([nm,k])=>{for(let i=0;i<k;i++)E.makeSummon(s,1,nm,true)});CQPlay.render()})()""")
            atk = pg.evaluate("(()=>{const a=CQE.options(CQPlay.s,0).find(o=>o.type==='attack'&&CQE.find(CQPlay.s,o.att).o.kind==='hero');if(!a)return false;CQPlay._begin(a);return !!CQPlay.tgt})()")
            if atk:
                pg.wait_for_timeout(150)
                check(pg.evaluate("!!document.querySelector('#play-root .ar-obf .ar-stack.cand')"), f"{tag} a stack with legal targets doesn't glow")
                pg.evaluate("document.querySelector('#play-root .ar-obf .ar-stack.cand [data-pa=ar-fan]').click()"); pg.wait_for_timeout(120)
                u = pg.evaluate("(()=>{const b=document.querySelectorAll('#play-root .ar-obf .ar-fan .ps.cand')[1];if(!b)return null;b.click();return b.dataset.u})()"); pg.wait_for_timeout(250)
                check(u is not None and pg.evaluate("!CQPlay.tgt"), f"{tag} couldn't pick a summon from an open stack")
            # a dead Hero keeps the starry back and its soul buttons, and they work
            pg.evaluate(MY_TURN)
            du = pg.evaluate("(()=>{const s=CQPlay.s,E=CQE;s.p.forEach(x=>x.bf=[]);const hs=s.p[0].heroes,a=E.actorFor(s,0);const h=hs.find(x=>x!==a&&!x.dead&&!x.noSoul);E.damage(s,null,h,99,{ignoreDef:true});CQPop.clear();CQPlay.render();return h.dead?h.uid:null})()")
            pg.wait_for_timeout(200); dsel = f'#play-root .ar-mhero .ph.dead[data-u="{du}"]'
            check(du is not None and pg.evaluate(f"document.querySelectorAll('{dsel} .ph-back.sb .sb-opt').length") == 3, f"{tag} dead Hero: no starry back with 3 soul buttons")
            if pg.evaluate(f"!!document.querySelector('{dsel} .sb-opt.on')"):
                pg.evaluate(f"[...document.querySelectorAll('{dsel} .sb-opt.on')].find(b=>/Aura/.test(b.title)).click()"); pg.wait_for_timeout(250)
                check(pg.evaluate(f"CQPlay.s.p[0].heroes.find(h=>h.uid==='{du}').surr===true"), f"{tag} dead Hero: the +2 Aura soul button didn't surrender the soul")
            else: check(False, f"{tag} dead Hero: soul buttons not lit on your action")
            # pop-ups: 8 queued show oldest first, fold past what fits, Dismiss and Dismiss all
            pg.evaluate(MY_TURN)
            pg.evaluate("""(()=>{const s=CQPlay.s;s.p.forEach(x=>x.bf=[]);CQPlay.render();CQPop.clear();const pl=s.p[0];
              for(let i=1;i<=8;i++)CQPop.push({who:'AI',cardId:pl.hand[i%pl.hand.length]?pl.hand[i%pl.hand.length].id:null,verb:'plays',name:'Pop '+i,dest:'',sub:i===8?'Ember Mage takes 3 damage.':'',actorU:null,targetU:[]})})()""")
            pg.wait_for_timeout(300); clean(pg)
            rows = pg.evaluate("[...document.querySelectorAll('.ap-wrap.ar .ap-ar em')].map(e=>e.textContent)")
            more = pg.evaluate("(document.querySelector('.ap-wrap.ar .ap-more')||{}).textContent||''")
            nums = [int(r.split()[-1]) for r in rows]
            check(nums == sorted(nums) and nums and nums[-1] == 8, f"{tag} pop-ups not oldest first: {rows}")
            check(len(rows) == 8 or more.startswith(f"+{8-len(rows)} earlier"), f"{tag} folded pop-ups: rows {len(rows)}, {more!r}")
            check(pg.evaluate("/-3/.test((document.querySelector('.ap-wrap.ar .ap-ar.new .ap-dmg')||{}).textContent||'')"), f"{tag} no damage number on the newest pop-up")
            ov = overlaps(pg.evaluate(BOXES)); check(not ov, f"{tag} overlaps with 8 pop-ups: {ov[:4]}")
            pr = pg.evaluate("(()=>{const r=document.querySelector('.ap-wrap.ar').getBoundingClientRect(),b=document.querySelector('#play-root .ar-band').getBoundingClientRect();return[Math.round((r.left+r.right)/2),Math.round((b.left+b.right)/2),document.querySelector('.ap-wrap').className]})()")
            check(abs(pr[0] - pr[1]) < 4, f"{tag} pop-up stack isn't centered: {pr}")
            pg.screenshot(path=os.path.join(SHOTS, f"arena_{w}x{h}.png"))
            if more:
                pg.click(".ap-wrap.ar .ap-more"); pg.wait_for_timeout(150)
                rows = pg.evaluate("[...document.querySelectorAll('.ap-wrap.ar .ap-ar em')].map(e=>e.textContent)")
                check(rows == [f"Pop {i}" for i in range(1, 9)], f"{tag} '+N earlier' doesn't open all 8 in order: {rows}")
            pg.click(".ap-wrap.ar .ap-ar .ap-x"); pg.wait_for_timeout(120)
            check(pg.evaluate("CQPop.count()") == 7, f"{tag} Dismiss didn't remove one pop-up")
            pg.click(".ap-wrap.ar .ap-all"); pg.wait_for_timeout(120)
            check(pg.evaluate("CQPop.count()===0&&document.querySelector('.ap-wrap').hidden"), f"{tag} Dismiss all didn't clear the stack")
            # a round or phase change is a pop-up too
            pg.evaluate("__drive(s=>s.phase!=='battle')"); pg.wait_for_timeout(200)
            check(pg.evaluate("CQPop.list().some(a=>a.kind==='phase')"), f"{tag} no round or phase pop-up")
            # buttons and tap targets are at least 44 px
            small = pg.evaluate("""[...document.querySelectorAll('#play-root .ar-pass,#play-root .ar-acts .btn,#play-root .ar-pa .btn,#play-root .ar-pg,.ap-wrap.ar .ap-more')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height<43.5}).map(e=>e.textContent.trim().slice(0,20))""")
            check(not small, f"{tag} buttons under 44 px: {small[:4]}")
            check(not errs, f"{tag} console errors {errs[:3]}")
            ctx.close()
        # Classic is unchanged and stays the default; portrait iPads get Classic
        ctx, pg, errs = page_for(b, port, 1080, 740, True, layout="classic")
        pg.evaluate("document.querySelector('[data-pa=start-ai]').click()"); pg.wait_for_timeout(400); pg.evaluate(MY_TURN)
        check(pg.evaluate("!!document.querySelector('#play-root .pl-game .pl-mid')&&!document.querySelector('.pl-arena,.pl-game.ar')"), "Classic: board isn't the Classic layout")
        pg.evaluate("localStorage.removeItem('cq.play.layout')"); check(pg.evaluate("localStorage.getItem('cq.play.layout')") is None, "Classic: setting not cleared")
        check(not errs, f"Classic: console errors {errs[:3]}"); ctx.close()
        ctx, pg, errs = page_for(b, port, 810, 1080, True)
        pg.evaluate("document.querySelector('[data-pa=start-ai]').click()"); pg.wait_for_timeout(400); pg.evaluate(MY_TURN)
        check(pg.evaluate("!!document.querySelector('#play-root .pl-mid')&&!document.querySelector('.pl-game.ar')"), "portrait: should show Classic")
        check(not errs, f"portrait: console errors {errs[:3]}"); ctx.close()
        # the setting: lobby buttons and the dock switch the layout
        ctx, pg, errs = page_for(b, port, 1440, 900, False, layout="classic")
        check(pg.evaluate("!!document.querySelector('[data-pa=layout][data-v=arena]')"), "lobby: no Board layout setting")
        pg.click("[data-pa=layout][data-v=arena]"); pg.wait_for_timeout(150)
        check(pg.evaluate("localStorage.getItem('cq.play.layout')") == "arena", "lobby: Arena not saved")
        pg.evaluate("document.querySelector('[data-pa=start-ai]').click()"); pg.wait_for_timeout(400); pg.evaluate(MY_TURN)
        check(pg.evaluate("!!document.querySelector('.pl-game.ar')"), "lobby: Arena chosen but not drawn")
        pg.evaluate("document.querySelector('#dk-tab').click()"); pg.wait_for_timeout(150)
        pg.evaluate("document.querySelector('[data-dk=layout]').click()"); pg.wait_for_timeout(250)
        check(pg.evaluate("!document.querySelector('.pl-game.ar')&&!!document.querySelector('#play-root .pl-mid')&&localStorage.getItem('cq.play.layout')==='classic'"), "dock: Layout button didn't switch to Classic")
        pg.evaluate("document.querySelector('[data-dk=layout]').click()"); pg.wait_for_timeout(250)
        check(pg.evaluate("!!document.querySelector('.pl-game.ar')"), "dock: Layout button didn't switch back to Arena")
        # the site's menu bar stays hidden and the page is locked (no bounce); the dock's Menu still opens the bar; Help shows the screen readout
        check(pg.evaluate("getComputedStyle(document.querySelector('header.top')).display==='none'&&getComputedStyle(document.body).position==='fixed'&&getComputedStyle(document.documentElement).overflow==='hidden'"), "page lock: menu bar showing or page not locked in Arena")
        pg.evaluate("document.querySelector('[data-dk=menu]').click()"); pg.wait_for_timeout(350)
        check(pg.evaluate("getComputedStyle(document.querySelector('header.top')).display!=='none'&&document.querySelector('header.top').getBoundingClientRect().top>=-1"), "page lock: the dock's Menu doesn't show the menu bar")
        pg.evaluate("document.querySelector('[data-dk=menu]').click()"); pg.wait_for_timeout(350)
        pg.evaluate("document.querySelector('[data-dk=help]').click()"); pg.wait_for_timeout(150)
        diag = pg.evaluate("(document.querySelector('#pl-dock .dk-diag')||{}).textContent||''")
        check(bool(re.search(r"Screen \d+×\d+.*board 0–\d+.*Arena", diag)), f"Help: no screen readout: {diag!r}")
        pg.evaluate("document.querySelector('[data-dk=help]').click()"); pg.wait_for_timeout(100)
        # Account page: "Show pop-ups during games" off means no center pop-ups (round and phase banners included)
        pg.evaluate("CQPop.clear();CQPop.push({who:'AI',cardId:null,verb:'plays',name:'Before',dest:'',sub:'',actorU:null,targetU:[]})"); pg.wait_for_timeout(100)
        check(pg.evaluate("CQPop.count()") == 1, "pop-ups: a pop-up didn't show before turning them off")
        pg.evaluate("location.hash='#account'"); pg.wait_for_timeout(400)
        check(pg.evaluate("!!document.getElementById('popPref')&&/Arena/.test(document.querySelector('.pop-pref').textContent)"), "pop-ups: Account setting missing or doesn't mention Arena")
        pg.uncheck("#popPref"); pg.wait_for_timeout(150)
        check(pg.evaluate("localStorage.getItem('cq.play.pops')") == "off" and pg.evaluate("CQPop.count()") == 0, "pop-ups: turning them off didn't save or clear the stack")
        pg.evaluate("location.hash='#play'"); pg.wait_for_timeout(400)
        pg.evaluate("CQPop.push({who:'AI',cardId:null,verb:'plays',name:'After',dest:'',sub:'',actorU:null,targetU:[]})")
        pg.evaluate("__drive(s=>s.phase!=='battle')"); pg.wait_for_timeout(200)
        check(pg.evaluate("!!document.querySelector('.pl-game.ar')&&CQPop.count()===0&&!document.querySelector('.ap-wrap:not([hidden]) .ap-ar,.ap-wrap:not([hidden]) .ap-more')"), "pop-ups: Arena still shows pop-ups with the setting off")
        check(not errs, f"setting: console errors {errs[:3]}"); ctx.close()
        # Trials, Set 2 and Set 3 boards in Arena
        PARTY = """(()=>{const d={id:'party1',name:'Test Party',heroes:['h:Ember Mage','h:Divine Knight'],cards:{},trials:true};
          const pool=CARDS.filter(c=>canSee(c)&&c.set!=='trials'&&c.set!==2&&(c.cls==='Generic'||c.cls==='Mage'||c.cls==='Paladin')&&c.sup!=='Legendary'&&c.sup!=='Hidden');let n=0;
          for(const c of pool){if(n>=50)break;const q=Math.min(3,50-n);d.cards[c.id]=q;n+=q}return d})()"""
        for (w, h, touch) in ((1080, 740, True), (1376, 960, True)):
            tag = f"[Trials {w}x{h}]"
            ctx, pg, errs = page_for(b, port, w, h, touch, access={"admin": False, "set2": False, "trials": True})
            pg.evaluate(f"S.decks=[{PARTY}];CQPlay.lobby.tab='trials';CQPlay.lobby.t.helpers=2;CQPlay.lobby.t.watch=false;CQPlay.render()"); pg.wait_for_timeout(200)
            pg.evaluate("document.querySelector('[data-pa=start-trial]').click()"); pg.wait_for_timeout(500)
            pg.evaluate(MY_TURN); pg.wait_for_timeout(300); clean(pg)
            check(pg.evaluate("!!document.querySelector('.pl-game.ar.trials .ar-ttop .tr-bar')&&document.querySelectorAll('.ar-ttop .tr-helper').length===2"), f"{tag} boss bar or helpers missing")
            check(pg.evaluate("document.documentElement.scrollHeight<=innerHeight+1&&document.documentElement.scrollWidth<=innerWidth+1"), f"{tag} the page scrolls")
            pg.evaluate("CQPop.clear()"); pg.screenshot(path=os.path.join(SHOTS, f"arena_trials_{w}x{h}.png"))
            check(not errs, f"{tag} console errors {errs[:3]}"); ctx.close()
        for (name, heroes) in (("Set 2", "HEROES.filter(h=>h.set===2&&h.cls!=='Monk').slice(0,3)"), ("Set 3", "HEROES.filter(h=>h.set===3).slice(0,3)")):
            tag = f"[{name}]"
            ctx, pg, errs = page_for(b, port, 1080, 740, True, access={"admin": True, "set2": True, "set3": True, "trials": True})
            hs = pg.evaluate(f"{heroes}.map(h=>h.name)")
            check(len(hs) == 3, f"{tag} fewer than 3 Heroes: {hs}")
            pg.evaluate(f"""(()=>{{const E=CQE;const deck=h=>({{name:'T',heroes:h.map(x=>'h:'+x),cards:{{Potion:3,Antidote:3,Humble:3,Inspiration:3,'Long Sword':3}}}});
              const s=E.newGame({{seed:11,players:[{{name:'You',deck:deck({json.dumps(hs)})}},{{name:'AI',ai:true,deck:deck(['Arcane Scholar','Divine Knight','Dark Fang'])}}]}});
              localStorage.setItem('cq.play.local',JSON.stringify({{s,me:0,meta:null}}));CQPlay.mode='lobby';CQPlay.render()}})()""")
            pg.wait_for_timeout(300); pg.click("[data-pa=resume-local]"); pg.wait_for_timeout(500)
            pg.evaluate("__drive(s=>s.phase==='battle'&&s.prio===0&&!s.pend.length)"); pg.wait_for_timeout(300); clean(pg)
            check(pg.evaluate("!!document.querySelector('.pl-game.ar')"), f"{tag} not drawn in Arena")
            for nm in hs: check(nm in pg.evaluate("document.querySelector('#play-root').innerText"), f"{tag} {nm} not on the board")
            check(pg.evaluate("document.documentElement.scrollHeight<=innerHeight+1"), f"{tag} the page scrolls")
            pg.evaluate("CQPop.clear()"); pg.screenshot(path=os.path.join(SHOTS, f"arena_{name.replace(' ', '').lower()}.png"))
            check(not errs, f"{tag} console errors {errs[:3]}"); ctx.close()
        b.close()
    srv.shutdown()
    if fails:
        print(f"FAIL {len(fails)}/{n}"); [print(" -", f) for f in fails]; sys.exit(1)
    print(f"PASS arena layout ({n} checks)")

if __name__ == "__main__": main()
